"""Exercise the workstation transfer builder using the prepared offline bundle."""
import hashlib
from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import transfer


class TransferTests(unittest.TestCase):
    def test_local_menu_and_standalone_server(self):
        # Exercise the real loopback handler in both modes, independent of the
        # machine's Flutter SDK and the presence of an ignored build directory.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            app = root / transfer.VIEWER
            app.mkdir()
            (app / "pubspec.yaml").write_text("".join("    - " + p + "\n" for p in sorted(transfer.ASSETS)))
            (app / "index.html").write_bytes(b"""<head><meta content="connect-src 'none'"></head>""")
            menu = app / transfer.FLUTTER
            standalone = transfer.viewer_assets(root)
            self.assertEqual(standalone, transfer.ASSETS)
            self.assertFalse(any(transfer.FLUTTER in path for path in transfer.inventory(root)))
            for name in transfer.FLUTTER_REQUIRED | transfer.FLUTTER_CHROMIUM:
                path = menu / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"local")
            (menu / "index.html").write_bytes(
                b'<base href="/flutter-ui/"><script src="flutter_bootstrap.js"></script>')
            (menu / "version.json").write_text(json.dumps(transfer.FLUTTER_VERSION))
            (menu / "assets/private.dcm").write_bytes(b"excluded")
            (menu / "main.dart.js.map").write_bytes(b"excluded")
            assets = transfer.viewer_assets(root)
            self.assertIn("flutter-ui/canvaskit/chromium/canvaskit.wasm", assets)
            self.assertNotIn("flutter-ui/assets/private.dcm", assets)
            self.assertNotIn("flutter-ui/main.dart.js.map", assets)
            self.assertIn("cbct-jaw-studio/flutter-ui/index.html", transfer.inventory(root))
            with patch.object(transfer, "viewer_assets", return_value=standalone):
                import server
            with patch.object(server, "APP", app), server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as srv:
                srv.address = "127.0.0.1:" + str(srv.server_port)
                thread = threading.Thread(target=srv.serve_forever, daemon=True)
                thread.start()

                def request(path, status=200, headers=None, method="GET"):
                    conn = HTTPConnection(srv.address, timeout=5)
                    try:
                        conn.request(method, path, headers=headers or {})
                        response = conn.getresponse()
                        self.assertEqual(response.status, status, path)
                        policy = response.getheader("Content-Security-Policy")
                        self.assertNotIn("'unsafe-eval'", policy)
                        self.assertIn("connect-src 'self'", policy)
                        return response.read(), policy, response.getheader("Content-Type")
                    finally:
                        conn.close()

                try:
                    token = server.TOKEN.encode()
                    with patch.object(server, "ASSETS", standalone):
                        viewer, policy, _ = request("/")
                        self.assertIn(token, viewer)
                        self.assertIn("frame-ancestors 'none'", policy)
                        request("/flutter-ui/index.html", 404)
                    with patch.object(server, "ASSETS", assets):
                        page, policy, _ = request("/")
                        self.assertEqual(page, (menu / "index.html").read_bytes())
                        self.assertNotIn(token, page)
                        self.assertIn("frame-ancestors 'none'", policy)
                        self.assertIn("frame-src 'self'", policy)
                        viewer, policy, _ = request("/index.html")
                        self.assertIn(token, viewer)
                        self.assertIn(b"connect-src 'self'", viewer)
                        self.assertIn("frame-ancestors 'self'", policy)
                        self.assertIn("frame-src 'none'", policy)
                        self.assertEqual(request("/flutter-ui/canvaskit/canvaskit.wasm?v=1")[2], "application/wasm")
                        self.assertEqual(request("/flutter-ui/assets/assets/fonts/Inter-400.ttf")[2], "font/ttf")
                        for path in ("assets/private.dcm", "../index.html", "main.dart.js.map", "missing.js"):
                            request("/flutter-ui/" + path, 404)
                        request("/", 403, {"Host": "foreign.invalid"})
                        request("/progress", 404)
                        request("/progress", 200, {"X-Viewer": server.TOKEN})
                        origin = {"Origin": "http://" + srv.address}
                        request("/cancel", 403, origin, "POST")
                        request("/cancel", 403, {"X-Viewer": server.TOKEN}, "POST")
                        request("/cancel", 200, dict(origin, **{"X-Viewer": server.TOKEN}), "POST")
                finally:
                    srv.shutdown()
                    thread.join()
            (menu / "version.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "Unsupported Flutter"):
                transfer.inventory(root)
            (menu / "main.dart.js").unlink()
            with self.assertRaisesRegex(ValueError, "Missing or redirected"):
                transfer.inventory(root)
            (menu / "index.html").unlink()
            self.assertEqual(transfer.viewer_assets(root), standalone)

    def test_exclusions(self):
        names = transfer.inventory(transfer.ROOT)
        self.assertIn("tooth-ai/checkpoint_final.safetensors", names)
        self.assertIn("cbct-jaw-studio/anatomy-ai.js", names)
        self.assertFalse(any("runtime/" in p or p.endswith((".dcm", ".db", ".test.js")) for p in names))
        self.assertEqual({p for p in names if p.endswith(".stl")},
                         {p for p in transfer.PINS if p.endswith(".stl")})
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            spec = root / transfer.VIEWER / "pubspec.yaml"
            spec.parent.mkdir()
            good = (transfer.ROOT / transfer.VIEWER / "pubspec.yaml").read_text()
            for bad in ("../private.dcm", "examples/unreviewed.stl", "unexpected.js", "C:/test.dcm"):
                spec.write_text(good + "\n    - " + bad + "\n")
                with self.assertRaisesRegex(ValueError, "Unapproved viewer assets"):
                    transfer.inventory(root)

    def test_bad_inputs_leave_no_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            with self.assertRaises(ValueError):
                transfer.build(transfer.ROOT, output, "../other")
            for name in ("cbct-jaw-studio/examples/upper.stl", "tooth-ai/checkpoint_final.safetensors"):
                with patch.dict(transfer.PINS, {name: "bad"}):
                    with self.assertRaisesRegex(ValueError, "Unapproved model or fixture"):
                        transfer.build(transfer.ROOT, output, "0.0.1")
            self.assertFalse(list(output.iterdir()))

    def test_complete_bundle(self):
        # Some managed TEMP locations are treated as remote by Windows PowerShell.
        with tempfile.TemporaryDirectory(dir=transfer.ROOT) as tmp:
            output = Path(tmp)
            path = transfer.build(transfer.ROOT, output, "0.0.1")
            with self.assertRaises(FileExistsError):
                transfer.build(transfer.ROOT, output, "0.0.1")
            prefix = path.stem + "/"
            with ZipFile(path) as archive:
                manifest = json.loads(archive.read(prefix + "RELEASE.json"))
                self.assertEqual(manifest["models"], transfer.MODELS)
                self.assertEqual(manifest["version"], "0.0.1")
                flutter = transfer.flutter_assets(transfer.ROOT)
                self.assertEqual(manifest.get("flutter"), transfer.FLUTTER_VERSION if flutter else None)
                self.assertEqual({name for name in manifest["sha256"] if name.startswith(transfer.VIEWER + transfer.FLUTTER)},
                                 {transfer.VIEWER + name for name in flutter})
                self.assertEqual(set(archive.namelist()), {prefix + "RELEASE.json"} |
                                 {prefix + p for p in manifest["sha256"]})
                for name, digest in manifest["sha256"].items():
                    with archive.open(prefix + name) as data:
                        self.assertEqual(hashlib.file_digest(data, "sha256").hexdigest(), digest)
                for name, digest in transfer.PINS.items():
                    self.assertEqual(manifest["sha256"][name], digest)
                if sys.platform == "win32":
                    # Use Windows PowerShell, as the receiving PC's setup launcher does.
                    folder = output / "extract with spaces"
                    archive.extractall(folder)
                    unpacked = folder / path.stem
                    command = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "RemoteSigned", "-File",
                               str(unpacked / "tooth-ai/setup.ps1"), "-VerifyOnly"]
                    check = subprocess.run(command, capture_output=True, text=True)
                    self.assertEqual(check.returncode, 0, check.stdout + check.stderr)
                    self.assertIn("Release files verified", check.stdout)
                    self.assertFalse((unpacked / "tooth-ai/runtime").exists())
                    (unpacked / "cbct-jaw-studio/index.html").write_bytes(b"broken")
                    check = subprocess.run(command, capture_output=True, text=True)
                    self.assertNotEqual(check.returncode, 0)
                    self.assertIn("Checksum failed", check.stderr)
                    manifest["sha256"].pop("cbct-jaw-studio/index.html")
                    (unpacked / "RELEASE.json").write_text(json.dumps(manifest))
                    check = subprocess.run(command, capture_output=True, text=True)
                    self.assertNotEqual(check.returncode, 0)
                    self.assertIn("Missing release checksum", check.stderr)
                    (unpacked / "RELEASE.json").unlink()
                    check = subprocess.run(command, capture_output=True, text=True)
                    self.assertNotEqual(check.returncode, 0)
                    self.assertIn("Extract the complete transfer ZIP", check.stderr)
            other = transfer.build(transfer.ROOT, output / "repeat", "0.0.1")
            with path.open("rb") as first, other.open("rb") as second:
                self.assertEqual(hashlib.file_digest(first, "sha256").digest(),
                                 hashlib.file_digest(second, "sha256").digest())


if __name__ == "__main__":
    unittest.main()
