"""Hospital integration tests on synthetic isolated data, without network access."""
import json
from pathlib import Path
import sys
import threading
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import equipment
import hospital
from test_hospital import HospitalFixture


class EquipmentTests(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.alerts = Mock()
        self.alerts.state.return_value = dict(status='waiting', message='', link='private-link', code='private-code')
        self.enterContext(patch.object(equipment.monitor, 'telegram_service', return_value=self.alerts))
        self.enterContext(patch.object(equipment.monitor, 'addresses', return_value=['192.168.1.2']))
        self.listener = self.enterContext(patch.object(equipment.monitor, 'Server',
                                                       side_effect=AssertionError('Unexpected listener')))
        self.addCleanup(equipment.shutdown, self.path)

    def read(self, token=None, branch=None):
        return self.request('GET', 'equipment', token or self.owner, branch=branch)

    def act(self, token, action, branch=None, **fields):
        return self.request('POST', 'equipment', token, dict(action=action, **fields), branch)

    def test_authority_capability_and_clinic_compatibility(self):
        before = self.state()
        self.assertTrue(before['equipmentAvailable'])
        self.assertNotIn('equipmentAvailable', before['clinic'])
        self.assertNotIn('equipment', before['clinic']['tables'])
        with patch.object(hospital, 'equipment_available', return_value=False):
            self.assertFalse(self.state()['equipmentAvailable'])
            with self.denied(503):
                self.read()
        with self.denied(401):
            self.request('GET', 'equipment')
        for role in ('reception', 'billing', 'stock', 'doctor', 'patient'):
            token = self.user(role, patient=1 if role == 'patient' else None)
            self.assertFalse(self.state(token)['equipmentAvailable'])
            with self.denied(403):
                self.read(token)
            with self.denied(403):
                self.act(token, 'start')
        self.assertFalse(equipment.directory_for(self.path, 1).exists())
        lab = self.user('lab')
        doctor, _ = self.joined_doctor()
        linked = self.state(doctor)
        self.assertFalse(linked['equipmentAvailable'])
        self.assertFalse(linked['careAvailable'])
        self.assertFalse(linked['supplyAvailable'])
        self.assertFalse(linked['overviewAvailable'])
        self.assertTrue(self.state(lab)['equipmentAvailable'])
        for token in (doctor, lab):
            for op in ('configure', 'pair', 'revoke', 'telegramPair', 'telegramRevoke'):
                with self.denied(403):
                    self.act(token, op)
        with self.denied(403):
            self.act(doctor, 'start')
        before = self.state()
        self.assertTrue(self.read()['admin'])
        data = self.act(lab, 'start', device='printer')
        self.assertTrue(data['operate'])
        self.assertFalse(data['admin'])
        self.assertEqual(data['devices'][1]['status'], 'running')
        self.assertEqual(self.act(lab, 'fault', device='printer')['events'][0]['device'], 'printer')
        with self.denied(403):
            self.read(doctor)
        self.assertFalse(self.listener.called)
        # Equipment writes neither conflict with a pending clinic edit nor enter the generic save.
        after = self.state()
        self.assertEqual(after['revision'], before['revision'])
        self.assertEqual(after['clinic'], before['clinic'])
        before['clinic']['patients'][0]['name'] = 'Updated patient'
        self.save(before)
        self.assertEqual(self.state()['clinic']['patients'][0]['name'], 'Updated patient')
        self.assertEqual(self.read()['devices'][1]['status'], 'fault')
        with self.denied(405):
            self.request('DELETE', 'equipment', self.owner)

    def test_private_data_projection_existing_history_and_clinical_denial(self):
        lab = self.user('lab')
        doctor, _ = self.joined_doctor()
        path = self.path.parent / 'private-path.json'
        path.write_text(json.dumps(dict(status='complete', runId='A1', progress=100,
                                        updatedAt=equipment.monitor.iso(time.time()),
                                        detail='Private exporter diagnostic')), encoding='utf-8')
        self.request('POST', 'equipment', self.owner, dict(action='telegramPair', token='private-key'))
        self.alerts.pair.assert_called_once_with('private-key')
        self.act(self.owner, 'configure', name='Milling unit', mode='file', path=str(path))
        manager = self.read()
        self.assertEqual(manager['machine']['path'], str(path))
        self.assertEqual(manager['detail'], 'Private exporter diagnostic')
        self.assertEqual(manager['phone']['addresses'], ['192.168.1.2'])
        self.assertEqual(manager['telegram']['code'], 'private-code')
        with self.denied(409):
            self.act(lab, 'start')
        worker = equipment.worker_for(self.path.resolve(), 1)
        with worker.machine.lock, worker.machine.db:
            worker.machine.db.execute("UPDATE events SET message='unsafe legacy detail'")
        with self.denied(403):
            self.read(doctor)
        data = self.read(lab)
        self.assertEqual(data['events'][0]['device'], 'mill')
        self.assertEqual(data['totals']['complete'], 1)
        for forbidden in ('"path"', '"telegram"', '"phone"', 'private-', '192.168.',
                          'Private exporter diagnostic', 'unsafe legacy detail'):
            self.assertNotIn(forbidden, json.dumps(data))
        self.act(self.owner, 'telegramRevoke')
        self.alerts.revoke.assert_called_once()
        self.assertNotIn('private-', json.dumps(self.state()['events']))

    def test_scoped_workers_survive_navigation_then_restore(self):
        self.request('POST', 'branch', self.owner, {'name': 'Second site'})
        lab = self.user('lab')
        with self.denied(403):
            self.read(lab, branch=2)
        self.act(self.owner, 'start', branch=1, device='furnace')
        self.assertEqual(self.read(branch=2)['devices'][2]['status'], 'idle')
        self.act(self.owner, 'fault', branch=1, device='furnace')
        self.assertFalse(self.read(branch=2)['events'])
        worker = equipment.worker_for(self.path.resolve(), 1)
        self.assertTrue(worker.thread.is_alive())
        self.assertIs(worker, equipment.worker_for(self.path.resolve(), 1))
        # A completed machine file should generate an event without a dashboard poll.
        file = self.path.parent / 'lab.json'
        self.act(self.owner, 'configure', device='printer', mode='file', name='Printer', path=str(file))
        notice = threading.Event()
        self.alerts.observe.side_effect = lambda events: notice.set() if any(
            event['device'] == 'printer' and event['kind'] == 'complete' for event in events) else None
        file.write_text(json.dumps(dict(status='complete', runId='P1', progress=100,
                                        updatedAt=equipment.monitor.iso(time.time()))), encoding='utf-8')
        self.assertTrue(notice.wait(4), 'Background monitor did not observe completion')
        hospital.stop_equipment(self.path)
        self.assertFalse(worker.thread.is_alive())
        equipment.restore(self.path)
        self.assertIn((self.path.resolve(), 1), equipment._workers)
        self.assertEqual([event['device'] for event in self.read()['events']], ['printer', 'furnace'])
        self.assertFalse(self.read(branch=2)['events'])
        other = self.path.parent / 'another.sqlite'
        hospital.init(other)
        self.addCleanup(equipment.shutdown, other)
        equipment.restore(other)
        self.assertNotIn((other.resolve(), 1), equipment._workers)
        self.assertFalse(equipment.worker_for(other.resolve(), 1).machine.state()['events'])


class ChairConflictTests(HospitalFixture):
    def test_shared_chair_overlap_with_separate_doctors(self):
        _, dentist = self.joined_doctor()
        state = self.state()
        first, second = state['clinic']['doctors']
        first['room'], second['room'] = '  Chair A ', 'cHAIR a '
        self.save(state)
        state = self.state()
        row = dict(state['clinic']['visits'][0], id=3, patient=2, dentist=dentist,
                   start='2026-12-18T09:15:00', minutes=15)
        state['clinic']['visits'].append(row)
        with self.denied(409):
            self.save(state)
        row['start'] = '2026-12-18T09:30:00'
        self.save(state)  # An adjacent interval must remain available.

    def test_unassigned_rooms_and_cancellations_do_not_block(self):
        _, dentist = self.joined_doctor()
        state = self.state()
        first, second = state['clinic']['doctors']
        first['room'], second['room'] = ' ', ''
        visits = state['clinic']['visits']
        visits.append(dict(visits[0], id=3, patient=2, dentist=dentist))
        self.save(state)
        state = self.state()
        first, second = state['clinic']['doctors']
        first['room'], second['room'] = 'Chair A', 'CHAIR A'
        visits = state['clinic']['visits']
        visits[1]['stage'] = 'cancelled'
        visits.append(dict(visits[1], id=4, stage='booked', patient=1, dentist=dentist))
        self.save(state)


if __name__ == '__main__':
    unittest.main()
