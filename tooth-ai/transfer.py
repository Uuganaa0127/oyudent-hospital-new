r"""Build a versioned Windows x64 research viewer for another workstation.

Run from the repository root on the prepared PC:
    .\tooth-ai\runtime\python.exe -B tooth-ai\transfer.py --version 0.2.0

Use a new version for every changed release. The ZIP is reproducible for
identical files, version and Python/zlib build. The runtime is installed
separately by Setup Offline AI.cmd on the receiving computer.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile


ROOT = Path(__file__).resolve().parents[1]
VIEWER = "cbct-jaw-studio/"
MODELS = {
    "tooth-ai/toothseg-semantic.npz": "72aba7efd63ed0e09bfac2df8b20c5bf75e786f83b8808684673ed41f004a248",
    "tooth-ai/toothseg-instance.npz": "be7e35effaee8fd0d0e2d5152b2507ffe9eee4e57c454f1705b99102998da92b",
    "tooth-ai/checkpoint_final.safetensors": "46a91fe66bfc955e17d1bf3d595c6a17b8c8bc4f667dad2e50fdd82938d19bd0",
    "tooth-ai/fdi_pair_distrs.json": "82ab04892277d36013be5ba9763ac334ea073fca7ebe8679086f1e33ed64ff29",
}
# Reject an accidentally replaced teaching model even at its usual path.
FIXTURES = {
    "examples/upper.stl": "276ff56656377577c07892764426121fe1e555635c9f29f8f4afdd22049f5987",
    "examples/lower.stl": "a193bb254d4a92e4fb6827d030e684efaad1ed9e40d9ccfe8b66bebd16978d8d",
    "examples/lower-before.stl": "e3c0c39e49db57c33e448248b7c6669fde11363b03d3f5686268459de0694e62",
    "vendor/mediapipe/face_landmarker.task": "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
}
PINS = {**MODELS, **{VIEWER + name: digest for name, digest in FIXTURES.items()}}
ASSETS = set("""
    index.html style.css app.js anatomy.js anatomy-ai.js core.js corrections.js
    case-layers.js layer-geometry.js head-atlas.js layer-studio.js layer-studio.css head-data.js head-teeth.js HEAD-ATLAS.md
    paired-arch.js paired-case.js scan-contours.js
    jaw-replay.js mask-review.js tmj-regions.js clinical-view.css
    dental.js import.js mpr.js oral.js registration.js panorama.js session.js
    jaw-tracking.js jaw-motion.js jaw-tracking-worker.js surface.js engine-wasm.js
    rust-engine.js learning-store.js case-learning.js learning-panel.js gpu.js
    teaching.js patient.js tooth.js tooth-ai.js roots.js fusion.js root-review.js
    guard.js bite.js bite-panel.js bite-worker.js studio.js studio-navigation.js
    splint.js margin.js margin-model.js
    restoration-export.js veneer-generator.js span-generator.js restoration-trainer.js restoration-shapes.js restoration-design.js restoration-edits.js restoration-studio.js
    vendor/mediapipe/vision_bundle.js vendor/mediapipe/vision_wasm_internal.js
    vendor/mediapipe/vision_wasm_internal.wasm vendor/mediapipe/LICENSE
    vendor/mediapipe/NOTICE vendor/mediapipe/SOURCES.md
    vendor/dicom-parser/dist/dicomParser.min.js vendor/dicom-parser/LICENSE
    vendor/fflate/umd/index.js vendor/fflate/LICENSE
""".split()) | FIXTURES.keys()
# Never recurse through a Flutter build. It can include source maps, service
# workers, sample projects or unrelated files left over from a previous build.
FLUTTER = "flutter-ui/"
FLUTTER_VERSION = {"package_name": "oyudent_jaw_shell", "version": "0.3.0", "build_number": "1"}
FLUTTER_REQUIRED = set("""
    index.html flutter_bootstrap.js main.dart.js version.json
    canvaskit/canvaskit.js canvaskit/canvaskit.wasm
    assets/FontManifest.json assets/AssetManifest.bin.json
    assets/assets/fonts/Inter-400.ttf assets/assets/fonts/Inter-500.ttf
    assets/assets/fonts/Inter-600.ttf assets/assets/fonts/Inter-700.ttf
    assets/assets/fonts/Inter-OFL.txt assets/fonts/MaterialIcons-Regular.otf
""".split())
FLUTTER_CHROMIUM = {"canvaskit/chromium/canvaskit.js", "canvaskit/chromium/canvaskit.wasm"}
FLUTTER_OPTIONAL = FLUTTER_CHROMIUM | set("""
    assets/AssetManifest.bin assets/AssetManifest.json assets/NOTICES
    assets/fonts/fallback/Roboto-Regular.ttf
    assets/shaders/ink_sparkle.frag assets/shaders/stretch_effect.frag
""".split())
BASE = {
    "Setup Offline AI.cmd", "Start Offline AI.cmd", "tooth-ai/setup.ps1",
    "tooth-ai/NOTICE.md", "tooth-ai/LICENSE", "tooth-ai/engine.py",
    "tooth-ai/server.py", "tooth-ai/transfer.py", "tooth-ai/correction.py", VIEWER + "pubspec.yaml",
}
GUIDE = r"""Oyudent Jaw Studio {version} | Windows x64 | Research and teaching only

Use only synthetic studies. Do not use these predictions or drafts for patient
care or fabrication. See tooth-ai/NOTICE.md for model sources and limitations.

1. Verify the ZIP SHA-256 against the sender's trusted release record. Extract
   into a new writable local folder outside cloud sync. Keep all files together.
   If Windows flags the download as untrusted, have your administrator check
   the verified package before setup. Do not disable system script protections.
2. Run Setup Offline AI.cmd once with internet access. It checks release files
   and installs portable Python and dependencies here. Allow several GB of space.
   To check extracted files only, from the extracted folder run:
   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tooth-ai\setup.ps1 -VerifyOnly
3. Run Start Offline AI.cmd. Keep the window open and use the address shown on
   this PC. CUDA is used if supported. CPU processing can take much longer.
4. Use the left menu to move between Imaging, Design and Review. Collapse
   the menu for a wider scan view. On phones use the menu in the top bar.
   Load the synthetic demo. Open Anatomy and choose Run AI. Confirm the
   model runs and review the layers. This is only an installation check.
5. Open Auto splint with the demo. Anatomical full wrap follows the visible
   crown surface with a variable rim. Inspect Coverage and Wall thickness.
   Rotate the draft and check the terminal teeth on both sides. The coverage
   estimate is limited to visible samples. Missing teeth, soft tissue,
   retention and unsampled movements are outside these checks. Switch arches
   and repeat. Any exported STL is a research draft only.
6. Open AI crown and choose Demo preparation. Drag the green finish line,
   undo an edit, and rotate the preview. For an independent synthetic STL,
   use millimetres, orient the preparation toward +Z or use Flip Z, then
   click its centre. The detector learned synthetic shoulder profiles only.
   The geometric outer surface is open and cannot be used for fabrication.

Each PC runs its own copy. Model training, patient files, saved preferences
and other browser data are not part of this release. No retraining is needed.
Keep RELEASE.json with the version, file hashes and model identifiers.

To update, install the next version in a separate folder and repeat these checks.
To roll back, stop the new server with Ctrl+C and launch Start Offline AI.cmd
from the previously tested folder. Do not mix files from different releases.
"""


def source(root, name):
    path = root / name
    if not path.is_file() or path.resolve(strict=True) != path:
        raise ValueError(f"Missing or redirected release file: {name}")
    return path


def flutter_assets(root):
    """Return only a complete, supported, locally served menu build."""
    directory = root / VIEWER / FLUTTER
    if not (directory / "index.html").exists():
        return set()
    files = FLUTTER_REQUIRED | {name for name in FLUTTER_OPTIONAL if (directory / name).exists()}
    if files & FLUTTER_CHROMIUM and not FLUTTER_CHROMIUM <= files:
        raise ValueError("Incomplete Flutter Chromium CanvasKit")
    for name in sorted(files):
        if not source(directory, name).stat().st_size:
            raise ValueError(f"Empty Flutter asset: {name}")
    version = json.loads((directory / "version.json").read_text(encoding="utf-8"))
    if not isinstance(version, dict) or any(str(version.get(k)) != v for k, v in FLUTTER_VERSION.items()):
        raise ValueError("Unsupported Flutter menu version")
    page = (directory / "index.html").read_text(encoding="utf-8")
    if not re.search(r"""<base\s+href=["']/flutter-ui/["']""", page, re.I) or "flutter_bootstrap.js" not in page:
        raise ValueError("Flutter menu requires a local /flutter-ui/ base and bootstrap")
    return {FLUTTER + name for name in files}


def viewer_assets(root):
    # Follow the exact asset list served by server.py, with a closed allowlist.
    spec = source(root, VIEWER + "pubspec.yaml").read_text(encoding="utf-8")
    assets = {line.strip()[2:] for line in spec.splitlines() if line.startswith("    - ")}
    unexpected = assets - ASSETS
    if unexpected:
        raise ValueError(f"Unapproved viewer assets: {sorted(unexpected)}")
    missing = ASSETS - assets
    if missing:
        raise ValueError(f"Missing viewer assets: {sorted(missing)}")
    return assets | flutter_assets(root)


def inventory(root):
    return sorted(BASE | MODELS.keys() | {VIEWER + path for path in viewer_assets(root)})


def build(root, output, version):
    if not re.fullmatch(r"[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}", version):
        raise ValueError("Use a numeric version such as 0.2.0.")
    root = root.resolve(strict=True)
    names = inventory(root)
    label = "Oyudent-Jaw-Studio-" + version
    output.mkdir(parents=True, exist_ok=True)
    path = output / (label + ".zip")
    manifest = {"version": version, "platform": "Windows x64", "research_only": True,
                "models": MODELS, "sha256": {}}
    if VIEWER + FLUTTER + "index.html" in names:
        manifest["flutter"] = FLUTTER_VERSION
    # Exclusive creation prevents a failed or repeated build overwriting a release.
    stream = path.open("xb")
    try:
        with stream, zipfile.ZipFile(stream, "w") as archive:
            for name in names + ["READ-ME-FIRST.txt", "RELEASE.json"]:
                if name == "READ-ME-FIRST.txt":
                    data = GUIDE.format(version=version).encode("utf-8")
                elif name == "RELEASE.json":
                    data = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()
                else:
                    data = source(root, name).read_bytes()
                digest = hashlib.sha256(data).hexdigest()
                if name in PINS and digest != PINS[name]:
                    raise ValueError(f"Unapproved model or fixture: {name}")
                if name != "RELEASE.json":
                    manifest["sha256"][name] = digest
                info = zipfile.ZipInfo(label + "/" + name)
                info.create_system = 0
                info.external_attr = 32
                method = zipfile.ZIP_STORED if name.endswith(".npz") else zipfile.ZIP_DEFLATED
                archive.writestr(info, data, compress_type=method, compresslevel=3)
                del data
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return path


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--version", required=True, help="New release number, for example 0.2.0")
    cli.add_argument("--output-dir", type=Path, default=ROOT, help="Defaults to the project root")
    args = cli.parse_args()
    try:
        release = build(ROOT, args.output_dir, args.version)
        with release.open("rb") as file:
            print(release)
            print("SHA-256", hashlib.file_digest(file, "sha256").hexdigest())
    except (ValueError, OSError) as error:
        cli.error(str(error))
