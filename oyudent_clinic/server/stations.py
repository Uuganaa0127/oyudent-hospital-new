"""Workstation API forwarding to one user-selected hospital over verified TLS."""
from http.client import HTTPSConnection, HTTPException
from http.server import BaseHTTPRequestHandler
from ipaddress import IPv4Address
import json
from pathlib import Path
import ssl

import chairs
import hospital

ORIGIN = 'http://127.0.0.1:8791'
PORT = 8843


def address(value, allow_local=False):
    ip = IPv4Address(value)
    chairs.validate_endpoint(str(ip), str(ip))
    if ip.is_loopback and not allow_local:
        raise ValueError("Choose the main computer's private IPv4 address.")
    return str(ip)


def connection_info(ip, cert):
    return {'format': 'oyudent-hospital-1', 'ip': ip, 'certificate': cert}


def load_connection(path, allow_local=False):
    if Path(path).stat().st_size > 32768:
        raise ValueError('Choose a hospital connection file.')
    raw = json.loads(Path(path).read_text(encoding='utf-8-sig'))
    if not isinstance(raw, dict) or raw.get('format') != 'oyudent-hospital-1':
        raise ValueError('Invalid connection file.')
    ip = address(raw['ip'], allow_local)
    pem = raw['certificate']
    if not isinstance(pem, str) or 'PRIVATE KEY' in pem or pem.count('BEGIN CERTIFICATE') != 1:
        raise ValueError('Expected one public certificate.')
    trust = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    trust.minimum_version = ssl.TLSVersion.TLSv1_2
    trust.load_verify_locations(cadata=pem)
    trust.verify_flags |= ssl.VERIFY_X509_PARTIAL_CHAIN
    return ip, trust


def remote(ip, trust, method, target, incoming, body, port=PORT):
    origin = 'https://' + ip + ':' + str(port)
    headers = {h: incoming[h] for h in ('Authorization','X-Oyudent-Branch','Content-Type') if h in incoming}
    headers['Origin'] = origin
    conn = HTTPSConnection(ip, port, timeout=55, context=trust)
    try:
        conn.request(method, target, body, headers)
        res = conn.getresponse()
        content = res.getheader('Content-Type')
        if content not in ('application/json', 'application/octet-stream'):
            raise ValueError('Unexpected clinic response.')
        limit = hospital.MAX_FILE if content == 'application/octet-stream' else 32*1024**2
        result = res.read(limit+1)
        if len(result)>limit or len(result)!=int(res.getheader('Content-Length','-1')):
            raise ValueError('Unexpected clinic response size.')
        return res.status,content,result
    finally:
        conn.close()


class Station(BaseHTTPRequestHandler):
    """Only accept requests from the local embedded Flutter client."""
    timeout=60

    def log_message(self,*unused):
        pass

    def reply(self,code,body=b'{}',kind='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Access-Control-Allow-Origin',ORIGIN)
        self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type, X-Oyudent-Branch')
        self.send_header('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS')
        self.end_headers()
        self.wfile.write(body)

    def serve_api(self):
        if (self.headers.get_all('Origin') != [ORIGIN] or
            self.headers.get_all('Host') != [f'127.0.0.1:{self.server.server_port}'] or
            'Transfer-Encoding' in self.headers or
            any(len(self.headers.get_all(h,[]))>1 for h in ('Authorization','Content-Length','Content-Type','X-Oyudent-Branch')) or
            not self.path.startswith('/api/') or self.path.startswith('/api/setup')):
            return self.reply(403)
        if self.command == 'OPTIONS':
            return self.reply(200)
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<=size<=(hospital.MAX_FILE if self.path=='/api/blob' else 16*1024**2):
                return self.reply(413)
            payload=self.rfile.read(size)
            if len(payload)!=size:
                return self.reply(400)
            status,kind,body=remote(self.server.main_ip,self.server.trust,self.command,self.path,
                                    self.headers,payload,self.server.main_port)
        except (HTTPException,OSError,ValueError):
            return self.reply(503,b'{"error":"Cannot reach the verified main PC. Check the clinic network and connection file."}')
        self.reply(status,body,kind)

    do_POST=do_DELETE=do_GET=do_OPTIONS=serve_api
