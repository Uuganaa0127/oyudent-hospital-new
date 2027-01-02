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


# The sample hosts UI and API on one isolated, dynamically assigned loopback port.
sample_port = None


def request(method, path, body=None, token='', code=200):
    client = HTTPConnection('127.0.0.1', sample_port, timeout=12)
    headers = {'Origin': f'http://127.0.0.1:{sample_port}'}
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
            return json.loads(data) if path.startswith('/api/') else data
    finally:
        client.close()


@contextmanager
def sample(root, temp):
    global sample_port
    child = subprocess.Popen([str(root/'runtime/python.exe'), '-B', str(root/'server/desktop_app.py'), 'tour'],
                             env=dict(os.environ, LOCALAPPDATA=temp), cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        result = re.fullmatch(r'READY TOUR ([0-9]{4,5}) ([A-Za-z0-9_-]{43})', child.stdout.readline().decode().strip())
        assert result, 'Isolated Hospital sample did not start.'
        sample_port = int(result[1])
        yield lambda user: request('POST', '/api/login', dict(user=user, password=result[2]))['token']
    finally:
        sample_port = None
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


def check_overview(admin, reception, lab, stock, dentist):
    revision = request('GET', '/api/revision', token=admin)['revision']
    request('GET', '/api/overview', token=dentist, code=403)
    for token in (admin, lab, stock, reception):
        summary = request('GET', '/api/overview', token=token)
        assert summary['revision'] == revision
        if token in (stock, reception):
            assert set(summary) == {'revision', 'supply'}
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
    for token, care, supply in ((admin, True, True), (reception, False, True),
                                (lab, True, False), (dentist, False, False), (stock, False, True)):
        state = request('GET', '/api/state', token=token)
        assert (state['careAvailable'], state['supplyAvailable']) == (care, supply)
        assert state['overviewAvailable'] == (care or supply)
        for path, allowed in (('/api/care', care), ('/api/supply', supply)):
            request('GET', path, token=token, code=200 if allowed else 403)

    care = request('GET', '/api/care', token=admin)
    assert care['manage'] and request('GET', '/api/care', token=lab)['manage']
    report = dict(action='report', version=care['version'], device='mill', mode='simulation',
                  title='Bundle check', priority='normal', note='')
    care = request('POST', '/api/care', report, admin)
    mill = next(d for d in care['devices'] if d['id'] == 'mill')
    issue = next(i for i in mill['issues'] if i['title'] == report['title'])
    assert issue['status'] == 'open'
    request('POST', '/api/care', dict(action='resolve', version=care['version'], device='mill',
            mode='simulation', id=issue['id'], note='Test resolution'), dentist, 403)

    current = request('GET', '/api/supply', token=reception)
    assert current['stock'] and 'usage' in current
    item = 'Bundle test discs'
    current = request('POST', '/api/supply', dict(action='request', version=current['version'],
                      material=item, unit='box', quantity=5), reception)
    order = next(o for o in current['orders'] if o['material'] == item)
    assert order['status'] == 'requested'
    approve = dict(action='approve', version=current['version'], id=order['id'])
    request('POST', '/api/supply', approve, reception, 403)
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


def check_departments(admin, billing, lab, reception):
    request('GET', '/api/shift-handover', token=lab, code=403)
    request('GET', '/api/shift-inbox', token=billing, code=403)
    desk = request('GET', '/api/shift-handover', token=reception)
    send = dict(action='send', day=desk['today'], revision=desk['revision'],
                version=desk['version'], note='Confirm tomorrow’s first booking.')
    first = request('POST', '/api/shift-handover', send, reception)
    request('POST', '/api/shift-handover', send, reception, 409)
    assert request('GET', '/api/shift-inbox', token=admin)['unread'] == 1
    assert desk['visits'] == first['reports'][0]['visits']
    assert any(v['start'][:10] > desk['today'] for v in desk['visits'])
    assert all('dentist' in v and 'service' in v and 'note' not in v for v in desk['visits'])
    ack = dict(action='ack', version=first['version'], id=first['reports'][0]['id'])
    request('POST', '/api/shift-handover', ack, admin)
    assert request('GET', '/api/shift-inbox', token=reception)['unread'] == 0
    print('PASS  Reception shift handover, upcoming appointments, private inbox and receipt.')
    # The Windows sample is disposable. No government, banking or other external services.
    for token in (billing, lab, reception):
        request('GET', '/api/hr', token=token, code=403)
    request('GET', '/api/finance', token=lab, code=403)
    f = request('GET', '/api/finance', token=billing)
    assert not f['allowSend']
    date_key = f['today']
    actual = {'Cash':144000, 'Card':330000, 'Bank transfer':166000, 'Other':0}
    count = dict(action='reconcile', date=date_key, previous=0, version=f['version'],
                 movements=f['movements'][date_key], opening=50000, actual=actual)
    request('POST', '/api/finance', count, billing, 400)
    diff = request('POST', '/api/finance', dict(count, note='Fictional shortage'), billing)
    first = diff['counts'][0]
    assert first['difference']['Cash'] == -1000
    actual['Cash'] = 145000
    corrected = dict(count, previous=first['id'], note='Recount in sample')
    matched = request('POST', '/api/finance', corrected, billing)
    assert not any(matched['counts'][0]['difference'].values())
    request('POST', '/api/finance', corrected, billing, 409)
    assert matched['journal'] == f['journal']
    h = request('GET', '/api/hr', token=admin)
    slip = h['runs'][0]
    assert slip['status'] == 'draft'
    body = dict(id=slip['id'], revision=h['revision'], version=h['version'])
    request('POST', '/api/hr', dict(body, action='paid', reference='Sample'), admin, 409)
    approval = request('POST', '/api/hr', dict(body, action='approve'), admin)
    assert approval['runs'][0]['status'] == 'approved'
    record = dict(body, action='paid', version=approval['version'], reference='TEST-NO-TRANSFER')
    paid = request('POST', '/api/hr', record, admin)
    assert paid['runs'][0]['status'] == 'paid'
    request('POST', '/api/hr', record, admin, 409)

    def advance(stage, expected=200, **fields):
        state = request('GET', '/api/state', token=lab)
        case = next(row for row in state['clinic']['tables']['lab'] if row['id'] == 4)
        case['stage'] = stage
        case['history'].append(dict(stage=stage, actor='lab', at=datetime.now().isoformat(timespec='milliseconds'), **fields))
        request('POST', '/api/save', dict(clinic=state['clinic'], revision=state['revision']), lab, expected)
    advance('Received', 409)
    advance('In production', qc='hold', note='Sample shade review')
    advance('Received', 409)
    advance('In production', qc='cleared', note='Sample rechecked', lot='TEST-DENT-04',
            orderChecked=True, finishChecked=True)
    advance('Received')
    advance('Fitted', 403)
    print('PASS  Lab QC, HR approvals and Finance recount with cross-role access and duplicate checks.')


def check_version(root):
    source = Path(__file__).resolve().parents[1]
    release = json.loads(subprocess.check_output(['node', str(source/'tool/version.cjs')], timeout=10))
    version, build = release['version'], release['build_number']
    label = f'{version} (build {build})'
    assert f'<b>{label}</b>' in (root/'workstation.html').read_text(encoding='utf-8')
    assert json.loads(request('GET', '/version.json')) == release
    assert request('GET', '/hub/version.js') == (source/'web/hub/version.js').read_bytes()
    # Inspect both the title's .NET version and Windows Explorer's file/product versions.
    details = subprocess.check_output([
        'powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
        "$exe=$env:OYUDENT_TEST_EXE; $v=[Diagnostics.FileVersionInfo]::GetVersionInfo($exe); "
        "[Reflection.AssemblyName]::GetAssemblyName($exe).Version.ToString(); "
        "$v.FileVersion; $v.ProductVersion"
    ], env=dict(os.environ, OYUDENT_TEST_EXE=str(root/'Oyudent-Hospital.exe')), timeout=15, text=True)
    assert details.splitlines() == [f'{version}.{build}', f'{version}.{build}', f'{version}+{build}'], details
    print(f'PASS  Hospital {label} matches pubspec, Windows, welcome screen and served web assets.')


def check(root, temp):
    assert (root/'Oyudent-Hospital.exe').is_file()
    assert not list(root.rglob('Oyudent-Monitor.exe')) and not list(root.rglob('Oyudent-Chairs.exe'))
    with sample(root, temp) as login:
        check_version(root)
        for file in ('start.js', 'app.js', 'model.js', 'launcher.js', 'launcher.css', 'hospital.css', 'equipment.css',
                     'equipment.js', 'care.js', 'care.css', 'supply.js', 'supply.css', 'lab-qr.js',
                  'frontdesk.js', 'frontdesk.css', 'reporting.js', 'reporting.css', 'handover.js', 'handover.css','desk-shift.js','desk-shift.css',
                  'reception.js', 'reception.css', 'desk-flow.js', 'desk-flow.css', 'desk-public.js', 'desk-public.css',
                  'desk-payments.js', 'desk-payments.css',
                  'hr.js', 'hr.css', 'finance.js', 'finance.css', 'finance-reports.js', 'ops.js',
                 'chairs.js', 'chairs.css', 'scene.js', 'renderer.js', 'clinic.png'):
            assert len(request('GET','/hub/'+file)) > 100
        admin, reception, lab, dentist = map(login, ('preview', 'reception', 'lab', 'dentist'))
        for mode in ('cad', 'splint', 'nightguard'):
            editor = request('GET', '/assets/assets/studios/splint.html?mode=' + mode)
            assert b'const HospitalCADEntry = ' in editor and b'const hospitalAppliance = ' in editor
            assert b'window.oyudentDesktop?.auditSTL?.(bytes)' in editor
        print('PASS  Offline restorative CAD, Auto Splint and Night Guard routes.')
        def state(token):
            return request('GET','/api/state',token=token)
        def specialty(snapshot):
            return next(d for d in snapshot['clinic']['doctors'] if d['id'] == profile_id)
        assert state(reception)['receptionAvailable'] and not state(dentist)['receptionAvailable']
        for route in ('desk-flow', 'desk-payments', 'desk-balances'):
            assert 'revision' in request('GET', '/api/'+route, token=reception)
            request('GET', '/api/'+route, token=dentist, code=403)
            request('GET', '/api/'+route, code=401)
        def alert(actor, action):
            return request('POST', '/api/desk-page', dict(action=action, visit=1,
                           revision=state(actor)['revision']), actor)
        alert(reception, 'send')
        assert state(dentist)['waitingCalls'] == {'1': 'sent'}
        alert(dentist, 'seen')
        assert state(reception)['waitingCalls'] == {'1': 'seen'}
        print('PASS  Reception queue, checkout, follow-ups and doctor acknowledgement.')
        signed_in = state(dentist)
        profile_id = signed_in['doctorId']
        original = specialty(signed_in).copy()
        assert original['specialty'] == 'Orthodontics'
        specialty(signed_in)['specialty'] = 'Cosmetic dentistry'
        request('POST', '/api/save', signed_in, dentist, 403)
        roster = state(admin)
        specialty(roster)['specialty'] = 'Согог засал'
        request('POST', '/api/save', roster, admin)
        updated = state(dentist)
        assert specialty(updated) == dict(original, specialty='Согог засал')
        assert updated['clinic']['visits'] == signed_in['clinic']['visits']
        request('POST', '/api/save', roster, admin, 409)
        roster = state(admin)
        specialty(roster)['specialty'] = 'Orthodontics'
        request('POST', '/api/save', roster, admin)
        assert specialty(state(dentist))['specialty'] == 'Orthodontics'
        print('PASS  Administrator updates dentist specialty without changing assigned visits.')
        def action(token, key, device, code=200):
            return request('POST','/api/equipment',dict(action=key,device=device),token,code)
        assert state(admin)['equipmentAvailable'] and not state(reception)['equipmentAvailable']
        request('GET', '/api/equipment', token=reception, code=403)
        action(dentist, 'start', 'mill', 403)
        request('POST','/api/equipment',dict(action='pair'),lab,403)
        print('PASS  Single Hospital launcher, integrated assets and staff permissions.')
        current = state(reception)
        visits = current['clinic']['visits']
        visit_id = max(v['id'] for v in visits) + 1
        visit = next(v for v in visits if v['stage'] == 'booked').copy()
        visit.update(id=visit_id,start=(date.today()+timedelta(days=1)).isoformat()+'T09:30:00.000',minutes=30)
        current['clinic']['visits'].append(visit)
        request('POST','/api/save',current,reception)
        assert any(v['id']==visit_id for v in state(admin)['clinic']['visits'])
        print('PASS  Reception booking shared with administrator.')
        for device in ('mill', 'printer', 'furnace'):
            action(lab,'start',device)
        action(lab,'pause','printer')
        action(admin,'fault','furnace')
        latest=action(admin,'complete','mill')
        assert [d['status'] for d in latest['devices']]==['complete','paused','fault']
        assert not latest['phone']['active'] and latest['telegram']['status']=='off'
        doctor = state(dentist)
        assert not doctor['equipmentAvailable'] and not doctor['careAvailable']
        assert set(doctor['floors']) == {'clinic', 'presence'}
        assert not doctor['supplyAvailable'] and doctor['clinic']['tables']['lab']
        assert not {'stock','usage'}.intersection(doctor['clinic']['tables'])
        request('GET','/api/equipment',token=dentist,code=403)
        request('POST','/api/supply',dict(action='request',version=0,material='Sample',unit='box',
                                         quantity=1),dentist,403)
        assert len(request('GET','/api/passports',token=admin)) > 0
        print('PASS  Equipment actions across roles, notifications off and passports accessible.')
        stock = login('stock')
        alert_ids = check_alerts(admin)
        check_overview(admin, reception, lab, stock, dentist)
        new = dict(action='add', type='mill', name='Extra mill', mode='simulation', duration=60, path='')
        request('POST', '/api/equipment', new, lab, 403)
        result = request('POST', '/api/equipment', new, admin)
        assert result['addedDevice'] == 'mill-2'
        check_extra_mill(result)
        assert any(d['id'] == 'mill-2' for d in request('GET', '/api/care', token=lab)['devices'])
        issue, order = check_services(admin, reception, lab, dentist, stock)
        check_departments(admin, login('billing'), lab, reception)
    with sample(root, temp) as login:
        auth=login('preview')
        current=request('GET','/api/state',token=auth)
        assert any(v['id']==visit_id for v in current['clinic']['visits'])
        tables = current['clinic']['tables']
        case = next(r for r in tables['lab'] if r['id'] == 4)
        assert case['stage'] == 'Received' and case['history'][-2]['lot'] == 'TEST-DENT-04'
        assert request('GET', '/api/hr', token=auth)['runs'][0]['status'] == 'paid'
        assert request('GET', '/api/shift-handover', token=auth)['reports'][0]['ackBy'] == 'preview'
        history = request('GET', '/api/finance', token=auth)['counts']
        assert [r['difference']['Cash'] for r in history] == [0, -1000]
        print('PASS  Restart retained signed lot, payment record and both reconciliation counts.')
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
