//! Surface nets for the CBCT viewer. Build with
//! rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -O -C panic=abort lib.rs -o surface.wasm
//!
//! One study per module instance. All pointers are byte offsets in exported memory.
//! 1. prepare(nx, ny, nz) returns a Float32 input pointer, x varying fastest, or 0.
//! 2. Write 12 Float64 values at geometry_ptr(): origin, then the three basis vectors.
//! 3. extract(threshold, limit) returns 0 on success, 1 for invalid input, 2 for
//!    allocation failure. Repeat for new thresholds without rewriting the input.
//! 4. Re-read memory.buffer after prepare/extract (memory growth detaches old views).
//!    Copy outputs before another extract, prepare or release. vertex_count() is N.
//!    vertices_ptr() and normals_ptr(): Float32[3*N]; coords_ptr(): Float64[3*N]
//!    voxel coordinates for the JS jaw classifier; voxel_ptr(): Uint32[N] nearest
//!    solid indices; triangles_ptr(): Uint32[index_count()] in original winding.
//! 5. release() frees the study. Discard the instance to return Wasm pages to the host.
//!
//! For large scans use prepare_grid(nx,ny,nz,limit) with the original dimensions.
//! Pack min(n,limit) samples per axis, at round(i*(n-1)/(samples-1)), x fastest.
//! Set the geometry as above. extract_grid(threshold,limit) requires that same
//! limit. On code 3 repeat preparation and sampling at floor(limit*0.72), always
//! sampling the original study. Output voxel IDs and coordinates stay full-size.

mod learning;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch="wasm32"))]
mod native_learning;
#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests;

use std::cell::RefCell;
use std::collections::TryReserveError;

const MAX_VOXELS: usize = 160_000_000;
const MAX_VERTICES: usize = 650_001; // Existing JS retries *before* adding vertex 650,002.
const EDGES: [(usize, usize, usize); 12] = [
    (0, 1, 0), (0, 2, 1), (0, 4, 2), (1, 3, 1), (1, 5, 2), (2, 3, 0),
    (2, 6, 2), (3, 7, 2), (4, 5, 0), (4, 6, 1), (5, 7, 1), (6, 7, 0),
];

#[derive(Default)]
struct Mesh {
    vertices: Vec<[f32; 3]>,
    coords: Vec<[f64; 3]>,
    voxel: Vec<u32>,
    triangles: Vec<[u32; 3]>,
    normals: Vec<[f32; 3]>,
}

#[derive(Default)]
struct Study {
    data: Vec<f32>,
    dims: [usize; 3],
    grid_limit: Option<usize>,
    geometry: [f64; 12],
    mesh: Mesh,
}

thread_local! {
    static STUDY: RefCell<Study> = RefCell::new(Study::default());
}

#[no_mangle]
pub extern "C" fn prepare(nx: usize, ny: usize, nz: usize) -> *mut f32 {
    allocate([nx, ny, nz], None)
}

#[no_mangle]
pub extern "C" fn prepare_grid(nx: usize, ny: usize, nz: usize, limit: usize) -> *mut f32 {
    allocate([nx, ny, nz], Some(limit))
}

fn allocate(dims: [usize; 3], grid_limit: Option<usize>) -> *mut f32 {
    STUDY.with(|cell| {
        let mut study = cell.borrow_mut();
        *study = Study::default();
        let [nx, ny, nz] = dims;
        let Some(full_len) = nx.checked_mul(ny).and_then(|v| v.checked_mul(nz)) else {
            return std::ptr::null_mut();
        };
        if full_len == 0 || full_len > MAX_VOXELS {
            return std::ptr::null_mut();
        }
        let len = if let Some(limit) = grid_limit {
            if !(2..=MAX_VOXELS).contains(&limit) || dims.contains(&1) {
                return std::ptr::null_mut();
            }
            dims.into_iter().map(|n| n.min(limit)).product()
        } else {
            full_len
        };
        if study.data.try_reserve_exact(len).is_err() {
            return std::ptr::null_mut();
        }
        study.dims = dims;
        study.grid_limit = grid_limit;
        study.data.resize(len, 0.);
        study.data.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn geometry_ptr() -> *mut f64 {
    STUDY.with(|cell| cell.borrow_mut().geometry.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn extract(threshold: f64, limit: usize) -> u32 {
    run(threshold, limit, None)
}

#[no_mangle]
pub extern "C" fn extract_grid(threshold: f64, limit: usize) -> u32 {
    run(threshold, limit, Some(limit))
}

fn run(threshold: f64, limit: usize, grid_limit: Option<usize>) -> u32 {
    STUDY.with(|cell| {
        let mut study = cell.borrow_mut();
        study.mesh.clear();
        if study.data.is_empty() || study.grid_limit != grid_limit
            || !threshold.is_finite() || limit == 0
            || !study.geometry.iter().all(|v| v.is_finite())
        {
            return 1;
        }
        match study.build(threshold, limit) {
            Ok(true) => 0,
            Ok(false) => 3,
            Err(_) => {
                study.mesh.clear();
                2
            }
        }
    })
}

#[no_mangle]
pub extern "C" fn release() {
    STUDY.with(|cell| *cell.borrow_mut() = Study::default());
}

#[no_mangle]
pub extern "C" fn vertex_count() -> usize {
    STUDY.with(|cell| cell.borrow().mesh.vertices.len())
}

#[no_mangle]
pub extern "C" fn index_count() -> usize {
    STUDY.with(|cell| cell.borrow().mesh.triangles.len() * 3)
}

macro_rules! output {
    ($name:ident, $field:ident, $ty:ty) => {
        #[no_mangle]
        pub extern "C" fn $name() -> *const $ty {
            STUDY.with(|cell| cell.borrow().mesh.$field.as_ptr().cast())
        }
    };
}
output!(vertices_ptr, vertices, f32);
output!(normals_ptr, normals, f32);
output!(coords_ptr, coords, f64);
output!(voxel_ptr, voxel, u32);
output!(triangles_ptr, triangles, u32);

fn axis(length: usize, samples: usize) -> Result<Vec<usize>, TryReserveError> {
    let mut positions = Vec::new();
    positions.try_reserve_exact(samples)?;
    for i in 0..samples {
        // As in Math.round, a positive half-sample goes to the larger index.
        positions.push((i as f64 * (length - 1) as f64 / (samples - 1) as f64).round() as usize);
    }
    Ok(positions)
}

impl Study {
    fn build(&mut self, threshold: f64, mut limit: usize) -> Result<bool, TryReserveError> {
        while limit > 1 && self.dims.iter().all(|&n| n > 1) {
            if self.sample_grid(threshold, limit)? {
                self.mesh.smooth_normals()?;
                return Ok(true);
            }
            self.mesh.clear();
            if self.grid_limit.is_some() {
                return Ok(false);
            }
            limit = (limit as f64 * 0.72).floor() as usize;
        }
        Ok(true)
    }

    // Returns false on the vertex cap. Restart with the same coarser grid as JS.
    fn sample_grid(&mut self, threshold: f64, limit: usize) -> Result<bool, TryReserveError> {
        let [nx, ny, nz] = self.dims;
        let [w, h, d] = self.dims.map(|n| n.min(limit));
        let xs = axis(nx, w)?;
        let ys = axis(ny, h)?;
        let zs = axis(nz, d)?;
        let plane = w * h;
        let slice = nx * ny;
        let packed = self.grid_limit.is_some();
        let row_length = if packed { w } else { nx };
        let mut layers: Vec<u32> = Vec::new();
        layers.try_reserve_exact(2 * plane)?;
        layers.resize(2 * plane, 0);
        let mesh = &mut self.mesh;
        for k in 0..d-1 {
            let z = zs[k];
            let dz = zs[k+1] - z;
            for j in 0..h-1 {
                let y = ys[j];
                let dy = ys[j+1] - y;
                // Packed offsets select samples only. Interpolation and source
                // indices below always use the original study's axes and stride.
                let (start, down, back) = if packed {
                    (k*plane + j*w, w, plane)
                } else {
                    (z*slice + y*nx, dy*nx, dz*slice)
                };
                let row = |offset: usize| &self.data[offset..offset+row_length];
                let rows = [row(start), row(start+down), row(start+back), row(start+back+down)];
                let block = (k & 1)*plane + j*w;
                let previous = ((k+1) & 1)*plane + j*w;
                let column = |x: usize| [rows[0][x], rows[1][x], rows[2][x], rows[3][x]];
                let mut left = column(0);
                let mut left_mask = column_bits(left, threshold);
                for i in 0..w-1 {
                    let x = xs[i];
                    let right = column(if packed { i+1 } else { xs[i+1] });
                    let right_mask = column_bits(right, threshold);
                    let mask = left_mask | (right_mask << 1);
                    let values = [left[0], right[0], left[1], right[1],
                                  left[2], right[2], left[3], right[3]];
                    left = right;
                    left_mask = right_mask;
                    if mask == 0 || mask == 255 {
                        continue;
                    }
                    if mesh.vertices.len() >= MAX_VERTICES {
                        return Ok(false);
                    }
                    let origin = [x, y, z];
                    let steps = [xs[i+1]-x, dy, dz];
                    let point = cell_vertex(mask, values, threshold, origin, steps);
                    let voxel = nearest_solid(mask, point, origin, steps, nx, slice);
                    let id = mesh.vertices.len() as u32;
                    mesh.push(point, voxel, &self.geometry)?;
                    let slot = block + i;
                    let prev = previous + i;
                    layers[slot] = id;
                    let solid = mask & 1 != 0;
                    if j > 0 && k > 0 && (mask ^ (mask >> 1)) & 1 != 0 {
                        mesh.quad(id, layers[slot-w], layers[prev-w], layers[prev], solid)?;
                    }
                    if i > 0 && k > 0 && (mask ^ (mask >> 2)) & 1 != 0 {
                        mesh.quad(id, layers[prev], layers[prev-1], layers[slot-1], solid)?;
                    }
                    if i > 0 && j > 0 && (mask ^ (mask >> 4)) & 1 != 0 {
                        mesh.quad(id, layers[slot-1], layers[slot-w-1], layers[slot-w], solid)?;
                    }
                }
            }
        }
        Ok(true)
    }
}

// Reuse each x column for the next cell. Keep the threshold in double precision.
#[inline]
fn column_bits(v: [f32; 4], threshold: f64) -> u8 {
    ((v[0] as f64 >= threshold) as u8)
        | (((v[1] as f64 >= threshold) as u8) << 2)
        | (((v[2] as f64 >= threshold) as u8) << 4)
        | (((v[3] as f64 >= threshold) as u8) << 6)
}

fn cell_vertex(mask: u8, values: [f32; 8], threshold: f64,
               origin: [usize; 3], steps: [usize; 3]) -> [f64; 3] {
    let mut total = [0.; 3];
    let mut count = 0.;
    for (a, b, axis) in EDGES {
        if ((mask >> a) ^ (mask >> b)) & 1 == 0 {
            continue;
        }
        let start = values[a] as f64;
        let fraction = (threshold - start) / (values[b] as f64 - start);
        for dim in 0..3 {
            total[dim] += if axis == dim { fraction } else { ((a >> dim) & 1) as f64 };
        }
        count += 1.;
    }
    std::array::from_fn(|dim| origin[dim] as f64 + total[dim] * steps[dim] as f64 / count)
}

fn nearest_solid(mask: u8, point: [f64; 3], origin: [usize; 3], steps: [usize; 3],
                 nx: usize, slice: usize) -> u32 {
    let mut best = f64::INFINITY;
    let mut voxel = 0;
    for corner in 0..8 {
        if mask & (1 << corner) == 0 {
            continue;
        }
        let x = origin[0] + (corner & 1)*steps[0];
        let y = origin[1] + ((corner >> 1) & 1)*steps[1];
        let z = origin[2] + ((corner >> 2) & 1)*steps[2];
        let dx = x as f64 - point[0];
        let dy = y as f64 - point[1];
        let dz = z as f64 - point[2];
        let distance = dx*dx + dy*dy + dz*dz;
        if distance < best {
            best = distance;
            voxel = z*slice + y*nx + x;
        }
    }
    voxel as u32
}

impl Mesh {
    fn clear(&mut self) {
        self.vertices.clear();
        self.coords.clear();
        self.voxel.clear();
        self.triangles.clear();
        self.normals.clear();
    }

    fn push(&mut self, point: [f64; 3], voxel: u32, geo: &[f64; 12]) -> Result<(), TryReserveError> {
        self.vertices.try_reserve(1)?;
        self.coords.try_reserve(1)?;
        self.voxel.try_reserve(1)?;
        let [x,y,z] = point;
        self.vertices.push(std::array::from_fn(|axis| {
            (geo[axis] + x*geo[3+axis] + y*geo[6+axis] + z*geo[9+axis]) as f32
        }));
        self.coords.push(point);
        self.voxel.push(voxel);
        Ok(())
    }

    fn quad(&mut self, id: u32, m: u32, n: u32, o: u32, solid: bool) -> Result<(), TryReserveError> {
        self.triangles.try_reserve(2)?;
        let (first,last) = if solid { (m,o) } else { (o,m) };
        self.triangles.push([id,first,n]);
        self.triangles.push([id,n,last]);
        Ok(())
    }

    fn smooth_normals(&mut self) -> Result<(), TryReserveError> {
        // Preserve Float32Array rounding after each addition, as in the reference.
        let mut raw = Vec::new();
        raw.try_reserve_exact(self.vertices.len())?;
        raw.resize(self.vertices.len(), [0f32; 3]);
        for triangle in &self.triangles {
            let [a,b,c] = triangle.map(|index| self.vertices[index as usize].map(f64::from));
            let [x,y,z] = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
            let [u,v,t] = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
            let cross = [y*t-z*v, z*u-x*t, x*v-y*u];
            for &index in triangle {
                let normal = &mut raw[index as usize];
                for axis in 0..3 {
                    normal[axis] = (normal[axis] as f64 + cross[axis]) as f32;
                }
            }
        }
        self.normals.try_reserve_exact(raw.len())?;
        self.normals.extend_from_slice(&raw);
        for triangle in &self.triangles {
            let [a,b,c] = triangle.map(|index| index as usize);
            for axis in 0..3 {
                let total = raw[a][axis] as f64 + raw[b][axis] as f64 + raw[c][axis] as f64;
                for index in [a,b,c] {
                    let value = &mut self.normals[index][axis];
                    *value = (*value as f64 + (total - raw[index][axis] as f64)) as f32;
                }
            }
        }
        for normal in &mut self.normals {
            let [x,y,z] = normal.map(f64::from);
            let length = (x*x + y*y + z*z).sqrt();
            if length > 0. {
                for value in normal {
                    *value = (*value as f64 / length) as f32;
                }
            }
        }
        Ok(())
    }
}
