"""Build the offline Flutter menu from the same Dart widgets as the clinic."""
import argparse
from pathlib import Path
import os
import shutil
import subprocess

CLINIC = Path(__file__).resolve().parents[1]
STAGE = CLINIC / "build" / "jaw_shell"
DEST = CLINIC.parent / "cbct-jaw-studio" / "flutter-ui"
SPEC = """name: oyudent_jaw_shell
publish_to: none
version: 0.3.0+1
environment:
  sdk: '>=3.11.0 <4.0.0'
dependencies:
  flutter:
    sdk: flutter
  web: ^1.1.1
dev_dependencies:
  flutter_test:
    sdk: flutter
flutter:
  uses-material-design: true
  assets:
    - assets/fonts/Inter-OFL.txt
  fonts:
    - family: Inter
      fonts:
""" + "".join(f"        - asset: assets/fonts/Inter-{w}.ttf\n          weight: {w}\n" for w in [400,500,600,700])
PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <base href="/flutter-ui/">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>CBCT Jaw Studio</title>
  <style>body{background:#080d19;color:#b8ccdf;font:15px system-ui;margin:0}
  main{display:grid;place-items:center;height:100dvh}a{color:#47ecff}</style>
</head>
<body>
  <main><div>Opening Jaw Studio… <a href="/index.html">Open direct viewer</a></div></main>
  <script src="flutter_bootstrap.js" async></script>
</body>
</html>
"""
BOOT = """{{flutter_js}}
{{flutter_build_config}}
window.addEventListener("flutter-first-frame", () => document.querySelector("main")?.remove(), {once:true});
_flutter.loader.load({config:{canvasKitBaseUrl:"/flutter-ui/canvaskit/"}});
"""


def stage():
    for folder in ["web", "lib", "assets/fonts", "test"]:
        (STAGE / folder).mkdir(parents=True, exist_ok=True)
    (STAGE / "pubspec.yaml").write_text(SPEC, encoding="utf8")
    (STAGE / "web/index.html").write_text(PAGE, encoding="utf8")
    (STAGE / "web/flutter_bootstrap.js").write_text(BOOT, encoding="utf8")
    for name in ["studio_shell.dart", "studio_frame.dart", "case_file.dart", "studio_main.dart"]:
        shutil.copyfile(CLINIC / "lib/scan" / name, STAGE / "lib" / ("main.dart" if name == "studio_main.dart" else name))
    for name in ["Inter-OFL.txt"] + [f"Inter-{w}.ttf" for w in (400,500,600,700)]:
        shutil.copyfile(CLINIC / "assets/fonts" / name, STAGE / "assets/fonts" / name)
    test = CLINIC / "test/scan/studio_shell_test.dart"
    if test.exists():
        text = test.read_text(encoding="utf8").replace("package:oyudent_clinic/scan/", "package:oyudent_jaw_shell/")
        (STAGE / "test/studio_shell_test.dart").write_text(text, encoding="utf8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--stage-only", action="store_true")
    args = parser.parse_args()
    stage()
    if args.stage_only:
        return
    root = os.getenv("FLUTTER_ROOT")
    if root and (Path(root) / "bin/cache/flutter_tools.snapshot").exists():
        cache = Path(root) / "bin/cache"
        dart = cache / "dart-sdk/bin" / ("dart.exe" if os.name == "nt" else "dart")
        flutter = [str(dart), str(cache / "flutter_tools.snapshot"), "--no-version-check"]
    else:
        flutter = [shutil.which("flutter") or "flutter"]
    def run(*opts):
        subprocess.run([*flutter, *opts], cwd=STAGE, check=True)
    run("pub", "get", *(["--offline"] if args.offline else []))
    run("analyze", "--no-pub", "--no-fatal-infos")
    if (STAGE / "test/studio_shell_test.dart").exists():
        run("test", "--no-pub", "--reporter", "expanded")
    run("build", "web", "--no-pub", "--no-web-resources-cdn", "--no-web-content-hash",
        "--no-wasm-dry-run", "--csp", "--no-source-maps")
    # The server and release builder serve only the reviewed asset allowlist.
    shutil.copytree(STAGE / "build/web", DEST, dirs_exist_ok=True)
    print("Built", DEST)


if __name__ == "__main__":
    main()
