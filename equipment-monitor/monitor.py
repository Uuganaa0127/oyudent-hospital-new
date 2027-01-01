"""Local Oyudent lab monitor. No commands are sent to equipment."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
import json
import math
import os
from pathlib import Path
import re
import secrets
import sqlite3
import sys
import threading
import time

ROOT = Path(__file__).resolve().parent
# The Windows embeddable interpreter intentionally does not add this directory.
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
PRIVATE = tuple(map(IPv4Network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))
MAX_BYTES = 16384
PAIR_SECONDS = 300
STALE_SECONDS = 90
DEFAULT_MACHINE = dict(name='Lab mill 01', type='mill', mode='simulation', path='', duration=45)
MACHINES = {
    'mill': DEFAULT_MACHINE,
    'printer': dict(DEFAULT_MACHINE, name='3D printer 01', type='printer'),
    'furnace': dict(DEFAULT_MACHINE, name='Sintering furnace 01', type='furnace'),
}
STATUS = {'idle', 'running', 'paused', 'complete', 'fault'}
LABELS = dict(idle='Ready to simulate a cycle.', running='Simulation in progress.',
              paused='Simulation paused.', complete='Simulated cycle completed.',
              fault='Simulated fault. Check the demo before resetting.')
STATIC = {
    '/brand.svg': 'image/svg+xml', '/monitor.css': 'text/css; charset=utf-8',
    '/Inter-OFL.txt': 'text/plain; charset=utf-8',
    **{f'/Inter-{weight}.ttf': 'font/ttf' for weight in (400, 500, 600, 700)},
}


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def check(condition, message='Invalid request.', status=400):
    if not condition:
        raise Problem(message, status)


def iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def is_lan(address):
    try:
        return any(IPv4Address(address) in net for net in PRIVATE)
    except ValueError:
        return False


def addresses():
    """Inspect the local interface table, without probes, DNS or outbound sockets."""
    result = set()
    try:
        if os.name == 'nt':
            import ctypes
            get_table = ctypes.WinDLL('iphlpapi').GetIpAddrTable
            size = ctypes.c_ulong()
            if get_table(None, ctypes.byref(size), False) != 122:  # ERROR_INSUFFICIENT_BUFFER
                return []
            table = ctypes.create_string_buffer(size.value)
            if get_table(table, ctypes.byref(size), False):
                return []
            # MIB_IPADDRTABLE: DWORD count, then 24-byte MIB_IPADDRROW records.
            for i in range(int.from_bytes(table[:4], 'little')):
                offset = 4 + i * 24
                flags = int.from_bytes(table[offset+22:offset+24], 'little')
                if not flags & (0x40 | 0x80):  # disconnected or deleted
                    result.add(str(IPv4Address(table[offset:offset+4])))
        elif sys.platform.startswith('linux'):
            import fcntl
            import socket
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as local:
                for _, name in socket.if_nameindex():
                    try:
                        buf = fcntl.ioctl(local, 0x8915, name.encode()[:15].ljust(256, b'\0'))
                        result.add(socket.inet_ntoa(buf[20:24]))
                    except OSError:
                        continue
    except (OSError, ValueError):
        return []
    return sorted(filter(is_lan, result))


def local_file(raw):
    """Do not read UNC paths, mapped drives, devices, or symlinked paths."""
    check(isinstance(raw, str) and 1 <= len(raw) <= 1024 and raw.isprintable(),
          'Choose a local JSON status file.')
    path = Path(raw)
    check(path.is_absolute() and path.suffix.lower() == '.json' and '..' not in path.parts
          and not raw.startswith(('\\\\', '//')), 'Use an absolute local .json path.')
    if os.name == 'nt':
        import ctypes
        check(re.fullmatch('[A-Za-z]:', path.drive) and ':' not in raw[2:]
              and ctypes.WinDLL('kernel32').GetDriveTypeW(path.anchor) in (2, 3, 6),
              'Choose a local drive, not a network share.')
    for part in reversed([path, *path.parents]):
        check(not part.is_symlink() and not part.is_junction(), 'Use a direct file path.')
    return path


def configure(body, old):
    check(set(body) <= {'action', 'name', 'type', 'mode', 'path', 'duration'})
    name = body.get('name')
    check(isinstance(name, str) and 1 <= len(name.strip()) <= 64 and name.isprintable()
          and not any(char in name for char in '/\\<>'), 'Enter a machine name of up to 64 characters.')
    mode, kind = body.get('mode'), body.get('type')
    check(kind in ('mill', 'printer', 'furnace', 'other') and mode in ('simulation', 'file'),
          'Choose a machine type and data source.')
    duration = body.get('duration', old['duration'])
    check(type(duration) is int and 10 <= duration <= 86400, 'Set the cycle to 10–86400 seconds.')
    path = str(local_file(body.get('path'))) if mode == 'file' else ''
    return dict(name=name.strip(), type=kind, mode=mode, path=path, duration=duration)


def read_export(raw, now):
    path = local_file(raw)
    check(path.is_file())
    with path.open('rb') as stream:
        payload = stream.read(MAX_BYTES + 1)
    check(len(payload) <= MAX_BYTES)
    obj = json.loads(payload.decode('utf-8-sig'))
    check(isinstance(obj, dict) and set(obj) <= {'runId', 'status', 'progress', 'updatedAt', 'remaining', 'detail'})
    status, run = obj.get('status'), obj.get('runId')
    check(isinstance(status, str) and status in STATUS and isinstance(run, str))
    check((status == 'idle' and not run) or re.fullmatch(r'[a-zA-Z0-9_.-]{1,64}', run))
    pct, left = obj.get('progress'), obj.get('remaining')
    check(type(pct) in (float, int) and 0 <= pct <= 100)
    check(left is None or (type(left) is int and 0 <= left <= 31536000))
    check(status != 'complete' or (pct == 100 and left in (0, None)))
    detail = obj.get('detail', '')
    check(isinstance(detail, str) and detail.isprintable() and len(detail) <= 240)
    updated = obj.get('updatedAt')
    check(isinstance(updated, str) and 'T' in updated)
    stamp = datetime.fromisoformat(updated)
    check(stamp.tzinfo is not None)
    age = now - stamp.timestamp()
    check(age >= -30)
    if age > STALE_SECONDS:
        return offline('No fresh machine update for 90 seconds.', iso(stamp.timestamp()))
    return dict(status=status, runId=run, progress=pct, remaining=left, updatedAt=iso(stamp.timestamp()),
                detail=detail or 'Read-only machine export.')


def offline(message, updated=None):
    return dict(status='offline', runId='', progress=0, remaining=None, updatedAt=updated, detail=message)


def reset(now):
    return dict(status='idle', runId='', elapsed=0.0, since=now)


def telegram_service(directory):
    from telegram_alerts import TelegramAlerts
    return TelegramAlerts(directory)


class Monitor:
    """One serialized writer for clock ticks, actions and incoming machine exports."""
    def __init__(self, database, alerts=None, *, assets=ROOT):
        self.assets = Path(assets).resolve()
        self.lock = threading.RLock()
        self.token = secrets.token_urlsafe(32)
        self.phone = None
        self.code = self.paired = ''
        self.expires = 0
        self.db = sqlite3.connect(database, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.initialize()
        self.alerts = alerts
        # The authenticated hospital worker supplies the phone-safe projection.
        self.service_alerts = []
        self.readings = []
        self.observed = self.last_event()

    def last_event(self):
        return self.db.execute('SELECT COALESCE(MAX(id),0) FROM events').fetchone()[0]

    def initialize(self):
        # Upgrade the original single-device schema atomically, preserving event IDs,
        # the configured machine and its in-flight simulation.
        with self.db:
            self.db.execute('BEGIN IMMEDIATE')
            legacy = self.db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='device'").fetchone()
            if legacy:
                old = self.db.execute("SELECT machine,simulation FROM device WHERE id=1").fetchone()
                self.db.execute('ALTER TABLE events RENAME TO prior_events')
            self.db.execute("""CREATE TABLE IF NOT EXISTS devices (
                id TEXT PRIMARY KEY, machine TEXT NOT NULL, simulation TEXT NOT NULL)""")
            self.db.execute("""CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY, device TEXT NOT NULL, name TEXT NOT NULL,
                mode TEXT NOT NULL, runId TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL,
                message TEXT NOT NULL, UNIQUE(device,mode,runId,kind))""")
            if legacy:
                machine = json.loads(old['machine']) if old else DEFAULT_MACHINE
                key = machine['type']
                if old:
                    self.db.execute("INSERT INTO devices VALUES(?,?,?)", (key, old['machine'], old['simulation']))
                self.db.execute("""INSERT INTO events(id,device,name,mode,runId,kind,at,message)
                    SELECT id,?,?,mode,runId,kind,at,message FROM prior_events""", (key, machine['name']))
                self.db.execute('DROP TABLE prior_events')
                self.db.execute('DROP TABLE device')
            self.db.execute('CREATE INDEX IF NOT EXISTS daily_events ON events(device,mode,at,kind)')
            for key, machine in MACHINES.items():
                self.db.execute("INSERT OR IGNORE INTO devices VALUES(?,?,?)",
                                (key, json.dumps(machine), json.dumps(reset(time.time()))))

    def close(self):
        with self.lock:
            self.revoke()
            self.db.close()
            if self.alerts is not None:
                self.alerts.close()

    def revoke(self):
        listener, self.phone = self.phone, None
        self.code = self.paired = ''
        self.expires = 0
        if listener:
            listener.shutdown()
            listener.server_close()

    def activate(self, address, now):
        check(address in addresses() and is_lan(address), 'Choose a private network address on this PC.')
        self.revoke()
        try:
            listener = Server((address, 0), self, lan=True)
        except OSError:
            raise Problem('Cannot open this local network address.', 409) from None
        # Keep reachability on this listener only. A preview request is not a pairing.
        listener.page_reached = False
        self.phone = listener
        self.code = secrets.token_urlsafe(16)
        self.expires = now + PAIR_SECONDS
        threading.Thread(target=listener.serve_forever, args=(0.15,), daemon=True).start()

    def expire(self, now):
        if self.code and now >= self.expires:
            self.revoke()

    def phone_request(self, listener, code=None, auth=''):
        with self.lock:
            self.expire(time.time())
            check(listener is not None and listener is self.phone, 'Pair this phone again.', 401)
            if code is not None:
                check(isinstance(code, str) and code.isascii() and self.code
                      and secrets.compare_digest(code, self.code), 'This pairing code is invalid or expired.', 401)
                self.code, self.expires = '', 0
                self.paired = secrets.token_urlsafe(32)
                return dict(token=self.paired)
            check(self.paired and authorized(auth, self.paired), 'Pair this phone again.', 401)
            return self.state(public=True)

    def phone_info(self):
        address = f'http://{self.phone.host}/phone' if self.phone and self.code else ''
        return dict(active=bool(self.phone), paired=bool(self.paired), addresses=addresses(),
                    url=f'{address}#{self.code}' if address else '', testAddress=address,
                    pageReached=bool(address and self.phone.page_reached),
                    startedAt=iso(self.expires - PAIR_SECONDS) if address else None,
                    expiresAt=iso(self.expires) if self.code else None)

    def record(self, mode, data, device='mill', name=None):
        kind = data['status']
        if kind in ('fault', 'complete'):
            message = ('Simulated cycle' if mode == 'simulation' else 'Machine cycle')
            message += ' completed.' if kind == 'complete' else ' reported a fault.'
            self.db.execute("""INSERT INTO events(device,name,mode,runId,kind,at,message) VALUES(?,?,?,?,?,?,?)
                               ON CONFLICT(device,mode,runId,kind) DO NOTHING""",
                            (device, name or MACHINES[device]['name'], mode,
                             data['runId'], kind, data['updatedAt'], message))

    def device_rows(self):
        # The legacy desktop API aliases the first device to the original mill,
        # even when the first row migrated was a printer or furnace.
        rows = self.db.execute("""SELECT id,machine,simulation FROM devices
            ORDER BY CASE id WHEN 'mill' THEN 1 WHEN 'printer' THEN 2 WHEN 'furnace' THEN 3 ELSE 4 END,rowid""")
        return {row['id']: row for row in rows}

    def unique_configuration(self, candidate, current=None):
        for device, row in self.device_rows().items():
            if device == current:
                continue
            machine = json.loads(row['machine'])
            check(candidate['name'].casefold() != machine['name'].casefold(),
                  'That machine name is already in use. Choose a distinct name.', 409)
            if candidate['mode'] == machine['mode'] == 'file':
                check(Path(candidate['path']) != Path(machine['path']),
                      'That status file is already monitored. Use a separate file for each machine.', 409)

    def add_machine(self, body, now):
        machine = configure(body, DEFAULT_MACHINE)
        self.unique_configuration(machine)
        kind = machine['type']
        # Reuse neither the default slots nor the history of a different machine.
        sequence = 2 if kind in MACHINES else 1
        keys = self.device_rows()
        while f'{kind}-{sequence}' in keys:
            sequence += 1
        device = f'{kind}-{sequence}'
        self.db.execute('INSERT INTO devices VALUES(?,?,?)',
                        (device, json.dumps(machine), json.dumps(reset(now))))
        return device

    def snapshot(self, now, device, row=None):
        if row is None:
            row = self.db.execute('SELECT machine,simulation FROM devices WHERE id=?', (device,)).fetchone()
        check(row is not None, 'Choose a known machine.')
        machine, sim = json.loads(row['machine']), json.loads(row['simulation'])
        if machine['mode'] == 'file':
            try:
                data = read_export(machine['path'], now)
            except (Problem, OSError, ValueError, OverflowError, RecursionError):
                data = offline('Cannot read a valid local machine status file.')
        else:
            duration = machine['duration']
            elapsed = sim['elapsed']
            if sim['status'] == 'running':
                elapsed += max(0, now - sim['since'])
                if elapsed >= duration:
                    end = sim['since'] + duration - sim['elapsed']
                    elapsed = duration
                    sim.update(status='complete', elapsed=duration, since=end)
                    self.persist(device, machine, sim)
            data = dict(status=sim['status'], runId=sim['runId'], remaining=math.ceil(duration - elapsed),
                        progress=100 if elapsed >= duration else math.floor(elapsed * 100 / duration),
                        detail=LABELS[sim['status']], updatedAt=iso(now if sim['status']=='running' else sim['since']))
        self.record(machine['mode'], data, device, machine['name'])
        return machine, sim, data

    def persist(self, device, machine, sim):
        self.db.execute('UPDATE devices SET machine=?,simulation=? WHERE id=?',
                        (json.dumps(machine), json.dumps(sim), device))

    def tick(self):
        with self.lock:
            now = time.time()
            self.expire(now)
            readings = []
            with self.db:
                for key, row in self.device_rows().items():
                    machine, _, data = self.snapshot(now, key, row)
                    readings.append(dict(id=key, type=machine['type'], name=machine['name'], mode=machine['mode'],
                                         progress=data['progress'], status=data['status']))
            self.readings = readings
            # Only notify after the insert commits. Device names, exporter detail
            # and file paths never enter the optional notification queue.
            if self.alerts is not None:
                rows = self.db.execute("""SELECT id,device,kind,at,mode,runId FROM events
                                          WHERE id>? ORDER BY id DESC""", (self.observed,))
                events = [dict(row, type=row['device'].partition('-')[0]) for row in rows]
                self.alerts.observe(events)
                if events:
                    self.observed = events[0]['id']

    def telegram_info(self):
        if self.alerts is None:
            return dict(status='off', link='', message='', code='')
        info = self.alerts.state()
        return {key: info.get(key, '') for key in ('status', 'link', 'message', 'code')}

    def state(self, public=False):
        with self.lock, self.db:
            now = time.time()
            self.expire(now)
            day_start = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0)
            day_end = day_start + timedelta(days=1)
            devices = []
            for key, row in self.device_rows().items():
                machine, _, data = self.snapshot(now, key, row)
                item = dict(data, id=key)
                if public:
                    # Explicit projection for every device and the legacy alias.
                    item['machine'] = {k: machine[k] for k in ('name', 'type', 'mode', 'duration')}
                    if machine['mode'] == 'file':
                        item['detail'] = ('Machine data unavailable.' if data['status'] == 'offline'
                                          else 'Read-only machine export.')
                else:
                    item.update(machine=machine, totals=dict(complete=0, fault=0))
                devices.append(item)
            rows = self.db.execute('SELECT id,device,name,kind,mode,at,runId,message FROM events ORDER BY id DESC LIMIT 60')
            events = [dict(r, type=r['device'].partition('-')[0]) for r in rows]
            result = dict(devices[0], devices=devices, now=iso(now), events=events,
                          serviceAlerts=[dict(alert) for alert in self.service_alerts])
            if not public:
                begin, end = iso(day_start.timestamp()), iso(day_end.timestamp())
                for item in devices:
                    item['totals'].update(self.db.execute(
                        'SELECT kind, COUNT(*) FROM events WHERE device=? AND mode=? AND at>=? AND at<? GROUP BY kind',
                        (item['id'], item['machine']['mode'], begin, end)))
                totals = {kind: sum(row['totals'][kind] for row in devices) for kind in ('complete', 'fault')}
                result.update(phone=self.phone_info(), totals=totals, telegram=self.telegram_info())
            return result

    def action(self, body):
        check(isinstance(body, dict))
        op = body.get('action')
        with self.lock:
            now = time.time()
            self.expire(now)
            if op == 'pair':
                check(set(body) == {'action', 'address'})
                self.activate(body['address'], now)
            elif op == 'add':
                with self.db:
                    self.db.execute('BEGIN IMMEDIATE')
                    device = self.add_machine(body, now)
                return dict(self.state(), addedDevice=device)
            elif op == 'revoke':
                self.revoke()
            elif op in ('telegramPair', 'telegramRevoke'):
                check(self.alerts is not None, 'Telegram integration unavailable.', 503)
                if op == 'telegramPair':
                    token = body.get('token')
                    check(set(body) == {'action', 'token'} and isinstance(token, str)
                          and 1 <= len(token.strip()) <= 256, 'Enter a Telegram bot token.')
                    self.alerts.pair(token.strip())
                else:
                    check(set(body) == {'action'})
                    self.alerts.revoke()
                self.observed = self.last_event()
            else:
                explicit = 'device' in body
                body = dict(body)
                device = body.pop('device', 'mill')
                check(isinstance(device, str), 'Choose a known machine.')
                # Save any completed cycle before a subsequent action can reject or reset it.
                with self.db:
                    machine, sim, _ = self.snapshot(now, device)
                status = sim['status']
                if op == 'configure':
                    check(status not in ('running', 'paused'), 'Reset the simulated cycle before changing settings.', 409)
                    if explicit:
                        check(body.setdefault('type', machine['type']) == machine['type'],
                              'The selected machine type is fixed.')
                    machine = configure(body, machine)
                    self.unique_configuration(machine, device)
                    sim = reset(now)
                else:
                    check(machine['mode'] == 'simulation', 'File mode is read-only.', 409)
                    check(set(body) == {'action'})
                    valid = {'start': ('idle', 'complete'), 'pause': ('running',), 'resume': ('paused',),
                             'fault': ('running', 'paused'), 'complete': ('running', 'paused'), 'reset': STATUS}
                    check(isinstance(op, str) and op in valid, 'Unknown simulation action.')
                    check(status in valid[op], 'This action is no longer available. Refresh the machine.', 409)
                    if op == 'reset':
                        sim = reset(now)
                    elif op == 'start':
                        sim = dict(status='running', runId='SIM-' + secrets.token_hex(6).upper(), elapsed=0, since=now)
                    else:
                        if status == 'running':
                            sim['elapsed'] += max(0, now - sim['since'])
                        if op == 'complete':
                            sim['elapsed'] = machine['duration']
                        sim.update(since=now, status={'pause':'paused', 'resume':'running'}.get(op, op))
                with self.db:
                    self.persist(device, machine, sim)
                    self.snapshot(now, device)
            return self.state()


def authorized(header, token):
    return isinstance(header, str) and header.isascii() and secrets.compare_digest(header, 'Bearer ' + token)


class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True

    def __init__(self, address, monitor, lan=False):
        self.monitor, self.lan = monitor, lan
        super().__init__(address, Handler)
        self.host = f'{address[0]}:{self.server_port}'

    def server_bind(self):
        # HTTPServer's default reverse lookup is unnecessary on both interfaces.
        self.socket.bind(self.server_address)
        self.server_address = self.socket.getsockname()
        self.server_name, self.server_port = self.server_address

    def verify_request(self, request, client):
        return is_lan(client[0]) if self.lan else client[0] == '127.0.0.1'


class Handler(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, *args):
        pass

    def reply(self, status, payload, mime='application/json; charset=utf-8'):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "font-src 'self'; img-src 'self' data:; frame-ancestors 'none'; frame-src 'none'; "
                         "object-src 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(payload)

    def read_json(self):
        check(self.headers.get_content_type() == 'application/json', 'Send a JSON request.', 415)
        size = self.headers.get('Content-Length', '')
        check(re.fullmatch('[0-9]{1,5}', size) and 0 < int(size) <= MAX_BYTES, 'Invalid body size.', 413)
        payload = json.loads(self.rfile.read(int(size)).decode('utf-8'))
        check(isinstance(payload, dict), 'Expected a JSON object.')
        return payload

    def route(self):
        server = self.server
        m = server.monitor
        check(self.headers.get_all('Host') == [server.host] and
              self.headers.get_all('Origin') in (None, ['http://' + server.host]),
              'Wrong host or origin.', 403)
        check('Transfer-Encoding' not in self.headers and all(len(self.headers.get_all(name, [])) <= 1
              for name in ('Authorization', 'Content-Length', 'Content-Type')))
        path = self.path.partition('?')[0]
        auth = self.headers.get('Authorization', '')
        if path.startswith('/api/'):
            key = self.command + ' ' + path
            if server.lan:
                if key == 'POST /api/pair':
                    body = self.read_json()
                    check(set(body) == {'code'} and isinstance(body['code'], str))
                    return self.reply(200, m.phone_request(server, code=body['code']))
                if key == 'GET /api/phone':
                    return self.reply(200, m.phone_request(server, auth=auth))
            else:
                check(authorized(auth, m.token), 'Reopen the dashboard to reconnect.', 401)
                if key == 'GET /api/state':
                    return self.reply(200, m.state())
                if key == 'POST /api/action':
                    return self.reply(200, m.action(self.read_json()))
            raise Problem('Not found.', 404)
        check(self.command in ('GET', 'HEAD'), 'Method not allowed.', 405)
        page = 'phone' if server.lan else 'dashboard'
        if path == ('/phone' if server.lan else '/') or (not server.lan and path == '/dashboard.html'):
            name, mime = page + '.html', 'text/html; charset=utf-8'
        elif path == '/phone.js' or (not server.lan and path in ('/dashboard.js', '/qr.js')):
            name, mime = path[1:], 'text/javascript; charset=utf-8'
        elif path in STATIC:
            name, mime = path[1:], STATIC[path]
        else:
            raise Problem('Not found.', 404)
        asset = m.assets / name
        check(asset.is_file() and asset.resolve() == asset, 'Missing asset.', 404)
        self.reply(200, asset.read_bytes(), mime)
        if server.lan and self.command == 'GET' and path == '/phone':
            # Never record the requester, code, or headers. A stale response on an
            # old listener cannot change the status of a replacement QR.
            server.page_reached = True

    def handle_request(self):
        try:
            try:
                self.route()
            except Problem as error:
                self.reply(error.status, {'error': str(error)})
            except (ValueError, RecursionError, OverflowError):
                self.reply(400, {'error': 'Invalid data.'})
            except (sqlite3.Error, OSError):
                self.reply(503, {'error': 'Local storage unavailable.'})
        except (OSError, TimeoutError):
            pass

    do_POST = do_GET = do_HEAD = do_OPTIONS = do_DELETE = do_PUT = handle_request


class AlreadyRunning(Exception):
    pass


@contextmanager
def single_instance(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / 'service.lock').open('a+b') as handle:
        handle.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise AlreadyRunning from error
        yield


def parent_watch(stop):
    try:
        if sys.stdin is not None:
            while sys.stdin.buffer.read(1):
                pass
    finally:
        stop.set()


def run(directory, port, parent):
    with single_instance(directory):
        ready = directory / 'ready.txt'
        temporary = directory / 'ready.tmp'
        ready.unlink(missing_ok=True)
        stop = threading.Event()
        machine = Monitor(directory / 'monitor.sqlite', alerts=telegram_service(directory))
        try:
            with Server(('127.0.0.1', port), machine) as server:
                machine.tick()
                server.timeout = 0.20
                url = f'http://{server.host}/#{machine.token}'
                temporary.write_text(url, encoding='ascii')
                temporary.replace(ready)
                print('READY ' + url, flush=True)
                if parent:
                    threading.Thread(target=parent_watch, args=(stop,), daemon=True).start()
                next_tick = time.monotonic() + 1
                while not stop.is_set():
                    server.handle_request()
                    if time.monotonic() >= next_tick:
                        machine.tick()
                        next_tick = time.monotonic() + 1
        finally:
            ready.unlink(missing_ok=True)
            temporary.unlink(missing_ok=True)
            machine.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, required=True)
    parser.add_argument('--port', type=int, default=0)
    parser.add_argument('--parent', action='store_true', help='Exit on stdin EOF.')
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('Invalid port')
    os.umask(0o077)
    try:
        run(args.data.resolve(), args.port, args.parent)
    except AlreadyRunning:
        print('ALREADY_RUNNING', flush=True)
        return 2
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
