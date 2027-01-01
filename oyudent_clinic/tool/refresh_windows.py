"""Resource refresh for the trusted 0.3.0 Windows x64 package.

python tool/refresh_windows.py /path/to/Oyudent-Hospital-0.3.0-Windows-x64.zip Hospital-1.0.1.zip
The native executable and bundled Python runtime stay byte-for-byte unchanged.
Run package_integrated.ps1 on Windows for a fresh native compilation.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

SOURCE = Path(__file__).resolve().parents[1]
EXPECTED = 'd0ffab56d3a016f2b3449408b61f4c6e48a84d0f87375017617bc7e7e3f4de1f'
OLD = 'Oyudent-Hospital-0.3.0/'
NEW = 'Oyudent-Hospital-1.0.1/'


def package(base, output):
    with base.open('rb') as stream:
        if sha256(stream.read()).hexdigest() != EXPECTED:
            raise ValueError('Expected the original 0.3.0 Windows x64 package')
        stream.seek(0)
        with ZipFile(stream) as z:
            files = {path[len(OLD):]: z.read(path) for path in z.namelist()
                     if path.startswith(OLD) and not path.endswith('/')}
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(['node', '-e', "require('./tool/mac/desktop_release.cjs').stage(process.argv[1])",
                        folder], cwd=SOURCE, check=True)
        for asset in Path(folder).rglob('*'):
            if asset.is_file():
                files['web/' + asset.relative_to(folder).as_posix()] = asset.read_bytes()
    version = json.loads(files['web/version.json'])
    version.update(version='1.0.1', build_number='9')
    files['web/version.json'] = json.dumps(version, separators=(',', ':')).encode()
    for name in [*files, 'server/passports.py', 'server/certificate.py']:
        if name.startswith('server/'):
            files[name] = (SOURCE / name).read_bytes()
    for name in ['HOSPITAL-1.md', 'RIM-ALIGNMENT.md', 'OPERATIONS.md', 'PRECISION.md', 'MAC-INTEGRATED.md']:
        files['docs/' + name] = (SOURCE / name).read_bytes()
    files['workstation.html'] = (SOURCE / 'tool' / 'workstation.html').read_bytes()
    files['START-HERE.md'] = (SOURCE / 'QUICKSTART.md').read_bytes()
    with ZipFile(output, 'x', compression=ZIP_DEFLATED) as z:
        for path, content in sorted(files.items()):
            z.writestr(NEW + path, content)
    with ZipFile(output) as z:
        if len(z.namelist()) != len(files) or any(
                content != z.read(NEW + name) for name, content in files.items()):
            raise ValueError('Package differs from prepared resources')
    print(len(files), 'verified files', sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    package(args.base, args.output)
