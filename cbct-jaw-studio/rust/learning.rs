//! Incremental k-nearest-neighbor regression on approved, pre-scaled examples.
//! Each contiguous row is six features followed by three normalized targets.
//! Rows 0..count are training examples. Row 128 holds the query and prediction.

use std::cell::RefCell;

const LIMIT: usize = 128;
const FEATURES: usize = 6;
const TARGETS: usize = 3;
const NEIGHBORS: usize = 7;
const RADIUS_SQUARED: f64 = 2.5 * 2.5;
type Row = [f64; FEATURES + TARGETS];

thread_local! {
    static ROWS: RefCell<[Row; LIMIT + 1]> = const {
        RefCell::new([[0.; FEATURES + TARGETS]; LIMIT + 1])
    };
}

#[no_mangle]
pub extern "C" fn learning_ptr() -> *mut f64 {
    ROWS.with(|rows| rows.borrow_mut().as_mut_ptr().cast())
}

/// Returns -1 for invalid input, 0 for no nearby cases, otherwise the support
/// count. A failed prediction always clears the previous output.
#[no_mangle]
pub extern "C" fn predict(count: usize) -> i32 {
    ROWS.with(|cell| {
        let mut rows = cell.borrow_mut();
        let (examples, query_row) = rows.split_at_mut(LIMIT);
        let (query, output) = query_row[0].split_at_mut(FEATURES);
        output.fill(0.);
        if count > LIMIT || !query.iter().all(|x| x.is_finite()) {
            return -1;
        }

        let mut nearest = [(f64::INFINITY, 0usize); NEIGHBORS];
        let mut support = 0;
        for (index, row) in examples[..count].iter().enumerate() {
            if !row.iter().all(|x| x.is_finite()) {
                return -1;
            }
            let mut squared = 0.;
            for i in 0..FEATURES {
                let delta = query[i] - row[i];
                squared += delta * delta;
            }
            if squared > RADIUS_SQUARED || squared >= nearest[NEIGHBORS - 1].0 {
                continue;
            }
            // Insertion preserves input order for equal distances at the cutoff.
            let mut slot = support.min(NEIGHBORS - 1);
            while slot > 0 && nearest[slot - 1].0 > squared {
                nearest[slot] = nearest[slot - 1];
                slot -= 1;
            }
            nearest[slot] = (squared, index);
            support = (support + 1).min(NEIGHBORS);
        }
        if support == 0 {
            return 0;
        }
        let mut weight_sum = 0.;
        for &(squared, index) in &nearest[..support] {
            let weight = 1. / (0.25 + squared);
            weight_sum += weight;
            for j in 0..TARGETS {
                output[j] += weight * examples[index][FEATURES + j];
            }
        }
        if !output.iter().all(|x| x.is_finite()) {
            output.fill(0.);
            return -1;
        }
        for value in output {
            *value /= weight_sum;
        }
        support as i32
    })
}
