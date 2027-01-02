"""Smoke-test an actual packaged Windows update offline with isolated synthetic data.

From oyudent_clinic on Windows:
    python -B tool/test_windows_update.py path/to/Oyudent-Hospital-1.1.1-Windows-x64.zip

The network transport is replaced by an in-memory GitHub release fixture.
The actual downloader checks, ZIP install and brand-new executable's --check run.
"""
from contextlib import redirect_stdout
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from unittest.mock import patch
from zipfile import ZipFile


HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / 'server'))
import desktop_update as updates
import update_windows as windows


def smoke(archive):
    version_info = json.loads(subprocess.check_output(['node', str(HERE / 'tool' / 'version.cjs')]))
    version = version_info['version']
    build = int(version_info['build_number'])
    filename = f'Oyudent-Hospital-{version}-Windows-x64.zip'
    binary = archive.read_bytes()
    digest = hashlib.sha256(binary).hexdigest()
    sums = f'{digest}  {filename}\n'.encode('ascii')
    files = {filename: binary, 'SHA256SUMS': sums}
    tag = f'v{version}+{build}'
    feed = [{'tag_name': tag, 'draft': False, 'prerelease': False, 'assets': [
        {'name': name, 'size': len(data), 'state': 'uploaded', 'digest': 'sha256:' + hashlib.sha256(data).hexdigest()}
        for name, data in files.items()
    ]}]

    def fetch(url, output, limit, progress=None):
        data = json.dumps(feed).encode() if url == updates.FEED else files[url.rsplit('/', 1)[1]]
        assert len(data) <= limit
        output.write(data)
        if progress:
            progress(len(data))
        return len(data), hashlib.sha256(data).hexdigest()

    with tempfile.TemporaryDirectory(prefix='oyu-test-') as tmp:
        parent = Path(tmp).resolve(strict=True)
        old = parent / 'Oyudent-Hospital-1.1.0'
        profile = parent / 'preview-local' / 'Oyudent' / 'HospitalPreview'
        profile.mkdir(parents=True)
        sample = profile / 'sample.txt'
        sample.write_bytes(b'fictional profile')
        current = dict(version_info, version='1.1.0', build_number='10')
        (old / 'web').mkdir(parents=True)
        (old / 'web/version.json').write_text(json.dumps(current))
        (old / windows.EXE).write_bytes(b'previous version marker')
        updater = updates.Manager(current, windows, profile / 'desktop-updates', platform='win32', fetch=fetch)
        log = io.StringIO()
        with patch.object(windows, 'ROOT', old), patch.dict(os.environ, {
                'OYUDENT_WINDOWS_UPDATER': '1', 'LOCALAPPDATA': str(profile.parents[1])}), redirect_stdout(log):
            updater.run('startup')
        state = updater.snapshot()
        assert state['target'] == tag and state['phase'] == 'ready', state
        assert re.fullmatch('STAGED ' + re.escape(tag[1:]) + r' [a-f0-9]{64}\n', log.getvalue())
        new = parent / f'Oyudent-Hospital-{version}'
        assert json.loads((new / 'web/version.json').read_bytes()) == version_info
        assert sample.read_bytes() == b'fictional profile'
        assert (old / windows.EXE).read_bytes() == b'previous version marker'
        with ZipFile(archive) as z:
            for member in z.infolist():
                rel = member.orig_filename.replace('\\', '/').split('/', 1)[1]
                assert (new / rel).read_bytes() == z.read(member), rel
        assert updates.choose(feed, version_info, 'win32') is None
        print('PASS  Windows update from 1.1.0+10 to', tag, 'verified, installed, self-tested and preserved profile.')


if __name__ == '__main__':
    if sys.platform != 'win32':
        raise SystemExit('Run the Windows installation exercise on Windows.')
    smoke(Path(sys.argv[1]).resolve(strict=True))
