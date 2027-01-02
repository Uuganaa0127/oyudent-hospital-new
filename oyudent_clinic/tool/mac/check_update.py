"""Exercise the release updater in a disposable, writable Mac applications folder.

Run after package.cjs --verify and check_bundle.py on the same release ZIP.
On non-Mac hosts, validate archive paths, both native headers and the full resource
seal without invoking native binaries.
"""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(SOURCE / 'server'))
import update_mac as updater


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(package):
    with package.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    with tempfile.TemporaryDirectory() as tmp:
        home = Path(tmp).resolve()
        app = updater._extract(package, home, digest)
        release = updater._identity(app)
        updater._verify(app, release)
        print('PASS  Mac archive containment, universal header and sealed resources.')
        if sys.platform != 'darwin':
            print('Native swap, codesign and startup probes need macOS.')
            return
        version = '.'.join(map(str, release[:3]))
        build = release[-1]
        updater._trust(app)
        updater._probe(app)
        print('PASS  Apple codesign, native Cocoa/WebKit launch and desktop API self-test.')

        # Make a genuine signed, older sibling with a matching old web version.
        info = app / 'Contents/Info.plist'
        web = app / 'Contents/Resources/web/version.json'
        old = (0, 0, 0, 1)
        info.write_bytes(plistlib.dumps(dict(plistlib.loads(info.read_bytes()),
                                              CFBundleShortVersionString='0.0.0', CFBundleVersion='1')))
        web.write_text(json.dumps(dict(json.loads(web.read_bytes()), version='0.0.0', build_number='1')))
        subprocess.run([updater.CODE, '--force', '--timestamp=none', '--sign', '-', app],
                       check=True, timeout=60)
        updater._trust(app)
        profile = home / 'Application Support/Oyudent/HospitalPreview/sample.txt'
        profile.parent.mkdir(parents=True)
        profile.write_text('fictional profile')

        # Use the actual bundled prepare() and detached helper. Closing the pipe
        # without the native UPDATE line must cancel without opening a window.
        test = """
import sys
sys.path.insert(0,sys.argv[1])
import update_mac
assert update_mac.is_supported()
update_mac.prepare(sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5])
"""
        subprocess.run([sys.executable, '-I', '-B', '-c', test, app/'Contents/Resources/server',
                        package, version, str(build), digest], check=True, timeout=120)
        until = time.monotonic() + 30
        while list(home.glob(updater.STAGE+'*')) and time.monotonic() < until:
            time.sleep(.2)
        require(not list(home.glob(updater.STAGE+'*')) and updater._identity(app) == old,
                'Quitting without confirmation did not cancel the pending install.')
        print('PASS  Normal quit discarded the staged app and left the original untouched.')

        folder = Path(tempfile.mkdtemp(prefix=updater.STAGE, dir=home))
        requested, pin = updater._stage(app, package, version, build, digest, folder)
        require(release == requested, 'Incorrect candidate')
        candidate = folder / updater.APP
        attempts = []

        def launch_probe(path):
            attempts.append(updater._identity(path))
            if attempts == [release]:
                raise OSError('Simulated LaunchServices failure')
            updater._run(path / 'Contents' / updater.EXE, '--oyudent-update-check')

        # Real atomic directory swaps and real native starts. Only Finder's
        # interactive open is replaced by a non-interactive native launch.
        with patch.object(updater, '_launch', launch_probe):
            try:
                updater._install(app, candidate, release, pin)
            except OSError as exc:
                require(str(exc) == 'Simulated LaunchServices failure', str(exc))
            require(attempts == [release, old] and updater._identity(app) == old, 'Rollback failed')
            updater._install(app, candidate, release, pin)
        require(attempts == [release, old, release] and updater._identity(app) == release,
                'Release was not installed and restarted')
        require(updater._identity(candidate) == old and profile.read_text() == 'fictional profile',
                'The backup or separate workspace was lost')
        print('PASS  Native rollback, relaunch, successful atomic upgrade and retained profile.')


if __name__ == '__main__':
    run(Path(sys.argv[1]).resolve(strict=True))
