"""Opt-in HTTPS chair access to an existing fictional hospital on a private LAN."""
import argparse
from contextlib import closing
from http.server import ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
import os
from pathlib import Path
import re
import sqlite3
import ssl
import sys

# Embedded Python on Windows can omit the script directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import preview
import hospital
from phone import Transfers

DATABASE = preview.DATA / 'Oyudent' / 'HospitalPreview' / 'test.sqlite'
NETWORKS = tuple(map(IPv4Network, ('127.0.0.0/8', '10.0.0.0/8',
                                   '172.16.0.0/12', '192.168.0.0/16')))


def validate_endpoint(bind, host):
    address = IPv4Address(bind)
    if not any(address in net for net in NETWORKS):
        raise ValueError('Bind to one private LAN or loopback IPv4 address.')
    if (not 1 <= len(host) <= 253 or
            not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label)
                    for label in host.split('.'))):
        raise ValueError('Specify just the certificate hostname, without scheme or port.')
    if re.fullmatch(r'[0-9.]+', host) and host != bind:
        raise ValueError('An IP certificate must match the address being bound.')


def require_workspace(database):
    message = 'First create the shared hospital administrator using the local preview.'
    if not database.is_file():
        raise ValueError(message)
    try:
        with closing(sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)) as db:
            ready = db.execute("""
                SELECT 1 FROM accounts a JOIN branches b ON b.id=a.branch
                JOIN settings s ON s.id=1 WHERE a.role='admin' AND a.active=1 LIMIT 1
            """).fetchone()
    except sqlite3.Error as error:
        raise ValueError(message) from error
    if not ready:
        raise ValueError(message)


class Chair(preview.Preview, hospital.Handler):
    timeout = 30

    def end_headers(self):
        if not getattr(self, 'path', '').startswith('/p/'):
            self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'")
        self.send_header('Permissions-Policy', 'camera=(self), microphone=()')
        super().end_headers()

    def route(self):
        writing = self.command in ('POST', 'DELETE')
        origins = self.headers.get_all('Origin')
        if (self.headers.get_all('Host') != [self.server.authority] or
                ((writing or origins) and origins != [self.server.origin])):
            return self.send_error(403)
        if ('Transfer-Encoding' in self.headers or
                any(len(self.headers.get_all(h, [])) > 1 for h in
                    ('Content-Length', 'Content-Type', 'Authorization', 'X-Oyudent-Branch'))):
            return self.send_error(400)

        # Adapt only the verified same-origin request for the existing handlers.
        # They keep their original loopback checks and never emit CORS here.
        self.headers.replace_header('Host', f'{preview.HOST}:{self.server.server_port}')
        del self.headers['Origin']
        if self.path == '/phone':
            self.cache = None
            if self.command == 'GET':
                return self.server.phone.page(self)
            if self.command == 'POST':
                return self.server.phone.upload(self)
            return self.send_error(405)
        if self.path.startswith('/api/'):
            self.cache = None  # Handler.respond supplies no-store and nosniff.
            if self.path == '/api/setup':
                return self.respond(403, {'error': 'Use the local preview for setup.'})
            if self.command == 'HEAD':
                return self.send_error(405)
            return hospital.Handler.handle_request(self)
        if writing or self.path.partition('?')[0] in ('/segment', '/progress', '/cancel'):
            return self.send_error(404)
        if self.command == 'HEAD':
            return super().do_HEAD()
        return super().do_GET()

    do_HEAD = do_GET = do_POST = do_DELETE = route

    def do_OPTIONS(self):
        self.send_error(405)


def chair_server(*, bind, host, cert, key, database=DATABASE, port=8843):
    host = host.lower()
    validate_endpoint(bind, host)
    database, cert, key = (Path(path).resolve() for path in (database, cert, key))
    if any(path.is_relative_to(preview.WEB) for path in (database, cert, key)):
        raise ValueError('Keep the database and TLS files outside build/web.')
    require_workspace(database)
    if not all((preview.WEB / f).is_file() for f in ('index.html', 'main.dart.js', 'jaw/index.html')):
        raise ValueError('Build the Flutter hospital web app first.')
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(cert, key)
    server = ThreadingHTTPServer((bind, port), Chair)
    try:
        # Handshake in the request thread so a slow client cannot stall all chairs.
        server.socket = context.wrap_socket(server.socket, server_side=True,
                                            do_handshake_on_connect=False)
        server.database = database
        server.authority = host if server.server_port == 443 else f'{host}:{server.server_port}'
        server.origin = 'https://' + server.authority
        server.phone = Transfers(server.origin)
        return server
    except Exception:
        server.server_close()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bind', required=True, help='Private IPv4 address of this computer')
    parser.add_argument('--host', required=True, help='Hostname on the trusted TLS certificate')
    parser.add_argument('--cert', required=True, type=Path, help='PEM certificate chain')
    parser.add_argument('--key', required=True, type=Path, help='PEM private key')
    parser.add_argument('--database', type=Path, default=DATABASE)
    parser.add_argument('--port', type=int, default=8843)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Choose a port between 1 and 65535.')
    os.umask(0o077)
    try:
        server = chair_server(**vars(args))
    except (ValueError, OSError) as error:
        parser.error(str(error))
    with server:
        print(f'Chair login  {server.origin}/?chair=1')
        print('Fictional data only. Press Ctrl+C to stop.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
