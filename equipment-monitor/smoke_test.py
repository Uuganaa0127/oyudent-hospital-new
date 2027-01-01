"""Exercise only the packaged monitoring service, with a fresh database on loopback.

From equipment-monitor, run build-desktop/runtime/python.exe -B smoke_test.py
The test never starts the GUI, pairs a phone or touches an installed data folder.
"""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.client import HTTPConnection
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time

PACKAGE = Path(__file__).resolve().parent / 'build-desktop'
PYTHON = PACKAGE / 'runtime' / 'python.exe'
ASSETS = PACKAGE / 'monitor'
LOCAL = '127.0.0.1'


@contextmanager
def service(folder):
    ready = folder / 'ready.txt'
    args = [str(PYTHON), '-B', 'monitor/monitor.py', '--data', str(folder), '--parent']
    with subprocess.Popen(args, cwd=PACKAGE, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)) as child:
        try:
            limit = time.monotonic() + 12
            while not ready.is_file():
                if child.poll() is not None:
                    raise RuntimeError('Service failed to start: ' + child.stderr.read().decode(errors='replace'))
                if time.monotonic() > limit:
                    raise TimeoutError('Service readiness timeout')
                time.sleep(0.05)
            url = ready.read_text(encoding='ascii')
            if child.stdout.readline().decode('ascii').strip() != 'READY ' + url:
                raise AssertionError('Unexpected launch reply')
            parsed = re.fullmatch(r'http://127\.0\.0\.1:(\d+)/#([a-zA-Z0-9_-]{32,})', url)
            assert parsed, 'Unexpected local endpoint'
            port, token = int(parsed[1]), parsed[2]
            another = subprocess.run(args, cwd=PACKAGE, input=b'', capture_output=True, timeout=8,
                                     creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            assert another.returncode == 2 and another.stdout.strip() == b'ALREADY_RUNNING'
            assert ready.read_text(encoding='ascii') == url, 'Existing instance was disturbed'

            def request(path='/api/state', body=None, *, status=200, auth=True, origin=None, mime=None):
                session = HTTPConnection(LOCAL, port, timeout=5)
                headers = {'Origin': origin or f'http://{LOCAL}:{port}'}
                if auth:
                    headers['Authorization'] = 'Bearer ' + token
                if body is not None:
                    headers['Content-Type'] = 'application/json'
                try:
                    session.request('GET' if body is None else 'POST', path,
                                    json.dumps(body) if body is not None else None, headers)
                    reply = session.getresponse()
                    payload = reply.read()
                    assert reply.status == status, (path, reply.status, status)
                    assert reply.getheader('Cache-Control') == 'no-store'
                    assert token.encode() not in payload, 'Token present in response'
                    if mime:
                        assert reply.getheader('Content-Type', '').startswith(mime), path
                        assert payload and payload == (ASSETS / (path[1:] or 'dashboard.html')).read_bytes(), path
                        assert "frame-ancestors 'none'" in reply.getheader('Content-Security-Policy', '')
                        return
                    return json.loads(payload)
                finally:
                    session.close()

            yield request
        finally:
            child.stdin.close()
            try:
                child.wait(timeout=6)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
                raise
            if child.returncode:
                raise RuntimeError('Service stopped with error: ' + child.stderr.read().decode(errors='replace'))
            assert not ready.exists(), 'Stale ready file after parent EOF'


def check(folder):
    status_file = folder / 'synthetic.json'
    with service(folder) as request:
        for path, mime in [('/', 'text/html'), ('/dashboard.js', 'text/javascript'),
                           ('/phone.js', 'text/javascript'), ('/qr.js', 'text/javascript'),
                           ('/monitor.css', 'text/css'), ('/brand.svg', 'image/svg+xml'),
                           ('/Inter-OFL.txt', 'text/plain')]:
            request(path, auth=False, mime=mime)
        for weight in [400, 500, 600, 700]:
            request(f'/Inter-{weight}.ttf', auth=False, mime='font/ttf')
        request(auth=False, status=401)
        request(origin='http://example.invalid', status=403)
        for forbidden in ('/monitor.py', '/ready.txt', '/monitor.sqlite', '/phone', '/api/phone'):
            request(forbidden, auth=False, status=401 if forbidden.startswith('/api/') else 404)
        print('PASS  Local dashboard, scripts, styles, fonts, origin and access restrictions.', flush=True)

        def action(operation, **values):
            return request('/api/action', dict(action=operation, **values))

        initial = request()
        assert initial['status'] == 'idle' and not initial['events'] and not initial['phone']['active']
        assert initial['machine']['mode'] == 'simulation' and initial['machine']['duration'] == 45
        assert initial['telegram']['status'] == 'off'
        assert [item['id'] for item in initial['devices']] == ['mill', 'printer', 'furnace']
        assert all(item['status'] == 'idle' for item in initial['devices'])
        assert all(item['machine']['type'] == item['id'] for item in initial['devices'])
        action('configure', name='Synthetic mill', type='mill', mode='simulation', duration=10)
        job = action('start')
        time.sleep(0.5)
        assert action('pause')['progress'] > 0
        action('resume')
        failed = action('fault')
        assert [(e['kind'], e['runId']) for e in failed['events']] == [('fault', job['runId'])]
        action('reset')
        new_job = action('start')
        limit = time.monotonic() + 14
        while True:
            result = request()
            if result['status'] == 'complete':
                break
            if time.monotonic() > limit:
                raise TimeoutError('Timed cycle did not finish')
            time.sleep(0.25)
        assert result['events'][0]['runId'] == new_job['runId'] and result['progress'] == 100
        assert [e['kind'] for e in request()['events']] == ['complete', 'fault']
        print('PASS  Simulation, pause, resume, fault, reset and timed completion.', flush=True)

        source = dict(name='Synthetic mill', device='mill', type='mill', mode='file', path=str(status_file))
        assert action('configure', **source)['status'] == 'offline'

        def export(status, progress, age=0):
            updated = datetime.now(timezone.utc) - timedelta(seconds=age)
            obj = dict(runId='DEMO-001', status=status, progress=progress, updatedAt=updated.isoformat())
            status_file.write_text(json.dumps(obj), encoding='utf-8')

        export('running', 40)
        assert request()['progress'] == 40
        request('/api/action', {'action': 'start'}, status=409)
        export('complete', 100, age=100)
        assert request()['status'] == 'offline' and len(request()['events']) == 2
        export('complete', 100)
        saved = status_file.read_bytes()
        for _ in range(3):
            data = request()
            assert data['status'] == 'complete' and len(data['events']) == 3
            assert data['events'][0]['mode'] == 'file' and data['events'][0]['runId'] == 'DEMO-001'
        assert saved == status_file.read_bytes()
        assert not request()['phone']['active']
        print('PASS  Read-only file import, stale data rejection and run deduplication.', flush=True)
        action('start', device='printer')
        action('start', device='furnace')
        action('pause', device='printer')
        data = action('fault', device='furnace')
        assert [item['status'] for item in data['devices']] == ['complete', 'paused', 'fault']
        assert [event['device'] for event in data['events']] == ['furnace', 'mill', 'mill', 'mill']
        assert data['events'][0]['name'] == data['devices'][2]['machine']['name']
        assert saved == status_file.read_bytes()
        print('PASS  Independent printer, furnace and file-backed mill, Telegram off.', flush=True)
    with service(folder) as request:
        current = request()
        assert current['machine'] == data['machine'] and current['events'] == data['events']
        assert current['devices'] == data['devices']
        assert not current['phone']['active']
    print('PASS  Restart persistence, duplicate instance prevention and clean parent EOF shutdown.')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='oyudent-monitor-smoke-') as scratch:
        check(Path(scratch))
