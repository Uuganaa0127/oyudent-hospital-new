"""Test the same proxy used by installed workstations, on loopback only."""
import json
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import test_chairs
import stations


class Workstation(test_chairs.ChairHTTPS):
    def test_paired_session(self):
        ip = '127.0.0.1'
        self.server.authority = f'{ip}:{self.server.server_port}'
        self.server.origin = 'https://' + self.server.authority
        export = self.path.parent / 'clinic.oyuhospital'
        export.write_text(json.dumps(stations.connection_info(ip, self.cert.read_text())))
        with self.assertRaises(ValueError):
            stations.load_connection(export)
        proxy = ThreadingHTTPServer((ip, 0), stations.Station)
        proxy.main_ip, proxy.trust = stations.load_connection(export, allow_local=True)
        proxy.main_port = self.server.server_port
        worker = Thread(target=proxy.serve_forever, args=(0.02,), daemon=True)
        worker.start()
        self.addCleanup(proxy.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(proxy.shutdown)

        def request(path, expected=200, token='', payload=None, origin=stations.ORIGIN, method=None):
            headers = {'Origin': origin, 'X-Oyudent-Branch': '1'}
            if token:
                headers['Authorization'] = 'Bearer ' + token
            if payload is not None:
                headers['Content-Type'] = 'application/json'
                payload = json.dumps(payload).encode()
            conn = HTTPConnection(ip, proxy.server_port, timeout=6)
            try:
                conn.request(method or ('POST' if payload else 'GET'), '/api/' + path, payload, headers)
                result = conn.getresponse()
                body = result.read()
                self.assertEqual(result.status, expected, body[:120])
                self.assertEqual(result.getheader('Access-Control-Allow-Origin'), stations.ORIGIN)
                return json.loads(body)
            finally:
                conn.close()
        request('state', 403, origin='https://unrelated.example')
        request('setup', 403, payload={})
        request('login', method='OPTIONS')
        request('state', 401)
        token = request('login', payload={'user':'manager','password':self.password})['token']
        self.assertEqual(request('state', token=token)['clinic']['patients'], self.state()['clinic']['patients'])
        request('logout', token=token, payload={})
        request('state', 401, token=token)
        export.write_text('{"format":"oyudent-hospital-1","ip":"8.8.8.8","certificate":"none"}')
        with self.assertRaises(ValueError):
            stations.load_connection(export)
