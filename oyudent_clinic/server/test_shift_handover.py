"""Reception shift report API tests on disposable local clinics."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import sqlite3
from threading import Barrier
from unittest.mock import patch

import hospital
import shift_handover
from test_hospital import DAY, HospitalFixture


ROUTE = 'shift-handover'


class Handover(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.desk = self.user('reception')
        clock = patch.object(shift_handover, 'datetime')
        self.now = clock.start().now
        self.addCleanup(clock.stop)
        self.now.return_value = datetime.fromisoformat(DAY)

    def get(self, token=None, branch=None):
        return self.request('GET', ROUTE, token or self.desk, branch=branch)

    def send(self, view, note='', token=None, branch=None, **updates):
        body = dict(action='send', revision=view['revision'], version=view['version'],
                    day=view['today'], note=note)
        body.update(updates)
        return self.request('POST', ROUTE, token or self.desk, body, branch)

    def ack(self, view, report=1, token=None, branch=None):
        return self.request('POST', ROUTE, token or self.desk,
                            dict(action='ack', id=report, version=view['version']), branch)

    def test_visit_window_lookup_immutability_and_minimal_fields(self):
        clinic = self.state()
        rows = clinic['clinic']['visits']
        midnight = datetime.fromisoformat(DAY).replace(hour=0)
        for ident, offset in ((8, 1), (9, 2), (11, -1)):
            utc = (midnight + timedelta(days=offset)).astimezone(timezone.utc)
            rows.append(dict(rows[0], id=ident, start=utc.isoformat().replace('+00:00','Z')))
        self.save(clinic)
        initial = self.get()
        self.assertEqual([v['id'] for v in initial['visits']], [1, 2, 8])
        selected = next(v for v in initial['visits'] if v['id'] == 8)
        self.assertEqual((selected['patient'],selected['dentist']), (1,'d1'))
        self.assertEqual(selected['start'], '2026-12-19T00:00:00.000')
        self.assertEqual(set(selected), {'id','patient','dentist','start','service','minutes','status'})

        first = self.send(initial, ' Check desk drawer.\r\nRestock paper. ')
        saved = first['reports'][0]
        self.assertEqual(saved['note'], 'Check desk drawer.\nRestock paper.')
        self.assertEqual(saved['actor'], 'reception-1')
        self.assertIsNone(saved['ackBy'])
        self.assertEqual(saved['visits'], initial['visits'])
        state = self.state(self.desk)
        state['clinic']['visits'][0].update(stage='arrived',checkedInAt=DAY)
        self.save(state, self.desk)
        self.assertEqual(self.get()['visits'][0]['status'], 'arrived')
        state = self.state()
        state['clinic']['visits'][0].update(startedAt=DAY,examined=[11])
        self.save(state)
        with self.denied(409):
            self.send(first,'Old schedule')
        current = self.get(self.owner)
        self.assertEqual(current['visits'][0]['status'],'active')
        self.assertEqual(current['reports'][0],saved)
        for marker in ('Demo patient','medicalNotes','Private note','examined','startedAt','checkedInAt','phone'):
            self.assertNotIn(marker,json.dumps(current))
        self.assertNotIn('Restock paper',str(self.state()['events']))
        second = self.send(current, saved['note'])
        self.assertEqual([r['id'] for r in second['reports']],[2,1])
        read = self.ack(second)
        self.assertEqual(read['reports'][1]['ackBy'],'reception-1')
        self.assertTrue(read['reports'][1]['ackAt'])
        self.assertEqual(read['reports'][1]['visits'], saved['visits'])
        with self.denied(409):
            self.ack(read)
        self.assertEqual(self.ack(read, 2, self.owner)['reports'][0]['ackBy'], 'manager')
        state = self.state()
        rows = state['clinic']['visits']
        rows[0].update(stage='finished', endedAt=DAY.replace('09:00', '09:30'))
        rows[1].update(stage='cancelled')
        rows[2].update(stage='cancelled', missed=True)
        with patch.object(hospital, 'datetime', wraps=datetime) as clock:
            clock.now.return_value = (midnight + timedelta(days=2)).astimezone(timezone.utc)
            self.save(state)
        self.assertEqual([v['status'] for v in self.get()['visits']], ['finished', 'cancelled', 'missed'])

    def test_roles_and_switched_branches(self):
        self.request('POST','branch',self.owner,dict(name='Other'))
        other = self.user('reception', branch=2)
        for role in ('lab','stock','billing','patient','doctor'):
            token = self.user(role,patient=1 if role=='patient' else None)
            with self.denied(403):
                self.get(token)
            with self.denied(403):
                self.request('POST',ROUTE,token,dict(action='send'))
        with self.denied(401):
            self.request('GET',ROUTE)
        with self.denied(403):
            self.get(other,1)
        one, two = self.get(), self.get(other)
        self.assertNotEqual(one['version'],two['version'])
        self.assertEqual(two['visits'],[])
        with self.denied(409):
            self.send(one,'Wrong branch',self.owner,2)
        submitted = self.send(one,'Private desk instructions')
        separate = self.send(two,'Other branch',other)
        self.assertNotIn('Private desk instructions',str(separate))
        with self.denied(409):
            self.ack(submitted,1,self.owner,2)
        self.assertEqual(self.get(other)['reports'][0]['ackAt'],None)
        self.assertEqual(self.get(self.owner,1),submitted)

    def test_duplicate_send_and_invalid_or_injected_input(self):
        initial = self.get()
        for note in ('a'*501, 'bad\x00note', ['value'], None):
            with self.denied(400):
                self.send(initial,note)
        for extra in (dict(visits=[]),dict(actor='Fake'),dict(ackBy='manager'),dict(branch=1)):
            with self.denied(400):
                self.request('POST', ROUTE, self.desk, dict(action='send', version=initial['version'],
                                                            revision=initial['revision'], day=initial['today'], **extra))
        with self.denied(404):
            self.ack(initial,99)
        first = self.send(initial,'Ready')
        with self.denied(409):
            self.send(initial,'New text')
        with self.denied(409):
            self.send(first,'  Ready  ')
        self.now.return_value += timedelta(days=1)
        with self.denied(409):
            self.send(first,'Next shift before refresh')
        fresh = self.get()
        self.assertEqual(fresh['visits'],[])
        for index in range(shift_handover.HISTORY_LIMIT + 1):
            fresh = self.send(fresh, f'Shift {index}')
        self.assertEqual(len(fresh['reports']),shift_handover.HISTORY_LIMIT)
        self.assertEqual(fresh['reports'][0]['note'],f'Shift {shift_handover.HISTORY_LIMIT}')

    def test_simultaneous_sends_allow_only_one_report(self):
        current = self.get()
        barrier = Barrier(2)
        def send(note):
            with closing(sqlite3.connect(self.path,timeout=10)) as db:
                db.row_factory=sqlite3.Row
                barrier.wait(timeout=5)
                try:
                    with db:
                        db.execute('BEGIN IMMEDIATE')
                        hospital.api(db,'POST',ROUTE,{'Authorization':'Bearer '+self.desk},
                                     dict(action='send',day=current['today'],version=current['version'],
                                          revision=current['revision'],note=note))
                    return 200
                except hospital.Problem as exc:
                    return exc.status
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(send,['One','Two'])),[200,409])
        self.assertEqual(len(self.get()['reports']),1)
