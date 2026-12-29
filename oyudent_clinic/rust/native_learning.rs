//! Single-call CPU bridge to the same nearest-neighbor regressor as the browser.
use crate::learning;

const LIMIT: usize = 128;
const WIDTH: usize = 8;
const STRIDE: usize = 9; // learning.rs packs six features and three outputs.

/// Each training row contains six features, a reviewed threshold and its baseline.
/// The last row supplies the query features. It receives the prediction and the
/// number of checked cases (negative when validation favors the baseline).
/// Returns the support count, or -1 on malformed input.
///
/// # Safety
/// The caller must own an aligned, writable buffer of `length` doubles, disjoint
/// from the regressor's private scratch space, for the duration of this call.
#[no_mangle]
pub unsafe extern "C" fn oyudent_predict_threshold(data: *mut f64, length: i32) -> i32 {
    if data.is_null() || !data.is_aligned() || length < WIDTH as i32 ||
        length as usize > (LIMIT + 1) * WIDTH || length as usize % WIDTH != 0 {
        return -1;
    }
    let values = unsafe { std::slice::from_raw_parts_mut(data, length as usize) };
    let (rows, query) = values.split_at_mut(values.len() - WIDTH);
    query[6..].fill(0.0);
    if values_invalid(rows) || values_invalid(query) {
        return -1;
    }

    // The engine uses thread-local memory internally. Populate, infer and clear
    // it in one native call so Dart can safely change OS threads between calls.
    let predict = |features: &[f64], skip: Option<usize>| {
        let mut count = 0;
        unsafe {
            let scratch = learning::learning_ptr();
            let target = scratch.add(LIMIT * STRIDE);
            for (i, row) in rows.chunks_exact(WIDTH).enumerate() {
                if skip != Some(i) {
                    scratch.add(count * STRIDE).copy_from_nonoverlapping(row.as_ptr(), 7);
                    count += 1;
                }
            }
            target.copy_from_nonoverlapping(features.as_ptr(), 6);
            let support = learning::predict(count);
            (support, *learning::learning_ptr().add(LIMIT * STRIDE + 6))
        }
    };
    unsafe { learning::learning_ptr().write_bytes(0, (LIMIT + 1) * STRIDE) };
    let (support, prediction) = predict(query, None);
    let (mut error, mut baseline, mut checked) = (0.0, 0.0, 0);
    if rows.len() >= 4 * WIDTH {
        for (i, row) in rows.chunks_exact(WIDTH).enumerate() {
            let (neighbors, estimate) = predict(row, Some(i));
            if neighbors > 0 {
                checked += 1;
                error += (row[6] - estimate).abs();
                baseline += (row[6] - row[7]).abs();
            }
        }
    }
    unsafe { learning::learning_ptr().write_bytes(0, (LIMIT + 1) * STRIDE) };
    query[6] = prediction;
    let held = checked >= 4 && error + 1e-8 >= baseline;
    query[7] = if held { -checked } else { checked } as f64;
    support
}

fn values_invalid(values: &[f64]) -> bool {
    values.chunks_exact(WIDTH).any(|row| {
        row[..6].iter().any(|x| !x.is_finite() || x.abs() > 200.0) ||
        row[6..].iter().any(|y| !y.is_finite() || y.abs() > 10.0)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supports_neighbors_and_holds_failed_validation() {
        let mut rows = [[0.0; WIDTH]; 5];
        for row in &mut rows[..4] {
            row[6] = 0.75;
            row[7] = 0.57;
        }
        let ptr = rows.as_mut_ptr().cast();
        assert_eq!(unsafe { oyudent_predict_threshold(ptr, 40) }, 4);
        assert_eq!(rows[4][6..], [0.75, 4.0]);
        for row in &mut rows[..4] { row[7] = row[6]; }
        assert_eq!(unsafe { oyudent_predict_threshold(ptr, 40) }, 4);
        assert_eq!(rows[4][7], -4.0);
        rows[4][0] = 3.0;
        assert_eq!(unsafe { oyudent_predict_threshold(ptr, 40) }, 0);
        assert_eq!(rows[4][6], 0.0);
    }

    #[test]
    fn rejects_bad_buffers_and_values() {
        let mut row = [0.0; WIDTH];
        let ptr = row.as_mut_ptr();
        for length in [-1, 0, 7, 9, 1040] {
            assert_eq!(unsafe { oyudent_predict_threshold(ptr, length) }, -1);
        }
        assert_eq!(unsafe { oyudent_predict_threshold(std::ptr::null_mut(), 8) }, -1);
        row[2] = f64::NAN;
        assert_eq!(unsafe { oyudent_predict_threshold(row.as_mut_ptr(), 8) }, -1);
    }
}
