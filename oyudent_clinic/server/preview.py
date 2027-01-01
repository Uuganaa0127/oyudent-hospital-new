"""Run the Flutter hospital and its test API together on this computer."""
import argparse
import hashlib
from http.client import HTTPConnection
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
import os
from pathlib import Path
import sys
from threading import Thread
import webbrowser

# The embedded Windows Python distribution doesn't add the script directory.
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import certificate
import hospital

WEB = (HERE.parent / 'build' / 'web').resolve()
AI = HERE.parents[1] / 'tooth-ai'
HOST = '127.0.0.1'
PORT = 8791
URL = f'http://{HOST}:{PORT}/'
DATA = Path(os.environ.get('LOCALAPPDATA', Path.home() / '.local' / 'share'))


class Preview(SimpleHTTPRequestHandler):
    cache = 'no-cache'
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.wasm': 'application/wasm',
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.svg': 'image/svg+xml',
        '.ttf': 'font/ttf',
        '.otf': 'font/otf',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def send_head(self):
        port = self.server.server_port
        if self.headers.get_all('Host') not in ([f'{HOST}:{port}'], [f'localhost:{port}']):
            return self.send_error(403)
        if self.path.startswith('/p/'):
            return certificate.page(self)
        path = Path(self.translate_path(self.path)).resolve()
        if path.is_dir():
            path = (path / 'index.html').resolve()
        if not path.is_relative_to(WEB) or not path.is_file():
            return self.send_error(404)
        return super().send_head()

    def list_directory(self, path):
        return self.send_error(404)

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            # The browser cancelled an asset request while navigating away.
            pass

    def end_headers(self):
        if self.cache:
            self.send_header('Cache-Control', self.cache)
            self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Oyudent-Preview', 'hospital')
        super().end_headers()

    def log_message(self, *args):
        pass


def local_ai():
    """Use the installed offline engine only. Never install or fetch a model."""
    checkpoint = AI / 'checkpoint_final.safetensors'
    if not checkpoint.is_file() or not (AI / 'server.py').is_file():
        return None
    original_path = sys.path[:]
    try:
        spec = spec_from_file_location('oyudent_offline_ai', AI / 'server.py')
        service = module_from_spec(spec)
        spec.loader.exec_module(service)
        # The engine verifies this again at inference time.
        from engine import ANATOMY_SHA
        if service.ANATOMY != checkpoint or checkpoint.resolve() != checkpoint:
            return None
        digest = hashlib.sha256()
        with checkpoint.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(block)
        return service if digest.hexdigest() == ANATOMY_SHA else None
    except Exception as error:
        # An incomplete optional runtime must not prevent the clinic starting.
        print('Offline layers unavailable:', type(error).__name__, flush=True)
        return None
    finally:
        sys.path[:] = original_path


def with_anatomy(service):
    """Share the offline request handler without opening another port or its asset routes."""
    class AnatomyPreview(Preview, service.Handler):
        def send_head(self):
            if (self.path.partition('?')[0] not in ('/jaw/', '/jaw/index.html') or
                    self.headers.get_all('Host') != [self.server.address]):
                return super().send_head()
            viewer = WEB / 'jaw' / 'index.html'
            if not viewer.is_file() or viewer.resolve() != viewer:
                return self.send_error(404)
            page = viewer.read_bytes()
            # Keep the DOM bindings, but never auto-run on import or offer
            # Tooth Studio's separate models through this anatomy-only service.
            auto = b'<label><input id="autoPrediction" type="checkbox" checked> Run local AI on import</label>'
            tools = b'<div id="aiTools">'
            if any(page.count(marker) != 1 for marker in (auto, tools, b"connect-src 'none'", b'</head>')):
                return super().send_head()
            page = page.replace(auto, b'<input id="autoPrediction" type="checkbox" hidden autocomplete="off">')
            page = page.replace(tools, b'<div id="aiTools" style="display:none">')
            page = page.replace(b"connect-src 'none'", b"connect-src 'self'")
            page = page.replace(b'</head>', (
                '<meta name="anatomy-ai" content="enabled">'
                f'<meta name="local-ai" content="{service.TOKEN}"></head>'
            ).encode())
            self.cache = 'no-store'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(page)))
            self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
            self.send_header('Content-Security-Policy',
                             "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
                             "style-src 'self' 'unsafe-inline'; connect-src 'self'; "
                             "frame-ancestors 'self'; frame-src 'none'; object-src 'none'; "
                             "base-uri 'none'; form-action 'none'; media-src 'self' blob:; "
                             "img-src 'self' blob: data:")
            self.end_headers()
            return BytesIO(page)

        def authorized(self):
            # GET progress normally has no Origin. Reject a conflicting one.
            origin = self.headers.get_all('Origin')
            return (self.headers.get_all('Host') == [self.server.address] and
                    self.headers.get_all('X-Viewer') == [service.TOKEN] and
                    (origin == ['http://' + self.server.address] or
                     (self.command == 'GET' and origin is None)))

        def do_GET(self):
            if self.path != '/progress':
                return super().do_GET()
            self.cache = None  # The offline handler sets no-store on all replies.
            if not self.authorized():
                return self.reply(b'Forbidden', status=403)
            service.Handler.do_GET(self)

        def do_POST(self):
            self.cache = None
            if self.path not in ('/segment', '/cancel') or not self.authorized():
                return self.reply(b'Forbidden', status=403)
            if ('Transfer-Encoding' in self.headers or
                    len(self.headers.get_all('Content-Length', [])) > 1 or
                    (self.path == '/segment' and
                     (self.headers.get_all('X-Method') != ['anatomy'] or
                      self.headers.get_all('Content-Type') not in (None, ['application/octet-stream']))) or
                    (self.path == '/cancel' and self.headers.get('Content-Length', '0') != '0')):
                return self.reply(b'Invalid anatomy request', status=400)
            # Reuse shape, spacing, byte limits, cancellation and the shared inference lock.
            service.Handler.do_POST(self)

    return AnatomyPreview


def preview_server(port=PORT):
    service = local_ai()
    handler = with_anatomy(service) if service else Preview
    web = ThreadingHTTPServer((HOST, port), handler)
    web.address = f'{HOST}:{web.server_port}'
    return web


def already_running():
    connection = HTTPConnection(HOST, PORT, timeout=1)
    try:
        connection.request('HEAD', '/')
        response = connection.getresponse()
        return response.status == 200 and response.getheader('X-Oyudent-Preview') == 'hospital'
    except OSError:
        return False
    finally:
        connection.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser', action='store_true')
    parser.add_argument('--database', type=Path, default=DATA / 'Oyudent' / 'HospitalPreview' / 'test.sqlite')
    parser.add_argument('--passport-lan', type=certificate.private_ip, metavar='PRIVATE_IP',
                        help='Offer only fictional restoration certificates on this private IP via HTTP port 8797.')
    args = parser.parse_args()
    if not all((WEB / f).is_file() for f in ('index.html', 'main.dart.js', 'jaw/index.html')):
        parser.error('Build the hospital first with flutter build web --no-web-resources-cdn --no-web-content-hash')
    if not args.no_browser and already_running():
        if args.passport_lan:
            parser.error('Close the existing preview before enabling phone certificates.')
        webbrowser.open(URL)
        return
    os.umask(0o077)
    with preview_server() as web, \
            ThreadingHTTPServer((HOST, 8795), hospital.Handler) as api, \
            certificate.lan_server(args.database, args.passport_lan) as origin:
        args.database.parent.mkdir(parents=True, exist_ok=True)
        hospital.init(args.database)
        web.database = api.database = args.database
        api.passport_origin = origin
        if origin:
            print(f'Certificate links  {origin}/p/<id> (local network, unencrypted, test data only)')
        Thread(target=api.serve_forever, daemon=True).start()
        print(f'Oyudent Hospital   {URL}\nPatient portal     {URL}?portal=1')
        print('Fictional data only. Leave this window open. Press Ctrl+C to stop.', flush=True)
        if not args.no_browser:
            webbrowser.open(URL)
        try:
            web.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            api.shutdown()


if __name__ == '__main__':
    main()
