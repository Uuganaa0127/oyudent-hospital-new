"""Independent ZIP, plist, dual Mach-O and synthetic local API checks."""
import hashlib
from datetime import date, timedelta
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import plistlib
import re
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

BASE = "Oyudent Hospital.app/Contents/"
RES = BASE + "Resources/"
SOURCE = Path(__file__).resolve().parents[2]
EQUIPMENT = SOURCE.parent/'equipment-monitor'
EXTRA = {
    'tour.py': SOURCE/'tool/mac/dentist_sample.py',
    'passport_demo.py': SOURCE/'tool/passport_demo.py',
    'monitor.py': EQUIPMENT/'monitor.py',
    'telegram_alerts.py': EQUIPMENT/'telegram_alerts.py',
    **{'equipment-assets/'+name: EQUIPMENT/name for name in (
        'phone.html','phone.js','monitor.css','brand.svg','Inter-400.ttf','Inter-500.ttf',
        'Inter-600.ttf','Inter-700.ttf','Inter-OFL.txt')}}


def check(ok, detail):
    if not ok:
        raise ValueError(detail)


def check_version(info, version):
    # Independent check against the source tree, regardless of the caller's cwd.
    lines = (SOURCE / 'pubspec.yaml').read_text(encoding='utf-8').splitlines()
    candidates = [line for line in lines if re.match(r'^version\s*:', line)]
    check(len(candidates) == 1, 'Expected a single pubspec version')
    match = re.fullmatch(r'version:\s*(\d+\.\d+\.\d+)\+([1-9]\d*)\s*(?:#.*)?', candidates[0])
    check(match, 'Expected a version and build number in pubspec')
    check(version['version'] == info['CFBundleShortVersionString'] == match[1], 'Version differs')
    check(version['build_number'] == info['CFBundleVersion'] == match[2], 'Build number differs')


def sample_test(root, version):
    """Use the isolated native launcher's Python mode and the actual packaged services."""
    child = subprocess.Popen([sys.executable, '-I', '-B', '-u', root/'server/desktop_app.py', 'tour'],
                             cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             env={**os.environ, 'LOCALAPPDATA':str(root/'support')})
    try:
        greeting = re.fullmatch(rb'READY TOUR ([0-9]{4,5}) ([A-Za-z0-9_-]{43})', child.stdout.readline().strip())
        check(greeting, "The packaged dentist sample failed to start.")
        port = int(greeting[1])
        def call(path, token=None, user=None, code=200):
            client = HTTPConnection('127.0.0.1', port, timeout=10)
            headers = {'Origin':f'http://127.0.0.1:{port}', 'Content-Type':'application/json'}
            if token:
                headers.update({'Authorization':'Bearer '+token, 'X-Oyudent-Branch':'1'})
            try:
                data = json.dumps({'user':user, 'password':greeting[2].decode()}) if user else None
                client.request('POST' if user else 'GET', path, data, headers)
                res = client.getresponse()
                check(res.status == code, f'{path} returned {res.status}, expected {code}.')
                return json.loads(res.read()) if path.startswith('/api/') and code == 200 else res.read()
            finally:
                client.close()
        check(b'hub/start.js' in call('/?station=tour'), 'Missing dentist sample web shell.')
        check(json.loads(call('/version.json')) == version, 'The running sample reports a different version.')
        check(call('/hub/version.js'), 'Missing version checker.')
        doctor = call('/api/login', user='dentist')['token']
        state = call('/api/state', doctor)
        check(state['doctorId'] and not state['equipmentAvailable'] and not state['careAvailable'],
              'Dentist equipment access must remain disabled.')
        profile = next(d for d in state['clinic']['doctors'] if d['id'] == state['doctorId'])
        check(profile['specialty'] == 'Orthodontics', 'Missing sample orthodontist profile.')
        for endpoint in ('equipment', 'care', 'supply', 'shift-handover', 'finance', 'hr'):
            call('/api/'+endpoint, doctor, code=403)
        reception = call('/api/login', user='reception')['token']
        check(call('/api/state', reception)['receptionAvailable'], 'Missing reception tools.')
        for route in ('desk-flow', 'desk-payments', 'desk-balances'):
            call('/api/'+route, doctor, code=403)
            call('/api/'+route, code=401)
            check('revision' in call('/api/'+route, reception), 'Missing '+route)
        desk = call('/api/shift-handover', reception)
        tomorrow = (date.fromisoformat(desk['today']) + timedelta(days=1)).isoformat()
        check(any(v['start'].startswith(tomorrow) and v['status']=='booked' and v['service']=='Consultation'
                  for v in desk['visits']), 'Missing next-day consultation.')
        if desk['now'][11:13] >= '09':
            check(any(v['start'].startswith(desk['today']) and v['status']=='finished'
                      for v in desk['visits']), 'Missing completed morning visit.')
        print('Two-day reception sample checked for', desk['today'], 'and', tomorrow)
        check('orders' in call('/api/supply', reception), 'Missing reception supply access.')
        lab = call('/api/login', user='lab')['token']
        check(call('/api/equipment', lab)['devices'], 'Missing laboratory sample devices.')
        admin = call('/api/login', user='preview')['token']
        check(call('/api/hr', admin)['employees'], 'Missing HR sample.')
        check(call('/api/finance', admin)['expenses'], 'Missing Finance sample.')
        print('Packaged dentist sample, restricted routes, front desk, lab, HR and Finance passed.')
    finally:
        child.stdin.close()
        try:
            check(child.wait(timeout=20) == 0, 'Sample process failed.')
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
            raise
        child.stdout.close()


def verify(file, pairing=False):
    with zipfile.ZipFile(file) as z, TemporaryDirectory() as temporary:
        root = Path(temporary)
        names = z.namelist()
        check(len(set(names)) == len(names), "Duplicate paths")
        info = plistlib.loads(z.read(BASE + 'Info.plist'))
        version = json.loads(z.read(RES + 'web/version.json'))
        check_version(info, version)
        check(info['NSCameraUsageDescription'] and info['NSLocalNetworkUsageDescription'], 'Missing privacy prompts')
        check(set(info['NSAppTransportSecurity']['NSExceptionDomains']) == {'127.0.0.1'}, 'Unexpected ATS exception')
        exe = BASE + 'MacOS/' + info['CFBundleExecutable']
        check(z.getinfo(exe).external_attr >> 16 == 0o100755, 'Missing executable mode')
        macho = z.read(exe)
        check(struct.unpack_from('>II', macho) == (0xcafebabe, 2), 'Missing universal header')
        for index, expected in enumerate((0x1000007, 0x100000c)):
            arch, _, offset, size, align = struct.unpack_from('>5I', macho, 8+20*index)
            check(arch == expected and offset % (1 << align) == 0, 'Misaligned executable')
            thin = macho[offset:offset+size]
            check(struct.unpack_from('<II', thin) == (0xfeedfacf, arch), 'Wrong CPU')
            for literal in (b'WKWebView', b'WKDownloadDelegate', b'127.0.0.1:8791',
                            b'station=local', b'station=join', b'oyuhospital', b'routes.plist',
                            b'oyudentUpdate', b'--oyudent-update-check'):
                check(literal in thin, 'Missing native mode or selector')
        seal = plistlib.loads(z.read(BASE + '_CodeSignature/CodeResources'))['files2']
        files = {name for name in names if not name.endswith('/')}
        check(files == {BASE + name for name in seal} | {exe, BASE+'Info.plist',
              BASE+'_CodeSignature/CodeResources'}, 'Unsealed resources')
        routes = plistlib.loads(z.read(RES+'routes.plist'))
        check(routes['/']['path'] == 'web/index.html', 'Wrong start page')
        check(routes['/version.json'] == {'path':'web/version.json','mime':'application/json'},
              'Missing version route')
        check(routes['/hub/version.js']['path'] == 'web/hub/version.js', 'Missing version checker route')
        check(routes['/canvaskit/canvaskit.wasm']['mime'] == 'application/wasm', 'Wrong WASM type')
        check(all(r['path'].startswith('web/') and '..' not in r['path'] for r in routes.values()),
              'Unexpected demo exposure')
        for key, digests in seal.items():
            raw = z.read(BASE+key)
            check(hashlib.sha256(raw).digest() == digests['hash2'], 'Resource mismatch '+key)
            if key.startswith('Resources/web/'):
                check(routes['/'+key[len('Resources/web/'):]]['path'] == key[len('Resources/'):],
                      'Missing demo route')
            if key.startswith('Resources/server/'):
                script = key[len('Resources/server/'):]
                # Never execute arbitrary code from an unverified archive.
                source = EXTRA.get(script)
                if source is None:
                    check(Path(script).name == script and script.endswith(('.py','.html')) and
                          not script.startswith('test_'), 'Unknown helper file.')
                    source = SOURCE/'server'/script
                check(raw == source.read_bytes(),
                      'Server file differs from the local source')
                (root/'server'/script).parent.mkdir(parents=True,exist_ok=True)
                (root/'server'/script).write_bytes(raw)
        for source in (SOURCE/'web/hub').iterdir():
            if source.suffix in ('.js','.css','.png'):
                check(z.read(RES+'web/hub/'+source.name) == source.read_bytes(),
                      'Stale desktop resource '+source.name)
        check(z.read(RES+'web/assets/assets/studios/splint.html') ==
              (SOURCE/'assets/studios/splint.html').read_bytes(), 'Stale CAD editor')
        for item in ('index.html', 'version.json', 'hub/version.js', 'main.dart.js', 'assets/assets/studios/splint.html',
                     'assets/assets/studios/ortho.html'):
            asset = root/'web'/item
            asset.parent.mkdir(parents=True, exist_ok=True)
            asset.write_bytes(z.read(RES+'web/'+item))
        # Print the blocking frames before the runner kills an unresponsive helper.
        watchdog = ("import faulthandler,runpy,sys; faulthandler.dump_traceback_later(15, repeat=True); "
                    "sys.argv=sys.argv[1:]; runpy.run_path(sys.argv[0],run_name='__main__')")
        subprocess.run([sys.executable, '-I', '-B', '-u', '-c', watchdog,
                        root/'server'/'desktop_app.py', '--check'], check=True, timeout=90,
                       env={**os.environ,'LOCALAPPDATA':str(root/'support')})
        sample_test(root, version)
        if pairing:
            subprocess.run([sys.executable, '-I', '-B', Path(__file__).with_name('check_pairing.py'),
                            root/'server'], check=True, timeout=45,
                           env={**os.environ,'LOCALAPPDATA':str(root/'support')})
        print('Passed', version['version']+'+'+version['build_number'], 'x86_64 + arm64,', len(routes),
              'local routes,', len(seal), 'sealed files, temporary clinic API')


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('zip')
    parser.add_argument('--pairing', action='store_true', help='Run loopback TLS tests (OpenSSL CLI required)')
    args = parser.parse_args()
    verify(args.zip, args.pairing)
