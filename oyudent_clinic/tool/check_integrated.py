"""Exercise the installed service as a child process. No real profile or LAN."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
from tempfile import TemporaryDirectory

root = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
from test_hospital import seed


def request(path, data=None, port=8795, token=None):
    conn = HTTPConnection('127.0.0.1', port, timeout=5)
    headers = {'Origin':'http://127.0.0.1:8791','Content-Type':'application/json'}
    if token:
        headers.update({'Authorization':'Bearer '+token,'X-Oyudent-Branch':'1'})
    try:
        conn.request('GET' if data is None else 'POST',path,
                     json.dumps(data).encode() if data is not None else None,headers)
        reply = conn.getresponse()
        assert reply.status == 200, (path,reply.status)
        return reply.read() if port==8791 else json.loads(reply.read())
    finally:
        conn.close()


def launch(mode, temp, check):
    with subprocess.Popen([root/'runtime/python.exe','-B',root/'server/desktop_app.py',mode],
            cwd=root, env=dict(os.environ,LOCALAPPDATA=temp),
            stdin=subprocess.PIPE,stdout=subprocess.PIPE) as service:
        try:
            assert service.stdout.readline().strip()==b'READY', mode
            check()
        finally:
            service.stdin.close()
            service.wait(timeout=10)
        assert service.returncode==0


def web():
    assert b'flutter_bootstrap' in request('/', port=8791)
    assert len(request('/main.dart.js',port=8791))>100000
    for file in ('lib/smile/smile_camera.html','assets/studios/ortho.html','assets/studios/splint.html'):
        assert len(request('/assets/'+file,port=8791))>1000


def register():
    assert request('/api/status')=={'setup':True}
    data=seed()
    data.update(patients=[],visits=[])
    admin=request('/api/setup',{'user':'testadmin','password':secrets.token_urlsafe(18),'clinic':data})
    token=admin['token']
    state=request('/api/state',token=token)
    clinic=state['clinic']
    assert clinic['patients']==[]
    clinic['patients']=seed()['patients'][:1]
    clinic['tables']['employees']=[dict(id=1,name='Synthetic clinician',role='doctor',
        doctorId='d1',start='2026-01-01',end=None,licenseExpiry=None,
        payType='monthly',rate=1000000,leaveDays=12)]
    clinic['tables']['leaveRequests']=[dict(id=1,employee=1,start='2026-01-02',
        end='2026-01-03',status='pending',actor='unverified')]
    fields=dict(status='open',dentist='d1',due='2026-12-31')
    clinic['tables']['coordination']=[dict(id=1,patient=1,kind='referral',subject='Synthetic case',
        history=[dict(at='2026-01-01T08:00:00Z',actor='unverified',note='Review request',**fields)],**fields)]
    request('/api/save',dict(clinic=clinic,revision=state['revision']),token=token)
    rows=request('/api/state',token=token)['clinic']['tables']
    assert rows['coordination'][0]['history'][0]['actor']=='testadmin'
    assert rows['leaveRequests'][0]['actor']=='testadmin'
    assert rows['employees'][0]['doctorId']=='d1'


def reopen():
    assert request('/api/status')=={'setup':False}


with TemporaryDirectory() as scratch:
    launch('demo',scratch,web)
    launch('local',scratch,register)
    launch('local',scratch,reopen)
print('Packaged services passed: demo, assets, local setup, shutdown, reopen.')
