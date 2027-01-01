"""No real bot requests. Pair and deliver against an in-process test double."""
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from telegram_alerts import TelegramAlerts, _dpapi

TOKEN = '123456789:' + 'x' * 36
EVENT = dict(id=1, device='printer', kind='complete', mode='simulation', at='2027-01-01T10:17:00Z',
             name='private_name', runId='private_run', detail='private_detail')
CARE = dict(EVENT, id='01'*16, kind='maintenance', device='mill-2', type='mill', quantity=0, minimum=0)
LOW = dict(EVENT, id='abcdef'+'22'*13, kind='low_stock', mode='stock', device='', type='',
           quantity=2, minimum=6, material='private_material')


def wait(condition):
    end = time.monotonic() + 4
    while not condition():
        if time.monotonic() >= end:
            raise AssertionError('Timed out waiting for local worker.')
        time.sleep(.01)


def protect(data, decrypt=False):
    return data[::-1]


class Bot:
    def __init__(self):
        self.calls = []
        self.sent = []
        self.inbox = []
        self.ready = threading.Event()
        self.down = False

    def __call__(self, token, method, params):
        self.calls.append(method)
        if token != TOKEN or self.down:
            raise OSError('redact ' + token)
        if method == 'getMe':
            return {'username': 'my_lab_bot', 'is_bot': True}
        if method == 'getUpdates':
            self.ready.wait(.08)
            self.ready.clear()
            return [m for m in self.inbox if m['update_id'] >= params['offset']]
        if method == 'sendMessage':
            self.sent.append(params)
            return {}
        raise ValueError()

    def chat(self, code, kind='private', sender=555):
        self.inbox.append(dict(update_id=len(self.inbox)+1,
                               message={'chat': dict(type=kind, id=555), 'text': '/start '+code,
                                        'from': dict(is_bot=False, id=sender)}))
        self.ready.set()


class TelegramTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.directory = Path(self.tmp.name)
        self.bot = Bot()
        self.service = self.start()

    def start(self):
        service = TelegramAlerts(self.directory, self.bot, protect)
        self.addCleanup(service.close)
        return service

    def pair(self):
        self.service.pair(TOKEN)
        wait(lambda: self.service.state()['status'] == 'waiting')
        status = self.service.state()
        self.assertEqual(status['link'], 'https://t.me/my_lab_bot?start='+status['code'])
        self.bot.chat(status['code'])
        wait(lambda: self.service.state()['status'] == 'active')

    def test_default_off_bad_token_and_errors_are_redacted(self):
        self.service.observe([EVENT])
        self.service.pair('bad')
        self.assertFalse(self.bot.calls)
        self.bot.down = True
        self.service.pair(TOKEN)
        wait(lambda: self.service.state()['status'] == 'error')
        self.assertNotIn(TOKEN, str(self.service.state()))
        self.assertFalse(list(self.directory.iterdir()))

    def test_only_matching_private_sender_and_current_code_can_pair(self):
        self.service.pair(TOKEN)
        wait(lambda: self.service.state()['status'] == 'waiting')
        code = self.service.state()['code']
        self.bot.chat(code, 'group')
        self.bot.chat(code, sender=777)
        self.bot.chat('incorrect')
        wait(lambda: self.bot.calls.count('getUpdates') >= 2)
        self.assertEqual(self.service.state()['status'], 'waiting')
        self.service.revoke()
        self.bot.chat(code)
        self.service.observe([EVENT])
        self.assertEqual(self.service.state()['status'], 'off')
        self.assertFalse(self.bot.sent)
        self.assertFalse(list(self.directory.iterdir()))

    def test_private_delivery_deduplication_persistence_and_revoke(self):
        self.service.observe([EVENT])
        self.pair()
        self.assertNotIn(TOKEN.encode(), (self.directory/'telegram.dpapi').read_bytes())
        self.assertEqual(self.service.state()['code'], '')
        events = [dict(EVENT, id=3, device='furnace', kind='fault'), dict(EVENT, id=2), EVENT]
        self.service.observe(events)
        self.service.observe(events)
        wait(lambda: len(self.bot.sent) == 2)
        self.service.close()
        self.assertEqual(len(self.bot.sent), 2)
        self.assertIn('3D printer', self.bot.sent[0]['text'])
        self.assertIn('Fault detected', self.bot.sent[1]['text'])
        self.assertNotIn('private_', str(self.bot.sent))
        self.assertTrue(all(row['chat_id'] == 555 for row in self.bot.sent))
        app = self.start()
        self.assertEqual(app.state()['status'], 'active')
        app.revoke()
        app.observe([dict(EVENT, id=7)])
        self.assertFalse(list(self.directory.iterdir()))
        self.assertEqual(len(self.bot.sent), 2)

    def test_enrollment_digest_active_dedup_restart_and_recovery(self):
        self.service.observe_services([CARE, LOW, LOW])
        self.assertFalse(self.bot.calls)
        self.pair()
        wait(lambda: len(self.bot.sent) == 1)
        text = self.bot.sent[0]['text']
        self.assertIn('Maintenance due · Milling machine 2 · Demo', text)
        self.assertIn('Low stock #ABCDEF · 2 usable · Minimum 6', text)
        self.assertEqual(text.count('Low stock'), 1)
        self.assertNotIn('private_', text)
        self.assertNotIn(LOW['id'], text)
        self.service.observe_services([dict(LOW, quantity=0), CARE])
        self.service.close()
        self.assertNotIn(LOW['id'].encode(), (self.directory/'telegram.dpapi').read_bytes())
        app = self.start()
        app.observe_services([LOW, CARE])
        app.observe([dict(EVENT, device='other-1', type='other')])
        wait(lambda: len(self.bot.sent) == 2)
        self.assertIn('Equipment 1', self.bot.sent[-1]['text'])
        app.observe_services([CARE])
        app.observe_services([CARE, dict(LOW, id='df'*16)])
        wait(lambda: len(self.bot.sent) == 3)
        self.assertIn('#DFDFDF', self.bot.sent[-1]['text'])
        self.assertNotIn('Maintenance due', self.bot.sent[-1]['text'])
        app.revoke()
        app.observe_services([CARE, LOW])
        self.assertFalse(list(self.directory.iterdir()))
        self.assertEqual(len(self.bot.sent), 3)

    def test_only_allowlisted_service_fields_are_transmitted(self):
        self.pair()
        self.service.observe_services([dict(CARE, device='mill-2 private_name'), dict(CARE, type='printer'),
                                       dict(LOW, id='private_identifier'), dict(LOW, quantity='private_material'),
                                       dict(LOW, minimum=True), dict(LOW, mode='file'),
                                       dict(CARE, device='other-1', type='other', mode='file')])
        wait(lambda: len(self.bot.sent) == 1)
        text = self.bot.sent[0]['text']
        self.assertIn('Maintenance due · Equipment 1 · Machine', text)
        self.assertNotIn('private_', text)
        self.assertNotIn('Low stock', text)
        self.service.revoke()
        self.pair()
        wait(lambda: len(self.bot.sent) == 2)
        self.assertEqual(text, self.bot.sent[-1]['text'])

    def test_temporarily_unreachable_bot_keeps_only_active_service_alerts(self):
        self.pair()
        self.bot.down = True
        self.service.observe_services([LOW])
        wait(lambda: 'Retrying' in self.service.state()['message'])
        self.assertNotIn(TOKEN, str(self.service.state()))
        self.assertFalse(self.bot.sent)
        self.bot.down = False
        self.service.observe_services([CARE])
        with self.service._lock:
            self.service._service_after = 0
            self.service._lock.notify_all()
        wait(lambda: len(self.bot.sent) == 1)
        self.assertNotIn('Low stock', self.bot.sent[0]['text'])
        self.assertIn('Maintenance due', self.bot.sent[0]['text'])

    @unittest.skipUnless(os.name == 'nt', 'Windows DPAPI')
    def test_windows_local_user_storage(self):
        sample = b'local test abc'
        encrypted = _dpapi(sample)
        self.assertNotIn(sample, encrypted)
        self.assertEqual(_dpapi(encrypted, decrypt=True), sample)


if __name__ == '__main__':
    unittest.main()
