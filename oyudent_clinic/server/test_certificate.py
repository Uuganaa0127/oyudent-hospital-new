"""Only public fields are rendered, including on the optional certificate-only listener."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import certificate
import hospital
import preview
import test_chairs


IDENT = 'BkdQeA_lTj-Us4bXczRwNQ'
PATH = '/p/' + IDENT


def example(db):
    # Include HTML in legacy data to test escaping independently of the API validators.
    with db:
        db.execute("""INSERT INTO passports
            (id, branch, labId, dentist, kind, brand, lot, produced, terms, care,
             contact, issuedBy, issuedAt) VALUES (?,1,901,'Private doctor','Crown',
             'Ceramics & Co','PRIVATE-LOT','2026-12-21','Test terms','<script>bad()</script>',
             'lab@example.invalid','Private technician','2026-12-21T11:00:03Z')""", (IDENT,))
        db.execute("""INSERT INTO warranty_claims (passport,reason,submittedBy,submittedAt)
                      VALUES (?, 'Private claim', 'Private user', '2026-12-22T00:00:00Z')""", (IDENT,))


class Certificates(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.database = Path(folder.name) / 'sample.sqlite'
        hospital.init(self.database)
        db = sqlite3.connect(self.database)
        try:
            example(db)
        finally:
            db.close()

    def start(self, handler):
        web = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        web.database = self.database
        web.authority = f'127.0.0.1:{web.server_port}'
        worker = Thread(target=web.serve_forever, args=(.02,), daemon=True)
        worker.start()
        self.addCleanup(web.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(web.shutdown)
        self.port = web.server_port

    def request(self, path, expected=200, method='GET', **headers):
        client = HTTPConnection('127.0.0.1', self.port, timeout=5)
        try:
            client.request(method, path, headers=headers)
            response = client.getresponse()
            body = response.read().decode()
            self.assertEqual(response.status, expected)
            self.assertIsNone(response.getheader('Access-Control-Allow-Origin'))
            if expected == 200:
                self.assertEqual(response.getheader('Cache-Control'), 'no-store')
                self.assertEqual(response.getheader('Referrer-Policy'), 'no-referrer')
                self.assertIn('noindex', response.getheader('X-Robots-Tag'))
                self.assertIn("default-src 'none'", response.getheader('Content-Security-Policy'))
            return body
        finally:
            client.close()

    def test_desktop_get_head_and_privacy(self):
        self.start(preview.Preview)
        page = self.request(PATH)
        self.assertEqual(self.request(PATH, method='HEAD'), '')
        for public in (IDENT, 'Crown', 'Бүрээс', '2026-12-21', 'Ceramics &amp; Co',
                       'Test terms', '&lt;script&gt;', 'href="mailto:lab@example.invalid"'):
            self.assertIn(public, page)
        for private in ('Private', 'PRIVATE-LOT', '901', '<script', 'bad()</script>', 'fetch('):
            self.assertNotIn(private, page)
        mn = self.request(PATH, **{'Accept-Language': 'mn-MN,en;q=0.8'})
        self.assertIn('<html lang="mn">', mn)
        self.assertIn('aria-label="Монгол" checked', mn)
        self.request(PATH, 403, Host='other.example')
        self.assertEqual(self.request(PATH + '/', 404), self.request('/p/' + 'x' * 22, 404))

    def test_certificate_listener_has_no_clinic_ui_api_or_uploads(self):
        self.start(certificate.PublicOnly)
        self.assertIn('Restoration passport', self.request(PATH))
        for path in ('/', '/index.html', '/api/status', '/api/state', '/api/passports',
                     '/phone', '/p/../index.html', '/p/%2e%2e/api/state', PATH + '?patient=1',
                     PATH + '/', PATH[:-1], '/p/' + 'Z' * 22):
            body = self.request(path, 404)
            self.assertNotIn(IDENT, body)
        self.request(PATH, 403, Host='other.example')
        for method in ('POST', 'DELETE', 'PUT', 'PATCH', 'OPTIONS', 'HEAD'):
            self.request(PATH, 405, method=method)

    def test_private_addresses_and_default_off(self):
        for ip in ('10.0.1.4', '172.16.2.4', '192.168.12.9'):
            self.assertEqual(certificate.private_ip(ip), ip)
        for ip in ('0.0.0.0', '127.0.0.1', '203.0.113.5', '172.32.0.1', '::', 'localhost', ''):
            with self.assertRaises(ValueError):
                certificate.private_ip(ip)
        with patch.object(certificate, 'ThreadingHTTPServer') as server:
            with certificate.lan_server(self.database, None) as origin:
                self.assertIsNone(origin)
            server.assert_not_called()

    def test_unavailable_database_and_safe_contact(self):
        self.assertIn('href="tel:+97612345678"', certificate.contact_link('+976 (1234) 5678'))
        self.assertNotIn('href=', certificate.contact_link('bad@x?subject=secret'))
        self.assertNotIn('href=', certificate.contact_link('javascript:bad()'))
        missing = self.database.with_name('missing.sqlite')
        self.assertIsNone(certificate.lookup(missing, PATH + '?other'))
        with self.assertRaises(sqlite3.Error):
            certificate.lookup(missing, PATH)
        self.assertFalse(missing.exists())


class ChairCertificate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(test_chairs.ChairHTTPS.doClassCleanups)
        test_chairs.ChairHTTPS.setUpClass()

    def test_https_access_does_not_grant_staff_privileges(self):
        host = test_chairs.ChairHTTPS()
        self.addCleanup(host.doCleanups)
        host.setUp()
        example(host.db)
        page = host.fetch(PATH)
        self.assertIn(IDENT.encode(), page)
        self.assertNotIn(b'PRIVATE-LOT', page)
        self.assertNotIn(b'Demo patient', page)
        host.fetch(PATH, 404, data={})
        host.fetch(PATH, 403, headers={'Host': 'other.example'})
        host.fetch('/api/passports', 401)


if __name__ == '__main__':
    unittest.main()
