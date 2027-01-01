"""Exercise an extracted Windows Hospital installation using only temporary, fictional records."""
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


# A running desktop uses the usual two ports. Bind the test server pair to
# unused loopback ports so its requests cannot reach a live Hospital profile.
PORTS = {}
BIND_TEST_PORTS = """
import http.server, runpy, sys
server = http.server.ThreadingHTTPServer
bind = server.server_bind
def ephemeral(self):
    host, port = self.server_address
    assert host == '127.0.0.1' and port in (8791,8795)
    self.server_address = (host, 0)
    bind(self)
    print('PORT',port,self.server_port,flush=True)
server.server_bind = ephemeral
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0],run_name='__main__')
"""


def request(method, path, body=None, token='', code=200, port=8795):
    client = HTTPConnection('127.0.0.1', PORTS[port], timeout=12)
    headers = {'Origin': 'http://127.0.0.1:8791'}
    if token:
        headers.update({'Authorization': 'Bearer ' + token, 'X-Oyudent-Branch': '1'})
    if body is not None:
        headers['Content-Type'] = 'application/json'
    try:
        client.request(method, path, None if body is None else json.dumps(body), headers)
        response = client.getresponse()
        data = response.read()
        if response.status != code:
            raise AssertionError((method, path, response.status, code))
        if code == 200:
            return data if port == 8791 else json.loads(data)
    finally:
        client.close()


@contextmanager
def sample(root, temp):
    child = subprocess.Popen([str(root/'runtime/python.exe'), '-B', '-c', BIND_TEST_PORTS, str(root/'server/desktop_app.py'), 'tour'],
                             env=dict(os.environ, LOCALAPPDATA=temp), cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        PORTS.clear()
        for _ in range(2):
            pair = child.stdout.readline().decode().strip().split()
            assert len(pair)==3 and pair[0]=='PORT'
            PORTS[int(pair[1])] = int(pair[2])
        assert set(PORTS)=={8791,8795}
        result = re.fullmatch(r'READY TOUR ([A-Za-z0-9_-]{43})', child.stdout.readline().decode().strip())
        assert result, 'Isolated Hospital sample did not start.'
        yield lambda user: request('POST', '/api/login', dict(user=user, password=result[1]))['token']
    finally:
        child.stdin.close()
        assert child.wait(timeout=10) == 0


def check_alerts(admin):
    # The worker reads committed state on its own clock, including after restart.
    deadline = time.monotonic() + 8
    while True:
        response = request('GET', '/api/equipment', token=admin)
        assert response['servicePrefs'] == dict(maintenance=True, stock=True)
        alerts = response['serviceAlerts']
        if len(alerts) >= 3 or time.monotonic() >= deadline:
            break
        time.sleep(0.2)
    assert sorted(a['kind'] for a in alerts) == ['low_stock', 'low_stock', 'maintenance']
    for alert in alerts:
        assert set(alert) == {'id', 'kind', 'at', 'mode', 'device', 'type', 'quantity', 'minimum'}
        assert alert['id'] and datetime.fromisoformat(alert['at']).tzinfo
        if alert['kind'] == 'maintenance':
            assert (alert['device'], alert['type'], alert['mode']) == ('mill', 'mill', 'simulation')
        else:
            assert alert['mode'] == 'stock' and alert['device'] == alert['type'] == ''
    assert sorted((a['quantity'], a['minimum']) for a in alerts if a['kind'] == 'low_stock') == [(3, 5), (4, 6)]
    ids = {a['id'] for a in alerts}
    assert len(ids) == 3
    return ids


def check_overview(admin, reception, lab, stock):
    request('GET', '/api/overview', token=reception, code=403)
    revision = request('GET', '/api/revision', token=admin)['revision']
    for token in (admin, lab, stock):
        summary = request('GET', '/api/overview', token=token)
        assert summary['revision'] == revision
        if token == stock:
            assert 'devices' not in summary and 'care' not in summary
        else:
            assert summary['care'] == dict(due=1, issues=1)
            devices = summary['devices']
            assert [d['id'] for d in devices] == ['mill', 'printer', 'furnace']
            assert all(set(d) == {'id', 'name', 'mode', 'type', 'status', 'progress'} for d in devices)
        if token == lab:
            assert 'supply' not in summary
        else:
            assert summary['supply'] == dict(low=2, orders=1)
    print('PASS  Compact Home overview scoped to each role and three active service alerts.')


def check_extra_mill(response):
    assert [d['id'] for d in response['devices']] == ['mill', 'printer', 'furnace', 'mill-2']
    mill = response['devices'][-1]
    assert mill['status'] == 'idle'
    machine = mill['machine']
    assert (machine['name'], machine['type'], machine['mode'], machine['duration']) == (
        'Extra mill', 'mill', 'simulation', 60)


def check_services(admin, reception, lab, dentist, stock):
    for token, care, supply in ((admin, True, True), (reception, False, False),
                                (lab, True, False), (dentist, True, True), (stock, False, True)):
        state = request('GET', '/api/state', token=token)
        assert (state['careAvailable'], state['supplyAvailable']) == (care, supply)
        assert state['overviewAvailable'] == (care or supply)
        for path, allowed in (('/api/care', care), ('/api/supply', supply)):
            request('GET', path, token=token, code=200 if allowed else 403)

    care = request('GET', '/api/care', token=admin)
    assert care['manage'] and not request('GET', '/api/care', token=dentist)['manage']
    report = dict(action='report', version=care['version'], device='mill', mode='simulation',
                  title='Bundle check', priority='normal', note='')
    care = request('POST', '/api/care', report, admin)
    mill = next(d for d in care['devices'] if d['id'] == 'mill')
    issue = next(i for i in mill['issues'] if i['title'] == report['title'])
    assert issue['status'] == 'open'
    request('POST', '/api/care', dict(action='resolve', version=care['version'], device='mill',
            mode='simulation', id=issue['id'], note='Test resolution'), dentist, 403)

    current = request('GET', '/api/supply', token=admin)
    item = 'Bundle test discs'
    current = request('POST', '/api/supply', dict(action='request', version=current['version'],
                      material=item, unit='box', quantity=5), admin)
    order = next(o for o in current['orders'] if o['material'] == item)
    assert order['status'] == 'requested'
    approve = dict(action='approve', version=current['version'], id=order['id'])
    request('POST', '/api/supply', approve, stock, 403)
    request('POST', '/api/supply', approve, dentist, 403)
    current = request('POST', '/api/supply', approve, admin)
    current = request('POST', '/api/supply', dict(action='order', version=current['version'],
                      id=order['id'], supplier='Fictional depot'), admin)
    receipt = dict(action='receive', version=current['version'], id=order['id'], quantity=2,
                   lot='BUNDLE-01', expiry=(date.today() + timedelta(days=365)).isoformat())
    received = request('POST', '/api/supply', receipt, admin)
    assert received['revision'] == current['revision'] + 1
    request('POST', '/api/supply', receipt, admin, 409)
    partial = next(o for o in received['orders'] if o['id'] == order['id'])
    assert (partial['status'], partial['received']) == ('partial', 2)
    assert [e['action'] for e in partial['history']] == ['request', 'approve', 'order', 'receive']
    print('PASS  Equipment Care report, Smart Supply approval, partial delivery and role permissions.')
    return issue, partial


def check(root, temp):
    assert (root/'Oyudent-Hospital.exe').is_file()
    assert not list(root.rglob('Oyudent-Monitor.exe')) and not list(root.rglob('Oyudent-Chairs.exe'))
    with sample(root, temp) as login:
        for file in ('start.js', 'app.js', 'model.js', 'launcher.js', 'launcher.css', 'hospital.css', 'equipment.css',
                     'equipment.js', 'care.js', 'care.css', 'supply.js', 'supply.css', 'lab-qr.js',
                     'chairs.js', 'chairs.css', 'scene.js', 'renderer.js', 'clinic.png'):
            assert len(request('GET','/hub/'+file,port=8791)) > 100
        admin, reception, lab, dentist = map(login, ('preview', 'reception', 'lab', 'dentist'))
        def state(token):
            return request('GET','/api/state',token=token)
        def action(token, key, device, code=200):
            return request('POST','/api/equipment',dict(action=key,device=device),token,code)
        assert state(admin)['equipmentAvailable'] and not state(reception)['equipmentAvailable']
        request('GET', '/api/equipment', token=reception, code=403)
        action(dentist, 'start', 'mill', 403)
        request('POST','/api/equipment',dict(action='pair'),lab,403)
        print('PASS  Single Hospital launcher, integrated assets and staff permissions.')
        current = state(reception)
        visit = current['clinic']['visits'][1].copy()
        visit.update(id=5,start=(date.today()+timedelta(days=1)).isoformat()+'T09:30:00.000',minutes=30)
        current['clinic']['visits'].append(visit)
        request('POST','/api/save',current,reception)
        assert any(v['id']==5 for v in state(admin)['clinic']['visits'])
        print('PASS  Reception booking shared with administrator.')
        for device in ('mill', 'printer', 'furnace'):
            action(lab,'start',device)
        action(lab,'pause','printer')
        action(admin,'fault','furnace')
        latest=action(admin,'complete','mill')
        assert [d['status'] for d in latest['devices']]==['complete','paused','fault']
        assert not latest['phone']['active'] and latest['telegram']['status']=='off'
        doctor=request('GET','/api/equipment',token=dentist)
        assert not doctor['operate'] and 'phone' not in doctor and 'telegram' not in doctor
        assert len(request('GET','/api/passports',token=admin)) > 0
        print('PASS  Equipment actions across roles, notifications off and passports accessible.')
        stock = login('stock')
        alert_ids = check_alerts(admin)
        check_overview(admin, reception, lab, stock)
        new = dict(action='add', type='mill', name='Extra mill', mode='simulation', duration=60, path='')
        request('POST', '/api/equipment', new, lab, 403)
        result = request('POST', '/api/equipment', new, admin)
        assert result['addedDevice'] == 'mill-2'
        check_extra_mill(result)
        assert any(d['id'] == 'mill-2' for d in request('GET', '/api/care', token=lab)['devices'])
        issue, order = check_services(admin, reception, lab, dentist, stock)
    with sample(root, temp) as login:
        auth=login('preview')
        current=request('GET','/api/state',token=auth)
        assert len(current['clinic']['visits'])==5
        tables = current['clinic']['tables']
        current=request('GET','/api/equipment',token=auth)
        assert [d['status'] for d in current['devices']]==['complete','paused','fault','idle']
        check_extra_mill(current)
        assert check_alerts(auth) == alert_ids
        print('PASS  Restart preserved the additional mill and service alert identities.')
        print('PASS  Hospital restart preserved appointments and equipment state.')
        care = request('GET', '/api/care', token=auth)
        mill = next(d for d in care['devices'] if d['id'] == 'mill')
        assert issue in mill['issues']
        assert order in request('GET', '/api/supply', token=auth)['orders']
        receipt = order['history'][-1]
        lot = next(r for r in tables['stock'] if r['id'] == receipt['stockId'])
        assert (lot['material'], lot['lot'], lot['quantity']) == (order['material'], 'BUNDLE-01', 2)
        movements = [r for r in tables['usage'] if r['stock'] == lot['id']]
        assert len(movements) == 1 and movements[0]['id'] == receipt['movementId']
        assert movements[0]['delta'] == movements[0]['balance'] == 2
        print('PASS  Restart preserved the care issue, partial order, stock lot and single receipt.')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as temp:
        check(Path(sys.argv[1]).resolve(), temp)
