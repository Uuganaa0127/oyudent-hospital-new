"""Exercise the map and appointment paths together using temporary clinical data."""
from copy import deepcopy
from datetime import datetime, timedelta
import json
import time
import unittest
from unittest.mock import Mock, patch

import equipment
import floorplans
import hospital
from test_hospital import HospitalFixture


def extra_chair(**changes):
    row = dict(id='extra', name='Implant', x=6, z=2, type='implant',
               angle=0, doctorIds=[], deviceId='')
    row.update(changes)
    return row


def lab_layout():
    return dict(kind='lab', width=8, depth=6,
                walls=[dict(id='bay', x1=4, z1=0, x2=4, z2=3)],
                items=[extra_chair(id='m1', name='Mill', x=2, z=.6, deviceId='mill', type='mill'),
                       extra_chair(id='f1', name='Oven', x=6, z=3, deviceId='furnace', type='furnace')])


class FloorPlans(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.enterContext(patch.object(equipment.monitor, 'telegram_service', return_value=Mock()))
        self.enterContext(patch.object(equipment.monitor, 'Server',
                                       side_effect=AssertionError('Unexpected LAN server')))
        self.addCleanup(equipment.shutdown, self.path)

    def change(self, layout, token=None, branch=1, revision=None):
        if revision is None:
            revision = self.state(branch=branch)['revision']
        return self.request('POST', 'floorplans', token or self.owner,
                            dict(action='save', revision=revision, layout=layout), branch)

    def confirm(self, chair, status, token=None, branch=1, revision=None, **extra):
        if revision is None:
            revision = self.state(branch=branch)['revision']
        return self.request('POST', 'floorplans', token or self.owner,
                            dict(action='presence', id=chair, revision=revision, status=status, **extra), branch)

    def test_map_changes_are_branch_scoped_and_preserve_visit_and_clinical_data(self):
        self.request('POST', 'branch', self.owner, dict(name='West'))
        state = self.state()
        untouched = self.state(branch=2)['floors']
        layout = state['floors']['clinic']
        self.assertEqual(layout['items'][0]['doctorIds'], ['d1'])
        layout['items'].append(extra_chair())
        layout['walls'].append(dict(id='rear', x1=4, z1=4, x2=8, z2=4))
        first = self.change(layout)
        self.assertEqual(first['revision'], state['revision'] + 1)
        self.assertEqual(self.state()['floors']['clinic'], layout)
        with self.denied(409):
            self.change(layout, revision=state['revision'])
        with self.denied(409):
            self.confirm('extra', 'clear', revision=state['revision'])
        layout['items'][0].update(name='Ortho', type='ortho', angle=90, x=1.4, z=2.5)
        layout['walls'].pop()
        self.change(layout)
        after = self.state()
        self.assertEqual(after['floors']['clinic'], layout)
        expected = state['clinic']
        expected['doctors'][0]['room'] = 'Ortho'
        self.assertEqual(after['clinic'], expected)
        # Generic chart edits cannot bypass the saved chair assignments.
        after['clinic']['doctors'][0]['room'] = 'Reception'
        with self.denied(409):
            self.save(after)
        self.confirm('extra', 'occupied')
        layout['items'].pop()
        self.change(layout)
        self.assertEqual(self.state()['floors']['presence'], [])
        self.assertEqual(self.state()['floors']['clinic'], layout)
        self.assertEqual(self.state(branch=2)['floors'], untouched)

    def test_geometry_validates_rotated_footprints_diagonals_and_precise_boundaries(self):
        layout = self.state()['floors']['clinic']
        layout['items'].append(extra_chair(angle=90, x=6.8, z=.8))
        # A wall or external edge tangent to the footprint is valid.
        layout['walls'].append(dict(id='tip', x1=5.6, z1=1.6, x2=8, z2=1.6))
        self.change(layout)
        before = self.state()
        for bad in [
            dict(x=6.81), dict(angle=45), dict(z=-.1), dict(z=.79), dict(x=1.9,z=2),
            dict(angle=0), dict(name=' ONE '), dict(id='chair-1'), dict(type='mill'),
            dict(doctorIds=['d1']), dict(doctorIds=['missing']), dict(deviceId='printer'),
            dict(x=float('nan')), dict(z=True), dict(id=''), dict(name=' '),
        ]:
            with self.subTest(change=bad):
                candidate = deepcopy(layout)
                candidate['items'][1].update(bad)
                with self.denied(400):
                    self.change(candidate)
        for wall in [
            dict(x1=0, z1=0, x2=4, z2=4), dict(x1=2, z1=0, x2=2, z2=3),
            dict(x1=0, z1=0, x2=.15, z2=0), dict(x1=-1, z1=0, x2=2, z2=0),
            dict(x1=0, z1=0, x2=8.1, z2=0), dict(x1=4, z1=0, x2=8, z2=1),
        ]:
            with self.subTest(wall=wall), self.denied(400):
                self.change(dict(layout, walls=[dict(id='w', **wall)]))
        for bad in [dict(width=31),dict(depth=3),dict(items=layout['items']*21),
                    dict(walls=layout['walls']*31),dict(kind='warehouse')]:
            with self.subTest(fields=bad.keys()), self.denied(400):
                self.change(dict(layout,**bad))
        self.assertEqual(self.state(), before)

    def test_presence_expires_and_respects_roles_branch_and_doctor_scope(self):
        self.request('POST', 'branch', self.owner, dict(name='West'))
        doctor, ident = self.joined_doctor()
        front, lab = self.user('reception'), self.user('lab')
        a, b = self.state()['floors']['clinic']['items']
        self.assertEqual(b['doctorIds'], [ident])
        for token in (self.user('patient',patient=1), self.user('doctor'), self.user('billing'), self.user('stock')):
            self.assertEqual(self.state(token)['floors'], {})
            with self.denied(403):
                self.confirm(a['id'], 'occupied', token)
        for token in (front, lab, doctor):
            with self.denied(403):
                self.change(self.state()['floors']['clinic'],token)
            with self.denied(403):
                self.change(lab_layout(),token)
        with self.denied(401):
            self.request('POST','floorplans',body={'action':'save'})
        with self.denied(403):
            self.confirm(a['id'],'occupied',doctor)
        with self.denied(403):
            self.confirm(a['id'],'occupied',lab)
        with self.denied(403):
            self.confirm(a['id'],'occupied',front,branch=2)
        with self.denied(400):
            self.confirm(a['id'],'occupied',front,patient=1)
        with self.denied(400):
            self.confirm(a['id'],'suspected',front)
        self.confirm(a['id'],'occupied',front)
        self.confirm(b['id'],'clear',doctor)
        self.assertEqual(self.state(branch=2)['floors']['presence'],[])
        self.assertNotIn('lab',self.state(front)['floors'])
        self.assertNotIn('presence',self.state(lab)['floors'])
        own = self.state(doctor)['floors']
        self.assertEqual(set(own), {'clinic', 'presence'})
        self.assertEqual(own['clinic']['items'],[b])
        self.assertEqual(len(own['presence']),1)
        check = own['presence'][0]
        self.assertEqual(set(check),{'id','checked','expires','status'})
        self.assertEqual((check['id'],check['status']), (b['id'],'clear'))
        self.assertEqual(check['expires']-check['checked'],1800)
        self.assertEqual(len(self.state(front)['floors']['presence']),2)
        self.confirm(b['id'],'auto',doctor)
        self.assertEqual(self.state(doctor)['floors']['presence'],[])
        with self.db:
            self.db.execute('UPDATE room_checks SET checked=?',(int(time.time())-floorplans.TTL-1,))
        self.assertEqual(self.state(front)['floors']['presence'],[])

    def test_future_bookings_and_arrivals_protected_against_chair_removal_or_double_booking(self):
        _, colleague = self.joined_doctor()
        state = self.state()
        layout = state['floors']['clinic']
        upcoming = (datetime.now()+timedelta(days=7)).date().isoformat()+'T10:00:00.000'
        visits = state['clinic']['visits']
        visits.extend([dict(visits[0],id=3,start=upcoming),
                       dict(visits[1],id=4,dentist=colleague,start=upcoming)])
        self.save(state)
        self.change(layout)
        before = self.state()
        # Both appointments would occupy the same chair at the same time.
        chair = layout['items'][0]
        with self.denied(409):
            self.change(dict(layout,items=[dict(chair,doctorIds=['d1',colleague])]))
        with self.denied(409):
            self.change(dict(layout,items=[layout['items'][1]]))
        self.assertEqual(self.state(),before)
        # A legal reassignment preserves the visits and updates the roster.
        layout['items'][0]['id'] = 'replacement'
        self.change(layout)
        self.assertEqual(self.state()['clinic']['visits'],visits)
        state = self.state()
        state['clinic']['visits'][0].update(stage='arrived',checkedInAt=datetime.now().isoformat())
        self.save(state)
        layout['items'][0]['id'] = 'different-chair'
        with self.denied(409):
            self.change(layout)

    def set_legacy_room(self, doctor, room):
        with self.db:
            raw = json.loads(self.db.execute('SELECT data FROM branches WHERE id=1').fetchone()[0])
            next(d for d in raw['doctors'] if d['id']==doctor)['room'] = room
            self.db.execute('UPDATE branches SET data=? WHERE id=1',(json.dumps(raw),))

    def test_unplaced_invited_doctor_keeps_room_until_explicitly_assigned(self):
        layout = self.state()['floors']['clinic']
        self.change(layout)
        _, colleague = self.joined_doctor()
        self.set_legacy_room(colleague, 'East Wing')

        def room():
            return next(d['room'] for d in self.state()['clinic']['doctors'] if d['id']==colleague)

        original = room()
        self.assertTrue(original.strip())
        self.assertNotIn(colleague, floorplans.by_doctor(self.state()['floors']['clinic']))
        layout['items'][0]['type'] = 'ortho'
        self.change(layout)
        self.assertEqual(room(), original)
        # New names must not implicitly claim an existing, unmapped room.
        chair = extra_chair(name=' ' + original.strip().swapcase() + ' ')
        layout['items'].append(chair)
        with self.denied(409):
            self.change(layout)
        self.assertEqual(room(), original)
        chair.update(doctorIds=[colleague], name=original.strip())
        self.change(layout)
        self.assertEqual(self.state()['floors']['clinic'], layout)
        chair['doctorIds'] = []
        self.change(layout)
        self.assertEqual(room(), '')
        self.assertEqual(self.state()['floors']['clinic'], layout)

    def test_shared_room_rechecks_preexisting_bookings_on_layout_save(self):
        _, colleague = self.joined_doctor()
        state = self.state()
        upcoming = (datetime.now()+timedelta(days=7)).date().isoformat()+'T10:00:00.000'
        visits = state['clinic']['visits']
        visits.extend([dict(visits[0],id=3,start=upcoming),
                       dict(visits[1],id=4,dentist=colleague,start=upcoming)])
        self.save(state)
        # Simulate a legacy roster sharing an existing room before the editor was used.
        self.set_legacy_room(colleague, next(d['room'] for d in state['clinic']['doctors'] if d['id']=='d1'))
        layout = self.state()['floors']['clinic']
        self.assertEqual(len(layout['items']), 1)
        with self.denied(409):
            self.change(layout)
        layout['items'][0]['doctorIds'] = ['d1']
        layout['items'].append(extra_chair(doctorIds=[colleague]))
        self.change(layout)
        self.assertEqual(self.state()['floors']['clinic'], layout)

    def test_lab_devices_are_local_registered_unique_and_authorized(self):
        self.request('POST','branch',self.owner,dict(name='Other practice'))
        layout = lab_layout()
        with patch.object(hospital, 'equipment_available', return_value=False), self.denied(503):
            self.change(layout)
        self.change(layout)
        lab = self.user('lab')
        self.assertEqual(self.state(lab)['floors'], {'lab':layout})
        dentist, _ = self.joined_doctor()
        self.assertEqual(set(self.state(dentist)['floors']), {'clinic', 'presence'})
        self.assertIsNone(self.state(branch=2)['floors']['lab'])
        with self.denied(403):
            self.state(lab,branch=2)
        for bad in [dict(deviceId='new'),dict(deviceId='mill',type='mill'),
                    dict(type='printer'),dict(doctorIds=['d1']),dict(z=.59)]:
            candidate = deepcopy(layout)
            candidate['items'][1].update(bad)
            with self.subTest(change=bad), self.denied(400):
                self.change(candidate)
        with self.denied(400):
            self.change(dict(layout,items=[dict(layout['items'][0],angle=90)]))
        self.request('POST','equipment',lab,dict(action='start',device='mill'))
        # Advance the monitor just as its polling worker does, without a timed sleep.
        equipment.worker_for(self.path.resolve(),1).machine.tick()
        readings = self.request('GET','overview',lab)['devices']
        self.assertEqual(next(d['status'] for d in readings if d['id']=='mill'),'running')
        self.assertEqual(self.state(lab)['floors']['lab'],layout)
        self.assertNotIn('status',json.dumps(layout))
        self.change(dict(layout, items=[]))
        self.assertEqual(self.state(lab)['floors']['lab']['items'],[])
        self.assertTrue(any(d['id']=='mill' for d in self.request('GET','overview',lab)['devices']))


if __name__ == '__main__':
    unittest.main()
