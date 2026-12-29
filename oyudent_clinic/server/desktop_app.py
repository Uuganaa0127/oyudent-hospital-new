"""Run the installed client in one window. Never expose a desktop folder."""
from contextlib import ExitStack,contextmanager
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import Thread

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
sys.path.insert(0,str(HERE))
import chairs
import desktop
import preview
import stations

DATA=Path(os.environ.get('LOCALAPPDATA',Path.home()))/'Oyudent'/'HospitalPreview'


@contextmanager
def serving(server):
    with server:
        worker=Thread(target=server.serve_forever,args=(0.15,),daemon=True)
        worker.start()
        try:
            yield server
        finally:
            server.shutdown()
            worker.join()


def publish(stack,database,ip):
    ip=stations.address(ip)
    chairs.require_workspace(database)
    certdir=DATA/'network'/ip
    if not certdir.exists():
        certdir.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run([str(ROOT/'runtime'/'HostCertificate.exe'),ip,str(certdir)],check=True,
                       capture_output=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    public=certdir/'cert.pem'
    server=chairs.chair_server(bind=ip,host=ip,cert=public,key=certdir/'key.pem',database=database)
    stack.enter_context(serving(server))
    info=stations.connection_info(ip,public.read_text(encoding='ascii'))
    (certdir/'clinic.oyuhospital').write_text(json.dumps(info), encoding='utf-8')
    return server.phone


def main(args):
    mode=args[0]
    if mode not in ('local','main','join','demo','--check'):
        raise ValueError('Invalid mode')
    preview.WEB=(ROOT/'web').resolve()
    if not all((preview.WEB/f).is_file() for f in ('index.html','main.dart.js','assets/assets/studios/splint.html','assets/assets/studios/ortho.html')):
        raise RuntimeError('Please extract all files.')
    if mode=='--check':
        desktop.check()
        return 0
    with ExitStack() as stack:
        stack.enter_context(serving(ThreadingHTTPServer((preview.HOST,preview.PORT),preview.Preview)))
        if mode=='join':
            ip,trust=stations.load_connection(args[1])
            code,kind,body=stations.remote(ip,trust,'GET','/api/status',{},None)
            if code!=200 or json.loads(body).get('setup') is not False:
                raise ValueError('Initialize the main PC first.')
            proxy=ThreadingHTTPServer((preview.HOST,8795),stations.Station)
            proxy.main_ip,proxy.trust,proxy.main_port=ip,trust,stations.PORT
            stack.enter_context(serving(proxy))
        elif mode!='demo':
            database=DATA/'test.sqlite'
            phone=None
            if mode=='main':
                try:
                    chairs.require_workspace(database)
                except ValueError:
                    print('ERROR SETUP',flush=True)
                    return 1
                phone=publish(stack,database,args[1])
            stack.enter_context(desktop.serve(database,8795,phone))
        print('READY',flush=True)
        # The shell owns this pipe. Its closure ends both servers even if it crashes.
        sys.stdin.buffer.readline()
    return 0


if __name__=='__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as error:
        print('ERROR '+type(error).__name__,flush=True)
        sys.exit(1)
