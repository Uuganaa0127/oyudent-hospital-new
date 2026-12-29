//! CPU-only desktop rendering. Each handle owns its Study; callbacks may run on
//! different OS threads, but callers must serialize access and destroy once.
//! All C integer arguments are int32_t, all continuous inputs are double.
//! Frame pointers are borrowed tightly packed opaque RGBA8 (row 0 at the top).
//! Copy a frame before making another call. No system graphics APIs are needed.

use super::{Mesh, Study, MAX_VOXELS};
use std::collections::TryReserveError;
use std::ptr::{null, null_mut};

const MAX_PIXELS: usize = 4096 * 2160;
const PREVIEW_LIMIT: usize = 112;
const BACKGROUND: [u8; 4] = [13, 23, 35, 255];
const IDENTITY: [f64; 12] = [0.,0.,0., 1.,0.,0., 0.,1.,0., 0.,0.,1.];

#[derive(Default)]
pub struct Viewer {
    study: Study,
    preview: Option<Mesh>,
    framing: Option<Framing>,
    pixels: Vec<[u8; 4]>,
    depth: Vec<f32>,
    projected: Vec<Vertex>,
}

#[derive(Clone, Copy)]
struct Framing {
    center: [f32; 3],
    span: f32,
    handedness: f32,
}

#[derive(Clone, Copy, Default)]
struct Vertex {
    x: f32,
    y: f32,
    depth: f32,
    light: f32,
}

#[no_mangle]
pub extern "C" fn jaw_create() -> *mut Viewer {
    Box::into_raw(Box::<Viewer>::default())
}

#[no_mangle]
pub unsafe extern "C" fn jaw_destroy(handle: *mut Viewer) {
    if !handle.is_null() {
        drop(Box::from_raw(handle));
    }
}

/// Allocate x-fastest float32 input. Fill the volume and optional geometry
/// before rebuild. A successful allocation invalidates all previous study data.
#[no_mangle]
pub unsafe extern "C" fn jaw_volume(handle: *mut Viewer, nx: i32, ny: i32, nz: i32) -> *mut f32 {
    let Some(viewer) = handle.as_mut() else { return null_mut() };
    if nx < 2 || ny < 2 || nz < 2 {
        return null_mut();
    }
    let dims = [nx as usize, ny as usize, nz as usize];
    let Some(len) = dims.iter().try_fold(1usize, |n, &d| n.checked_mul(d)) else {
        return null_mut();
    };
    let mut data = Vec::new();
    if len > MAX_VOXELS || data.try_reserve_exact(len).is_err() {
        return null_mut();
    }
    data.resize(len, 0.);
    viewer.study = Study { data, dims, geometry: IDENTITY, ..Study::default() };
    viewer.preview = None;
    viewer.framing = None;
    viewer.study.data.as_mut_ptr()
}

/// Float64[12] = origin.xyz, basisX.xyz, basisY.xyz, basisZ.xyz, in millimetres.
#[no_mangle]
pub unsafe extern "C" fn jaw_geometry(handle: *mut Viewer) -> *mut f64 {
    let Some(viewer) = handle.as_mut() else { return null_mut() };
    viewer.study.geometry.as_mut_ptr()
}

fn length(axis: &[f64]) -> f64 {
    (axis[0]*axis[0] + axis[1]*axis[1] + axis[2]*axis[2]).sqrt()
}

fn framing(study: &Study) -> Option<Framing> {
    let g = &study.geometry;
    if study.data.is_empty() || !g.iter().all(|v| v.is_finite()) {
        return None;
    }
    let mut center = [g[0], g[1], g[2]];
    let mut span = 0f64;
    for (i, basis) in g[3..].chunks_exact(3).enumerate() {
        for axis in 0..3 {
            center[axis] += basis[axis] * (study.dims[i]-1) as f64 * 0.5;
        }
        span = span.max(length(basis) * study.dims[i] as f64);
    }
    let det = g[3]*(g[7]*g[11] - g[8]*g[10]) - g[4]*(g[6]*g[11] - g[8]*g[9])
        + g[5]*(g[6]*g[10] - g[7]*g[9]);
    if det == 0. || !det.is_finite() || !(1e-8..1e12).contains(&span)
        || center.iter().any(|v| v.abs() > 1e12) {
        return None;
    }
    Some(Framing { center: center.map(|v| v as f32), span: span as f32, handedness: det.signum() as f32 })
}

// The native renderer does not need the JavaScript classifier's coordinate arrays.
fn display_mesh(study: &mut Study) -> Mesh {
    let mut mesh = std::mem::take(&mut study.mesh);
    mesh.coords = Vec::new();
    mesh.voxel = Vec::new();
    mesh
}

/// Returns 0 on success (possibly an empty surface), 1 for invalid parameters
/// or scan, 2 for insufficient memory. The viewer uses 260 for the full grid.
#[no_mangle]
pub unsafe extern "C" fn jaw_rebuild(handle: *mut Viewer, threshold: f64, limit: i32) -> i32 {
    let Some(viewer) = handle.as_mut() else { return 1 };
    let study = &mut viewer.study;
    let Some(camera) = framing(study) else { return 1 };
    if !threshold.is_finite() || !(2..=512).contains(&limit) {
        return 1;
    }
    viewer.framing = None;
    viewer.preview = None;
    study.mesh.clear();
    if !matches!(study.build(threshold, limit as usize), Ok(true)) {
        study.mesh = Mesh::default();
        return 2;
    }
    let full = display_mesh(study);
    if full.triangles.len() > 160_000 && limit as usize > PREVIEW_LIMIT
        && matches!(study.build(threshold, PREVIEW_LIMIT), Ok(true))
        && !study.mesh.triangles.is_empty() && study.mesh.triangles.len() < full.triangles.len()
    {
        viewer.preview = Some(display_mesh(study));
    }
    study.mesh = full;
    viewer.framing = Some(camera);
    0
}

#[no_mangle]
pub unsafe extern "C" fn jaw_triangles(handle: *const Viewer) -> i32 {
    handle.as_ref().map_or(0, |v| v.study.mesh.triangles.len() as i32)
}

fn dimensions(width: i32, height: i32) -> Option<(usize, usize)> {
    if !(1..=8192).contains(&width) || !(1..=8192).contains(&height) {
        return None;
    }
    let (w,h) = (width as usize, height as usize);
    (w*h <= MAX_PIXELS).then_some((w,h))
}

fn buffer<T: Copy>(data: &mut Vec<T>, count: usize, value: T) -> Result<(), TryReserveError> {
    data.clear();
    data.try_reserve_exact(count)?;
    data.resize(count, value);
    Ok(())
}

// Orthographic projection using the browser viewer's R/L, A/P and I/S axes.
fn project(mesh: &Mesh, out: &mut [Vertex], frame: Framing, w: usize, h: usize, yaw: f64, pitch: f64, zoom: f64) {
    let (sy,cy) = (yaw as f32).sin_cos();
    let (sp,cp) = (pitch as f32).sin_cos();
    let scale = 0.96 * w.min(h) as f32 * zoom as f32 / frame.span;
    let cx = (w-1) as f32 * 0.5;
    let cy_px = (h-1) as f32 * 0.5;
    let attenuation = 0.29 / frame.span;
    for ((vertex, position), normal) in out.iter_mut().zip(&mesh.vertices).zip(&mesh.normals) {
        let x = position[0] - frame.center[0];
        let y = position[1] - frame.center[1];
        let z = position[2] - frame.center[2];
        let d = sy*x + cy*y;
        vertex.x = cx + scale*(cy*x - sy*y);
        vertex.y = cy_px - scale*(cp*z - sp*d);
        vertex.depth = cp*d + sp*z;
        let [nx,ny,nz] = *normal;
        let nd = sy*nx + cy*ny;
        let light = -0.32*(cy*nx - sy*ny) + 0.47*(cp*nz - sp*nd) - 0.825*(cp*nd + sp*nz);
        let diffuse = (frame.handedness * light).max(0.);
        let fourth = diffuse*diffuse*diffuse*diffuse;
        vertex.light = (0.26 + 0.68*diffuse + 0.16*fourth*fourth*fourth
            - vertex.depth*attenuation).max(0.14);
    }
}

// Rasterize only pixel centers inside each projected triangle. A shared depth
// buffer preserves the nearest visible surface, including inner and back faces.
fn raster(mesh: &Mesh, projected: &[Vertex], w: usize, h: usize, pixels: &mut [[u8; 4]], depth: &mut [f32]) {
    let xmax = (w-1) as f32;
    let ymax = (h-1) as f32;
    for &[ia,ib,ic] in &mesh.triangles {
        let a = projected[ia as usize];
        let b = projected[ib as usize];
        let c = projected[ic as usize];
        let x0 = a.x.min(b.x).min(c.x).max(0.).ceil();
        let x1 = a.x.max(b.x).max(c.x).min(xmax).floor();
        if x1 < x0 { continue; }
        let y0 = a.y.min(b.y).min(c.y).max(0.).ceil();
        let y1 = a.y.max(b.y).max(c.y).min(ymax).floor();
        if y1 < y0 { continue; }
        let bx = b.x - a.x;
        let by = b.y - a.y;
        let cx = c.x - a.x;
        let cy = c.y - a.y;
        let det = bx*cy - by*cx;
        if det.abs() < 1e-8 { continue; }
        let inv = 1. / det;
        let du = cy*inv;
        let dv = -by*inv;
        for y in y0 as usize..=y1 as usize {
            let dy = y as f32 - a.y;
            let mut u = ((x0-a.x)*cy - dy*cx)*inv;
            let mut v = (dy*bx - (x0-a.x)*by)*inv;
            let row = y*w;
            for x in x0 as usize..=x1 as usize {
                let t = 1. - u - v;
                if u >= -0.00001 && v >= -0.00001 && t >= -0.00001 {
                    let z = t*a.depth + u*b.depth + v*c.depth;
                    let index = row + x;
                    if z < depth[index] {
                        depth[index] = z;
                        let intensity = t*a.light + u*b.light + v*c.light;
                        pixels[index] = [(244.*intensity) as u8, (231.*intensity) as u8,
                                         (209.*intensity) as u8, 255];
                    }
                }
                u += du;
                v += dv;
            }
        }
    }
}

/// Camera angles are radians. Pass preview=1 during drag, 0 at rest.
/// The returned image always has exactly width * height pixels.
#[no_mangle]
pub unsafe extern "C" fn jaw_render(handle: *mut Viewer, width: i32, height: i32,
                                   yaw: f64, pitch: f64, zoom: f64, preview: i32) -> *const u8 {
    let Some(viewer) = handle.as_mut() else { return null() };
    let Some((w,h)) = dimensions(width, height) else { return null() };
    let Some(frame) = viewer.framing else { return null() };
    if !(yaw as f32).is_finite() || !(pitch as f32).is_finite() || !(0.01..=100.).contains(&zoom) {
        return null();
    }
    let mesh = if preview != 0 { viewer.preview.as_ref().unwrap_or(&viewer.study.mesh) }
               else { &viewer.study.mesh };
    if buffer(&mut viewer.pixels, w*h, BACKGROUND).is_err()
        || buffer(&mut viewer.depth, w*h, f32::INFINITY).is_err()
        || buffer(&mut viewer.projected, mesh.vertices.len(), Vertex::default()).is_err() {
        return null();
    }
    project(mesh, &mut viewer.projected, frame, w, h, yaw, pitch, zoom);
    raster(mesh, &viewer.projected, w, h, &mut viewer.pixels, &mut viewer.depth);
    viewer.pixels.as_ptr().cast()
}

/// Plane 0: XY at k; 1: XZ at j; 2: YZ at i. Index is zero-based in the
/// acquisition grid. Positive slice direction is drawn upward on vertical views.
/// Fit physical aspect ratio and bilinearly sample within the selected slice.
#[no_mangle]
pub unsafe extern "C" fn jaw_slice(handle: *mut Viewer, plane: i32, index: i32,
                                  width: i32, height: i32, center: f64, window: f64) -> *const u8 {
    let Some(viewer) = handle.as_mut() else { return null() };
    let Some((w,h)) = dimensions(width,height) else { return null() };
    let scan = &viewer.study;
    if !center.is_finite() || !window.is_finite() || window <= 0. || framing(scan).is_none() {
        return null();
    }
    let (horizontal, vertical, fixed) = match plane {
        0 => (0,1,2), 1 => (0,2,1), 2 => (1,2,0), _ => return null(),
    };
    if index < 0 || index as usize >= scan.dims[fixed] { return null(); }
    if buffer(&mut viewer.pixels, w*h, BACKGROUND).is_err() { return null(); }
    let steps = [1, scan.dims[0], scan.dims[0]*scan.dims[1]];
    let sx = steps[horizontal];
    let sy = steps[vertical];
    let offset = index as usize * steps[fixed];
    let nx = scan.dims[horizontal];
    let ny = scan.dims[vertical];
    let dx = length(&scan.geometry[3+horizontal*3..]);
    let dy = length(&scan.geometry[3+vertical*3..]);
    let scale = (w as f64 / (nx as f64 * dx)).min(h as f64 / (ny as f64 * dy));
    let gain = 255. / window;
    for y in 0..h {
        let mut py = (y as f64 + 0.5 - h as f64*0.5) / (scale*dy);
        if plane != 0 { py = -py; }
        py += (ny-1) as f64 * 0.5;
        if py < -0.5 || py >= ny as f64 - 0.5 { continue; }
        py = py.clamp(0., (ny-1) as f64);
        let yi = py as usize;
        let ty = py - yi as f64;
        let row0 = offset + yi*sy;
        let row1 = offset + (yi+1).min(ny-1)*sy;
        for x in 0..w {
            let px = (x as f64 + 0.5 - w as f64*0.5) / (scale*dx) + (nx-1) as f64*0.5;
            if px < -0.5 || px >= nx as f64 - 0.5 { continue; }
            let px = px.clamp(0., (nx-1) as f64);
            let xi = px as usize;
            let tx = px - xi as f64;
            let x0 = xi*sx;
            let x1 = (xi+1).min(nx-1)*sx;
            let sample = |row| scan.data[row+x0] as f64 * (1.-tx) + scan.data[row+x1] as f64 * tx;
            let value = sample(row0)*(1.-ty) + sample(row1)*ty;
            let gray = ((value-center)*gain + 128.) as u8;
            viewer.pixels[y*w+x] = [gray,gray,gray,255];
        }
    }
    viewer.pixels.as_ptr().cast()
}
