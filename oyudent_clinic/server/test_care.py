"""Equipment Care integration tests use a temporary Hospital and simulated devices."""
from datetime import date, timedelta
import json
import unittest
from unittest.mock import patch

import equipment
from test_hospital import HospitalFixture


class CareTests(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.enterContext(patch.object(equipment.monitor, 'telegram_service', return_value=None))
        self.addCleanup(equipment.shutdown, self.path)
        self.today = date.today()
        self.settings = dict(title='Inspect unit', days=30, cycles=2,
                             baseDate=(self.today - timedelta(days=31)).isoformat(), note='Example')

    def read(self, user=None, branch=1):
        return self.request('GET', 'care', user or self.owner, branch=branch)

    def write(self, action, user=None, branch=1, device='mill', mode='simulation', version=None, **rest):
        if version is None:
            version = self.read(user, branch)['version']
        return self.request('POST', 'care', user or self.owner, dict(action=action, version=version,
                            device=device, mode=mode, **rest), branch)

    def simulate(self, action, **fields):
        self.request('POST', 'equipment', self.owner, dict(device='mill', action=action, **fields))

    def test_access_and_issue_lifecycle(self):
        with self.denied(401):
            self.request('GET', 'care')
        for role in ('reception', 'billing', 'stock', 'doctor', 'patient'):
            token = self.user(role, patient=1 if role == 'patient' else None)
            self.assertFalse(self.state(token)['careAvailable'])
            with self.denied(403):
                self.read(token)
            with self.denied(403):
                self.write('report', token, version=0)
        doctor, _ = self.joined_doctor()
        lab = self.user('lab')
        self.assertFalse(self.state(doctor)['careAvailable'])
        before = self.state()
        self.assertTrue(self.read(lab)['manage'])
        with self.denied(403):
            self.read(doctor)
        with self.denied(403):
            self.write('plan', doctor, version=0, **self.settings)
        report = dict(title='Inspect door', priority='urgent', note='Distinct private maintenance note')
        with self.denied(403):
            self.write('report', doctor, version=0, **report)
        new = self.write('report', lab, **report)
        issue = new['devices'][0]['issues'][0]
        self.assertEqual(issue['status'], 'open')
        with self.denied(409):
            self.write('report', lab, **report)
        with self.denied(409):
            self.write('resolve', lab, version=0, id=issue['id'], note='Checked')
        with self.denied(403):
            self.write('resolve', doctor, version=new['version'], id=issue['id'], note='Checked')
        with self.denied(409):
            self.write('resolve', lab, device='printer', id=issue['id'], note='Checked')
        with self.denied(400):
            self.write('resolve', lab, id=issue['id'], note=' ')
        self.write('resolve', lab, id=issue['id'], note='Checked')
        with self.denied(409):
            self.write('resolve', lab, id=issue['id'], note='Again')
        equipment.shutdown(self.path)
        saved = self.read()['devices'][0]
        self.assertEqual(saved['issues'][0]['resolvedBy'], 'lab-1')
        self.assertEqual(saved['issues'][0]['resolution'], 'Checked')
        self.assertEqual([x['action'] for x in saved['history']], ['resolve', 'report'])
        after = self.state()
        self.assertEqual(before['revision'], after['revision'])
        self.assertEqual(before['clinic'], after['clinic'])
        self.assertNotIn(report['note'], json.dumps(after))

    def test_cycles_earliest_due_and_service(self):
        lab = self.user('lab')
        new = self.write('plan', lab, **self.settings)['devices'][0]['plans'][0]
        self.assertEqual(new['due'], 'overdue')
        ident = new['id']
        with self.denied(400):
            self.write('service', lab, id=ident)
        reset = self.write('service', lab, id=ident, note='Inspection recorded')['devices'][0]['plans'][0]
        self.assertEqual(reset['due'], 'ok')
        self.assertEqual(reset['nextDate'], (self.today + timedelta(days=30)).isoformat())
        for index, status in enumerate(('soon', 'due', 'overdue'), 1):
            self.simulate('start')
            self.simulate('complete')
            item = self.read()['devices'][0]
            self.assertEqual(item['cycles'], index)
            self.assertEqual(item['plans'][0]['remainingCycles'], 2 - index)
            self.assertEqual(item['plans'][0]['due'], status)
            self.simulate('reset')
        updated = dict(self.settings, id=ident, baseDate=self.today.isoformat(), cycles=3, days=0)
        edited = self.write('edit', **updated)['devices'][0]['plans'][0]
        self.assertEqual(edited['baseCycles'], 0)
        self.assertEqual(edited['due'], 'due')
        self.assertEqual(edited['nextDate'], '')
        done = self.write('service', id=ident, note='Completed')['devices'][0]['plans'][0]
        self.assertEqual(done['baseCycles'], 3)
        self.assertEqual(done['remainingCycles'], 3)
        self.assertEqual(done['note'], 'Example')
        self.write('archive', id=ident)
        with self.denied(409):
            self.write('service', id=ident, note='Old action')
        self.assertEqual(self.read()['devices'][0]['plans'], [])
        self.assertEqual(self.read()['devices'][0]['history'][0]['action'], 'archive')

    def test_modes_branches_and_hidden_diagnostics(self):
        self.request('POST', 'branch', self.owner, {'name': 'Second site'})
        self.write('plan', **self.settings)
        self.assertEqual(self.read(branch=2)['version'], 0)
        lab = self.user('lab')
        with self.denied(403):
            self.read(lab, 2)
        self.simulate('start')
        self.simulate('fault')
        self.assertEqual(self.read()['devices'][0]['faults'], 1)
        path = self.path.parent / 'hidden-source.json'
        self.simulate('configure', name='Unit', mode='file', path=str(path))
        data = self.read(lab)
        self.assertNotIn('hidden-source', json.dumps(data))
        item = data['devices'][0]
        self.assertEqual((item['plans'], item['history'], item['faults']), ([], [], 0))
        with self.denied(409):
            self.write('plan', **self.settings)
        self.write('plan', mode='file', **self.settings)
        self.simulate('configure', name='Test', mode='simulation', duration=90)
        self.assertEqual(len(self.read()['devices'][0]['plans']), 1)

    def test_validation_and_date_only(self):
        with self.denied(405):
            self.request('DELETE', 'care', self.owner)
        for invalid in (dict(days=0, cycles=0), dict(days=True), dict(cycles=100001), dict(note='x'*601),
                        dict(title=' '), dict(title='x'*97), dict(baseDate='n/a'), dict(id=1),
                        dict(baseDate=(self.today + timedelta(days=1)).isoformat())):
            with self.denied(400):
                self.write('plan', **dict(self.settings, **invalid))
        self.assertEqual(self.read()['version'], 0)
        for days, status in ((31, 'due'), (38, 'soon'), (39, 'ok')):
            info = self.write('plan', **dict(self.settings, title=str(days), days=days, cycles=0))
            plan = info['devices'][0]['plans'][0]
            self.assertIsNone(plan['remainingCycles'])
            self.assertEqual(plan['due'], status)


if __name__ == '__main__':
    unittest.main()
