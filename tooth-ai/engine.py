"""Shared ToothSeg network and the original semantic-only comparison mode."""
import itertools
import math
import os
from pathlib import Path
import numpy as np
from scipy import ndimage
import torch
from torch.nn import functional as F

WEIGHTS = Path(__file__).with_name("toothseg-semantic.npz")
SPACING = 0.3

def network(x, params):
    """Both checkpoint architectures share this encoder and decoder layout."""
    def convolution(group, x, stride=1, up=False):
        w = params[group + ".weight"]
        b = params[group + ".bias"]
        if up:
            return F.conv_transpose3d(x, w, b, stride=w.shape[2:])
        return F.conv3d(x, w, b, stride=stride, padding=w.shape[2] // 2)

    def block(group, x, stride):
        for j in range(2):
            key = group + ".convs." + str(j)
            x = convolution(key + ".conv", x, stride if j == 0 else 1)
            x = F.instance_norm(x, weight=params[key + ".norm.weight"],
                                bias=params[key + ".norm.bias"], eps=1e-5)
            F.leaky_relu_(x, .01)
        return x

    skips = []
    for i in range(6):
        stride = (1, 2, 2) if i == 5 else 2 if i else 1
        x = block("encoder.stages.%d.0" % i, x, stride)
        if i < 5:
            skips.append(x)
    for i in range(5):
        x = convolution("decoder.transpconvs.%d" % i, x, up=True)
        x = torch.cat((x, skips.pop()), dim=1)
        x = block("decoder.stages.%d" % i, x, 1)
    return convolution("decoder.seg_layers.4", x)


def prepare(array, spacing, instance=False, anatomy=False):
    if (len(spacing) != 3 or not all(math.isfinite(v) and 0 < v <= 5 for v in spacing)
            or array.ndim != 3 or min(array.shape) < 2 or not np.isfinite(array).all()):
        raise ValueError("Invalid voxel geometry or data.")
    pitch = .2 if instance else SPACING
    shape = tuple(round((n - 1) * step / pitch) + 1 for n, step in zip(array.shape, spacing))
    if (math.prod(shape) > (163_000_000 if instance else 48_000_000)
            or max(shape) > (960 if instance else 640) or min(shape) < 10):
        raise ValueError("Invalid crop size. Review the arch, bite and voxel spacing.")
    # Retain both end points so the viewer can use the exact inverse mapping.
    if anatomy:
        normalized = np.clip(array, -991.9981689453125, 3512.9248046875)
        normalized -= 811.6310424804688
        normalized /= 1000.971435546875
    else:
        normalized = np.clip(array, -58.305023384094184 if instance else -113.79613495, 4021.0)
        normalized -= 1907.0513121865397 if instance else 1921.5234230332373
        normalized /= 670.6687916924831 if instance else 686.8805465431079
    data = F.interpolate(torch.from_numpy(normalized)[None, None], size=shape,
                         mode="trilinear", align_corners=True)
    return data[0, 0].numpy()


def tiles(n, patch):
    count = int(math.ceil(max(n - patch, 0) / (patch * .65))) + 1
    return np.linspace(0, n - patch, count).round().astype(int)


def clean(prediction):
    # Keep the largest 26-connected component per class. Do not create
    # missing teeth from a numbering template.
    for label, box in enumerate(ndimage.find_objects(prediction, max_label=32), 1):
        if box is None:
            continue
        block = prediction[box]
        cc, count = ndimage.label(block == label, structure=np.ones((3, 3, 3)))
        if count:
            counts = np.bincount(cc.ravel())
            keep = 1 + counts[1:].argmax()
            if counts[keep] < 350:
                block[cc != 0] = 0
            else:
                block[(cc != 0) & (cc != keep)] = 0
    return prediction


ANATOMY = WEIGHTS.with_name("checkpoint_final.safetensors")
ANATOMY_SHA = "46a91fe66bfc955e17d1bf3d595c6a17b8c8bc4f667dad2e50fdd82938d19bd0"


def anatomy_parameters(device, dtype):
    # Read only numeric tensors from the pinned fold_all release. Never unpickle state.
    import hashlib
    import json
    blob = ANATOMY.read_bytes()
    if hashlib.sha256(blob).hexdigest() != ANATOMY_SHA:
        raise RuntimeError("Unexpected anatomy checkpoint")
    offset = 8 + int.from_bytes(blob[:8], "little")
    tensors = {}
    for key, spec in json.loads(blob[8:offset]).items():
        if key.startswith(("encoder.", "decoder.")):
            start, end = spec["data_offsets"]
            data = np.frombuffer(blob[offset+start:offset+end],
                                 dtype={"F16": "<f2", "F32": "<f4"}[spec["dtype"]])
            tensors[key] = torch.from_numpy(data.copy().reshape(spec["shape"])).to(device, dtype)
    return tensors


def _anatomy_votes(logits, window):
    """Keep the top two *original* posterior probabilities, including background.

    Renormalizing just the pair would overstate the support of ambiguous tiles.
    A runner-up can still contribute to a narrow structure across a tile seam.
    """
    if logits.shape != (43, *window.shape):
        raise ValueError("Invalid anatomy network output.")
    scores, labels = logits.topk(2, dim=0)
    probabilities = (scores.float() - logits.logsumexp(dim=0).float()).exp_()
    if not bool(torch.isfinite(probabilities).all()):
        raise ValueError("Invalid network scores.")
    # Six host bytes per active tile voxel. Retain float32 for the final sum.
    return labels.byte().cpu().numpy(), probabilities.half().cpu().numpy()


def _fuse_anatomy(shape, work, window, infer):
    """Fuse overlapping tiles without allocating a full 43-channel study.

    Sweep along the axis with the most tile positions so the fewest stacks
    remain active. Once a plane cannot receive any more votes, reduce it and
    discard expired tiles. Sorting keeps accumulation independent of input order.
    """
    if len(work) == 1:
        logits = infer(0, work[0])
        if logits.shape != (43, *shape):
            raise ValueError("Invalid anatomy network output.")
        best, label = logits.max(dim=0)
        if not bool(torch.isfinite(best).all()):
            raise ValueError("Invalid network scores.")
        return label.byte().cpu().numpy()

    order = sorted(range(3), key=lambda i: len({s[i] for s in work}), reverse=True)
    axes = (0, *(i + 1 for i in order))

    def position(start):
        return tuple(start[i] for i in order)

    region = np.empty(shape, np.uint8)
    output = region.transpose(order)
    weights = window.transpose(order)
    depth, height, width = weights.shape
    rows = np.arange(height)[:, None]
    cols = np.arange(width)
    # prepare() caps all three dimensions at 640. Only a single plane of
    # dense votes is needed, irrespective of the number of overlapping tiles.
    sums = np.empty((*output.shape[1:], 43), np.float32)
    active = []

    def finish(first, end):
        for z in range(first, end):
            sums.fill(0)
            for z0, y, x, labels, probs in active:
                offset = z - z0
                if offset >= depth:
                    continue
                block = sums[y:y+height, x:x+width]
                # Each rank addresses different pixels, so indexed += never
                # drops repeated contributions to the same anatomical label.
                for rank in range(2):
                    block[rows, cols, labels[rank, offset]] += probs[rank, offset] * weights[offset]
            # Weights have a common denominator at each voxel. No division
            # is needed for argmax. Exact ties prefer the smaller label ID.
            output[z] = sums.argmax(axis=-1)

    first = 0
    for index, start in enumerate(sorted(work, key=position)):
        z, y, x = position(start)
        if z != first:
            finish(first, z)
            active = [a for a in active if a[0] + depth > z]
            first = z
        labels, probabilities = _anatomy_votes(infer(index, start), window)
        active.append((z, y, x, labels.transpose(axes), probabilities.transpose(axes)))
    finish(first, output.shape[0])
    return region


@torch.inference_mode()
def predict(array, spacing, progress=lambda *a: None, cpu=False, anatomy=False):
    torch.set_num_threads(max(1, min(8, (os.cpu_count() or 4) // 2)))
    device = "cuda" if torch.cuda.is_available() and not cpu else "cpu"
    # The viewer indexes X toward patient left and Y toward posterior.
    # Reverse both for the model and undo the rotation before returning labels.
    data = prepare(array, spacing, anatomy=anatomy)[:, ::-1, ::-1]
    if device == "cuda":
        free = torch.cuda.mem_get_info()[0] / (1024 ** 3)
        patch = (192, 224, 224) if free >= 8 else (160, 192, 192) if free >= 4.5 else (112, 128, 128)
    else:
        patch = (128, 160, 160)
    dtype = torch.float16 if device == "cuda" else torch.float32
    if anatomy:
        patch = (80, 160, 160)
        params = anatomy_parameters(device, dtype)
    else:
        with np.load(WEIGHTS, allow_pickle=False) as store:
            params = {name: torch.as_tensor(store[name], device=device, dtype=dtype) for name in store.files}
    pads = []
    for n, size in zip(data.shape, patch):
        diff = max(0, size - n)
        pads.append((diff // 2, diff - diff // 2))
    padded = np.pad(data, pads)
    work = list(itertools.product(*(tiles(n, m) for n, m in zip(padded.shape, patch))))
    window = np.ones(patch, np.float32)
    for i, n in enumerate(patch):
        sh = [1, 1, 1]
        sh[i] = n
        window *= np.exp(-.5 * (np.linspace(-1, 1, n) / .48)**2).reshape(sh)

    def infer(index, start):
        progress(index + 1, len(work), device)
        loc = tuple(slice(s, s + n) for s, n in zip(start, patch))
        tile = torch.as_tensor(np.ascontiguousarray(padded[loc]), device=device)
        return network(tile.to(dtype)[None, None], params)[0]

    if anatomy:
        output = _fuse_anatomy(padded.shape, work, window, infer)
    else:
        # Preserve the original semantic-only comparison mode.
        output = np.zeros(padded.shape, np.uint8)
        weights = np.zeros_like(padded)
        for index, start in enumerate(work):
            loc = tuple(slice(s, s + n) for s, n in zip(start, patch))
            logits = infer(index, start)
            best, label = logits.max(dim=0)
            if not bool(torch.isfinite(best).all()):
                raise ValueError("Invalid network scores.")
            confidence = (best - logits.logsumexp(dim=0)).float().exp().cpu().numpy()
            weight = window * confidence
            mask = weight > weights[loc]
            weights[loc][mask] = weight[mask]
            output[loc][mask] = label.byte().cpu().numpy()[mask]
            del logits, best, label
    result = output[tuple(slice(a, a + n) for (a, _), n in zip(pads, data.shape))].copy()
    if anatomy:
        # Separate structures can share a class (e.g. implants).
        for label, box in enumerate(ndimage.find_objects(result, max_label=42), 1):
            if box is None:
                continue
            block = result[box]
            cc, n = ndimage.label(block == label, structure=np.ones((3, 3, 3)))
            counts = np.bincount(cc.ravel())
            keep = counts >= (350 if label > 10 else 32)
            keep[0] = False
            if label > 10 and n:
                keep &= np.arange(n + 1) == 1 + counts[1:].argmax()
            block[(cc > 0) & ~keep[cc]] = 0
        return np.ascontiguousarray(result[:, ::-1, ::-1])
    return np.ascontiguousarray(clean(result)[:, ::-1, ::-1])
