"""Synthetic checks for Dataset119 overlap fusion. No checkpoint or scans required."""
import itertools
from pathlib import Path
import sys
import unittest

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from engine import _anatomy_votes, _fuse_anatomy, tiles


class AnatomyFusion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        previous = torch.get_num_threads()
        cls.addClassCleanup(torch.set_num_threads, previous)
        torch.set_num_threads(1)

    def test_runner_up_keeps_thin_canal_and_tooth_across_disagreement(self):
        # Both tiles give the same structure substantial support at x=2.
        # Their top labels disagree, and picking the largest single score
        # would instead insert a background gap through both structures.
        window = np.ones((1, 3, 3), np.float32)
        def infer(index, start):
            logits = torch.full((43, *window.shape), -40.)
            logits[0] = 0.
            for y, label in [(0, 3), (2, 18)]:
                logits[0, 0, y] = -40.
                logits[label, 0, y] = 0.
                x = 2 - start[2]
                logits[label, 0, y, x] = -0.22 if index else -0.16
                logits[0 if index else 1, 0, y, x] = 0.
            return logits
        result = _fuse_anatomy((1, 3, 5), [(0, 0, 0), (0, 0, 2)], window, infer)
        np.testing.assert_array_equal(result[0], [[3]*5, [0]*5, [18]*5])

    def test_background_and_window_weights_compete_on_equal_terms(self):
        window = np.array([[[0.1, 1., 0.1]]], np.float32)
        def infer(index, _):
            logits = torch.full((43, *window.shape), -40.)
            logits[0] = 0.
            logits[42] = 3. if index else -1.
            return logits
        result = _fuse_anatomy((1, 1, 4), [(0, 0, 0), (0, 0, 1)], window, infer)
        np.testing.assert_array_equal(result, [[[0, 0, 42, 42]]])
        self.assertEqual(result.dtype, np.uint8)

    def test_votes_keep_original_probabilities_and_only_six_bytes_per_tile_voxel(self):
        window = np.ones((2, 3, 4), np.float32)
        logits = torch.zeros(43, *window.shape)
        logits[4] = .5
        logits[9] = .8
        labels, votes = _anatomy_votes(logits, window)
        self.assertEqual(labels.nbytes + votes.nbytes, 6 * window.size)
        reference = torch.softmax(logits, 0)[[9, 4]].numpy()
        np.testing.assert_allclose(votes, reference, rtol=.001)
        self.assertTrue((labels[0] == 9).all() and (labels[1] == 4).all())

    def test_rolling_planes_match_dense_oracle_for_all_sweep_axes(self):
        rng = np.random.default_rng(4)
        patch = (4, 5, 6)
        window = rng.uniform(.05, 1., size=patch).astype(np.float32)
        for shape in ((14, 7, 8), (6, 18, 9), (5, 9, 22)):
            starts = list(itertools.product(*(tiles(n, m) for n, m in zip(shape, patch))))
            sums = np.zeros((*shape, 43), np.float32)
            data = {}
            for start in starts:
                logits = rng.standard_normal((43, *patch), dtype=np.float32)
                data[start] = torch.from_numpy(logits)
                probs = np.exp(logits - logits.max(axis=0))
                probs /= probs.sum(axis=0)
                ids = np.argsort(probs, axis=0)[-2:]
                sparse = np.zeros_like(probs)
                top = np.take_along_axis(probs, ids, axis=0).astype(np.float16)
                np.put_along_axis(sparse, ids, top, axis=0)
                box = tuple(slice(i, i + n) for i, n in zip(start, patch))
                sums[box] += (sparse * window).transpose(1, 2, 3, 0)
            rng.shuffle(starts)
            seen = []
            def infer(index, start):
                self.assertEqual(index, len(seen))
                seen.append(start)
                return data[start]
            result = _fuse_anatomy(shape, starts, window, infer)
            np.testing.assert_array_equal(result, sums.argmax(axis=-1))
            self.assertCountEqual(seen, starts)
            self.assertTrue(result.flags.c_contiguous)

    def test_bad_scores_and_cancellation_never_return_a_partial_mask(self):
        window = np.ones((2, 2, 2), np.float32)
        logits = torch.zeros((43, *window.shape))
        logits[21] = 1.
        single = _fuse_anatomy(window.shape, [(0, 0, 0)], window, lambda *_: logits)
        self.assertTrue((single == 21).all())
        starts = [(0, 0, 0), (0, 0, 1)]
        with self.assertRaises(ValueError):
            _fuse_anatomy(window.shape, starts[:1], window, lambda *_: logits[:42])
        with self.assertRaises(ValueError):
            _fuse_anatomy((2, 2, 3), starts, window, lambda *_: logits[:42])

        def cancel(index, _):
            if index == 1:
                raise InterruptedError()
            return logits
        with self.assertRaises(InterruptedError):
            _fuse_anatomy((2, 2, 3), starts, window, cancel)
        logits[0, 0, 0, 0] = float('nan')
        with self.assertRaises(ValueError):
            _fuse_anatomy((2, 2, 3), starts, window, lambda *_: logits)
        with self.assertRaises(ValueError):
            _fuse_anatomy(window.shape, [(0, 0, 0)], window, lambda *_: logits)


if __name__ == "__main__":
    unittest.main()
