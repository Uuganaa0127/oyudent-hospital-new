"""Offline fixtures exercise identical release parsing, hashing and installation dispatch."""
from hashlib import sha256
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
from threading import Thread
import time
import unittest
from unittest.mock import Mock, patch
from urllib.request import Request

import desktop_update as u
from desktop_app import DesktopWeb

CURRENT = {'version': '1.1.0', 'build_number': '10'}
NAME = 'Oyudent-Hospital-1.1.1-'
WINDOWS = NAME + 'Windows-x64.zip'
MAC = NAME + 'macOS-universal.zip'


def fixture():
    blobs = {WINDOWS: b'windows synthetic', MAC: b'mac synthetic'}
    blobs['SHA256SUMS'] = ''.join(sha256(data).hexdigest() + '  ' + name + '\n'
                                  for name, data in blobs.items()).encode('ascii')
    def asset(name, data):
        return dict(name=name, size=len(data), digest='sha256:' + sha256(data).hexdigest(),
                    state='uploaded', browser_download_url='https://ignored.invalid/not-used')
    return [dict(tag_name='v1.1.1+11', draft=False, prerelease=False,
                 assets=[asset(name, data) for name, data in blobs.items()])], blobs


class Releases(unittest.TestCase):
    def test_desktop_self_check_does_not_require_reverse_dns(self):
        import desktop
        with patch('socket.getfqdn', side_effect=AssertionError('Unexpected DNS lookup')):
            desktop.check()

    def setUp(self):
        self.feed, self.blobs = fixture()
        self.adapter = Mock()
        self.calls = []
        self.installed = []
        def prepare(path, version, build, digest):
            self.installed.append((path.read_bytes(), version, build, digest))
        self.adapter.prepare.side_effect = prepare
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.flag = Path(folder.name) / 'updates'

    def get(self, url, out, limit, progress=None):
        self.calls.append(url)
        if url == u.FEED:
            content = json.dumps(self.feed).encode()
        else:
            prefix = u.DOWNLOAD + 'v1.1.1%2B11/'
            self.assertTrue(url.startswith(prefix))
            content = self.blobs[url.removeprefix(prefix)]
        self.assertLessEqual(len(content), limit)
        out.write(content)
        if progress:
            progress(len(content))
        return len(content), sha256(content).hexdigest()

    def manager(self, platform='win32'):
        return u.Manager(CURRENT, self.adapter, self.flag, platform, self.get)

    def wait(self, manager, expected):
        end = time.monotonic() + 4
        while manager.snapshot()['phase'] in u.BUSY and time.monotonic() < end:
            time.sleep(.005)
        self.assertEqual(manager.snapshot()['phase'], expected)

    def test_each_platform_fetches_exactly_its_asset_and_cleans_temporary_files(self):
        for platform, name in [('win32', WINDOWS), ('darwin', MAC)]:
            manager = self.manager(platform)
            manager.request('startup')
            self.wait(manager, 'ready')
            payload = self.blobs[name]
            self.assertEqual(self.installed[-1], (payload, '1.1.1', 11, sha256(payload).hexdigest()))
            self.assertFalse(self.adapter.prepare.call_args.args[0].exists())
            self.assertEqual(manager.snapshot()['done'], len(payload))
            manager.request('install')
            manager.request('startup')
            self.assertEqual(len(self.calls), 3)
            self.calls.clear()

    def test_persistent_opt_out_allows_manual_install_only(self):
        self.manager().request('disable')
        manager = self.manager()
        manager.request('startup')
        self.assertFalse(self.calls)
        manager.request('check')
        self.wait(manager, 'available')
        self.assertEqual(self.calls, [u.FEED])
        manager.request('install')
        self.wait(manager, 'ready')
        self.assertEqual(len(self.installed), 1)
        manager.request('enable')
        self.assertTrue(self.manager().automatic)

    def test_refuse_corrupt_zip_or_manifest(self):
        for name in (WINDOWS, 'SHA256SUMS'):
            self.feed, self.blobs = fixture()
            self.blobs[name] = b'?' + self.blobs[name][1:]
            manager = self.manager()
            manager.request('check')
            self.wait(manager, 'invalid')
        self.adapter.prepare.assert_not_called()

    def test_wrong_checksums_even_with_valid_manifest_digest(self):
        bad = b'0' * 64 + self.blobs['SHA256SUMS'][64:]
        self.blobs['SHA256SUMS'] = bad
        self.feed[0]['assets'][-1]['digest'] = 'sha256:' + sha256(bad).hexdigest()
        manager = self.manager()
        manager.request('startup')
        self.wait(manager, 'invalid')
        self.assertEqual(len(self.calls), 2)
        self.adapter.prepare.assert_not_called()

    def test_changed_release_needs_fresh_review(self):
        manager = self.manager()
        manager.request('disable')
        manager.request('check')
        self.wait(manager, 'available')
        self.feed[0]['assets'][0]['digest'] = 'sha256:' + '1'*64
        manager.request('install')
        self.wait(manager, 'available')
        self.adapter.prepare.assert_not_called()

    def test_invalid_or_missing_metadata_and_unknown_platform(self):
        for patch in ({'digest': None}, {'size': 0}, {'state':'new'}, {'name':'Other.exe'}):
            feed, _ = fixture()
            feed[0]['assets'][0].update(patch)
            with self.assertRaises(u.IntegrityError):
                u.choose(feed, CURRENT, 'win32')
        with self.assertRaises(u.IntegrityError):
            u.choose(self.feed, CURRENT, 'linux')

    def test_no_downgrade_preview_or_arbitrary_tags(self):
        for patch in ({'tag_name':'v1.1.0+10'}, {'tag_name':'v1.0.9+99'}, {'tag_name':'v1.2.0+3'},
                      {'tag_name':'../../any'}, {'prerelease':True}, {'draft':True}):
            self.assertIsNone(u.choose([dict(self.feed[0], **patch)], CURRENT, 'win32'))
        with self.assertRaises(u.IntegrityError):
            u.AssetRedirect().redirect_request(Request(u.DOWNLOAD+'v1/file.zip'), None, 302, '', {},
                                                 'https://outside.invalid/file')
        with self.assertRaises(u.IntegrityError):
            u.transfer('http://localhost/test', None, 1)

    def test_offline_never_claims_current_and_a_retry_recovers(self):
        manager = self.manager()
        manager.fetch = Mock(side_effect=TimeoutError())
        manager.request('startup')
        self.wait(manager, 'offline')
        self.feed.clear()
        manager.fetch = self.get
        manager.request('check')
        self.wait(manager, 'current')
        self.adapter.prepare.assert_not_called()

    def test_desktop_only_same_origin_commands_no_arbitrary_payload(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), DesktopWeb)
        self.addCleanup(server.server_close)
        server.updater = self.manager()
        Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        def send(origin, command='status', payload='{}', header=True):
            conn = HTTPConnection('127.0.0.1', server.server_port, timeout=3)
            headers = {'Origin': origin, 'Content-Type':'application/json'}
            if header:
                headers['X-Hospital-Update'] = '1'
            try:
                conn.request('POST', '/desktop-update/' + command, payload, headers)
                res = conn.getresponse()
                return res.status, res.read()
            finally:
                conn.close()
        good = f'http://127.0.0.1:{server.server_port}'
        self.assertEqual(send('https://outside.invalid','install')[0],403)
        self.assertEqual(send(good,header=False)[0],403)
        self.assertEqual(send(good,'check','{"url":"different"}')[0],403)
        self.assertEqual(send(good,'other')[0],404)
        self.assertEqual(send(good,'install')[0],409)
        self.assertFalse(self.calls)
        self.assertEqual(send(good,'startup')[0],200)
        self.wait(server.updater, 'ready')
        self.assertEqual(json.loads(send(good)[1])['target'],'v1.1.1+11')
