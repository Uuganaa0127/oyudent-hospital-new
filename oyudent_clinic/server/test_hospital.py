"""In-process tests for the shared workspace using fictional records only."""

from contextlib import contextmanager
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import secrets
import sqlite3
import tempfile
import unittest

import hospital


DAY = '2026-12-18T09:00:00.000'


def seed():
    return {
        'version': 4, 'tables': {},
        'patients': [
            dict(id=i, name=f'Demo patient {i}', phone=f'0000000{i}',
                 birthDate=None, gender='', emergency='Emergency contact',
                 address='Private address', medicalNotes='Private note', allergies='Private history')
            for i in (1, 2)
        ],
        'doctors': [dict(id='d1', name='Demo dentist', phone='00000000',
                         email='doctor@example.invalid', room='One', specialty='General')],
        'catalog': [dict(id=1, name='Consultation', category='General', minutes=30, price=30000)],
        'visits': [
            dict(id=i, patient=i, dentist='d1', stage='booked', service='Consultation',
                 start=DAY.replace('09:', f'{i+8:02d}:'), minutes=30,
                 checkedInAt=None, startedAt=None, endedAt=None, examined=[])
            for i in (1, 2)
        ],
        'entries': [],
    }


def billing_data():
    lines = [dict(tooth=11, phase=1, amount=30000, serviceId=1, service='Consultation')]
    plan = dict(id=1, patient=1, dentist='d1', date=DAY, status='approved',
                history=[dict(actor='manager', note='Internal note', date=DAY,
                              event='Approved', amount=30000)], title='Approved plan',
                amount=30000, lines=lines)
    invoice = dict(id=1, patient=1, dentist='d1', date=DAY, plan=1, actor='manager',
                   description=plan['title'], lines=lines, amount=30000, due=DAY,
                   installments=[dict(amount=15000, due=DAY), dict(amount=15000, due='2027-01-18')])
    payment = dict(id=1, invoice=1, patient=1, dentist='d1', amount=12000, date=DAY,
                   method='Cash', reference='Internal receipt', actor='manager')
    return dict(plans=[plan, dict(plan, id=2, status='draft', history=[dict(plan['history'][0],event='Draft created')]), dict(plan, id=3, patient=2)],
                invoices=[invoice], payments=[payment])


class HospitalFixture(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / 'shared.sqlite'
        hospital.init(self.path)
        self.db = sqlite3.connect(self.path)
        self.db.row_factory = sqlite3.Row
        self.addCleanup(self.db.close)
        self.password = secrets.token_urlsafe(20)
        self.assertTrue(self.request('GET', 'status')['setup'])
        self.owner = self.request('POST', 'setup', body={
            'user': 'manager', 'password': self.password, 'clinic': seed(),
        })['token']

    def request(self, method, path, token=None, body=None, branch=None):
        headers = {}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        if branch is not None:
            headers['X-Oyudent-Branch'] = str(branch)
        with self.db:
            self.db.execute('BEGIN' if method == 'GET' else 'BEGIN IMMEDIATE')
            return hospital.api(self.db, method, path, headers, deepcopy(body) if body is not None else {})

    @contextmanager
    def denied(self, status):
        with self.assertRaises(hospital.Problem) as problem:
            yield
        self.assertEqual(problem.exception.status, status, str(problem.exception))

    def state(self, token=None, branch=None):
        return self.request('GET', 'state', token or self.owner, branch=branch)

    def save(self, state, token=None, branch=None):
        return self.request('POST', 'save', token or self.owner,
                            {k: state[k] for k in ('revision', 'clinic')}, branch)

    def user(self, role, *, branch=1, patient=None):
        name = f'{role}-{branch}'
        self.request('POST', 'account', self.owner, dict(
            user=name, password=self.password, branch=branch, role=role, patient=patient))
        return self.request('POST', 'login', body=dict(user=name, password=self.password))['token']

    def joined_doctor(self, name='joined-doctor', *, branch=1):
        proposal = self.request('POST', 'doctor-requests', self.owner,
                                dict(user=name, name='Demo dentist'), branch)
        approved = self.request('POST', 'doctor-invitation/respond', body=dict(
            code=proposal['code'], decision='approved', password=self.password))
        token = self.request('POST', 'login', body=dict(user=name, password=self.password))['token']
        return token, approved['doctorId']


class HospitalAPI(HospitalFixture):
    def test_setup_login_and_session_lifecycle(self):
        self.assertFalse(self.request('GET', 'status')['setup'])
        with self.denied(409):
            self.request('POST', 'setup', body=dict(user='other', password=self.password, clinic=seed()))
        with self.denied(401):
            self.request('GET', 'state')
        with self.denied(401):
            self.request('POST', 'login', body=dict(user='manager', password='wrong-password'))
        token = self.request('POST', 'login', body=dict(user='manager', password=self.password))['token']
        state = self.state(token)
        self.assertEqual(state['accounts'][0]['role'], 'admin')
        self.assertNotIn('password', state['accounts'][0])
        self.assertNotIn('salt', state['accounts'][0])
        self.request('POST', 'logout', token)
        with self.denied(401):
            self.state(token)
        self.assertTrue(self.state()['events'])

    def test_account_management_and_branch_boundaries(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        staff = self.user('doctor', branch=2)
        state = self.state(staff)
        self.assertEqual([b['name'] for b in state['branches']], ['West'])
        self.assertEqual(state['accounts'], [])
        self.assertEqual(state['events'], [])
        with self.denied(403):
            self.state(staff, 1)
        for operation in ['branch', 'account', 'active']:
            with self.denied(403):
                self.request('POST', operation, staff, {})
        with self.denied(400):
            self.request('POST', 'active', self.owner, dict(user='manager', active=False))
        with self.denied(400):
            self.user('patient', patient=999)
        with self.denied(404):
            self.request('POST', 'active', self.owner, dict(user='unknown', active=False))
        with self.denied(400):
            self.request('POST', 'active', self.owner, dict(user='doctor-2', active='false'))
        with self.denied(404):
            self.request('POST', 'blob', self.owner, b'x', branch=999)
        with self.denied(409):
            self.user('doctor', branch=2)
        self.request('POST', 'active', self.owner, dict(user='doctor-2', active=False))
        with self.denied(401):
            self.state(staff)
        with self.denied(401):
            self.request('POST', 'login', body=dict(user='doctor-2', password=self.password))
        self.request('POST', 'active', self.owner, dict(user='doctor-2', active=True))
        with self.denied(401):
            self.state(staff)
        self.assertTrue(self.request('POST', 'login', body=dict(user='doctor-2', password=self.password))['token'])

    def test_shared_patients_and_history_with_separate_operations(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        main = self.state()
        main['clinic']['patients'][0]['phone'] = '00000456'
        main['clinic']['tables'].update(billing_data())
        main['clinic']['tables']['history'] = [
            dict(id=1, patient=1, date=DAY, createdAt=DAY, author='manager',
                 case='Baseline', category='Progress note', text='Test history')
        ]
        self.save(main)
        west = self.state(branch=2)
        self.assertEqual(west['clinic']['patients'][0]['phone'], '00000456')
        self.assertEqual(west['clinic']['tables']['history'][0]['text'], 'Test history')
        self.assertEqual(west['clinic']['visits'], [])
        self.assertNotIn('payments', west['clinic']['tables'])
        west['clinic']['visits'] = [dict(seed()['visits'][0], minutes=45, start=DAY.replace('09:', '11:'))]
        self.save(west, branch=2)
        self.assertEqual(self.state()['clinic']['visits'][0]['minutes'], 30)
        self.assertEqual(self.state(branch=2)['clinic']['visits'][0]['minutes'], 45)

    def test_reception_edits_preserve_private_fields_and_reject_stale_snapshots(self):
        front = self.user('reception')
        obsolete = self.state()
        view = self.state(front)
        person = view['clinic']['patients'][0]
        self.assertEqual(person['medicalNotes'], '')
        person['phone'] = '00001234'
        self.save(view, front)
        with self.denied(409):
            self.save(obsolete)
        original = self.state()['clinic']['patients'][0]
        self.assertEqual(original['phone'], '00001234')
        self.assertEqual(original['medicalNotes'], 'Private note')
        view = self.state(front)
        view['clinic']['patients'][0]['allergies'] = 'Other'
        with self.denied(403):
            self.save(view, front)
        view = self.state(front)
        view['clinic']['tables']['history'] = [dict(id=1, patient=1, text='Unauthorized')]
        with self.denied(403):
            self.save(view, front)
        self.assertEqual(self.state()['clinic']['patients'][0]['allergies'], 'Private history')

    def test_reception_registers_and_checks_in_but_cannot_change_treatments(self):
        front = self.user('reception')
        view = self.state(front)
        person = dict(id=3, name='New patient', phone='+976 0000 0003')
        view['clinic']['patients'].append(dict(person, medicalNotes='Private note'))
        with self.denied(403):
            self.save(view, front)
        view['clinic']['patients'][-1] = person
        view['clinic']['patients'][0]['name'] = 'Revised patient'
        visits = view['clinic']['visits']
        visits[0].update(stage='arrived', checkedInAt=DAY+'123Z')
        visits[1]['stage'] = 'cancelled'
        visits.append(dict(id=3, patient=3, dentist='d1', service='Consultation',
                           start='2026-12-20T09:00:00.000', stage='booked', minutes=30))
        self.save(view, front)
        full = self.state()
        self.assertEqual(full['clinic']['patients'][2]['medicalNotes'], '')
        self.assertEqual(full['clinic']['patients'][0]['name'], 'Revised patient')
        self.assertEqual(full['clinic']['visits'][1]['stage'], 'cancelled')
        self.assertEqual(full['clinic']['visits'][2]['examined'], [])
        full['clinic']['visits'][0].update(startedAt=DAY+'124Z', examined=[11])
        self.save(full)
        view = self.state(front)
        self.assertIsNone(view['clinic']['visits'][0]['startedAt'])
        self.assertEqual(view['clinic']['activeVisitIds'], [view['clinic']['visits'][0]['id']])
        self.assertEqual(view['clinic']['visits'][0]['examined'], [])
        for index, changes in [(0, dict(stage='finished')), (0, dict(examined=[12])),
                               (0, dict(checkedInAt=None)), (2, dict(minutes=60)),
                               (2, dict(patient=2)), (2, dict(stage='arrived', startedAt=DAY))]:
            edited = deepcopy(view)
            edited['clinic']['visits'][index].update(changes)
            with self.denied(403):
                self.save(edited, front)
        view['clinic']['visits'][2]['stage'] = 'cancelled'
        self.save(view, front)
        self.assertEqual(self.state()['clinic']['visits'][0]['examined'], [11])

    def test_stock_balance_and_redacted_resave_preserve_treatment_links(self):
        stock = self.user('stock')
        view = self.state(stock)
        tables = view['clinic']['tables']
        lot = dict(id=1, material='Composite', lot='ABC', unit='syringe', minimum=2,
                   quantity=10, received='2026-12-17', expiry='2026-12-30')
        movement = dict(id=1, stock=1, delta=10, kind='Opening count', on='2026-12-17',
                        actor='other', balance=10, note='')
        tables.update(stock=[lot], usage=[movement])
        for target, changes in [('stock',dict(expiry='2026-02-30')), ('stock',dict(quantity=11)),
                                ('usage',dict(delta=-10)),('usage',dict(balance=9)),
                                ('usage',dict(kind='Unexpected')),('stock',dict(material=''))]:
            invalid = deepcopy(view)
            invalid['clinic']['tables'][target][0].update(changes)
            with self.denied(400):
                self.save(invalid, stock)
        self.save(view, stock)
        view = self.state()
        view['clinic']['entries'].append(dict(
            id=1, patient=1, tooth=11, serviceId=1, service='Consultation', dentist='d1',
            price=30000, date=DAY, material='Composite', lot='abc', note='Sensitive', visitId=None))
        with self.denied(400):
            self.save(view)
        tables = view['clinic']['tables']
        tables['stock'][0]['quantity'] = 8
        tables['usage'].append(dict(movement, id=2, kind='Treatment', note='Consultation',
                                    patient=1, entry=1, tooth=11, delta=-2, on=DAY[:10], balance=8))
        self.save(view)
        redacted = self.state(stock)
        self.assertEqual(redacted['clinic']['patients'], [])
        self.assertEqual(redacted['clinic']['entries'], [])
        t = redacted['clinic']['tables']
        self.assertFalse({'entry', 'patient', 'tooth', 'note'}.intersection(t['usage'][1]))
        t['stock'][0]['quantity'] = 7
        t['usage'].append(dict(movement, id=3, delta=-1, kind='Discard', note='Damaged', balance=7))
        self.save(redacted, stock)
        original = self.state()['clinic']['tables']['usage']
        self.assertEqual(original[1]['patient'], 1)
        self.assertEqual(original[1]['note'], 'Consultation')
        self.assertEqual(original[2]['actor'], 'stock-1')
        view = self.state(stock)
        view['clinic']['tables']['usage'][1]['patient'] = 2
        with self.denied(403):
            self.save(view, stock)

    def test_lab_multi_tooth_validation_and_prescription_lock(self):
        lab = self.user('lab')
        view = self.state(lab)
        order = dict(id=1, patient=1, dentist='d1', tooth=13, stage='Prescribed',
                     lab='Test lab', work='Bridge', shade='A2', instructions='', due='2026-12-20',
                     created='2026-12-18', history=[dict(stage='Prescribed', actor='other', at=DAY+'Z')])
        for teeth in (None, [], '13,12', [13,13], [13,29], [13,[]], [13,False], [12,13]):
            view['clinic']['tables']['lab'] = [dict(order, teeth=teeth)]
            with self.subTest(teeth=teeth), self.denied(400):
                self.save(view, lab)
        view['clinic']['tables']['lab'] = [dict(order, teeth=[13,12,11])]
        self.save(view, lab)
        view = self.state(lab)
        item = view['clinic']['tables']['lab'][0]
        self.assertEqual(item['teeth'], [13,12,11])
        self.assertEqual(item['shade'], 'A2')
        item['teeth'] = [13,12]
        with self.denied(403):
            self.save(view, lab)

    def test_lab_claim_fresh_upload_and_lock_status_history(self):
        lab = self.user('lab')
        view = self.state(lab)
        order = dict(id=1, patient=1, dentist='d1', tooth=11, stage='Prescribed',
                     lab='Demo lab', work='Crown', shade='', instructions='', due='2026-12-20',
                     created='2026-12-18', history=[dict(stage='Prescribed', actor='other', at=DAY+'Z')])
        view['clinic']['tables']['lab'] = [dict(order, tooth=19)]
        with self.denied(400):
            self.save(view, lab)
        view['clinic']['tables']['lab'] = [order]
        self.save(view, lab)
        data = bytes(80) + (1).to_bytes(4, 'little') + bytes(50)
        digest = hashlib.sha256(data).hexdigest()
        view = self.state(lab)
        item = view['clinic']['tables']['lab'][0]
        self.assertEqual(item['history'][0]['actor'], 'lab-1')
        item.update(blob=self.request('POST', 'blob', self.owner, data)['key'],
                    filename='upper.stl', sha256=digest)
        with self.denied(403):
            self.save(view, lab)
        item.update(blob=self.request('POST', 'blob', lab, data)['key'], sha256='0'*64)
        with self.denied(400):
            self.save(view, lab)
        item['sha256'] = digest
        self.save(view, lab)
        self.assertEqual(self.request('GET', 'blob/'+item['blob'], lab), data)
        for changes in [dict(patient=2),dict(tooth=12),dict(blob=None),dict(sha256='1'*64)]:
            view = self.state(lab)
            view['clinic']['tables']['lab'][0].update(changes)
            with self.denied(403):
                self.save(view, lab)
        view = self.state(lab)
        item = view['clinic']['tables']['lab'][0]
        item['stage'] = 'Received'
        item['history'].append(dict(actor='other',stage='Received',at=DAY))
        with self.denied(400):
            self.save(view, lab)
        item['stage'] = item['history'][-1]['stage'] = 'In production'
        self.save(view, lab)
        self.assertEqual(self.state()['clinic']['tables']['lab'][0]['history'][-1]['actor'], 'lab-1')

    def test_normalized_doctors_and_role_scoped_billing(self):
        doctor, dentist = self.joined_doctor()
        data = self.state()
        data['clinic']['doctors'][0].update(name='Updated doctor',room=None)
        tables = data['clinic']['tables']
        tables.update(billing_data())
        tables['invoices'].append(dict(tables['invoices'][0], id=2, plan=None, lines=[], dentist=dentist))
        tables['payments'].append(dict(tables['payments'][0], id=2, invoice=2, dentist=dentist))
        tables['reminders'] = [dict(id=1, patient=1, date=DAY, due=DAY, message='Notice', actor='manager')]
        self.save(data)
        view = self.state()
        self.assertEqual(view['clinic']['doctors'][0]['room'], '')
        self.assertEqual(view['clinic']['doctors'][0]['name'], 'Updated doctor')
        view['clinic']['doctors'][0]['id'] = 'd3'
        with self.denied(400):
            self.save(view)
        view = self.state(doctor)
        for key in ('invoices', 'payments'):
            self.assertEqual([r['dentist'] for r in view['clinic']['tables'][key]], [dentist])
        self.assertNotIn('reference', view['clinic']['tables']['payments'][0])
        view['clinic']['tables']['payments'][0]['amount'] = 1
        with self.denied(403):
            self.save(view, doctor)
        billing = self.user('billing')
        plans = self.state(billing)['clinic']['tables']['plans']
        self.assertEqual(len(plans), 2)
        self.assertTrue(all(p['status']=='approved' and 'history' not in p for p in plans))
        front = self.user('reception')
        view = self.state(front)
        self.assertEqual(view['clinic']['tables'], {})
        for key, rows in tables.items():
            edited = deepcopy(view)
            edited['clinic']['tables'][key] = rows
            with self.subTest(table=key), self.denied(403):
                self.save(edited, front)
        view['clinic']['patients'][0]['name'] = 'Revised name'
        self.save(view, front)
        self.assertEqual(self.state()['clinic']['tables'], tables)

    def test_portal_redaction_read_only_and_patient_filter(self):
        state = self.state()
        state['clinic']['tables'].update(billing_data())
        state['clinic']['tables']['reminders'] = [
            dict(id=i, patient=i, actor='manager', date=DAY, due=DAY, message=f'Notice {i}')
            for i in (1, 2)
        ]
        self.save(state)
        portal = self.user('patient', patient=1)
        result = self.state(portal)
        clinic = result['clinic']
        self.assertEqual([p['id'] for p in clinic['patients']], [1])
        self.assertEqual([v['patient'] for v in clinic['visits']], [1])
        self.assertEqual(clinic['entries'], [])
        self.assertEqual([p['id'] for p in clinic['tables']['plans']], [1])
        self.assertEqual([r['patient'] for r in clinic['tables']['reminders']], [1])
        self.assertEqual(clinic['tables']['payments'][0]['amount'], 12000)
        for key in ['reference', 'actor', 'history']:
            self.assertTrue(all(key not in r for rows in clinic['tables'].values() for r in rows))
        for text in ['Demo patient 2', 'Private note', 'Internal receipt', 'doctor@example.invalid']:
            self.assertNotIn(text, json.dumps(result))
        with self.denied(403):
            self.save(result, portal)
        with self.denied(403):
            self.request('POST', 'blob', portal, b'demo')

    def test_attachment_lifecycle_patient_files_and_lab_isolation(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        lab = self.user('lab')
        other_lab = self.user('lab', branch=2)
        doctor, _ = self.joined_doctor(branch=2)
        def upload(data):
            return self.request('POST', 'blob', self.owner, data)['key']
        scan, order = upload(b'scan'), upload(b'order')
        with self.denied(404):
            self.request('GET', 'blob/' + scan, self.owner)
        base = self.state()
        base['clinic']['tables']['files'] = [
            dict(id=1, patient=1, blob=scan, kind='upper', name='synthetic.stl',
                 author='manager', date=DAY, case='Baseline', size=4)
        ]
        base['clinic']['tables']['lab'] = [
            dict(id=1, patient=1, dentist='d1', tooth=11, stage='Prescribed',
                 lab='Tester', work='Draft', shade='', instructions='', due='2026-12-20',
                 created='2026-12-18', history=[dict(stage='Prescribed', actor='manager', at=DAY)],
                 blob=order, filename='order.stl', sha256=hashlib.sha256(b'order').hexdigest())
        ]
        self.save(base)
        self.assertEqual(self.request('GET', 'blob/' + scan, doctor), b'scan')
        self.assertEqual(self.request('GET', 'blob/' + order, lab), b'order')
        with self.denied(404):
            self.request('GET', 'blob/' + scan, lab)
        with self.denied(404):
            self.request('GET', 'blob/' + order, other_lab)
        self.request('DELETE', 'blob/' + order, self.owner)
        self.assertEqual(self.request('GET', 'blob/' + order, lab), b'order')
        temp = upload(b'discard me')
        self.request('DELETE', 'blob/' + temp, self.owner)
        state = self.state()
        state['clinic']['tables']['files'].append(dict(state['clinic']['tables']['files'][0], id=2, blob=temp))
        with self.denied(403):
            self.save(state)

    def test_receipts_and_invoices_are_locked_and_cannot_exceed_total(self):
        data = self.state()
        data['clinic']['tables'].update(billing_data())
        self.save(data)
        billing = self.user('billing')
        for table in ('invoices', 'payments'):
            state = self.state(billing)
            state['clinic']['tables'][table][0]['amount'] = 5000
            with self.denied(403):
                self.save(state, billing)
        state = self.state(billing)
        payments = state['clinic']['tables']['payments']
        payments.append(dict(payments[0], id=2, amount=18001, actor='other'))
        with self.denied(400):
            self.save(state, billing)
        self.assertEqual(len(self.state()['clinic']['tables']['payments']), 1)
        payments[-1]['amount'] = 18000
        payments[-1]['method'] = 'Invalid'
        with self.denied(400):
            self.save(state, billing)
        payments[-1]['method'] = 'Bank transfer'
        self.save(state, billing)
        receipts = self.state()['clinic']['tables']['payments']
        self.assertEqual(sum(r['amount'] for r in receipts), 30000)
        self.assertEqual(receipts[-1]['actor'], 'billing-1')


if __name__ == '__main__':
    unittest.main()
