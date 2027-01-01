"""Offline tests. All phone listener and request objects are local test doubles."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, redirect_stdout
from io import BytesIO, StringIO
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import monitor as m


class FakeSocket:
    def __init__(self, request):
        self.request = BytesIO(request)
        self.output = BytesIO()

    def makefile(self, *args):
        return self.request

    def settimeout(self, seconds):
        pass

    def sendall(self, data):
        self.output.write(data)


class FakeListener:
    def __init__(self, address, monitor, lan=False):
        self.host = f'{address[0]}:54321'
        self.monitor = monitor
        self.lan = lan
        self.closed = False

    def serve_forever(self, *args):
        pass

    def shutdown(self):
        pass

    def server_close(self):
        self.closed = True


def request(server, path, data=None, bearer='', host=None, origin=None):
    method = 'POST' if data is not None else 'GET'
    body = json.dumps(data).encode() if data is not None else b''
    headers = [f'{method} {path} HTTP/1.1', 'Host: ' + (host or server.host)]
    if origin is not None:
        headers.append('Origin: ' + origin)
    if bearer:
        headers.append('Authorization: Bearer ' + bearer)
    if body:
        headers.extend(('Content-Type: application/json', f'Content-Length: {len(body)}'))
    connection = FakeSocket(('\r\n'.join(headers) + '\r\n\r\n').encode() + body)
    m.Handler(connection, ('127.0.0.1', 51200), server)
    head, content = connection.output.getvalue().split(b'\r\n\r\n', 1)
    code = int(head.split()[1])
    if b'application/json' in head:
        content = json.loads(content)
    return code, content


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.now = 1798761600
        self.enterContext(patch.object(m.time, 'time', side_effect=lambda: self.now))
        self.enterContext(patch.object(m, 'addresses', return_value=['192.168.1.10']))
        self.enterContext(patch.object(m, 'Server', FakeListener))
        self.enterContext(patch.object(m, 'telegram_service', return_value=None))
        self.start()
        self.addCleanup(lambda: self.monitor.close())

    def start(self):
        self.monitor = m.Monitor(self.root / 'monitor.sqlite')
        self.dashboard = FakeListener(('127.0.0.1', 0), self.monitor)

    def act(self, action, **values):
        return self.monitor.action(dict(action=action, **values))

    def test_migration_preserves_device_history_and_progress(self):
        path = self.root / 'legacy.sqlite'
        with closing(sqlite3.connect(path)) as db, db:
            db.executescript("""
                CREATE TABLE device (id INTEGER PRIMARY KEY CHECK(id=1), machine TEXT NOT NULL, simulation TEXT NOT NULL);
                CREATE TABLE events (id INTEGER PRIMARY KEY, mode TEXT NOT NULL, runId TEXT NOT NULL, kind TEXT NOT NULL,
                    at TEXT NOT NULL, message TEXT NOT NULL, UNIQUE(mode,runId,kind));
                CREATE INDEX daily_events ON events(mode,at,kind);
            """)
            machine = dict(m.DEFAULT_MACHINE, name='Lab printer', type='printer')
            sim = dict(m.reset(self.now), runId='JOB-002', elapsed=12, status='running')
            db.execute('INSERT INTO device VALUES(1,?,?)', (json.dumps(machine), json.dumps(sim)))
            db.execute('INSERT INTO events VALUES(23,?,?,?,?,?)',
                       ('simulation', 'JOB-001', 'fault', m.iso(self.now), 'Simulated fault'))
        with closing(m.Monitor(path)) as upgraded:
            data = upgraded.state()
            self.assertEqual([row['id'] for row in data['devices']], ['mill', 'printer', 'furnace'])
            self.assertEqual(data['devices'][1]['remaining'], 33)
            self.assertEqual(data['devices'][1]['machine'], machine)
            self.assertEqual(data['events'][0]['device'], 'printer')
            self.assertEqual(data['events'][0]['id'], 23)
            self.now += 40
            upgraded.tick()
        with closing(m.Monitor(path)) as reopened:
            self.assertEqual([(e['id'], e['runId']) for e in reopened.state()['events']],
                             [(24, 'JOB-002'), (23, 'JOB-001')])

    def test_independent_devices_tick_and_deduplicate(self):
        self.assertEqual([row['machine']['type'] for row in self.monitor.state()['devices']],
                         ['mill', 'printer', 'furnace'])
        for key in m.MACHINES:
            self.act('start', device=key)
        self.now += 15
        self.act('pause', device='printer')
        self.act('fault', device='furnace')
        self.now += 40
        self.monitor.tick()
        rows = self.monitor.db.execute('SELECT device, kind FROM events ORDER BY id')
        self.assertEqual([tuple(row) for row in rows], [('furnace', 'fault'), ('mill', 'complete')])
        data = self.monitor.state()
        self.assertEqual([row['status'] for row in data['devices']], ['complete', 'paused', 'fault'])
        self.assertEqual(data['status'], 'complete')
        self.assertEqual(data['totals'], {'complete': 1, 'fault': 1})
        self.assertEqual(data['devices'][1]['remaining'], 30)
        self.assertEqual(data['devices'][2]['totals'], {'complete': 0, 'fault': 1})
        for key in m.MACHINES:
            self.act('reset', device=key)
            path = self.root / f'{key}.json'
            path.write_text(json.dumps(dict(runId='COMMON-JOB', status='complete', progress=100,
                                            detail='private source', updatedAt=m.iso(self.now))), encoding='utf-8')
            self.act('configure', device=key, mode='file', name=key, path=str(path))
            with self.assertRaises(m.Problem):
                self.act('start', device=key)
        for _ in range(2):
            self.monitor.tick()
        state = self.monitor.state()
        self.assertEqual(state['totals'], {'complete': 3, 'fault': 0})
        self.assertEqual(len(state['events']), 5)
        self.assertEqual({e['device'] for e in state['events'] if e['runId'] == 'COMMON-JOB'}, set(m.MACHINES))
        public = self.monitor.state(public=True)
        self.assertEqual(len(public['devices']), 3)
        for private in ('"path"', 'private source', '"totals"', '"telegram"', '"phone"'):
            self.assertNotIn(private, json.dumps(public))
        with self.assertRaises(m.Problem):
            self.act('configure', device='mill', type='printer', mode='simulation', name='Changed')
        with self.assertRaises(m.Problem):
            self.act('start', device='other')

    def test_cycle_pause_restart_concurrent_completion(self):
        state = self.monitor.state()
        self.assertEqual((state['status'], state['machine']['duration']), ('idle', 45))
        self.assertFalse(state['phone']['active'])
        run = self.act('start')['runId']
        self.now += 13
        self.assertEqual(self.act('pause')['remaining'], 32)
        self.now += 200
        self.assertEqual(self.monitor.state()['remaining'], 32)
        self.act('resume')
        self.monitor.close()
        self.now += 40
        self.start()
        with ThreadPoolExecutor(max_workers=4) as pool:
            states = list(pool.map(lambda _: self.monitor.state(), range(15)))
        for state in states:
            self.assertEqual(state['progress'], 100)
            self.assertEqual(state['remaining'], 0)
            self.assertEqual([(e['runId'], e['kind']) for e in state['events']], [(run, 'complete')])
        self.assertEqual(state['events'][0]['at'], m.iso(self.now - 8))
        self.assertNotEqual(self.act('start')['runId'], run)
        fault = self.act('fault')
        self.assertEqual([e['kind'] for e in fault['events']], ['fault', 'complete'])
        self.assertEqual(fault['totals'], {'complete': 1, 'fault': 1})
        self.assertEqual({e['mode'] for e in fault['events']}, {'simulation'})
        with self.assertRaises(m.Problem):
            self.act('fault')
        self.monitor.close()
        self.start()
        self.assertEqual(len(self.act('reset')['events']), 2)

    def test_config_and_validation(self):
        config = dict(name='Printer 01', mode='simulation', type='printer', duration=10)
        self.assertEqual(self.act('configure', **config)['machine']['duration'], 10)
        for field, value in [('type', 'scanner'), ('duration', 9), ('duration', True),
                             ('duration', 86401), ('mode', 'remote'), ('name', ' ')]:
            with self.assertRaises(m.Problem):
                self.act('configure', **{**config, field: value})
        self.act('start')
        with self.assertRaises(m.Problem):
            self.act('configure', **config)
        self.assertEqual(self.act('complete')['status'], 'complete')
        for path in ('relative.json', r'\\example\share\export.json', 'https://example.invalid/status.json',
                     str(self.root / 'monitor.sqlite')):
            with self.assertRaises(m.Problem):
                self.act('configure', name='Mill', type='mill', mode='file', path=path)

    def test_daily_totals_ignore_display_limit_and_other_mode(self):
        midnight = m.datetime.fromtimestamp(self.now).replace(hour=0, minute=0, second=0, microsecond=0)
        start = midnight.timestamp()
        end = (midnight + m.timedelta(days=1)).timestamp()
        with self.monitor.db:
            for i in range(65):
                self.monitor.record('simulation', dict(status='complete', runId=str(i), updatedAt=m.iso(start)))
            for stamp in (start - 1, end - 1, end):
                self.monitor.record('simulation', dict(status='fault', runId=str(stamp), updatedAt=m.iso(stamp)))
            self.monitor.record('file', dict(status='complete', runId='JOB', updatedAt=m.iso(start)))
        state = self.monitor.state()
        self.assertEqual(len(state['events']), 60)
        self.assertEqual(state['totals'], {'complete': 65, 'fault': 1})
        file_state = self.act('configure', name='Mill', type='mill', mode='file', path=str(self.root/'absent.json'))
        self.assertEqual(file_state['totals'], {'complete': 1, 'fault': 0})

    def test_read_only_file_dedup_and_privacy(self):
        path = self.root / 'private-export.json'
        config = dict(name='Mill 01', mode='file', path=str(path), type='mill')
        self.assertEqual(self.act('configure', **config)['status'], 'offline')
        def write(**values):
            data = dict(runId='JOB-001', status='running', progress=50, remaining=90,
                        updatedAt=m.iso(self.now), detail='PRIVATE-MACHINE-DIAGNOSTICS')
            data.update(values)
            path.write_text(json.dumps(data), encoding='utf-8')
        write()
        before = path.read_bytes()
        self.assertEqual(self.monitor.state()['status'], 'running')
        for action in ('start', 'complete', 'reset', 'fault', 'pause', 'resume'):
            with self.assertRaises(m.Problem):
                self.act(action)
        self.assertEqual(before, path.read_bytes())
        self.now += 91
        self.assertEqual(self.monitor.state()['status'], 'offline')
        for bad in (dict(updatedAt=m.iso(self.now+31)), dict(updatedAt='2027-01-01T10:10'),
                    dict(progress=-1), dict(progress=float('nan')), dict(status='finished'),
                    dict(progress=True), dict(runId='X:/bad'), dict(remaining=-1)):
            write(**bad)
            self.assertEqual(self.monitor.state()['status'], 'offline')
        self.assertEqual(self.monitor.state()['events'], [])
        write(status='fault')
        self.monitor.tick()
        self.now += 10
        write(status='fault')
        self.assertEqual(len(self.monitor.state()['events']), 1)
        self.monitor.close()
        self.start()
        self.assertEqual(len(self.monitor.state()['events']), 1)
        write(status='complete', progress=100, remaining=0)
        self.assertEqual(len(self.monitor.state()['events']), 2)
        phone = json.dumps(self.monitor.state(public=True))
        for secret in (self.monitor.token, 'private-export', 'PRIVATE-MACHINE', '"path"', '"phone"'):
            self.assertNotIn(secret, phone)
        path.write_bytes(b'{' * (m.MAX_BYTES + 1))
        self.assertEqual(self.monitor.state()['status'], 'offline')

    def test_permissions_and_pairing(self):
        server = self.dashboard
        auth = self.monitor.token
        self.assertEqual(request(server, '/api/state')[0], 401)
        self.assertEqual(request(server, '/api/action', {'action':'start'}, 'no')[0], 401)
        self.assertEqual(request(server, '/api/state', bearer=auth, host='other.invalid')[0], 403)
        self.assertEqual(request(server, '/api/state', bearer=auth, origin='https://other.invalid')[0], 403)
        self.assertEqual(request(server, '/api/state', bearer=auth)[0], 200)
        self.assertEqual(request(server, '/phone.js')[0], 200)
        self.assertEqual(request(server, '/api/phone', bearer=auth)[0], 404)
        for path in ('/phone', '/ready.txt', '/monitor.py', '/../../monitor.sqlite'):
            self.assertEqual(request(server, path)[0], 404)
        for addr in ('127.0.0.1', '0.0.0.0', '8.8.8.8', '10.0.0.1'):
            with self.assertRaises(m.Problem):
                self.act('pair', address=addr)
        info = self.act('pair', address='192.168.1.10')['phone']
        self.assertLessEqual(len(info['url']), 60)
        listener = self.monitor.phone
        code = info['url'].split('#')[1]
        self.assertEqual(request(listener, '/api/pair', dict(code='wrong'))[0], 401)
        self.assertEqual(request(listener, '/api/phone', bearer=auth)[0], 401)
        status, receipt = request(listener, '/api/pair', dict(code=code))
        self.assertEqual(status, 200)
        token = receipt['token']
        self.assertEqual(request(listener, '/api/pair', dict(code=code))[0], 401)
        self.assertEqual(request(listener, '/api/action', {'action':'start'}, auth)[0], 404)
        for path in ('/', '/dashboard.html', '/dashboard.js', '/qr.js', '/monitor.py', '/api/state'):
            self.assertEqual(request(listener, path, bearer=token)[0], 404)
        self.now += 310
        self.monitor.tick()
        self.assertEqual(self.monitor.state()['phone']['url'], '')
        status, response = request(listener, '/api/phone', bearer=token)
        self.assertEqual(status, 200)
        for item in (auth, token, code, '"phone"', '"path"'):
            self.assertNotIn(item, json.dumps(response))
        self.assertFalse(self.act('revoke')['phone']['active'])
        self.assertTrue(listener.closed)
        self.assertEqual(request(listener, '/api/phone', bearer=token)[0], 401)
        self.act('pair', address='192.168.1.10')
        new = self.monitor.phone
        self.assertEqual(request(new, '/api/phone', bearer=token)[0], 401)
        self.now += 300
        self.monitor.tick()
        self.assertTrue(new.closed)
        self.assertIsNone(self.monitor.phone)

    def test_phone_address_is_public_landing_page_not_credentials(self):
        info = self.act('pair', address='192.168.1.10')['phone']
        listener = self.monitor.phone
        self.assertEqual(info['testAddress'], 'http://192.168.1.10:54321/phone')
        self.assertEqual(info['startedAt'], m.iso(self.now))
        self.assertFalse(info['pageReached'])
        self.assertEqual(request(listener, '/phone', host='wrong.invalid')[0], 403)
        self.assertEqual(request(listener, '/phone.js')[0], 200)
        self.assertFalse(self.monitor.state()['phone']['pageReached'])
        self.now += 12
        self.assertEqual(request(listener, '/phone')[0], 200)
        seen = self.monitor.state()['phone']
        self.assertTrue(seen['pageReached'])
        self.assertFalse(seen['paired'])
        self.assertEqual(seen['url'], info['url'])
        self.assertEqual(request(listener, '/api/phone')[0], 401)
        self.act('pair', address='192.168.1.10')
        request(listener, '/phone')
        fresh = self.monitor.state()['phone']
        self.assertFalse(fresh['pageReached'])
        code = fresh['url'].split('#')[1]
        self.assertEqual(request(self.monitor.phone, '/api/pair', dict(code=code))[0], 200)
        paired = self.monitor.state()['phone']
        self.assertTrue(paired['paired'])
        self.assertEqual(paired['testAddress'], '')
        self.assertFalse(paired['pageReached'])
        self.assertIsNone(paired['startedAt'])
        self.assertNotIn(code, json.dumps(paired))

    def test_instance_lock(self):
        with m.single_instance(self.root):
            with self.assertRaises(m.AlreadyRunning):
                with m.single_instance(self.root):
                    self.fail('Second instance entered')
        with m.single_instance(self.root):
            pass

    def test_telegram_pair_revoke_and_new_events_only(self):
        fake = Mock()
        fake.state.return_value = dict(status='waiting', link='pair-link', message='Waiting',
                                       code='pair-code', secret='private-credential')
        self.monitor.alerts = fake
        self.act('start')
        self.act('complete')
        body = dict(action='telegramPair', token='private-credential')
        status, _ = request(self.dashboard, '/api/action', body)
        self.assertEqual(status, 401)
        fake.pair.assert_not_called()
        status, data = request(self.dashboard, '/api/action', body, self.monitor.token)
        self.assertEqual(status, 200)
        fake.pair.assert_called_once_with('private-credential')
        self.assertEqual(data['telegram']['code'], 'pair-code')
        self.assertNotIn('private-credential', json.dumps(data))
        self.act('start', device='printer')
        self.act('fault', device='printer')
        self.act('start', device='furnace')
        self.now += 46
        self.monitor.tick()
        self.monitor.tick()
        notices = [event for call in fake.observe.call_args_list for event in call.args[0]]
        self.assertEqual([(e['device'], e['kind']) for e in notices], [('furnace','complete'), ('printer','fault')])
        self.assertEqual(set(notices[0]), {'id', 'device', 'type', 'kind', 'at', 'mode', 'runId'})
        phone = json.dumps(self.monitor.state(public=True))
        self.assertNotIn('telegram', phone)
        self.assertNotIn('pair-code', phone)
        self.act('telegramRevoke')
        fake.revoke.assert_called_once()

    def test_added_machines_keep_distinct_state_history_and_public_readings(self):
        self.assertEqual(self.monitor.readings, [])
        self.assertEqual(self.monitor.state()['serviceAlerts'], [])
        fake = Mock()
        fake.state.return_value = dict(status='off')
        self.monitor.alerts = fake
        ids = []
        for kind in ('mill', 'printer', 'furnace', 'other', 'mill'):
            row = self.act('add', type=kind, name='Bench '+str(len(ids)), mode='simulation', duration=11)
            ids.append(row['addedDevice'])
        self.assertEqual(ids,['mill-2', 'printer-2', 'furnace-2', 'other-1', 'mill-3'])
        for device in ids:
            self.act('start', device=device)
        self.act('pause', device='mill-2')
        self.now += 15
        self.monitor.tick()
        events = fake.observe.call_args.args[0]
        self.assertEqual({(e['device'],e['type']) for e in events},
                         {(key,key.partition('-')[0]) for key in ids[1:]})
        self.assertEqual(self.monitor.readings[-1], dict(id='mill-3', type='mill', name='Bench 4',
                         mode='simulation', status='complete', progress=100))
        self.monitor.service_alerts = [dict(id='test',kind='maintenance',device='mill-2')]
        self.assertEqual(self.monitor.state(public=True)['serviceAlerts'], self.monitor.service_alerts)
        self.monitor.close()
        self.start()
        data = self.monitor.state()
        self.assertEqual([d['id'] for d in data['devices']], list(m.MACHINES)+ids)
        self.assertEqual(data['totals']['complete'],4)
        self.assertEqual(data['devices'][3]['status'],'paused')
        self.assertEqual(data['devices'][0]['status'],'idle')
        state = self.act('configure', device='other-1', type='other', name='Autoclave', mode='simulation')
        self.assertEqual(state['devices'][6]['machine']['name'],'Autoclave')
        with self.assertRaises(m.Problem):
            self.act('configure', device='other-1', type='mill', name='Autoclave', mode='simulation')

    def test_add_file_validation_retries_and_duplicate_sources(self):
        path = self.root/'added.json'
        path.write_text(json.dumps(dict(runId='JOB',status='complete',progress=100,updatedAt=m.iso(self.now))))
        data = dict(name='Extra mill', type='mill', mode='file', path=str(path))
        self.assertEqual(self.act('add', **data)['devices'][-1]['status'],'complete')
        self.monitor.tick()
        self.assertNotIn(str(path), json.dumps(self.monitor.readings))
        self.assertEqual(self.monitor.state()['totals']['complete'],1)
        for change in ({}, {'name':'Another mill'}, {'name':' extra MILL ', 'mode':'simulation'},
                       {'name':'New', 'device':'mill', 'mode':'simulation'},
                       {'name':'New', 'type':'bad', 'mode':'simulation'},
                       {'name':'New', 'path':'remote.txt'}):
            with self.assertRaises(m.Problem):
                self.act('add', **dict(data, **change))
        with self.assertRaises(m.Problem):
            self.act('configure', device='mill', **dict(data,name='Original mill'))
        self.assertEqual(len(self.monitor.state()['devices']),4)

    def test_http_multilingual_devices_and_history_fit_desktop_response(self):
        private_detail = 'Я' * 240
        path = 'C:/' + '札' * 1016 + '.json'
        with self.monitor.db:
            for device in m.MACHINES:
                machine = dict(m.MACHINES[device], mode='file', path=path, name='歯' * 64)
                self.monitor.persist(device, machine, m.reset(self.now))
            for index in range(60):
                self.monitor.record('file', dict(runId=str(index).zfill(64), status='fault',
                                                 updatedAt=m.iso(self.now)), 'mill', '歯' * 64)
        reading = dict(status='running', runId='X' * 64, progress=10, remaining=120, updatedAt=m.iso(self.now),
                       detail=private_detail)
        with patch.object(m, 'read_export', return_value=reading):
            server = self.dashboard
            content = (f'GET /api/state HTTP/1.1\r\nHost: {server.host}\r\n'
                       f'Authorization: Bearer {self.monitor.token}\r\n\r\n').encode()
            conn = FakeSocket(content)
            m.Handler(conn, ('127.0.0.1', 51200), server)
            payload = conn.output.getvalue().split(b'\r\n\r\n', 1)[1]
            self.assertLess(len(payload), 65536)
            self.assertIn('歯'.encode('utf-8'), payload)
            self.assertEqual(len(json.loads(payload)['events']), 60)
        status, result = request(self.dashboard, '/api/action', {'action': 'revoke'}, self.monitor.token)
        self.assertEqual(status, 200)
        self.assertEqual(result['machine'], result['devices'][0]['machine'])
        self.assertEqual([r['id'] for r in result['devices']], ['mill', 'printer', 'furnace'])
        self.assertIn('totals', result)
        self.assertIn('telegram', result)

    def test_parent_ends_and_ready_removed(self):
        run_dir = self.root / 'service'
        ready = run_dir / 'ready.txt'
        class LocalOnly(FakeListener):
            def __enter__(self):
                return self
            def __exit__(self, *args):
                self.server_close()
            def handle_request(self):
                pass
        output = StringIO()
        def stop_when_ready(stop):
            self.observed = ready.read_text(encoding='ascii')
            stop.set()
        with patch.object(m, 'Server', LocalOnly), patch.object(m, 'parent_watch', stop_when_ready), redirect_stdout(output):
            m.run(run_dir, 0, True)
        self.assertEqual(output.getvalue().strip(), 'READY ' + self.observed)
        self.assertTrue(self.observed.startswith('http://127.0.0.1:54321/#'))
        self.assertFalse(ready.exists())
        stop = m.threading.Event()
        with patch.object(m.sys, 'stdin', SimpleNamespace(buffer=BytesIO(b''))):
            m.parent_watch(stop)
        self.assertTrue(stop.is_set())


if __name__ == '__main__':
    unittest.main()
