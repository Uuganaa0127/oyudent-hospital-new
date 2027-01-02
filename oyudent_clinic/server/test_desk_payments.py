"""Disposable branch checkouts, financial snapshots and rollups."""
from datetime import date, timedelta
import json

from unittest.mock import patch
import desk_payments
from test_hospital import HospitalFixture, billing_data, seed


class Checkout(HospitalFixture):
    def setUp(self):
        clinic = seed()
        for visit in clinic['visits']:
            visit['start'] = date.today().isoformat() + visit['start'][10:]
        with patch('test_hospital.seed', return_value=clinic):
            super().setUp()
        self.desk = self.user('reception')
        self.today = date.today().isoformat()
        state = self.state()
        for v in state['clinic']['visits']:
            v.update(stage='arrived', checkedInAt=v['start'])
        self.save(state)
        state = self.state()
        data = state['clinic']
        for v in data['visits']:
            v.update(stage='finished', start=self.today + v['start'][10:],
                     startedAt=self.today + v['start'][10:], endedAt=self.today + v['start'][10:].replace(':00:00.', ':20:00.'))
        self.save(state)

    def get(self):
        return self.request('GET', 'desk-payments', self.desk)

    def act(self, action, **fields):
        data = dict(branch=1, patient=1, revision=self.get()['revision'], confirm=True, action=action)
        data.update(fields)
        return self.request('POST', 'desk-payments', self.desk, data)

    def report(self, **fields):
        data = dict(action='report', branch=1, start=self.today, end=self.today)
        data.update(fields)
        return self.request('POST', 'desk-payments', self.desk, data)['report']

    def test_scope_and_balances(self):
        for role in ('doctor','stock','billing','lab','patient'):
            actor = self.user(role, patient=1 if role=='patient' else None)
            for endpoint in ('desk-payments', 'desk-balances'):
                with self.denied(403):
                    self.request('GET', endpoint, actor)
        self.request('POST', 'branch', self.owner, dict(name='Second clinic'))
        with self.denied(403):
            self.request('GET', 'desk-payments', self.desk, branch=2)
        with self.denied(409):
            self.act('issue', branch=2, visit=1, amount=30000)
        with self.denied(409):
            self.act('issue', patient=2, visit=1, amount=30000)
        with self.denied(400):
            self.act('issue', visit=1, amount=30000, actor='fake')
        with self.denied(400):
            self.act('issue', visit=1, amount=30000, confirm=False)
        issued = self.act('issue', visit=1, amount=30000)
        self.assertEqual(issued['visits'][1]['status'], 'due')
        self.assertEqual(issued['balances'][1], 30000)
        self.assertFalse(self.request('GET','desk-payments',self.owner,branch=2)['invoices'])
        self.assertNotIn('invoices', self.state(self.desk)['clinic']['tables'])
        with self.denied(409):
            self.act('issue', visit=1, amount=30000)
        with self.denied(409):
            self.act('waive', patient=2, visit=2)
        with self.denied(409):
            self.act('issue', patient=2, visit=2, amount=1)

    def test_link_plan_without_exposing_lines_or_references(self):
        state = self.state()
        state['clinic']['tables'].update(billing_data())
        self.save(state)
        linked = self.act('link', invoice=1, visit=1)
        self.assertEqual(linked['visits'][1]['balance'], 18000)
        for word in ('tooth','Internal note','medicalNotes','Private','Internal receipt','Approved plan','phone'):
            self.assertNotIn(word, json.dumps(linked))
        with self.denied(409):
            self.act('link', invoice=1, visit=2, patient=2)
        paid = self.act('pay', invoice=1, amount=18000, method='Card', reference='ABC')
        self.assertEqual(paid['visits'][1]['status'],'paid')

    def test_partial_payment_snapshot_and_reconciliation(self):
        issued = self.act('issue', visit=1, amount=30000)
        pay = dict(invoice=1, amount=17000, method='QPay', reference='TXN123')
        with self.denied(400):
            self.act('pay', **dict(pay, reference=''))
        with self.denied(400):
            self.act('pay', **dict(pay, amount=1.5))
        with self.denied(409):
            self.act('pay', **dict(pay, patient=2))
        partial = self.act('pay', **pay)
        self.assertEqual(partial['payments'][0]['method'], 'QPay')
        self.assertEqual(partial['balances'][1], 13000)
        with self.denied(409):
            self.act('pay', **dict(pay, amount=1000, reference='txn123'))
        with self.denied(409):
            self.act('pay', **dict(pay, reference='TXN999'))
        with self.denied(409):
            self.act('pay', **dict(pay, amount=1000, reference='TXN999', revision=issued['revision']))
        handover = self.request('GET','shift-handover',self.desk)
        sent = self.request('POST','shift-handover', self.desk, dict(
            action='send', note='', day=self.today, revision=handover['revision'],version=handover['version']))
        self.assertEqual(sent['reports'][0]['summary']['funds']['methods']['QPay'], 17000)
        self.act('pay', invoice=1, amount=13000, method='Cash', reference='')
        later = self.request('GET','shift-handover', self.desk)
        self.assertEqual(later['reports'][0],sent['reports'][0])
        self.assertEqual(later['summary']['funds']['outstanding'],0)
        self.assertEqual(later['summary']['funds']['collected'],30000)
        self.assertNotIn('TXN123',json.dumps(later))
        self.assertEqual(self.state()['clinic']['tables']['payments'][0]['method'],'Bank transfer')
        slim = self.request('GET','desk-balances',self.desk)
        self.assertEqual(slim['visits'][1],dict(status='paid',invoice=1,balance=0))
        r = self.report()
        self.assertEqual(r['funds']['paid'],1)
        self.assertEqual(r['doctors'][0]['collected'],30000)
        self.assertEqual(r['services'][0]['finished'],2)
        self.assertEqual(r['records']['missing'],2)
        with self.denied(400):
            self.report(end=(date.today()-timedelta(days=1)).isoformat())

    def test_zero_balance_never_creates_an_invoice(self):
        state = self.state()
        state['clinic']['catalog'][0]['price']=0
        self.save(state)
        self.assertEqual(self.act('waive', visit=1)['visits'][1]['status'], 'waived')
        self.assertFalse(self.get()['invoices'])
        with self.denied(409):
            self.act('waive', visit=1)

    def test_legacy_handover_migration_and_stale_summary(self):
        with self.db:
            self.db.execute("""CREATE TABLE shift_handovers(
                branch INTEGER, id INTEGER, sequence INTEGER, at TEXT, actor TEXT, day TEXT,
                note TEXT, visits TEXT, ackBy TEXT, ackAt TEXT,
                PRIMARY KEY(branch, id), UNIQUE(branch, sequence))""")
            self.db.execute("INSERT INTO shift_handovers VALUES(1,1,1,?,'Desk',?,'Old', '[]',NULL,NULL)",
                            (self.today+'T10:00:00', self.today))
        desk = self.request('GET','shift-handover', self.desk)
        self.assertIsNone(desk['reports'][0]['summary'])
        body = dict(action='send', note='New', day=self.today, revision=desk['revision'],version=desk['version'])
        with self.denied(409):
            self.request('POST','shift-handover',self.desk,dict(body,reviewedTotals={}))
        sent = self.request('POST','shift-handover',self.desk,dict(body,reviewedTotals=desk['summary']))
        self.assertEqual(sent['reports'][0]['summary'], desk['summary'])
        self.assertIsNone(sent['reports'][1]['summary'])
        self.assertEqual(sent['reports'][1]['note'], 'Old')

    def test_pricing_disambiguation_and_overlapping_chair_windows(self):
        data = self.state()['clinic']
        data['catalog'].append(dict(data['catalog'][0], id=2, price=35000))
        self.assertIsNone(desk_payments._charges(data)[1]['amount'])
        data['entries'] = [dict(visitId=1, price=12000), dict(visitId=1, price=15000)]
        self.assertEqual(desk_payments._charges(data)[1], dict(amount=27000, basis='recorded'))
        data['doctors'].append(dict(id='d2', room='One'))
        data['staffing'] = [
            dict(dentist='d1', day=self.today, shift=[540,630], leave=[550,610]),
            dict(dentist='d2', day=self.today, shift=[545,555])]
        self.assertEqual(desk_payments._chairs(data,self.today,self.today,data['visits']),
                         [dict(room='One', available=35, used=25)])
