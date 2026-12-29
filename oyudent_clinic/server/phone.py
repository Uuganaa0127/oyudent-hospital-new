"""Ephemeral, one-photo handoff for a single HTTPS clinic listener."""
import base64
from collections import deque
from pathlib import Path
import re
import secrets
from threading import Lock, Timer
from time import monotonic

from hospital import check, Problem

PAGE = Path(__file__).with_suffix('.html')
LIMIT = 4 * 1024 * 1024
TTL = 180


def camera_jpeg(raw):
    """Accept the phone canvas encoder's bounded single-frame JPEG format."""
    if len(raw)<64 or not raw.startswith(b'\xff\xd8') or not raw.endswith(b'\xff\xd9'):
        return False
    pos, frame = 2, False
    while pos+4 < len(raw):
        if raw[pos]!=255:
            return False
        marker=raw[pos+1]
        size=int.from_bytes(raw[pos+2:pos+4],'big')
        if size<2 or pos+size+2 > len(raw):
            return False
        if marker in (0xc0,0xc1,0xc2):
            if frame or size<11 or raw[pos+4]!=8:
                return False
            h,w=(int.from_bytes(raw[pos+i:pos+i+2],'big') for i in (5,7))
            if not (48<=h<=1600 and 48<=w<=1600):
                return False
            frame=True
        elif marker==0xda:
            return frame and size>=6 and pos+size+4<len(raw)
        elif marker not in (0xc4,0xdb,0xdd,0xe0,0xe2,0xee):
            return False
        pos+=size+2
    return False


class Transfers:
    def __init__(self, origin):
        self.origin=origin
        self.pending={}
        self.lock=Lock()
        self.recent=deque()

    def _remove(self, code):
        old=self.pending.pop(code,None)
        if old:
            old['timer'].cancel()

    def _expire(self, code, deadline):
        with self.lock:
            if self.pending.get(code,{}).get('until')==deadline:
                self._remove(code)

    def _find(self, code):
        item=self.pending.get(code)
        if item and item['until']<=monotonic():
            self._remove(code)
            return None
        return item

    def staff(self, method, path, session, branch):
        with self.lock:
            if method=='POST' and path=='phone/start':
                for code,row in list(self.pending.items()):
                    if row['session']==session or row['until']<=monotonic():
                        self._remove(code)
                check(len(self.pending)<16,'Too many pending transfers.',429)
                code=f'{secrets.randbelow(100000000):08d}'
                while code in self.pending:
                    code=f'{secrets.randbelow(100000000):08d}'
                until=monotonic()+TTL
                timer=Timer(TTL,self._expire,args=(code,until))
                timer.daemon=True
                self.pending[code]=dict(timer=timer,until=until,session=session,branch=branch,image=None)
                timer.start()
                return dict(code=code,url=self.origin+'/phone',expires=TTL)
            check(method in ('GET','DELETE') and re.fullmatch(r'phone/[0-9]{8}',path),'Invalid request.',400)
            code=path[6:]
            row=self._find(code)
            check(row and row['session']==session and row['branch']==branch,'Transfer unavailable.',404)
            if method=='DELETE':
                self._remove(code)
                return {}
            if row['image'] is None:
                return {'status':'waiting'}
            self._remove(code)
            return {'status':'ready','image':base64.b64encode(row['image']).decode('ascii')}

    def upload(self, request):
        try:
            with self.lock:
                now=monotonic()
                while self.recent and self.recent[0][0] <= now-60:
                    self.recent.popleft()
                addr=request.client_address[0]
                check(len(self.recent)<60 and sum(ip==addr for _,ip in self.recent)<10,
                      'Please wait before trying again.',429)
                self.recent.append((now,addr))
                codes=request.headers.get_all('X-Photo-Code',[])
                check(len(codes)==1 and re.fullmatch('[0-9]{8}',codes[0]),'Invalid code.',400)
                code=codes[0]
                row=self._find(code)
                check(row and row['image'] is None,'Transfer unavailable.',404)
                deadline=row['until']
            length=int(request.headers.get('Content-Length','0'))
            check(request.headers.get_content_type()=='image/jpeg' and 0<length<=LIMIT,'Invalid photo.',400)
            raw=request.rfile.read(length)
            check(length==len(raw) and camera_jpeg(raw),'Invalid photo.',400)
            with self.lock:
                row=self._find(code)
                check(row and row['until']==deadline and row['image'] is None,'Transfer unavailable.',404)
                row['image']=raw
            return request.respond(200,{'ok':True})
        except (TypeError,ValueError):
            return request.respond(400,{'error':'Invalid request.'})
        except Problem as error:
            return request.respond(error.status,{'error':str(error)})

    def page(self, request):
        html=PAGE.read_bytes()
        request.send_response(200)
        request.send_header('Content-Type','text/html; charset=utf-8')
        request.send_header('Content-Length',str(len(html)))
        request.send_header('Cache-Control','no-store')
        request.send_header('Content-Security-Policy',
                            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; "
                            "connect-src 'self'; img-src data: blob:; frame-ancestors 'none'; form-action 'none'")
        request.end_headers()
        request.wfile.write(html)
