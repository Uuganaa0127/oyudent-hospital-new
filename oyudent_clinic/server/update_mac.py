"""Install a verified Hospital release after the native app has closed normally.

The downloader authenticates the release and supplies its digest. An ad hoc
macOS signature checks the bundle's integrity, not its publisher's identity.
Only the app directories are exchanged. Application Support is never moved.
"""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import time
import zipfile

APP = 'Oyudent Hospital.app'
ID = 'com.oyudent.hospital.integrated'
EXE = 'MacOS/OyudentHospital'
SEAL = '_CodeSignature/CodeResources'
STAGE = '.oyudent-update-'
CODE = '/usr/bin/codesign'
_confirmation = None


def _require(ok, message='Invalid Hospital update for this Mac.'):
    if not ok:
        raise ValueError(message)


def _release(version, build):
    _require(re.fullmatch(r'(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}', str(version)))
    _require(re.fullmatch(r'[1-9]\d*', str(build)))
    parts = (*map(int, version.split('.')), int(build))
    _require(max(parts) <= 65534)
    return parts


def _identity(app):
    root = app / 'Contents'
    info = plistlib.loads((root / 'Info.plist').read_bytes())
    version = json.loads((root / 'Resources/web/version.json').read_bytes())
    _require(info.get('CFBundleIdentifier') == ID and info.get('CFBundlePackageType') == 'APPL'
             and info.get('CFBundleExecutable') == 'OyudentHospital'
             and version.get('app_name') == 'oyudent_clinic'
             and version.get('package_name') == 'oyudent_clinic'
             and info.get('CFBundleShortVersionString') == version.get('version')
             and info.get('CFBundleVersion') == version.get('build_number'))
    return _release(version['version'], version['build_number'])


def _installed():
    _require(sys.platform == 'darwin' and os.geteuid() != 0,
             'Run Hospital from a writable Mac application folder.')
    source = Path(__file__).resolve()
    app = source.parents[3]
    _require(app.suffix == '.app' and source == app / 'Contents/Resources/server/update_mac.py'
             and 'AppTranslocation' not in app.parts and os.access(app.parent, os.W_OK | os.X_OK),
             'Move Hospital into a writable Applications folder and reopen it first.')
    return app


def is_supported():
    try:
        _identity(_installed())
        return True
    except (ValueError, OSError, AttributeError, TypeError, plistlib.InvalidFileException):
        return False


def _extract(archive, destination, digest):
    """Extract only our regular files into a newly allocated private directory."""
    with Path(archive).open('rb') as raw:
        _require(hashlib.file_digest(raw, 'sha256').hexdigest() == digest,
                 'The downloaded update changed. Download it again.')
        raw.seek(0)
        with zipfile.ZipFile(raw) as z:
            entries = z.infolist()
            _require(0 < len(entries) <= 4096 and sum(e.file_size for e in entries) <= 512*1024**2)
            names = set()
            for e in entries:
                name = e.filename.removesuffix('/')
                parts = name.split('/')
                _require(e.orig_filename == e.filename and parts[0] == APP and
                         all(re.fullmatch(r'[a-zA-Z0-9_.@+ -]+', p) and p not in ('.', '..')
                             and p == p.strip() for p in parts) and
                         (parts[1:2] == ['Contents'] or (len(parts) == 1 and e.is_dir())))
                _require(name.casefold() not in names and e.file_size <= 128*1024**2)
                names.add(name.casefold())
                executable = name == APP + '/Contents/' + EXE
                mode = 0o40755 if e.is_dir() else (0o100755 if executable else 0o100644)
                _require(e.external_attr >> 16 == mode and not e.flag_bits & 1)
                target = destination.joinpath(*parts)
                if e.is_dir():
                    _require(e.file_size == 0)
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with z.open(e) as src, target.open('xb') as out:
                        shutil.copyfileobj(src, out)
                    target.chmod(stat.S_IMODE(mode))
    return destination / APP


def _verify(candidate, release):
    """Check every resource and both native architectures before running code."""
    base = candidate / 'Contents'
    _require(candidate.is_dir() and not candidate.is_symlink())
    files = set()
    for item in candidate.rglob('*'):
        _require(not item.is_symlink() and item.is_relative_to(base))
        if not item.is_dir():
            _require(item.is_file())
            files.add(item.relative_to(base).as_posix())
    _require(_identity(candidate) == release, 'The package version does not match the release.')
    binary = (base / EXE).read_bytes()
    _require(len(binary) >= 48 and struct.unpack_from('>II', binary) == (0xcafebabe, 2))
    end = 48
    for i, cpu in enumerate((0x1000007, 0x100000c)):
        arch, _, pos, size, alignment = struct.unpack_from('>5I', binary, 8 + i*20)
        _require(arch == cpu and end <= pos and 32 <= size and pos+size <= len(binary)
                 and alignment == 14 and pos % 16384 == 0
                 and struct.unpack_from('<II', binary, pos) == (0xfeedfacf, arch))
        end = pos + size
    _require(end == len(binary))
    seal = (base / SEAL).read_bytes()
    resources = plistlib.loads(seal)['files2']
    _require(files == set(resources) | {EXE, 'Info.plist', SEAL} and
             {'Resources/server/desktop_app.py', 'Resources/server/desktop_update.py',
              'Resources/server/update_mac.py', 'Resources/web/hub/version.js'} <= files)
    for name, detail in resources.items():
        _require(name.startswith('Resources/'))
        with (base / name).open('rb') as f:
            _require(hashlib.file_digest(f, 'sha256').digest() == detail['hash2'],
                     'Hospital resource verification failed.')
    # Pin the verified package during the time the user takes to close the app.
    return tuple(hashlib.sha256(b).hexdigest() for b in (binary, seal, (base / 'Info.plist').read_bytes()))


def _run(*args, env=None):
    return subprocess.run(args, check=True, env=env, stdin=subprocess.DEVNULL, timeout=45,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout


def _trust(app):
    _run(CODE, '--verify', '--all-architectures', '--deep', '--strict', app)
    detail = _run(CODE, '--display', '--verbose=4', app)
    team = re.search(rb'^TeamIdentifier=([A-Z0-9]{10})$', detail, re.MULTILINE)
    if team:
        requirement = 'anchor apple generic and certificate leaf[subject.OU] = "' + team[1].decode() + '"'
        _run(CODE, '--verify', '--all-architectures', '-R=' + requirement, app)
        return team[1]
    _require(b'Signature=adhoc' in detail, 'Unsupported Mac publisher identity.')
    return None


def _probe(app):
    # These checks use private scratch storage, never the live workspace.
    _run(app / 'Contents' / EXE, '--oyudent-update-check')
    with tempfile.TemporaryDirectory() as scratch:
        _run(sys.executable, '-I', '-B', app / 'Contents/Resources/server/desktop_app.py', '--check',
             env={**os.environ, 'LOCALAPPDATA':scratch})


def _stage(app, archive, version, build, digest, folder):
    release = _release(version, build)
    _require(_identity(app) < release, 'This build is already installed or older.')
    candidate = _extract(archive, folder, digest)
    fingerprint = _verify(candidate, release)
    publisher = _trust(app)
    _require(_trust(candidate) == publisher or publisher is None, 'The Mac publisher has changed.')
    _probe(candidate)
    return release, fingerprint


def _exchange(app, candidate):
    # Darwin RENAME_SWAP keeps either the old or new app at the original path,
    # including during a power loss. Fail safely on filesystems without swaps.
    rename = ctypes.CDLL(None, use_errno=True).renamex_np
    rename.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    if rename(os.fsencode(app), os.fsencode(candidate), 2):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def _launch(app):
    _run('/usr/bin/open', '-n', app)


def _install(app, candidate, release, fingerprint):
    _require(_identity(app) < release and _verify(candidate, release) == fingerprint)
    _trust(candidate)
    _exchange(app, candidate)
    try:
        _require(_verify(app, release) == fingerprint)
        _trust(app)
        _probe(app)
        _launch(app)
    except Exception:
        _exchange(app, candidate)
        _launch(app)
        raise
    # The private sibling folder now holds the previous app for manual recovery.


def _running(pid):
    try:
        os.kill(pid, 0)  # Presence check only. Never force a running clinic to quit.
        return True
    except ProcessLookupError:
        return False


def confirm_restart():
    """Only the native restart action writes the confirmation to this pipe."""
    global _confirmation
    fd, _confirmation = _confirmation, None
    if fd is not None:
        try:
            os.write(fd, b'Y')
        finally:
            os.close(fd)


def _finish(folder, server, native, lock, confirmation, release, fingerprint):
    app = _installed()
    folder = Path(folder)
    _require(folder.resolve() == folder and folder.parent == app.parent and
             folder.name.startswith(STAGE) and folder.stat().st_uid == os.geteuid() and
             stat.S_IMODE(folder.stat().st_mode) == 0o700)
    # The inherited lock identifies the exact installation and prevents two
    # processes from preparing competing updates.
    expected = os.fstat(lock)
    if os.read(confirmation, 1) != b'Y':
        # An ordinary quit, power-down or cancelled restart never installs or
        # launches anything. Only discard our still-unmodified staged copy.
        if _verify(folder / APP, tuple(release)) == tuple(fingerprint):
            shutil.rmtree(folder)
        return
    deadline = time.monotonic() + 120
    while _running(server) or _running(native):
        _require(time.monotonic() < deadline, 'Hospital stayed open. Retry the update.')
        time.sleep(0.25)
    _require(os.path.samestat(expected, (app / 'Contents/Info.plist').stat()))
    _install(app, folder / APP, tuple(release), tuple(fingerprint))


def prepare(archive, version, build, sha256):
    """Stage synchronously, then wait for the native shell and server to exit."""
    global _confirmation
    app = _installed()
    import fcntl
    with (app / 'Contents/Info.plist').open('rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        folder = Path(tempfile.mkdtemp(prefix=STAGE, dir=app.parent))
        try:
            release, fingerprint = _stage(app, archive, version, build, sha256, folder)
            reader, writer = os.pipe()
            try:
                handoff = json.dumps([str(folder), os.getpid(), os.getppid(), lock.fileno(),
                                      reader, release, fingerprint])
                with (folder / 'install.log').open('xb') as log:
                    subprocess.Popen([sys.executable, '-I', '-B', str(Path(__file__).resolve()), handoff],
                                     cwd=app.parent, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                                     pass_fds=(lock.fileno(), reader), start_new_session=True)
                _confirmation = writer
            except Exception:
                os.close(writer)
                raise
            finally:
                os.close(reader)
        except Exception:
            # Only our private staging directory, before any swap is possible.
            shutil.rmtree(folder, ignore_errors=True)
            raise


if __name__ == '__main__':
    _finish(*json.loads(sys.argv[1]))
