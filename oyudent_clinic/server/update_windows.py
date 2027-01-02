"""Install a verified Hospital ZIP beside the running copy without changing any clinic profile."""
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

ROOT = Path(__file__).resolve().parent.parent
NAME = 'Oyudent-Hospital'
EXE = NAME + '.exe'
REQUIRED = {
    EXE, 'workstation.html', 'server/desktop_app.py', 'server/desktop_update.py',
    'server/update_windows.py', 'server/hospital.py', 'runtime/python.exe',
    'web/index.html', 'web/version.json', 'web/hub/start.js', 'web/hub/app.js',
    'web/hub/version.js', 'WebView2Loader.dll', 'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.Wpf.dll',
    *('Start-' + key + '-Test.cmd' for key in ('Desk', 'Dentist', 'Finance', 'Operations', 'Phone', '3D')),
}
MAX_TOTAL = 768 * 1024 * 1024
MAX_MEMBER = 256 * 1024 * 1024
MAX_ENTRIES = 10000


def is_supported():
    # Only the integrated Windows launcher listens for the staging signal.
    return (sys.platform == 'win32' and os.environ.get('OYUDENT_WINDOWS_UPDATER') == '1'
            and (ROOT / EXE).is_file() and (ROOT / 'web/version.json').is_file())


def _version(version, build):
    if (not isinstance(version, str) or not re.fullmatch(r'(?:0|[1-9][0-9]{0,4})(?:\.(?:0|[1-9][0-9]{0,4})){2}', version)
            or type(build) is not int or not 1 <= build <= 65534):
        raise ValueError('Invalid Hospital build number.')
    parts = tuple(int(n) for n in version.split('.'))
    if max(parts) > 65534:
        raise ValueError('Unsupported Hospital version.')
    return (*parts, build)


def _metadata(raw):
    data = json.loads(raw)
    if (not isinstance(data, dict) or data.get('app_name') != 'oyudent_clinic'
            or data.get('package_name') != 'oyudent_clinic'
            or not re.fullmatch(r'[1-9][0-9]{0,4}', str(data.get('build_number')))):
        raise ValueError('Expected a Hospital desktop package.')
    return _version(data.get('version'), int(data['build_number']))


def _entries(archive, version):
    # ZipFile on .NET Framework uses backslashes. Newer .NET uses forward slashes.
    root = NAME + '-' + version
    files = {}
    seen = set()
    total = 0
    if not 1 <= len(archive.infolist()) <= MAX_ENTRIES:
        raise ValueError('Unexpected ZIP entry count.')
    for entry in archive.infolist():
        parts = entry.orig_filename.replace('\\', '/').split('/')
        mode = stat.S_IFMT(entry.external_attr >> 16)
        if (len(parts) < 2 or parts[0] != root or mode not in (0, stat.S_IFREG)
                or entry.external_attr & stat.FILE_ATTRIBUTE_REPARSE_POINT
                or entry.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
                or entry.flag_bits & 1 or entry.file_size > MAX_MEMBER):
            raise ValueError('Unexpected package entry.')
        for part in parts[1:]:
            if (not re.fullmatch(r'[A-Za-z0-9_.@()+ -]{1,180}', part)
                    or part.endswith((' ', '.')) or part.startswith(' ')
                    or PureWindowsPath(part).is_reserved() or '~' in part):
                raise ValueError('Unsupported package path.')
        rel = '/'.join(parts[1:])
        key = rel.lower()
        if (key in seen or parts[1].lower() in ('preview-data', 'preview-local')
                or key.endswith(('.sqlite', '.sqlite-wal', '.db', '.dpapi', '.pem', '.key', '.oyuhospital'))):
            raise ValueError('Unexpected duplicate or non-application data.')
        seen.add(key)
        files[rel] = entry
        total += entry.file_size
        if total > MAX_TOTAL:
            raise ValueError('The update is too large to install.')
    if not REQUIRED <= files.keys() or files['web/version.json'].file_size > 4096:
        raise ValueError('Incomplete Hospital package.')
    return files, total


def _verify_tree(folder, expected):
    """Reject unexpected files, alternate names, links or changes before activation."""
    seen = set()
    for current, dirs, files in os.walk(folder, followlinks=False):
        for path in [Path(current), *(Path(current) / n for n in dirs + files)]:
            info = path.lstat()
            if (stat.S_ISLNK(info.st_mode) or
                    getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                raise ValueError('An update path is linked. Choose another installation folder.')
        for file in files:
            path = Path(current) / file
            rel = path.relative_to(folder).as_posix()
            if rel not in expected or not stat.S_ISREG(path.lstat().st_mode):
                raise ValueError('A different installation already exists at the update location.')
            with path.open('rb') as stream:
                if hashlib.file_digest(stream, 'sha256').hexdigest() != expected[rel]:
                    raise ValueError('An update file changed. Re-download the package.')
            seen.add(rel)
    if seen != expected.keys():
        raise ValueError('The update is incomplete.')


def _health_check(folder):
    # --check runs only the bundled self-test in a temporary database.
    result = subprocess.run([str(folder / EXE), '--check'], cwd=folder, timeout=40,
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if result.returncode:
        raise RuntimeError('The new Hospital application failed its startup test.')


def _stage(root, archive, version, build, sha256):
    root = Path(root).resolve(strict=True)
    current = _metadata((root / 'web/version.json').read_bytes())
    target = _version(version, build)
    if target <= current:
        raise ValueError('The update must be newer than the installed application.')
    suffix = '-build-' + str(build) if target[:3] == current[:3] else ''
    dest = root.parent / (NAME + '-' + version + suffix)
    if dest == root or not (root / EXE).is_file():
        raise ValueError('Invalid Windows installation folder.')
    if not isinstance(sha256, str) or not re.fullmatch('[0-9a-fA-F]{64}', sha256):
        raise ValueError('Missing release checksum.')
    manifest = {}
    with Path(archive).open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != sha256.lower():
            raise ValueError('The Windows package did not match the release checksum.')
        source.seek(0)
        with ZipFile(source) as z, tempfile.TemporaryDirectory(prefix='.hospital-', dir=root.parent) as temp:
            files, size = _entries(z, version)
            if _metadata(z.read(files['web/version.json'])) != target:
                raise ValueError('The version in the ZIP does not match the requested update.')
            if shutil.disk_usage(root.parent).free < size + 32 * 1024 * 1024:
                raise OSError('Insufficient disk space for a side-by-side installation.')
            work = Path(temp) / 'app'
            for rel, entry in files.items():
                path = work / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha256()
                with z.open(entry) as src, path.open('xb') as out:
                    while chunk := src.read(1024 * 1024):
                        digest.update(chunk)
                        out.write(chunk)
                    if out.tell() != entry.file_size:
                        raise ValueError('Incomplete ZIP entry.')
                manifest[rel] = digest.hexdigest()
            _verify_tree(work, manifest)
            _health_check(work)
            _verify_tree(work, manifest)
            if os.path.lexists(dest):
                # A user may have closed the app after staging but before clicking Restart.
                _verify_tree(dest, manifest)
            else:
                work.rename(dest)
    digest = hashlib.sha256()
    for rel, checksum in sorted(manifest.items()):
        digest.update((rel + '\t' + checksum + '\n').encode('ascii'))
    return dest, digest.hexdigest()


def install(root, archive, version, build, sha256):
    """One-time bootstrap for a desktop build that predates the restart bridge."""
    return _stage(root, archive, version, build, sha256)[0]


def prepare(archive, version, build, sha256):
    if not is_supported():
        raise RuntimeError('Open the integrated Windows app to install an update.')
    _, seal = _stage(ROOT, archive, version, build, sha256)
    # The authenticated downloader has completed. Browser messages never choose
    # an executable, file path or version. The native launcher rechecks this seal.
    print(f'STAGED {version}+{build} {seal}', flush=True)
