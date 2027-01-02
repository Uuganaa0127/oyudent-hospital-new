"""Isolated Finance integration tests. Never contact POS or a government host."""
from collections import Counter
import json
from pathlib import Path
import sqlite3
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import finance
import hospital
from test_hospital import HospitalFixture, billing_data


MERCHANT = dict(merchantTin='10000000001', branchNo='001', districtCode='0001', posNo='00002',
                vatRegistered=True, classificationCode='0000001', taxProductCode='012',
                verified=True)
BILL = dict(amount=25000, method='Payable', date='2020-02-01', due='2020-02-29',
            category='Materials', supplier='Example supplier', description='Test item')


class FinanceTests(HospitalFixture):
    def read(self, token=None, branch=None):
        return self.request('GET', 'finance', token or self.owner, branch=branch)

    def act(self, action, version, token=None, branch=None, **values):
        return self.request('POST', 'finance', token or self.owner,
                            dict(action=action, version=version, **values), branch)

    def seed_invoice(self, paid=True):
        state = self.state()
        items = billing_data()
        for table in ('invoices', 'payments', 'plans'):
            for item in items[table]:
                item['date'] = '2020-02-01'
        if paid:
            items['payments'].append(dict(items['payments'][0], id=2, method='Card', amount=18000))
        state['clinic']['tables'].update(items)
        self.save(state)

    def test_permissions_version_and_branches(self):
        with self.denied(401):
            self.request('GET', 'finance')
        for role in ('reception', 'doctor', 'patient', 'stock', 'lab'):
            token = self.user(role, patient=1 if role == 'patient' else None)
            with self.denied(403):
                self.read(token)
            with self.denied(403):
                self.act('expense', 0, token, **BILL)
        self.request('POST', 'branch', self.owner, dict(name='West'))
        billing = self.user('billing')
        with self.denied(403):
            self.read(billing, 2)
        with self.denied(403):
            self.act('settings', 0, billing, **MERCHANT)
        self.assertEqual(self.read()['version'], 0)
        self.assertEqual(finance.settings_for(self.db, 1), {})
        self.assertEqual(self.act('settings', 0, **MERCHANT)['settings'], dict(MERCHANT, posPort=7080))
        self.assertEqual(finance.settings_for(self.db, 1), dict(MERCHANT, posPort=7080))
        self.assertEqual(finance.settings_for(self.db, 2), {})
        self.assertIsNone(self.read(billing)['settings'])
        self.assertNotIn(MERCHANT['merchantTin'], json.dumps(self.read(billing)))
        with self.denied(409):
            self.act('expense', 0, billing, **BILL)
        self.act('expense', 1, billing, **BILL)
        west = self.read(branch=2)
        self.assertEqual((west['version'], west['expenses'], west['settings']), (0, [], {}))
        self.assertEqual(self.read()['expenses'][0]['actor'], 'billing-1')
        self.assertNotIn('Example supplier', json.dumps(self.state()))
        self.assertNotIn(MERCHANT['merchantTin'], json.dumps(self.state()))

    def test_expense_inputs_and_settings(self):
        for changes in (dict(amount=True), dict(amount=1.5), dict(amount=0), dict(method='None'),
                        dict(supplier='  '), dict(due='2020-02-30'), dict(date='2020-03-01'),
                        dict(date='9999-12-31', due='9999-12-31'), dict(method='Cash'),
                        dict(category='a'*65), dict(actor='manager')):
            with self.denied(400):
                self.act('expense', 0, **dict(BILL, **changes))
        for changes in (dict(verified='true'), dict(posPort=65536), dict(posPort=False),
                        dict(districtCode='00001'), dict(posNo='abc'), dict(classificationCode=''),
                        dict(taxProductCode='1234567890123'), dict(merchantTin='00001'),
                        dict(apiKey='not a valid field')):
            with self.denied(400):
                self.act('settings', 0, **dict(MERCHANT, **changes))
        self.assertEqual(self.read()['version'], 0)

    def test_ledger_payables_and_append_only_history(self):
        self.seed_invoice()
        revision = self.state()['revision']
        first = self.act('expense', 0, **BILL)
        bill = first['expenses'][0]
        self.assertEqual((bill['status'], bill['balance'], bill['paid']), ('open', 25000, 0))
        payment = dict(id=bill['id'], amount=10000, date='2020-02-02', method='Bank transfer')
        for changes in (dict(date='2020-01-01'), dict(amount=0), dict(method='Payable')):
            with self.denied(400):
                self.act('settle', 1, **dict(payment, **changes))
        part = self.act('settle', 1, **payment)['expenses'][0]
        self.assertEqual((part['status'], part['balance'], part['paid']), ('partial', 15000, 10000))
        with self.denied(409):
            self.act('settle', 1, **payment)
        with self.denied(409):
            self.act('settle', 2, **dict(payment, amount=15001))
        self.act('settle', 2, **dict(payment, amount=15000, method='Cash'))
        self.act('expense', 3, **dict(BILL, method='Cash', due='', amount=5000))
        with self.denied(409):
            self.act('settle', 4, **payment)
        current = self.read()
        self.assertEqual(current['revision'], revision)
        self.assertEqual([e['status'] for e in current['expenses']], ['paid', 'paid'])
        self.assertEqual(len(current['expenses'][0]['settlements']), 1)
        self.assertEqual(len(current['expenses'][1]['settlements']), 2)
        self.assertEqual(Counter(e['kind'] for e in current['journal']),
                         dict(invoice=1, payment=2, expense=2, settlement=3))
        accounts = Counter()
        for event in current['journal']:
            accounts[event['debit']] += event['amount']
            accounts[event['credit']] -= event['amount']
        self.assertEqual(accounts['Accounts payable'], 0)
        self.assertEqual(accounts['Accounts receivable'], 0)
        self.assertEqual(accounts['Cash'], 12000 - 15000 - 5000)
        self.assertEqual(sum(accounts.values()), 0)
        self.assertNotIn('Internal receipt', json.dumps(current))
        self.assertNotIn('Demo patient', json.dumps(current))
        self.assertEqual(len([e for e in self.state()['events'] if e['action'].startswith('Finance')]), 4)

    def test_unpaid_and_unverified_invoices(self):
        self.seed_invoice(paid=False)
        with self.denied(409):
            self.act('draft', 0, invoice=1, taxType='VAT_ABLE')
        self.act('settings', 0, **MERCHANT)
        with self.denied(409):
            self.act('draft', 1, invoice=1, taxType='VAT_ABLE')
        with self.denied(404):
            self.act('draft', 1, invoice=2, taxType='VAT_ABLE')
        self.assertEqual(self.read()['receipts'], [])

    def test_branch_day_count_and_recheck_after_a_late_patient_payment(self):
        self.seed_invoice(paid=False)
        clerk = self.user('billing')
        day = BILL['date']
        bill = self.act('expense', 0, clerk, **BILL)['expenses'][0]
        self.act('settle', 1, clerk, date=day, id=bill['id'], amount=8000, method='Bank transfer')
        view = self.act('expense', 2, clerk, **dict(BILL, method='Cash', amount=7000, due=''))
        self.assertEqual(view['expenses'][1]['balance'], 17000)
        movements = view['movements'][day]
        self.assertEqual(movements, {'Cash': dict(received=12000, spent=7000, entries=2),
                                     'Bank transfer': dict(received=0, spent=8000, entries=1)})
        actual = {'Cash': 55000, 'Card': 0, 'Bank transfer': -8000, 'Other': 0}
        check = dict(date=day, opening=50000, actual=actual, previous=0, movements=movements)
        first = self.act('reconcile', 3, clerk, **check)
        record = first['counts'][0]
        self.assertEqual(first['journal'], view['journal'])
        self.assertEqual(first['version'], view['version'])
        self.assertEqual(record['actor'], 'billing-1')
        self.assertFalse(record['changed'])
        self.assertFalse(any(record['difference'].values()))
        with self.denied(409):
            self.act('reconcile', 3, clerk, **check)
        # A patient payment advances the clinical revision and leaves the
        # finance event version untouched. Recheck the day's actual flows.
        visit = self.state(clerk)
        payments = visit['clinic']['tables']['payments']
        payments.append(dict(payments[0], method='Card', id=2, amount=18000))
        self.save(visit, clerk)
        stale = self.read(clerk)
        self.assertTrue(stale['counts'][0]['changed'])
        self.assertEqual(stale['movements'][day]['Card']['received'], 18000)
        check.update(previous=record['id'], note='Late collection', actual=dict(actual, Card=18000))
        with self.denied(409):
            self.act('reconcile', 3, clerk, **check)
        check['movements'] = stale['movements'][day]
        with self.denied(400):
            self.act('reconcile', 3, clerk, **dict(check, note=''))
        revision = self.act('reconcile', 3, clerk, **check)
        self.assertEqual([c['changed'] for c in revision['counts']], [False, True])
        self.assertEqual(revision['counts'][1]['actual'], actual)
        self.assertEqual(revision['journal'], stale['journal'])
        self.act('settle', 3, clerk, date=day, id=bill['id'], amount=17000, method='Cash')
        final = self.read()
        self.assertTrue(final['counts'][0]['changed'])
        self.assertEqual(final['expenses'][1]['balance'], 0)
        self.assertEqual(final['movements'][day]['Cash'], dict(entries=3, received=12000, spent=24000))
        self.assertNotIn('Late collection', json.dumps(self.state()))
        self.request('POST', 'branch', self.owner, dict(name='West'))
        self.assertEqual(self.read(branch=2)['counts'], [])
        self.assertEqual(self.read(branch=2)['movements'], {})
        with self.denied(403):
            self.act('reconcile', 0, clerk, branch=2, **check)
        with self.denied(403):
            self.act('reconcile', 4, self.user('reception'), **check)

    def test_reconciliation_requires_whole_mnt_and_reasons_even_for_offsetting_errors(self):
        actual = {'Cash': 4900, 'Card': 100, 'Bank transfer': 0, 'Other': 0}
        count = dict(date=BILL['date'], previous=0, opening=5000, actual=actual, movements={})
        with self.denied(400):
            self.act('reconcile', 0, **count)
        count['note'] = 'Check drawer and terminal'
        for changes in (dict(date='9999-01-31'), dict(date='2020-02-30'), dict(opening=-1),
                        dict(actual=dict(actual, Cash=-1)), dict(actual={'Cash': 1}),
                        dict(actual=dict(actual, Card=True)), dict(actual=dict(actual, Card=1.5)),
                        dict(note='  '), dict(note='x'*241), dict(actor='someone'), dict(difference={})):
            with self.subTest(changes=changes), self.denied(400):
                self.act('reconcile', 0, **dict(count, **changes))
        self.assertEqual(self.read()['counts'], [])
        result = self.act('reconcile', 0, **count)
        self.assertEqual(result['counts'][0]['difference'], dict(actual, Cash=-100))
        self.assertEqual(result['journal'], [])
        self.assertEqual(result['expenses'], [])
        self.assertEqual(result['receipts'], [])
        self.assertEqual(self.read()['counts'], result['counts'])
        self.assertNotIn('Check drawer', json.dumps(self.state()))

    def test_offline_receipt_builder_uses_only_the_settled_sale(self):
        self.seed_invoice()
        self.act('settings', 0, **MERCHANT)
        draft = self.act('draft', 1, invoice=1, taxType='VAT_ABLE')['receipts'][0]
        payload = draft['payload']
        self.assertEqual(payload['totalAmount'], 30000)
        self.assertEqual(payload['totalVat'], draft['totalVAT'])
        self.assertEqual(sum(p['paidAmount'] for p in payload['payments']), 30000)
        self.assertEqual(payload['receipts'][0]['items'][0]['classificationCode'], '0000001')
        for private in ('Consultation', 'Approved plan', 'Internal receipt', 'Demo patient', 'tooth'):
            self.assertNotIn(private, json.dumps(payload))
        self.assertEqual(self.act('queue', 2, invoice=1)['receipts'][0]['status'], 'queued')
        self.assertEqual(self.read()['receipts'][0]['payload'], payload)

    def prepare(self, adapter):
        self.seed_invoice()
        with self.denied(409):
            self.act('draft', 0, invoice=1, taxType='VAT_FREE')
        self.act('settings', 0, **MERCHANT)
        adapter.build.return_value = dict(totalAmount=30000, totalVat=0, merchantTin=MERCHANT['merchantTin'])
        self.act('draft', 1, invoice=1, taxType='VAT_FREE')
        args = adapter.build.call_args.args
        self.assertEqual(args[1], dict(id=1, amount=30000))
        self.assertEqual([p['method'] for p in args[2]], ['Cash', 'Card'])
        self.assertNotIn('Internal receipt', str(args))
        self.assertEqual(self.act('queue', 2, invoice=1)['receipts'][0]['status'], 'queued')
        adapter.submit.assert_not_called()

    @patch.object(finance, '_adapter')
    def test_review_and_changed_merchant(self, module):
        self.prepare(module.return_value)
        billing = self.user('billing')
        self.assertNotIn(MERCHANT['merchantTin'], json.dumps(self.read(billing)))
        self.assertIsNone(self.read(billing)['receipts'][0]['payload'])
        with self.denied(403):
            self.act('send', 3, billing, invoice=1, confirm=True)
        with self.denied(403):
            self.act('send', 3, invoice=1, confirm=True)
        with self.denied(403):
            self.send(3, token=billing)
        with self.denied(409):
            self.act('draft', 3, invoice=1, taxType='VAT_FREE')
        with self.denied(409):
            self.act('queue', 3, invoice=1)
        with self.denied(400):
            self.send(3, confirm=False)
        self.act('settings', 3, **dict(MERCHANT, posNo='1234'))
        with self.denied(409):
            self.send(4)
        self.act('cancel', 4, invoice=1)
        self.act('draft', 5, invoice=1, taxType='VAT_FREE')
        module.return_value.submit.assert_not_called()

    def send(self, version, confirm=True, token=None):
        with self.db:
            self.db.execute('BEGIN IMMEDIATE')
            return hospital.api(self.db, 'POST', 'finance',
                                {'Authorization': 'Bearer ' + (token or self.owner)},
                                dict(action='send', version=version, invoice=1, confirm=confirm),
                                fiscal=True)

    @patch.object(finance, '_adapter')
    def test_preflight_failure_and_racing_cancellation_do_not_send(self, module):
        adapter = module.return_value
        self.prepare(adapter)
        adapter.preflight.side_effect = ValueError('Raw code registry response')
        with self.denied(409):
            self.send(3)
        self.assertEqual(self.read()['receipts'][0]['status'], 'queued')
        adapter.preflight.side_effect = lambda *_: self.act('cancel', 3, invoice=1)
        with self.denied(409):
            self.send(3)
        self.assertEqual(self.read()['receipts'][0]['status'], 'cancelled')
        adapter.submit.assert_not_called()

    @patch.object(finance, '_adapter')
    def test_sign_out_during_preflight_stops_send(self, module):
        adapter = module.return_value
        self.prepare(adapter)
        adapter.preflight.side_effect = lambda *_: self.request('POST', 'logout', self.owner)
        with self.denied(401):
            self.send(3)
        self.assertEqual(finance._read(self.db, 1)[-1][1]['status'], 'queued')
        adapter.submit.assert_not_called()

    @patch.object(finance, '_adapter')
    def test_pos_checkpoint_and_ephemeral_print(self, module):
        adapter = module.return_value
        self.prepare(adapter)

        def submit(*_):
            connection = sqlite3.connect(self.path)
            try:
                self.assertEqual(finance._read(connection, 1)[-1][1]['status'], 'sending')
            finally:
                connection.close()
            return dict(id='TEST-ID', date='2020-02-01', qrData='TEST-QR', lottery='TEST-LOTTERY')

        adapter.submit.side_effect = submit
        result = self.send(3)
        self.assertEqual(result['printReceipt']['qrData'], 'TEST-QR')
        self.assertEqual(result['version'], 5)
        view = self.read()
        self.assertEqual(view['receipts'][0]['status'], 'issued')
        self.assertEqual(view['receipts'][0]['result'], dict(id='TEST-ID', date='2020-02-01'))
        self.assertIsNone(view['printReceipt'])
        raw = str(self.db.execute('SELECT group_concat(data) FROM finance_events').fetchone()[0])
        self.assertNotIn('TEST-QR', raw)
        self.assertNotIn('TEST-LOTTERY', raw)
        with self.denied(409):
            self.send(5)
        with self.denied(409):
            self.act('cancel', 5, invoice=1)
        adapter.submit.assert_called_once()

    @patch.object(finance, '_adapter')
    def test_confirmed_id_is_retained_even_if_print_metadata_is_missing(self, module):
        adapter = module.return_value
        self.prepare(adapter)
        adapter.submit.return_value = dict(id='CONFIRMED', qrData='')
        response = self.send(3)
        self.assertEqual(response['receipts'][0]['status'], 'issued')
        self.assertEqual(response['printReceipt']['qrData'], '')
        self.assertEqual(self.read()['receipts'][0]['result']['id'], 'CONFIRMED')
        with self.denied(409):
            self.send(5)
        adapter.submit.assert_called_once()

    @patch.object(finance, '_adapter')
    def test_lost_reply_cannot_create_duplicate(self, module):
        adapter = module.return_value
        self.prepare(adapter)
        adapter.submit.side_effect = ValueError('Untrusted POS body')
        status = self.send(3)
        self.assertEqual(status['receipts'][0]['status'], 'unknown')
        self.assertNotIn('Untrusted POS body', json.dumps(status))
        with self.denied(409):
            self.send(5)
        with self.denied(409):
            self.act('cancel', 5, invoice=1)
        adapter.submit.assert_called_once()


if __name__ == '__main__':
    unittest.main()
