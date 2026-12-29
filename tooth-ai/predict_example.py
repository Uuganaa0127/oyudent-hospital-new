"""Precompute research labels for the single public DenCT sample-io volume.

Run with the existing offline environment and pinned Dataset119 checkpoint.
Provide the sample-io directory from https://github.com/ZoliQua/Dental-CBCT-Viewer.
Only the exact published volume and metadata below are accepted. No IOS files
are used. Predictions are unverified teaching examples, not reference masks.
"""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import sys


VOLUME_SHA = "31bffb459ce8ef460f7f502245eb47d95ba214e95da2210fec88ce03b1f75988"
META_SHA = "493e131ca570d29422dec4afcade42351e93d5766815fcebcc997e95277a9b7c"


def verified(path, size, digest):
    if path.stat().st_size != size:
        raise ValueError(f"Unexpected length for {path.name}")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Expected the pinned DenCT sample-io file {path.name}")
    return data


def predict_example(folder, cpu=False):
    metadata = json.loads(verified(folder / "meta.json", 347, META_SHA))
    compressed = verified(folder / "volume.raw.bin", 16_848_555, VOLUME_SHA)

    # Embedded Python does not add the script directory to its search path.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import numpy as np
    import engine

    dims = metadata["dimensions"]
    step = [round(v, 8) for v in metadata["spacing"]]
    # Identity LPS axes and the complete field of view. Arrays are Z,Y,X
    # in the engine. ToothAI.labels expects XYZ dimensions with X fastest.
    volume = np.frombuffer(gzip.decompress(compressed), dtype="<i2")
    volume = volume.reshape(dims[::-1]).astype(np.float32)

    def progress(tile, count, device):
        if tile == 1 or tile % 5 == 0 or tile == count:
            print(f"{device} tile {tile}/{count}", flush=True)

    labels = engine.predict(volume, step[::-1], progress, cpu=cpu, anatomy=True)
    if (labels.shape != (325, 274, 274) or labels.dtype != np.uint8
            or not 1 <= labels.max() <= 42):
        raise ValueError("Unexpected Dataset119 label grid")

    payload = gzip.compress(labels.tobytes(), compresslevel=9, mtime=0)
    result = {
        "spec": {"start": [0, 0, 0], "dims": dims, "step": step},
        "shape": labels.shape[::-1],
        "classes": 42,
        "volumeSha256": VOLUME_SHA,
        "metaSha256": META_SHA,
        "modelSha256": engine.ANATOMY_SHA,
        "labelsSha256": hashlib.sha256(payload).hexdigest(),
    }
    (folder / "labels.raw.gz").write_bytes(payload)
    (folder / "labels.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(len(payload), "compressed bytes, predicted classes", np.unique(labels).tolist())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="DenCT sample-io directory for input and output")
    parser.add_argument("--cpu", action="store_true", help="Run on CPU even if CUDA is available")
    args = parser.parse_args()
    predict_example(args.folder, args.cpu)
