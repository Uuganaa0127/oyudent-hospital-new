"""Install the pinned, public DenCT sample-io locally. Never reads a case folder."""

import argparse
import base64
import gzip
import io
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from predict_example import META_SHA, VOLUME_SHA, verified


def display_masks(compressed):
    # The raw outputs remain unchanged. Suppress disconnected canal fragments
    # in the educational overlay and disclose that filter in the layer view.
    import numpy as np
    from scipy import ndimage

    size = 274 * 274 * 325
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
        labels = np.frombuffer(stream.read(size + 1), dtype=np.uint8)
    if labels.size != size or not 0 < labels.max() <= 42:
        raise ValueError("Unexpected prediction grid")
    labels = labels.reshape((325, 274, 274)).copy()
    for key in (3, 4):
        regions, n = ndimage.label(labels == key, structure=np.ones((3, 3, 3)))
        if n > 1:
            largest = 1 + np.bincount(regions.ravel())[1:].argmax()
            labels[(regions > 0) & (regions != largest)] = 0
    return base64.b64encode(gzip.compress(labels.tobytes(), mtime=0)).decode("ascii")


def package(folder):
    # Only these exact, publicly released assets may become a viewer example.
    meta = json.loads(verified(folder / "meta.json", 347, META_SHA))
    entries = json.loads(verified(folder / "scans.json", 1132,
        "7a66963d84997b5e41c8808da68b7e9cb7cb9bed7167c6f527cfed5b673b601e"))["scans"]
    data = {"origin": meta["origin"], "dims": meta["dimensions"],
            "spacing": [round(v, 8) for v in meta["spacing"]]}

    def pack(name, size, sha):
        return base64.b64encode(verified(folder / name, size, sha)).decode("ascii")

    data["volume"] = pack("volume.raw.bin", 16848555, VOLUME_SHA)
    for entry, (key, size, digest) in zip(entries, [
            ("upper", 952251, "9790ae534b0f1afc315323b60971d91c0b6eb975dfb610f92f5671db20370650"),
            ("lower", 908714, "2053592b0e2d781b59788141f9c6b9b0d44346c96c2207fdbdfa44abc48ec2e6")]):
        data[key] = {"transform": entry["transform"], "ply": pack(entry["file"], size, digest)}

    # Predictions can vary between devices. Only accept this study, model
    # and grid. The client also checks each resulting label and buffer length.
    labels = json.loads((folder / "labels.json").read_text("utf-8"))
    if (labels["spec"] != {"start": [0, 0, 0], "dims": data["dims"], "step": data["spacing"]}
            or labels["shape"] != [274, 274, 325] or labels["classes"] != 42
            or labels["volumeSha256"] != VOLUME_SHA or labels["metaSha256"] != META_SHA
            or labels["modelSha256"] != "46a91fe66bfc955e17d1bf3d595c6a17b8c8bc4f667dad2e50fdd82938d19bd0"):
        raise ValueError("Recompute this example's labels with predict_example.py")
    size = (folder / "labels.raw.gz").stat().st_size
    if not 0 < size <= 4000000:
        raise ValueError("Unexpected prediction size")
    data["labels"] = display_masks(verified(folder / "labels.raw.gz", size, labels["labelsSha256"]))
    # A simple local data script works with connect-src 'none' and file://.
    # No JavaScript or identifying fields are copied from the source project.
    return ('// DenCT sample-io, Zoltán Dul. Local teaching example only.\n'
            'globalThis.OyudentExample=' + json.dumps(data, separators=(",", ":")) + ';\n').encode()


def install(folder):
    payload = package(folder)
    root = HERE.parent
    for viewer in [root / "cbct-jaw-studio", root / "oyudent_clinic/web/jaw",
                   root / "oyudent_clinic/build/web/jaw"]:
        if not (viewer / "index.html").is_file():
            continue
        target = viewer / "paired-data.js"
        if target.resolve() != target:
            raise ValueError("Expected a local viewer folder")
        temporary = target.with_suffix(".pending")
        with temporary.open("xb") as stream:
            stream.write(payload)
        temporary.replace(target)
        print("Installed public teaching study in", viewer)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="DenCT sample-io with local predictions")
    install(parser.parse_args().folder)
