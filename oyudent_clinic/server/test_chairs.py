"""Run two chair sessions against synthetic records and loopback-only TLS."""
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import chairs
import hospital
import preview
from test_hospital import HospitalFixture, DAY


class Configuration(unittest.TestCase):
    def test_private_addresses_and_exact_hosts(self):
        for bind in ('127.0.0.1', '10.0.0.5', '192.168.12.8', '172.31.1.1'):
            chairs.validate_endpoint(bind, 'clinic.example')
        for bind in ('', '0.0.0.0', '::', '172.32.0.1', '203.0.113.1', '169.254.0.2'):
            with self.assertRaises(ValueError):
                chairs.validate_endpoint(bind, 'clinic.example')
        for host in ('', 'https://clinic', '*', 'clinic:8843', '-chair', '127.0.0.2'):
            with self.assertRaises(ValueError):
                chairs.validate_endpoint('127.0.0.1', host)

    def test_no_remote_initialization(self):
        with TemporaryDirectory() as root:
            db = Path(root).resolve() / 'empty.sqlite'
            with self.assertRaises(ValueError):
                chairs.require_workspace(db)
            self.assertFalse(db.exists())
            hospital.init(db)
            with self.assertRaises(ValueError):
                chairs.require_workspace(db)


class ChairHTTPS(HospitalFixture):
    @classmethod
    def setUpClass(cls):
        openssl = shutil.which('openssl')
        if not openssl and os.name == 'nt':
            git = Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Git'
            openssl = next((p for p in (git / 'ucrt64/bin/openssl.exe',
                                        git / 'mingw64/bin/openssl.exe') if p.is_file()), None)
        if not openssl:
            raise unittest.SkipTest('OpenSSL CLI required for an ephemeral loopback test certificate.')
        temporary = TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        root = Path(temporary.name).resolve()
        cls.cert, cls.key = root / 'cert.pem', root / 'key.pem'
        config = root / 'openssl.cnf'
        config.write_text('[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n'
                          '[dn]\nCN=localhost\n[ext]\nsubjectAltName=IP:127.0.0.1,DNS:localhost\n')
        subprocess.run([openssl, 'req', '-x509', '-newkey', 'rsa:2048', '-days', '1',
                        '-nodes', '-config', config, '-keyout', cls.key, '-out', cls.cert],
                       check=True, capture_output=True)
        cls.context = ssl.create_default_context(cafile=str(cls.cert))
        web = root / 'web'
        (web / 'jaw').mkdir(parents=True)
        (web / 'index.html').write_bytes(b'clinic')
        (web / 'main.dart.js').write_bytes(b'app')
        (web / 'jaw/index.html').write_bytes(b'viewer')
        change = patch.object(preview, 'WEB', web)
        change.start()
        cls.addClassCleanup(change.stop)

    def setUp(self):
        super().setUp()
        self.server = chairs.chair_server(bind='127.0.0.1', host='localhost', port=0,
                                          database=self.path, cert=self.cert, key=self.key)
        worker = Thread(target=self.server.serve_forever, args=(.02,), daemon=True)
        worker.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(self.server.shutdown)

    def fetch(self, path, status=200, *, token=None, data=None, headers=None, method=None):
        fields = {'Host': self.server.authority}
        if token:
            fields['Authorization'] = 'Bearer ' + token
        if data is not None:
            fields['Origin'] = self.server.origin
            if isinstance(data, bytes):
                fields['Content-Type'] = 'application/octet-stream'
            else:
                fields['Content-Type'] = 'application/json'
                data = json.dumps(data).encode()
        fields.update(headers or {})
        connection = HTTPSConnection('127.0.0.1', self.server.server_port, context=self.context, timeout=5)
        try:
            connection.request(method or ('POST' if data else 'GET'), path, body=data, headers=fields)
            response = connection.getresponse()
            body = response.read()
            self.assertEqual(response.status, status, path)
            self.assertIsNone(response.getheader('Access-Control-Allow-Origin'))
            if response.getheader('Content-Type') == 'application/json':
                self.assertEqual(response.getheader('Cache-Control'), 'no-store')
                return json.loads(body)
            return body
        finally:
            connection.close()

    def test_chair_boundaries(self):
        self.assertEqual(self.fetch('/?chair=1'), b'clinic')
        self.assertEqual(self.fetch('/jaw/index.html?lang=mn'), b'viewer')
        self.assertEqual(self.fetch('/main.dart.js', method='HEAD'), b'')
        self.assertEqual(self.fetch('/api/status'), {'setup': False})
        self.fetch('/api/setup', 403, data={})
        self.fetch('/api/state', 401)
        self.fetch('/api/login', 403, method='POST')
        for path in ('/', '/api/status'):
            self.fetch(path, 403, headers={'Host': f'127.0.0.1:{self.server.server_port}'})
            for origin in ('null', 'http://127.0.0.1:8791', 'https://other.example'):
                self.fetch(path, 403, headers={'Origin': origin})
        self.fetch('/api/login', 403, data={}, headers={'Origin': 'https://other.example'})
        self.fetch('/api/login', 405, method='OPTIONS')
        self.fetch('/progress', 404)
        self.fetch('/segment', 404, data=b'x')
        self.fetch('/cancel', 404, data={})
        self.fetch('/../key.pem', 404)
        self.fetch('/jaw/main.dart.js', 404)
        with self.assertRaises(ValueError):
            chairs.chair_server(bind='127.0.0.1', host='localhost', port=0, database=self.path,
                                cert=self.cert, key=preview.WEB / 'key.pem')

    def test_doctor_reads_shared_cbct_from_another_session(self):
        self.joined_doctor()
        reception = self.user('reception')
        def login(user):
            return self.fetch('/api/login', data={'user': user, 'password': self.password})['token']

        first, second = login('manager'), login('joined-doctor')
        scan = bytes(128) + b'DICM' + b'fictional'
        key = self.fetch('/api/blob', token=first, data=scan)['key']
        url = '/api/blob/' + key
        self.fetch(url, 404, token=second)
        state = self.fetch('/api/state', token=first)
        state['clinic']['tables']['files'] = [
            dict(id=1, patient=1, blob=key, kind='cbct', name='example.dcm',
                 author='manager', date=DAY, case='Baseline', size=len(scan))
        ]
        self.fetch('/api/save', token=first, data={k: state[k] for k in ('revision', 'clinic')})
        shared = self.fetch('/api/state', token=second)['clinic']['tables']['files']
        self.assertEqual(shared, state['clinic']['tables']['files'])
        self.assertEqual(self.fetch(url, token=second), scan)
        self.fetch(url, 403, token=reception)
        self.fetch('/api/logout', token=second, data={})
        self.fetch(url, 401, token=second)


if __name__ == '__main__':
    unittest.main()
