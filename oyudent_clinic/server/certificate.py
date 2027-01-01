"""Public, read-only restoration certificates. No clinic UI or session required."""
from contextlib import closing, contextmanager
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
import re
import sqlite3
from threading import Thread

if __package__:
    from . import passports
else:
    import passports


PORT = 8797
PRIVATE = tuple(map(IPv4Network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))
PATH = re.compile(r'/p/([A-Za-z0-9_-]{22})')
KINDS = {'Crown': 'Бүрээс', 'Bridge': 'Гүүрэлсэн шүдэлбэр',
         'Implant restoration': 'Имплант дээрх шүдэлбэр', 'Denture': 'Хиймэл шүд'}


def private_ip(value):
    ip = IPv4Address(value)
    if not any(ip in network for network in PRIVATE):
        raise ValueError('Choose the private IPv4 address of this PC.')
    return str(ip)


def lookup(database, path):
    match = PATH.fullmatch(path)
    if not match or not database:
        return None
    uri = Path(database).resolve().as_uri() + '?mode=ro'
    with closing(sqlite3.connect(uri, uri=True, timeout=3)) as db:
        db.row_factory = sqlite3.Row
        return passports.public_record(db, match.group(1))


def label(en, mn):
    return f'<span lang="en">{escape(en)}</span><span lang="mn">{escape(mn)}</span>'


def contact_link(value):
    # Never allow a lab-supplied scheme, email headers or markup.
    text = escape(value)
    if re.fullmatch(r'[A-Za-z0-9_.+-]+@[A-Za-z0-9.-]+', value):
        return f'<a href="mailto:{text}">{text}</a>'
    digits = re.sub(r'[ ().-]', '', value)
    if re.fullmatch(r'\+?[0-9]{5,20}', digits):
        return f'<a href="tel:{digits}">{text}</a>'
    return text


STYLE = """
:root{color-scheme:light;font:16px/1.55 system-ui,sans-serif;color:#18334b;background:#edf4f5}
*{box-sizing:border-box}
body{max-width:560px;margin:0 auto;padding:16px 16px 36px}
header,nav,.line,section h2{display:flex;align-items:center}
header,.line{justify-content:space-between;gap:12px}
header{margin:2px 0 18px;font-size:21px;font-weight:700;letter-spacing:-.6px}
header b{display:flex;gap:7px;align-items:center}svg{flex-shrink:0}
input[type=radio]{position:absolute;opacity:0;width:1px;height:1px}
nav{border-radius:99px;padding:3px;background:#dce7ea;letter-spacing:.3px}
nav label{font-size:13px;text-align:center;border-radius:99px;min-width:44px;line-height:36px;cursor:pointer}
#en:checked~header [for=en],#mn:checked~header [for=mn]{background:#fff;box-shadow:0 2px 5px #18334b1c}
#en:focus-visible~header [for=en],#mn:focus-visible~header [for=mn]{outline:3px solid #16727b}
#en:checked~main [lang=mn],#mn:checked~main [lang=en]{display:none}
main{overflow-wrap:anywhere;background:white;border:1px solid #dce6e9;box-shadow:0 12px 40px #143e5412;border-radius:20px;overflow:hidden}
.hero{background:#12334c;color:#fff;padding:24px 22px;position:relative}
.hero p,.hero h1{margin:0}.hero p{font-size:14px;font-weight:550;color:#a6e6df}
h1{font-size:clamp(23px,6.5vw,32px);line-height:1.17;letter-spacing:-.5px;padding:6px 0 0}
.line>svg{color:#86dccb}
dl{margin:18px 0 0;padding-top:16px;border-top:1px solid #ffffff3b}
dt{color:#c0d5e0;font-size:13px}
dd{margin:1px 0 0;font-weight:600}
dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px 14px}
dl div:last-child{grid-column:1/-1}
code{color:white;font:15px/1.2 ui-monospace,Consolas,monospace;user-select:all}
section{padding:20px 0;margin:0 22px}
section+section{border-top:1px solid #dce6e9}
h2{gap:9px;margin:0 0 8px;font-size:17px;line-height:1.35}
h2 svg{color:#0b7977}
section p{margin:0;color:#395167;font-size:15px;white-space:pre-wrap}
section a{display:block;width:fit-content;font-weight:650;color:#006665;margin-top:8px;text-underline-offset:4px;padding:6px 0}
aside{margin:0 22px 22px;padding:12px;border-radius:10px;background:#edf6f5;color:#365659;font-size:13px}
@media(max-width:340px){body{padding:10px}.hero{padding:16px}section{margin:0 16px}dl{grid-template-columns:1fr}code{font-size:14px}}
@media print{body{padding:0}nav{display:none}main{box-shadow:none}.hero,.hero p,dt,code{background:white;color:#12334c}section,.hero{break-inside:avoid}}
"""


def icon(shape, size=22):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" '
            f'stroke-width="1.7" aria-hidden="true"><path d="{shape}"/></svg>')


def render(record, mn=False):
    # Select individual public fields even if the storage projection grows.
    kind = record['kind']
    title = 'Шүдэлбэрийн паспорт' if mn else 'Restoration passport'
    return f"""<!doctype html>
<html lang="{'mn' if mn else 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<title>Oyudent · {title}</title><style>{STYLE}</style></head>
<body>
<input id="en" name="language" type="radio" aria-label="English" {'' if mn else 'checked'}>
<input id="mn" name="language" type="radio" aria-label="Монгол" {'checked' if mn else ''}>
<header><b><svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true">
<path fill="#2658c8" d="M19.9 5.2C28-.2 39 3.5 37.2 15C36.1 22.7 32.6 37.7 27 37.7C23.4 37.7 25.3 22.8 20.5 22.4C15.9 22.1 17.1 37.6 12.8 37.6C8.4 37.6 4.7 25 3 16.2C.7 5.8 9.7-.5 19.9 5.2Z"/>
<path fill="#78b2ff" d="M3 16.2C.7 5.8 9.7-.5 19.9 5.2C23.6 7.4 26.5 9.7 31.6 9C20.2 19.3 14.8 4.9 3 16.2Z"/></svg>Oyudent</b>
<nav><label for="en" lang="en">EN</label><label for="mn" lang="mn">МН</label></nav></header>
<main><div class="hero"><div class="line"><div>
<p>{label('Restoration passport', 'Шүдэлбэрийн паспорт')}</p>
<h1>{label(kind, KINDS.get(kind, kind))}</h1></div>
{icon('M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6', 38)}</div>
<dl><div><dt>{label('Material brand', 'Материалын брэнд')}</dt>
<dd>{escape(record['brand'])}</dd></div>
<div><dt>{label('Made on', 'Үйлдвэрлэсэн огноо')}</dt><dd>{escape(record['produced'])}</dd></div>
<div><dt>{label('Passport ID', 'Паспортын дугаар')}</dt><dd><code>{escape(record['id'])}</code></dd></div></dl></div>
<section><h2>{icon('M12 5C5 0 1 6 4 12c2 3 1 9 4 9 2 0 2-7 4-7s2 7 4 7c3 0 2-6 4-9 3-6-1-12-8-7Z')}
{label('Care instructions', 'Арчилгааны заавар')}</h2><p>{escape(record['care'])}</p></section>
<section><h2>{icon('M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h3')}
{label('Warranty terms', 'Баталгааны нөхцөл')}</h2><p>{escape(record['terms'])}</p></section>
<section><h2>{icon('M4 4h16v13h-9l-5 4v-4H4z M8 9h8 M8 13h5')}
{label('Warranty contact', 'Баталгааны асуудлаар холбогдох')}</h2>
<p>{label('Show your dentist this passport to request a warranty review.', 'Баталгааны хүсэлт гаргахдаа энэ паспортыг эмчлэгч эмчдээ үзүүлнэ үү.')}</p>
{contact_link(record['contact'])}</section>
<aside>{label('Anyone with this link can view the certificate. Keep your card private.', 'Энэ холбоостой хүн бүр гэрчилгээг харах боломжтой. Картаа бусдад бүү дамжуулаарай.')}</aside>
</main></body></html>""".encode('utf-8')


def page(handler):
    """Write response headers and provide a stream to the existing GET/HEAD handlers."""
    try:
        record = lookup(getattr(handler.server, 'database', None), handler.path)
        if record:
            mn = handler.headers.get('Accept-Language', '').lower().startswith('mn')
            status, data = 200, render(record, mn)
        else:
            status, data = 404, 'Certificate not found. / Гэрчилгээ олдсонгүй.'.encode()
    except sqlite3.Error:
        status, data = 503, 'Certificate unavailable. / Түр хүлээгээд дахин оролдоно уу.'.encode()
    handler.cache = None
    handler.send_response(status)
    media = 'text/html' if status == 200 else 'text/plain'
    handler.send_header('Content-Type', media + '; charset=utf-8')
    handler.send_header('Content-Length', str(len(data)))
    handler.send_header('Cache-Control', 'no-store')
    handler.send_header('Referrer-Policy', 'no-referrer')
    handler.send_header('X-Content-Type-Options', 'nosniff')
    handler.send_header('X-Robots-Tag', 'noindex, nofollow, noarchive')
    handler.send_header('Content-Security-Policy',
                        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; "
                        "form-action 'none'; base-uri 'none'")
    handler.end_headers()
    return BytesIO(data)


class PublicOnly(BaseHTTPRequestHandler):
    """Opt-in local test listener. No files, auth sessions, clinical endpoints or uploads."""
    timeout = 10

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.headers.get_all('Host') != [self.server.authority]:
            return self.send_error(403)
        with page(self) as content:
            self.wfile.write(content.read())

    def reject(self):
        self.send_error(405)

    do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = reject


@contextmanager
def lan_server(database, bind):
    if not bind:
        yield None
        return
    address = private_ip(bind)
    with ThreadingHTTPServer((address, PORT), PublicOnly) as server:
        server.authority = f'{address}:{server.server_port}'
        server.database = database
        worker = Thread(target=server.serve_forever, args=(.15,), daemon=True)
        worker.start()
        try:
            yield 'http://' + server.authority
        finally:
            server.shutdown()
            worker.join()
