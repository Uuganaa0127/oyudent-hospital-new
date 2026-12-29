"""Exercise the real loopback handlers with temporary assets and synthetic voxels."""
import hashlib
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import preview


class PreviewTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        web, ai = root / 'web', root / 'tooth-ai'
        (web / 'jaw').mkdir(parents=True)
        ai.mkdir()
        (web / 'index.html').write_bytes(b'clinic')
        (web / 'jaw/app.js').write_bytes(b'viewer')
        self.page = (preview.HERE.parent / 'web/jaw/index.html').read_bytes()
        (web / 'jaw/index.html').write_bytes(self.page)
        (ai / 'server.py').write_bytes((preview.AI / 'server.py').read_bytes())
        self.model = ai / 'checkpoint_final.safetensors'
        self.model.write_bytes(b'synthetic checkpoint')
        for name, path in [('WEB', web), ('AI', ai)]:
            change = patch.object(preview, name, path)
            change.start()
            self.addCleanup(change.stop)
        # Only replace the numerical runtime. Routing, authentication, length
        # checks, job control and response framing come from tooth-ai/server.py.
        output = Mock(shape=(2, 2, 2))
        output.tobytes.return_value = bytes(range(8))
        self.predict = Mock(return_value=output)
        self.modules = {
            'engine': SimpleNamespace(
                ANATOMY=self.model, ANATOMY_SHA=hashlib.sha256(self.model.read_bytes()).hexdigest(),
                predict=self.predict, torch=Mock(), WEIGHTS=None),
            'correction': SimpleNamespace(correct=None, INSTANCE=None, PAIRS=None),
            'transfer': SimpleNamespace(FLUTTER='flutter-ui/', viewer_assets=lambda _: set(), source=None),
            'numpy': Mock(),
        }

    def start(self):
        with patch.dict(sys.modules, self.modules):
            self.ai = preview.local_ai()
        with patch.object(preview, 'local_ai', return_value=self.ai):
            self.web = preview.preview_server(0)
        worker = Thread(target=self.web.serve_forever, args=(.02,), daemon=True)
        worker.start()
        self.addCleanup(self.web.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(self.web.shutdown)
        self.headers = {
            'X-Viewer': self.ai.TOKEN if self.ai else 'unavailable',
            'Origin': 'http://' + self.web.address,
            'X-Method': 'anatomy', 'X-Job': 'synthetic',
            'X-Shape': '2,2,2', 'X-Step': '0.3,0.3,0.3',
        }

    def request(self, path, status=200, headers=None, method='GET', body=None):
        connection = HTTPConnection(preview.HOST, self.web.server_port, timeout=4)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()
            data = response.read()
            self.assertEqual(response.status, status, path)
            self.assertIsNone(response.getheader('Access-Control-Allow-Origin'))
            self.assertEqual(response.getheader('X-Content-Type-Options'), 'nosniff')
            return data, response.headers
        finally:
            connection.close()

    def test_only_local_viewer_has_manual_anatomy(self):
        self.start()
        self.assertIsNotNone(self.ai)
        self.assertEqual(self.request('/')[0], b'clinic')
        self.assertEqual(self.request('/jaw/app.js')[0], b'viewer')
        self.request('/server.py', 404)
        self.request('/jaw/index.html', 403, {'Host': 'example.invalid'})
        local = {'Host': 'localhost:' + str(self.web.server_port)}
        self.assertEqual(self.request('/jaw/index.html', headers=local)[0], self.page)
        for path in ['/jaw/', '/jaw/index.html?lang=mn']:
            html, headers = self.request(path)
            self.assertIn(self.ai.TOKEN.encode(), html)
            self.assertIn(b'<meta name="anatomy-ai"', html)
            self.assertIn(b'id="predictAnatomy"', html)
            self.assertIn(b'id="autoPrediction" type="checkbox" hidden autocomplete="off">', html)
            self.assertNotIn(b'Run local AI on import', html)
            self.assertIn(b'id="aiTools" style="display:none"', html)
            self.assertIn(b"connect-src 'self'", html)
            self.assertIn("frame-ancestors 'self'", headers['Content-Security-Policy'])
            self.assertIn("connect-src 'self'", headers['Content-Security-Policy'])
            self.assertEqual(headers['Cache-Control'], 'no-store')
            self.assertEqual(self.request(path, method='HEAD')[0], b'')
        self.predict.assert_not_called()

    def test_authentication_and_input_limits(self):
        self.start()
        self.request('/progress', 403)
        self.request('/segment', 403, {'X-Viewer': self.ai.TOKEN}, 'POST')
        for change in [{'Host': 'example.invalid'}, {'Origin': 'https://example.invalid'},
                       {'X-Viewer': 'incorrect'}]:
            headers = self.headers | change
            self.request('/progress', 403, headers)
            self.request('/segment', 403, headers, 'POST')
            self.request('/cancel', 403, headers, 'POST')
        for change in [{'X-Shape': '1,2,2'}, {'Content-Type': 'application/dicom'},
                       {'X-Method': 'mirror'}, {'X-Shape': '1024,1024,100', 'Content-Length': '419430400'}]:
            self.request('/segment', 400, self.headers | change, 'POST', bytes(32))
        self.request('/segment', 400, self.headers, 'POST', bytes(6))
        self.request('/segment?other', 403, self.headers, 'POST')
        with self.ai.BUSY:
            self.request('/segment', 409, self.headers, 'POST', bytes(32))
        self.predict.assert_not_called()

    def test_anatomy_result_progress_and_cancel(self):
        self.start()
        data, headers = self.request('/segment', 200, self.headers, 'POST', bytes(32))
        self.assertEqual(data, bytes(range(8)))
        self.assertEqual(headers['X-Shape'], '2,2,2')
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertTrue(self.predict.call_args.kwargs['anatomy'])
        self.ai.state.update(status='Processing', job='synthetic')
        data, headers = self.request('/progress', headers={'X-Viewer': self.ai.TOKEN})
        self.assertEqual(data, b'Processing')
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.request('/cancel', 200, self.headers | {'X-Job': 'other'}, 'POST')
        self.assertFalse(self.ai.state['cancel'])
        self.request('/cancel', 200, self.headers, 'POST')
        self.assertTrue(self.ai.state['cancel'])

    def test_invalid_installation_falls_back_to_static(self):
        with patch.dict(sys.modules, self.modules | {'numpy': None}):
            self.assertIsNone(preview.local_ai())
        self.model.write_bytes(b'incomplete')
        with patch.dict(sys.modules, self.modules):
            self.assertIsNone(preview.local_ai())
        self.model.unlink()
        self.start()
        self.assertIsNone(self.ai)
        self.assertEqual(self.request('/jaw/index.html')[0], self.page)
        self.request('/progress', 404)
        self.request('/segment', 501, self.headers, 'POST')


if __name__ == '__main__':
    unittest.main()
