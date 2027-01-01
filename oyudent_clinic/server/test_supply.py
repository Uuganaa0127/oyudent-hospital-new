"""Smart Supply integration tests using the isolated, synthetic Hospital fixture."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_hospital import DAY, HospitalFixture


ITEM = dict(material='Composite', unit='syringe', quantity=6)
RECEIPT = dict(lot='ABC', expiry='2099-01-01', quantity=2)


class SupplyTests(HospitalFixture):
    def read(self, token=None, branch=None):
        return self.request('GET', 'supply', token or self.owner, branch=branch)

    def act(self, action, version, token=None, branch=None, **fields):
        return self.request('POST', 'supply', token or self.owner,
                            dict(action=action, version=version, **fields), branch)

    def ordered(self, token=None):
        request = self.act('request', 0, token, **ITEM)
        ident = request['orders'][0]['id']
        self.act('approve', 1, id=ident)
        self.act('order', 2, token, id=ident, supplier='Local supplier', expected=request['today'])
        return ident

    def test_authority_doctor_projection_and_audit(self):
        with self.denied(401):
            self.request('GET', 'supply')
        for role in ('reception', 'billing', 'lab', 'doctor', 'patient'):
            token = self.user(role, patient=1 if role == 'patient' else None)
            with self.denied(403):
                self.read(token)
            with self.denied(403):
                self.act('request', 0, token, **ITEM)
        stock = self.user('stock')
        doctor, _ = self.joined_doctor()
        before = self.state()['revision']
        result = self.act('request', 0, doctor, note='Restock cabinet', **ITEM)
        ident = result['orders'][0]['id']
        for action in ('approve', 'cancel', 'order', 'receive'):
            with self.denied(403):
                self.act(action, 1, doctor, id=ident)
        with self.denied(403):
            self.act('approve', 1, stock, id=ident)
        self.act('approve', 1, id=ident)
        self.act('order', 2, stock, id=ident, supplier='Local supplier')
        full = self.read(stock)['orders'][0]
        self.assertEqual(full['requestedBy'], 'joined-doctor')
        self.assertEqual(full['note'], 'Restock cabinet')
        self.assertEqual([e['actor'] for e in full['history']], ['joined-doctor', 'manager', 'stock-1'])
        projected = self.read(doctor)['orders'][0]
        self.assertEqual(projected, dict(full, requestedBy='', history=[], supplier='', note=''))
        self.assertNotIn('Demo patient', json.dumps(self.read()))
        self.assertEqual(self.state()['revision'], before)
        self.assertEqual(len([e for e in self.state()['events'] if 'Smart Supply' in e['action']]), 3)

    def test_branch_isolation_and_open_material_unit_key(self):
        self.request('POST', 'branch', self.owner, dict(name='West'))
        stock = self.user('stock')
        first = self.act('request', 0, **ITEM)['orders'][0]
        with self.denied(409):
            self.act('request', 1, material=' composite ', unit='SYRINGE', quantity=1)
        self.act('request', 1, **dict(ITEM, unit='box'))
        with self.denied(403):
            self.read(stock, 2)
        self.assertEqual(self.read(branch=2)['orders'], [])
        other = self.act('request', 0, branch=2, **ITEM)['orders'][0]
        with self.denied(404):
            self.act('approve', 1, branch=2, id=first['id'])
        self.act('approve', 1, branch=2, id=other['id'])
        self.act('order', 2, branch=2, id=other['id'], supplier='West supplier')
        self.act('receive', 3, branch=2, id=other['id'], **RECEIPT)
        self.assertEqual(self.state(branch=2)['clinic']['tables']['stock'][0]['quantity'], 2)
        self.assertNotIn('stock', self.state()['clinic']['tables'])
        self.assertEqual(self.read()['version'], 2)

    def test_receipt_new_lots_retries_and_cancel_remainder(self):
        stock = self.user('stock')
        ident = self.ordered(stock)
        previous = self.state()
        first = self.act('receive', 3, stock, id=ident, minimum=3, **RECEIPT)
        self.assertEqual(first['revision'], previous['revision'] + 1)
        self.assertEqual(first['orders'][0]['status'], 'partial')
        with self.denied(409):
            self.save(previous)
        with self.denied(409):
            self.act('receive', 3, stock, id=ident, minimum=3, **RECEIPT)
        self.assertEqual(self.read(), first)
        self.act('receive', 4, stock, id=ident, **dict(RECEIPT, lot='DEF'))
        cancelled = self.act('cancel', 5, stock, id=ident)['orders'][0]
        self.assertEqual((cancelled['status'], cancelled['received']), ('cancelled', 4))
        with self.denied(409):
            self.act('receive', 6, id=ident, **RECEIPT)
        self.act('request', 6, **ITEM)
        tables = self.state()['clinic']['tables']
        self.assertEqual([(r['lot'], r['quantity'], r['minimum']) for r in tables['stock']],
                         [('ABC', 2, 3), ('DEF', 2, 3)])
        self.assertEqual([r['kind'] for r in tables['usage']], ['Opening count', 'Opening count'])
        self.assertEqual([r['actor'] for r in tables['usage']], ['stock-1', 'stock-1'])

    def test_existing_lot_preserves_treatment_and_balance(self):
        stock = self.user('stock')
        ident = self.ordered(stock)
        view = self.state()
        view['clinic']['entries'].append(dict(
            id=1, patient=1, tooth=11, serviceId=1, service='Consultation', dentist='d1',
            price=30000, date=DAY, material='Composite', lot='abc', note='Sensitive', visitId=None))
        lot = dict(ITEM, id=4, lot='abc', minimum=1, quantity=8, received=DAY[:10], expiry=RECEIPT['expiry'])
        movement = dict(id=7, stock=4, kind='Opening count', on=DAY[:10], delta=10, balance=10, note='')
        treatment = dict(movement, id=8, kind='Treatment', entry=1, patient=1, tooth=11,
                         delta=-2, balance=8, note='Private treatment')
        view['clinic']['tables'].update(stock=[lot], usage=[movement, treatment])
        self.save(view)
        before = self.state()
        with self.denied(400):
            self.act('receive', 3, stock, id=ident, **dict(RECEIPT, expiry='2098-01-01'))
        result = self.act('receive', 3, stock, id=ident, **dict(RECEIPT, quantity=6))
        self.assertEqual(result['revision'], before['revision'] + 1)
        order = result['orders'][0]
        self.assertEqual((order['status'], order['received']), ('received', 6))
        self.assertEqual(order['history'][-1]['movementId'], 9)
        tables = self.state()['clinic']['tables']
        self.assertEqual(tables['stock'], [dict(lot, quantity=14)])
        self.assertEqual(tables['usage'][:2], before['clinic']['tables']['usage'])
        self.assertEqual(tables['usage'][2], dict(id=9, stock=4, kind='Receive', actor='stock-1',
                         delta=6, balance=14, on=result['today'], note=f'Smart Supply order #{ident}'))
        self.assertNotIn('Private treatment', json.dumps(self.read(stock)))
        for action in ('receive', 'cancel'):
            with self.denied(409):
                self.act(action, 4, id=ident)

    def test_invalid_transitions_and_receipt_rollback(self):
        for changes in (dict(quantity=True), dict(quantity=0), dict(quantity=1.5),
                        dict(unit=' '), dict(note='x' * 241), dict(actor='forged'), dict(patient=1)):
            with self.denied(400):
                self.act('request', 0, **dict(ITEM, **changes))
        ident = self.act('request', 0, **ITEM)['orders'][0]['id']
        with self.denied(409):
            self.act('order', 1, id=ident, supplier='Test')
        self.act('approve', 1, id=ident)
        with self.denied(409):
            self.act('receive', 2, id=ident, **RECEIPT)
        with self.denied(400):
            self.act('order', 2, id=ident, supplier='Test', expected='2020-01-01')
        self.act('order', 2, id=ident, supplier='Test')
        original = self.read()
        for changes in (dict(expiry='2020-01-01'), dict(expiry='2099-02-29'), dict(lot=''),
                        dict(quantity=7), dict(quantity=-1), dict(minimum=-1)):
            with self.denied(400):
                self.act('receive', 3, id=ident, **dict(RECEIPT, **changes))
        # A failure after Hospital saves stock must roll back stock, audit and order.
        self.db.execute("""CREATE TRIGGER simulate_error BEFORE UPDATE ON supply_orders
                           BEGIN SELECT RAISE(ABORT, 'Stop'); END""")
        before = self.state()
        with self.denied(409):
            self.act('receive', 3, id=ident, **RECEIPT)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.read(), original)


if __name__ == '__main__':
    unittest.main()
