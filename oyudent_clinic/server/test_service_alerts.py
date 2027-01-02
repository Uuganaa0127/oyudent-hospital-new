"""Exercise real Hospital and monitor stores with fictional data and no external delivery."""
from datetime import date, timedelta
import json
import threading
import unittest
from unittest.mock import Mock, patch

import equipment
from test_hospital import HospitalFixture


class ServiceAlertTests(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.channel = Mock()
        self.channel.state.return_value = dict(status='off', message='', code='', link='')
        self.enterContext(patch.object(equipment.monitor, 'telegram_service', return_value=self.channel))
        self.enterContext(patch.object(equipment.monitor, 'addresses', return_value=[]))
        self.addCleanup(equipment.shutdown, self.path)
        self.today = date.today()

    def data(self, token=None, branch=1):
        return self.request('GET', 'equipment', token or self.owner, branch=branch)

    def act(self, action, token=None, **fields):
        return self.request('POST', 'equipment', token or self.owner, dict(action=action, **fields))

    def care(self, action='plan', device='mill', **fields):
        base = dict(title='Private task', days=1, cycles=0, baseDate=(self.today-timedelta(days=1)).isoformat())
        version = self.request('GET', 'care', self.owner)['version']
        payload = base if action == 'plan' else {}
        payload.update(fields)
        return self.request('POST', 'care', self.owner, dict(action=action, version=version,
                            device=device, mode='simulation', **payload))

    def seed_lots(self):
        state = self.state()
        stock, usage = [], []
        for code, amount, expiry in [('First', 1, 7), ('Second', 2, 60), ('Expired', 45, -1)]:
            ident = len(stock) + 1
            on = (self.today - timedelta(days=2)).isoformat()
            stock.append(dict(id=ident, unit='box', material='Private material', lot=code,
                              expiry=(self.today + timedelta(days=expiry)).isoformat(), received=on,
                              minimum=3, quantity=amount))
            usage.append(dict(id=ident, stock=ident, kind='Opening count', delta=amount,
                              balance=amount, on=on, actor='manager', note='Private stock note'))
        state['clinic']['tables'].update(stock=stock, usage=usage)
        self.save(state)

    def move(self, amount):
        state = self.state()
        stock, usage = (state['clinic']['tables'][k] for k in ('stock','usage'))
        stock[1]['quantity'] += amount
        usage.append(dict(id=len(usage)+1, stock=2, kind='Use' if amount < 0 else 'Receive', delta=amount,
                          balance=stock[1]['quantity'], on=self.today.isoformat(), actor='manager', note='Used'))
        self.save(state)

    def test_phone_projection_recovery_dedupe_and_restart(self):
        self.seed_lots()
        record = self.care()['devices'][0]['plans'][0]
        first = self.data()['serviceAlerts']
        self.assertCountEqual([a['kind'] for a in first], ['maintenance', 'low_stock'])
        machine = equipment.worker_for(self.path.resolve(), 1).machine
        phone = machine.state(public=True)['serviceAlerts']
        self.assertEqual(phone, first)
        self.channel.observe_services.assert_called_with(first)
        self.assertNotIn('Private', json.dumps(phone))
        for row in phone:
            self.assertEqual(set(row), {'id','kind','at','mode','device','type','quantity','minimum'})
        item = next(a for a in first if a['kind'] == 'low_stock')
        self.assertEqual((item['quantity'], item['minimum']), (3,3))
        self.assertEqual(self.request('GET','supply', self.owner)['lowReferences']['1'], item['id'][:6].upper())
        equipment.shutdown(self.path)
        self.assertEqual(self.data()['serviceAlerts'], first)
        self.move(-1)
        changed = next(a for a in self.data()['serviceAlerts'] if a['kind'] == 'low_stock')
        self.assertEqual(changed['quantity'], 2)
        self.assertEqual(changed['id'], item['id'])
        self.care('service', id=record['id'], note='Done')
        self.move(2)
        self.assertEqual(self.data()['serviceAlerts'], [])
        self.move(-1)
        self.assertNotEqual(self.data()['serviceAlerts'][0]['id'], item['id'])

    def test_restricted_roles_preferences_and_branch(self):
        self.seed_lots()
        self.care()
        self.request('POST', 'branch', self.owner, {'name':'Second'})
        self.assertEqual(self.data(branch=2)['serviceAlerts'], [])
        lab, stock = self.user('lab'), self.user('stock')
        self.assertNotIn('serviceAlerts', self.data(lab))
        with self.denied(403):
            self.act('servicePrefs', lab, maintenance=True, stock=True)
        with self.denied(400):
            self.act('servicePrefs', maintenance=True, stock=1)
        with self.denied(403):
            self.request('GET', 'overview', self.user('billing'))
        self.assertNotIn('supply', self.request('GET', 'overview', lab))
        desk = self.user('reception')
        dentist, _ = self.joined_doctor()
        view = self.request('GET', 'overview', stock)
        self.assertEqual(self.request('GET', 'overview', desk), view)
        with self.denied(403):
            self.request('GET', 'overview', dentist)
        self.assertEqual(set(view), {'revision', 'supply'})
        self.assertNotIn('devices', view)
        self.assertEqual(view['supply']['low'], 1)
        self.act('servicePrefs', stock=False, maintenance=True)
        equipment.shutdown(self.path)
        self.assertEqual(self.data()['servicePrefs'], dict(stock=False, maintenance=True))
        self.assertEqual([a['kind'] for a in self.data()['serviceAlerts']], ['maintenance'])
        self.assertEqual(self.act('servicePrefs', stock=False, maintenance=False)['serviceAlerts'], [])
        view = self.request('GET', 'overview', self.owner)
        self.assertEqual((view['supply']['low'], view['care']['due']), (1,1))
        self.assertNotIn('Private', json.dumps(view))

    def test_prior_telegram_does_not_silently_enroll(self):
        folder = equipment.directory_for(self.path.resolve(), 1)
        folder.mkdir(parents=True)
        (folder/'telegram.dpapi').touch()
        self.seed_lots()
        self.assertEqual(self.data()['servicePrefs'], dict(stock=False, maintenance=False))
        self.assertFalse(self.data()['serviceAlerts'])
        self.assertEqual(len(self.act('servicePrefs', stock=True, maintenance=False)['serviceAlerts']), 1)

    def test_background_cycle_and_added_device_without_refresh(self):
        new = self.act('add', type='mill', name='Private mill', duration=60, mode='simulation', path='')
        ident = new['addedDevice']
        self.care(device=ident, cycles=1, days=0)
        self.assertFalse(self.data()['serviceAlerts'])
        got = threading.Event()
        self.channel.observe_services.side_effect = lambda rows: got.set() if rows else None
        self.act('start', device=ident)
        worker = equipment.worker_for(self.path.resolve(), 1)
        worker.machine.action(dict(action='complete', device=ident))
        self.assertTrue(got.wait(8), 'No background maintenance notification')
        item, = worker.machine.service_alerts
        self.assertEqual((item['device'], item['kind'], item['type']), (ident,'maintenance','mill'))
        self.assertNotIn('Private', json.dumps(item))
        self.assertEqual(len(self.request('GET','overview',self.owner)['devices']), 4)

    def test_midnight_expiry_and_due_date_without_edits(self):
        self.seed_lots()
        self.move(1)
        self.care(days=9)
        self.assertEqual(self.data()['serviceAlerts'], [])
        worker = equipment.worker_for(self.path.resolve(), 1)
        with worker.machine.lock:
            worker.services.update(self.db, today=self.today+timedelta(days=8))
            self.assertCountEqual([a['kind'] for a in worker.machine.service_alerts], ['maintenance', 'low_stock'])


if __name__ == '__main__':
    unittest.main()
