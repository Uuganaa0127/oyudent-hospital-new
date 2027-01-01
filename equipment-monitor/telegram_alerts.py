"""Opt-in Telegram delivery for a single privately paired Windows user."""
from collections import deque
import ctypes
from ctypes import wintypes
from datetime import datetime
import http.client
import json
import os
import re
import secrets
import ssl
import threading
import time

TOKEN = re.compile(r'[0-9]{5,16}:[A-Za-z0-9_-]{30,100}')
DEVICES = {'mill': 'Milling machine', 'printer': '3D printer', 'furnace': 'Sintering furnace', 'other': 'Equipment'}
DEVICE_ID = re.compile(r'(mill|printer|furnace|other)(?:-([1-9][0-9]{0,4}))?')
ALERT_ID = re.compile(r'[a-f0-9]{32}')
KINDS = {'complete': 'Cycle complete', 'fault': 'Fault detected'}


class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.c_void_p)]


def _dpapi(value, decrypt=False):
    """Windows DPAPI, current user only, no UI and no plaintext fallback."""
    if os.name != 'nt':
        raise OSError('Windows user protection is required.')
    lib = ctypes.WinDLL('crypt32', use_last_error=True)
    fn = lib.CryptUnprotectData if decrypt else lib.CryptProtectData
    fn.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                   ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    fn.restype = wintypes.BOOL
    free = ctypes.WinDLL('kernel32').LocalFree
    free.argtypes = [ctypes.c_void_p]
    free.restype = ctypes.c_void_p
    buf = ctypes.create_string_buffer(value)
    src, dst = Blob(len(value), ctypes.addressof(buf)), Blob()
    try:
        if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dst)):
            raise OSError('Windows credential protection unavailable.')
        return ctypes.string_at(dst.data, dst.size)
    finally:
        ctypes.memset(ctypes.addressof(buf), 0, len(buf))
        if dst.data:
            ctypes.memset(dst.data, 0, dst.size)
            free(dst.data)


def _request(token, method, body):
    if not TOKEN.fullmatch(token) or method not in ('getMe', 'getUpdates', 'sendMessage'):
        raise ValueError()
    conn = http.client.HTTPSConnection('api.telegram.org', timeout=9, context=ssl.create_default_context())
    try:
        conn.request('POST', '/bot' + token + '/' + method, json.dumps(body).encode(),
                     {'Content-Type': 'application/json', 'Connection': 'close'})
        response = conn.getresponse()
        if response.status != 200:
            raise OSError()
        result = json.loads(response.read(1048576))
        if result.get('ok') is not True:
            raise OSError()
        return result['result']
    finally:
        conn.close()


def _device(event):
    device = DEVICE_ID.fullmatch(event['device'])
    if not device or event.get('type', device[1]) != device[1]:
        raise ValueError()
    return DEVICES[device[1]] + (' ' + device[2] if device[2] else '')


def _text(event):
    # No free text, case identifiers, file names or exporter messages.
    mode = {'file': 'Machine', 'simulation': 'Simulation'}[event['mode']]
    at = datetime.fromisoformat(event['at']).astimezone().strftime('%Y-%m-%d %H:%M %z')
    return 'Oyudent lab · ' + mode + '\n' + _device(event) + ' · ' + KINDS[event['kind']] + '\n' + at


def _service_line(item):
    # Explicit projection only. In particular, never use plan or material names,
    # free-form notes, export paths, machine names, lot codes or patient records.
    if not ALERT_ID.fullmatch(item['id']):
        raise ValueError()
    if item['kind'] == 'maintenance':
        mode = {'simulation': 'Demo', 'file': 'Machine'}[item['mode']]
        return f"Maintenance due · {_device(item)} · {mode}"
    if item['kind'] == 'low_stock' and item['mode'] == 'stock':
        qty, minimum = item['quantity'], item['minimum']
        if any(type(n) is not int or n < 0 or n > 2**53-1 for n in (qty, minimum)):
            raise ValueError()
        return f"Low stock #{item['id'][:6].upper()} · {qty} usable · Minimum {minimum}"
    raise ValueError()


class TelegramAlerts:
    def __init__(self, directory, request=_request, protect=_dpapi):
        self._path = directory / 'telegram.dpapi'
        self._call, self._protect = request, protect
        self._lock = threading.Condition()
        self._stop = False
        self._generation = 0
        self._seen = 0
        self._pending = deque()
        self._services = None
        self._delivered = set()
        self._service_after = 0
        self._backoff = 30
        self._token = self._chat = self._code = self._link = ''
        self._status, self._message = 'off', ''
        try:
            if self._path.exists():
                if self._path.is_symlink() or self._path.stat().st_size > 2*1024*1024:
                    raise ValueError()
                item = json.loads(protect(self._path.read_bytes(), decrypt=True))
                if not TOKEN.fullmatch(item['token']) or type(item['chat']) is not int or item['chat'] < 1:
                    raise ValueError()
                delivered = item.get('delivered', [])
                if not isinstance(delivered, list) or not all(ALERT_ID.fullmatch(key) for key in delivered):
                    raise ValueError()
                self._delivered = set(delivered)
                self._token, self._chat, self._status = item['token'], item['chat'], 'active'
        except Exception:
            self._fail('Could not read the saved pairing. Disconnect and pair again.')
        self._worker = threading.Thread(target=self._run, name='lab-notifications', daemon=True)
        self._worker.start()

    def state(self):
        with self._lock:
            return dict(status=self._status, message=self._message, link=self._link, code=self._code)

    def _fail(self, message):
        self._token = self._chat = self._link = self._code = ''
        self._status, self._message = 'error', message
        self._pending.clear()
        self._delivered.clear()
        self._service_after = 0
        self._backoff = 30

    def pair(self, token):
        with self._lock:
            if self._status not in ('off', 'error') or self._path.exists():
                return
            if not isinstance(token, str) or not TOKEN.fullmatch(token):
                self._fail('Check the token format.')
                return
            self._generation += 1
            self._token, self._status, self._message = token, 'connecting', ''
            self._lock.notify_all()

    def revoke(self):
        with self._lock:
            self._generation += 1
            self._fail('')
            try:
                self._path.unlink(missing_ok=True)
                self._status = 'off'
            except OSError:
                self._message = 'Saved pairing could not be removed. Disconnect again before restarting.'
            self._lock.notify_all()

    def observe(self, events):
        with self._lock:
            for event in reversed(events):
                identity = event['id']
                if identity <= self._seen:
                    continue
                self._seen = identity
                if self._status != 'active' or self._stop:
                    continue
                try:
                    self._pending.append(_text(event))
                except (KeyError, TypeError, ValueError, OverflowError):
                    self._message = 'Skipped an invalid event.'
                if len(self._pending) > 120:
                    self._pending.popleft()
                    self._message = 'Alert queue full. Check the activity list.'
            if self._pending:
                self._lock.notify_all()

    def observe_services(self, alerts):
        """Replace the active Hospital snapshot, without queuing repeat readings."""
        current = {}
        for item in alerts:
            try:
                line = _service_line(item)
                current[item['id']] = line
            except (KeyError, TypeError, ValueError):
                continue
        with self._lock:
            if self._stop or current == self._services:
                return
            self._delivered.intersection_update(current)
            self._services = current
            self._lock.notify_all()

    def close(self):
        with self._lock:
            self._stop = True
            self._generation += 1
            self._pending.clear()
            self._lock.notify_all()
        self._worker.join(timeout=0.4)

    def _save_pairing(self, token, chat_id, delivered):
        # The encrypted acknowledgement set contains only active opaque IDs.
        payload = dict(token=token, chat=chat_id, delivered=sorted(delivered))
        data = self._protect(json.dumps(payload).encode())
        if len(data) > 2*1024*1024:
            raise ValueError()
        tmp = self._path.with_suffix('.'+secrets.token_hex(8)+'.tmp')
        try:
            with tmp.open('xb') as stream:
                stream.write(data)
            tmp.replace(self._path)
        finally:
            tmp.unlink(missing_ok=True)

    def _pair_private(self, generation, token):
        profile = self._call(token, 'getMe', {})
        username = profile['username']
        if not profile['is_bot'] or not re.fullmatch('[a-zA-Z0-9_]{5,32}', username):
            raise ValueError()
        code = secrets.token_urlsafe(16)
        deadline = time.monotonic() + 300
        with self._lock:
            if generation != self._generation:
                return
            self._link = 'https://t.me/' + username + '?start=' + code
            self._status, self._code = 'waiting', code
        offset = 0
        while time.monotonic() < deadline:
            with self._lock:
                if generation != self._generation:
                    return
            updates = self._call(token, 'getUpdates', dict(offset=offset, timeout=4,
                                                         allowed_updates=['message'], limit=20))
            for update in updates:
                offset = max(offset, update['update_id'] + 1)
                msg = update.get('message', {})
                chat, author = msg.get('chat', {}), msg.get('from', {})
                chat_id = chat.get('id')
                if (chat.get('type') != 'private' or type(chat_id) is not int or chat_id < 1
                        or author.get('id') != chat_id or author.get('is_bot') is not False
                        or msg.get('text') != '/start ' + code):
                    continue
                with self._lock:
                    if generation != self._generation:
                        return
                    if time.monotonic() >= deadline:
                        self._fail('Pairing expired. Start again.')
                        return
                    self._save_pairing(token, chat_id, set())
                    self._status, self._chat = 'active', chat_id
                    self._link = self._code = ''
                    return
            with self._lock:
                self._lock.wait_for(lambda: generation != self._generation, timeout=.3)
        with self._lock:
            if generation == self._generation:
                self._fail('Pairing expired. Start again.')

    def _run(self):
        while True:
            with self._lock:
                batch = []
                while not self._stop and self._status != 'connecting' and not self._pending:
                    delay = None
                    if self._status == 'active' and self._services is not None:
                        if len(self._services) > len(self._delivered):
                            delay = self._service_after - time.monotonic()
                            if delay <= 0:
                                # Coalesce simultaneous changes in one short notification.
                                batch = [k for k in self._services if k not in self._delivered][:24]
                                break
                    self._lock.wait(timeout=delay)
                if self._stop:
                    return
                generation, token, chat = self._generation, self._token, self._chat
                send = self._pending.popleft() if self._pending else None
                if batch:
                    lines = [self._services[key] for key in batch]
                    send = 'Oyudent Hospital\n' + '\n'.join(lines) + '\nOpen Hospital for details.'
            try:
                if send is None:
                    self._pair_private(generation, token)
                else:
                    self._call(token, 'sendMessage', {'chat_id': chat, 'text': send})
                    if batch:
                        with self._lock:
                            if generation != self._generation:
                                continue
                            self._delivered.update(k for k in batch if k in self._services)
                            self._service_after = time.monotonic() + 1
                            self._backoff = 30
                            self._message = ''
                            try:
                                self._save_pairing(token, chat, self._delivered)
                            except Exception:
                                self._message = 'Alert delivered. Could not save its status for restart.'
            except Exception:
                # Never echo URLs, credentials or server response bodies.
                with self._lock:
                    if generation == self._generation:
                        if send is None:
                            self._fail('Check the token, network, bot polling and Windows user profile.')
                        elif batch:
                            self._message = 'Service alert unconfirmed. Retrying while it remains active.'
                            self._service_after = time.monotonic() + self._backoff
                            self._backoff = min(600, self._backoff*2)
                        else:
                            self._message = 'An alert could not be confirmed. Review lab activity.'
