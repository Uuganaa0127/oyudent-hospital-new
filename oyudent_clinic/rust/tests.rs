//! Run with rustc --edition=2021 --test lib.rs -O -o engine_tests
use super::native::*;
use std::{ptr, slice};

struct Handle(*mut Viewer);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe { jaw_destroy(self.0) }
    }
}

fn fixture() -> Handle {
    let viewer = Handle(jaw_create());
    unsafe {
        let data = jaw_volume(viewer.0, 3, 4, 5);
        assert!(!data.is_null());
        for (i, sample) in slice::from_raw_parts_mut(data, 60).iter_mut().enumerate() {
            *sample = i as f32;
        }
    }
    viewer
}

#[test]
fn validate_inputs_and_limits() {
    unsafe {
        jaw_destroy(ptr::null_mut());
        let viewer = Handle(jaw_create());
        let h = viewer.0;
        assert_eq!(jaw_rebuild(h, 10., 260), 1);
        assert!(jaw_volume(h, 0, 10, 10).is_null());
        assert!(jaw_volume(h, -2, 10, 10).is_null());
        assert!(jaw_volume(h, i32::MAX, i32::MAX, i32::MAX).is_null());
        assert!(jaw_volume(h, 500, 500, 700).is_null());
        assert!(!jaw_volume(h, 2, 2, 2).is_null());
        assert_eq!(jaw_rebuild(h, f64::NAN, 260), 1);
        assert_eq!(jaw_rebuild(h, 0., 0), 1);
        assert!(jaw_slice(h, 3, 0, 8, 8, 0., 10.).is_null());
        assert!(jaw_slice(h, 0, 2, 8, 8, 0., 10.).is_null());
        assert!(jaw_slice(h, 0, 0, 8, 8, 0., 0.).is_null());
        assert_eq!(jaw_rebuild(h, 1., 260), 0);
        assert!(jaw_render(h, 10000, 10000, 0., 0., 1., 0).is_null());
        assert!(jaw_render(h, 2, 2, 0., 0., 0., 0).is_null());
        *jaw_geometry(h).add(3) = 0.;
        assert_eq!(jaw_rebuild(h, 1., 260), 1);
    }
}

#[test]
fn slices_keep_acquisition_coordinates_and_opacity() {
    let viewer = fixture();
    for (plane, index, w, h, expected) in [
        (0, 2, 3, 4, (24..36).collect::<Vec<u8>>()),
        (1, 1, 3, 5, vec![51,52,53,39,40,41,27,28,29,15,16,17,3,4,5]),
        (2, 1, 4, 5, vec![49,52,55,58,37,40,43,46,25,28,31,34,13,16,19,22,1,4,7,10]),
    ] {
        let pixels = unsafe { jaw_slice(viewer.0, plane, index, w, h, 128., 255.) };
        assert!(!pixels.is_null());
        let rgba = unsafe { slice::from_raw_parts(pixels, (w*h*4) as usize) };
        for (pixel, gray) in rgba.chunks_exact(4).zip(expected) {
            assert_eq!(pixel, [gray, gray, gray, 255]);
        }
    }
}

#[test]
fn rendering_is_deterministic_and_handles_are_independent() {
    let first = fixture();
    let second = fixture();
    let frame = |h, yaw| unsafe {
        let rgba = jaw_render(h, 128, 96, yaw, -0.21, 1., 0);
        assert!(!rgba.is_null());
        slice::from_raw_parts(rgba, 128*96*4).to_vec()
    };
    unsafe {
        assert_eq!(jaw_rebuild(first.0, 16., 260), 0);
        assert!(jaw_triangles(first.0) > 0);
        let original = frame(first.0, -0.4);
        assert_eq!(jaw_rebuild(second.0, 100., 260), 0);
        assert_eq!(jaw_triangles(second.0), 0);
        assert_ne!(original, frame(second.0, -0.4));
        assert_ne!(original, frame(first.0, 0.8));
        assert_eq!(original, frame(first.0, -0.4));
        assert!(!jaw_volume(first.0, 5, 5, 5).is_null());
        assert!(jaw_render(first.0, 128, 96, 0., 0., 1., 0).is_null());
    }
}
