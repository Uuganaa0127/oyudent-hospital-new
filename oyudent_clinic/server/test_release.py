"""Release checks on synthetic records, independent connections and a stub Ollama."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import os
import sqlite3
from threading import Barrier, Event
import unittest
from unittest.mock import patch

import hospital
from test_hospital import HospitalFixture, seed


def slot(ident, start, patient=1, dentist='d1', minutes=30):
    return dict(seed()['visits'][0], id=ident, patient=patient, dentist=dentist,
                start=start, minutes=minutes, service='Private appointment description')


def stamp(value, hours):
    return value.astimezone(timezone(timedelta(hours=hours))).isoformat()


class Scheduling(HospitalFixture):
    def test_patient_dentist_hidden_schedule_offsets_and_adjacent_intervals(self):
        doctor, other = self.joined_doctor()
        desk = self.user('reception')
        start = datetime(2026, 12, 18, 9)
        self.assertEqual(self.state(doctor)['clinic']['visits'], [])
        for patient, dentist, at in [
                (1, other, stamp(start + timedelta(minutes=29), -9)),
                (2, 'd1', stamp(start - timedelta(minutes=29), 10)),
                (1, 'd1', start.astimezone(timezone.utc).isoformat().replace('+00:00','Z'))]:
            state = self.state(desk)
            state['clinic']['visits'].append(slot(3, at, patient, dentist))
            with self.denied(409):
                self.save(state, desk)
        state = self.state(desk)
        state['clinic']['visits'].append(slot(3, stamp(start+timedelta(minutes=30), -9)))
        self.save(state, desk)
        # Replacing a cancelled visit in the same save is permitted.
        state = self.state(desk)
        state['clinic']['visits'][0]['stage'] = 'cancelled'
        state['clinic']['visits'].append(slot(4, start.isoformat(), 1, other))
        self.save(state, desk)
        self.assertEqual([v['id'] for v in self.state(doctor)['clinic']['visits']], [4])
        with self.denied(403):
            denied = self.state(doctor)
            denied['clinic']['visits'].append(slot(5, start.isoformat(), 2, other))
            self.save(denied, doctor)

    def test_batch_conflicts_across_midnight_and_different_branches(self):
        _, other = self.joined_doctor()
        a = slot(3, '2027-01-05T23:45:00+08:00', 1, other, 90)
        for patient, dentist in ((2, other), (1, 'd1')):
            state = self.state()
            state['clinic']['visits'].extend([slot(4, '2027-01-05T16:55:00Z', patient, dentist), a])
            with self.denied(409):
                self.save(state)
            self.assertEqual(len(self.state()['clinic']['visits']), 2)
        self.request('POST', 'branch', self.owner, {'name': 'Separate branch'})
        state = self.state(branch=2)
        state['clinic']['visits'].append(seed()['visits'][0])
        # A shared patient cannot be in two branches at once. Room and roster IDs are local.
        with self.denied(409):
            self.save(state, branch=2)
        state['clinic']['visits'][0]['patient'] = 2
        self.save(state, branch=2)
        self.assertEqual(len(self.state(branch=2)['clinic']['visits']), 1)

    def test_prior_conflict_does_not_block_unrelated_records_or_mask_new_conflicts(self):
        # Simulate a pre-upgrade schedule with a finished but overlapping visit.
        with self.db:
            data = json.loads(self.db.execute('SELECT data FROM branches WHERE id=1').fetchone()[0])
            data['visits'][0].update(minutes=120, stage='finished')
            self.db.execute('UPDATE branches SET data=? WHERE id=1', (json.dumps(data),))
        state = self.state()
        state['clinic']['patients'][0]['phone'] = '00001111'
        self.save(state)
        state = self.state()
        state['clinic']['visits'].append(slot(3, '2026-12-18T10:45:00'))
        with self.denied(409):
            self.save(state)
        state['clinic']['visits'][-1]['start'] = '2026-12-18T12:30:00'
        self.save(state)
        self.assertEqual(self.state()['clinic']['patients'][0]['phone'], '00001111')

    def test_five_sessions_racing_a_write_share_one_chart(self):
        tokens = [self.owner]
        for i in range(4):
            login = dict(user='reception-%d' % i, password=self.password)
            self.request('POST', 'account', self.owner, dict(**login, branch=1, role='reception'))
            tokens.append(self.request('POST', 'login', body=login)['token'])
        self.assertEqual(len(set(tokens)), 5)
        barrier = Barrier(5)
        def workstation(i):
            with closing(sqlite3.connect(self.path, timeout=8)) as db:
                db.row_factory = sqlite3.Row
                headers = {'Authorization': 'Bearer '+tokens[i]}
                with db:
                    db.execute('BEGIN')
                    state = hospital.api(db,'GET','state',headers,{})
                state['clinic']['patients'][0]['phone'] = '0000222%d' % i
                barrier.wait(timeout=10)
                try:
                    with db:
                        db.execute('BEGIN IMMEDIATE')
                        hospital.api(db,'POST','save',headers,state)
                    return 200
                except hospital.Problem as error:
                    return error.status
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(workstation, range(5)))
        self.assertEqual(sorted(results), [200,409,409,409,409])
        expected = '0000222%d' % results.index(200)
        for token in tokens:
            self.assertEqual(self.state(token)['clinic']['patients'][0]['phone'], expected)
        self.assertEqual(self.state()['clinic']['patients'][0]['medicalNotes'], 'Private note')


class VerifiedBackup(HospitalFixture):
    def test_snapshot_excludes_unattached_files_and_sessions_without_altering_original(self):
        pending = b'unclaimed-photo-only-81359'
        key = self.request('POST','blob',self.owner,pending)['key']
        with self.db:
            self.db.execute('INSERT INTO files VALUES(?,?,?,?,?)', ('kept',1,'manager','files',b'claimed'))
        destination = self.path.with_name('private copy.sqlite')
        hospital.backup(self.path, destination)
        self.assertNotIn(pending, destination.read_bytes())
        self.assertEqual(self.db.execute('SELECT data FROM files WHERE key=?',(key,)).fetchone()[0],pending)
        self.assertEqual(len(self.state()['clinic']['patients']),2)
        with closing(sqlite3.connect(destination)) as copy:
            copy.row_factory = sqlite3.Row
            self.assertEqual(copy.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(copy.execute('SELECT COUNT(*) FROM sessions').fetchone()[0], 0)
            self.assertEqual(copy.execute('SELECT data FROM files').fetchone()[0], b'claimed')
            with self.denied(401):
                hospital.api(copy,'GET','state',{'Authorization':'Bearer '+self.owner},{})
            with copy:
                login = hospital.api(copy, 'POST', 'login', {}, dict(user='manager',password=self.password))
            self.assertNotEqual(login['token'], self.owner)
        for path in (destination, self.path):
            with self.assertRaises(FileExistsError):
                hospital.backup(self.path, path)

    def test_invalid_source_is_never_published(self):
        broken = self.path.with_name('broken.sqlite')
        broken.write_bytes(b'damaged source')
        out = self.path.with_name('failed.sqlite')
        with self.assertRaises(sqlite3.DatabaseError):
            hospital.backup(broken, out)
        self.assertFalse(out.exists())
        self.assertEqual(broken.read_bytes(), b'damaged source')


class Briefings(HospitalFixture):
    def setUp(self):
        super().setUp()
        model = patch.dict(os.environ, OYUDENT_OLLAMA_MODEL='demo:4b', HTTP_PROXY='http://proxy.invalid')
        model.start()
        self.addCleanup(model.stop)
        self.calls = []
        self.info = {'details': {'format': 'gguf'}}
        self.answer = {'response': '  Check the schedule.  ', 'done': True}
        self.status = 200
        outer = self
        class FakeOllama:
            def __init__(self, host, port, timeout):
                outer.assertEqual((host,port), ('127.0.0.1',11434))
                outer.assertLessEqual(timeout, 25)
                outer.assertFalse(outer.db.in_transaction)
            def request(self, method, path, body, headers):
                outer.assertEqual(method, 'POST')
                outer.assertEqual(headers, {'Content-Type': 'application/json'})
                self.path = path
                outer.calls.append((path,json.loads(body)))
            def getresponse(self):
                self.status = outer.status
                return self
            def read(self, size):
                outer.assertTrue(0 < size <= 1024**2+1)
                result = outer.info if self.path=='/api/show' else outer.answer
                return json.dumps(result).encode()[:size]
            def close(self):
                pass
        client = patch.object(hospital, 'HTTPConnection', FakeOllama)
        client.start()
        self.addCleanup(client.stop)

    def test_authorized_counts_only_per_doctor_day_branch_and_language(self):
        desk = self.user('reception')
        doctor, other = self.joined_doctor()
        self.request('POST', 'branch', self.owner, {'name':'Private branch'})
        today = datetime.now().replace(hour=0,minute=15,second=0,microsecond=0)
        # Fixed dates in the base fixture must not affect this test on any day.
        with self.db:
            data = json.loads(self.db.execute('SELECT data FROM branches WHERE id=1').fetchone()[0])
            data['visits'] = [
                slot(1, stamp(today,-10), 1, other),
                dict(slot(2, stamp(today+timedelta(hours=2),-10)),stage='arrived'),
                dict(slot(3, stamp(today+timedelta(hours=4),1)),stage='finished'),
                dict(slot(4, stamp(today+timedelta(hours=6),11)),stage='cancelled'),
                slot(5, stamp(today-timedelta(hours=6),12), 2, other),
                slot(6, stamp(today+timedelta(hours=36),-8), 2, other),
            ]
            self.db.execute('UPDATE branches SET data=? WHERE id=1',(json.dumps(data),))
        for token, route, branch, numbers in [
                (self.owner,'briefing',1,[1,1,1,1]), (desk,'briefing/mn',1,[1,1,1,1]),
                (doctor,'briefing',1,[1,0,0,0]), (self.owner,'briefing',2,[0,0,0,0])]:
            self.calls.clear()
            self.assertEqual(self.request('GET',route,token,{'prompt':'Private request'},branch),
                             {'draft':'Check the schedule.'})
            self.assertEqual(self.calls[0], ('/api/show',{'model':'demo:4b'}))
            path, payload = self.calls[1]
            self.assertEqual(path,'/api/generate')
            self.assertEqual(set(payload), {'model','prompt','stream','think','options'})
            self.assertFalse(payload['stream'])
            instructions, counts = payload['prompt'].split('\n')
            self.assertIn('Mongolian' if route.endswith('/mn') else 'English', instructions)
            self.assertEqual(json.loads(counts), dict(zip(('booked','arrived','finished','cancelled'),numbers)))
            serialized = json.dumps(self.calls)
            for private in (token,other,'Private','manager','Demo patient','00000001','Consultation','2026-'):
                self.assertNotIn(private,serialized)

    def test_denied_roles_unlinked_clinician_and_wrong_branch_do_not_contact_model(self):
        with self.denied(401):
            self.request('GET','briefing')
        for role in ('billing','lab','stock','doctor','patient'):
            token = self.user(role,patient=1 if role=='patient' else None)
            with self.denied(403):
                self.request('GET','briefing/mn',token)
        with self.denied(403):
            self.request('GET','briefing',self.user('reception'),branch=2)
        self.assertEqual(self.calls,[])

    def test_opt_in_local_only_no_redirects_no_raw_errors_and_bounded_response(self):
        for model in ('','demo:cloud','custom-cloud','http://service.invalid','../file'):
            with patch.dict(os.environ, OYUDENT_OLLAMA_MODEL=model), self.denied(503):
                self.request('GET','briefing',self.owner)
        self.assertEqual(self.calls,[])
        self.info['remote_host'] = 'https://remote.invalid'
        with self.denied(503):
            self.request('GET','briefing',self.owner)
        self.assertEqual(len(self.calls), 1)
        del self.info['remote_host']
        self.status = 307
        with self.denied(503):
            self.request('GET','briefing',self.owner)
        self.assertEqual(len(self.calls), 2)
        self.status = 200
        for invalid in ('', 'x'*1201, 'x'*85000, '<think>hidden</think>', None):
            self.answer['response'] = invalid
            with self.denied(502):
                self.request('GET','briefing',self.owner)
        with patch.object(hospital,'HTTPConnection',side_effect=TimeoutError('Private transport message')):
            with self.assertRaises(hospital.Problem) as exc:
                self.request('GET','briefing',self.owner)
            self.assertEqual(exc.exception.status,503)
            self.assertNotIn('Private',str(exc.exception))

    def test_session_revoked_during_inference_and_no_wal_snapshot_pinned(self):
        started, release = Event(), Event()
        def model(counts,mn):
            started.set()
            self.assertTrue(release.wait(5))
            return {'draft':'Expired'}
        def reader():
            with closing(sqlite3.connect(self.path)) as db, db:
                db.row_factory = sqlite3.Row
                db.execute('BEGIN')
                return hospital.api(db, 'GET','briefing',{'Authorization':'Bearer '+self.owner},{})
        with patch.object(hospital,'draft_briefing',side_effect=model), ThreadPoolExecutor(1) as pool:
            result = pool.submit(reader)
            try:
                self.assertTrue(started.wait(5))
                self.request('POST','logout',self.owner)
                self.db.execute('PRAGMA busy_timeout=300')
                self.assertEqual(self.db.execute('PRAGMA wal_checkpoint(TRUNCATE)').fetchone()[0], 0)
            finally:
                release.set()
            with self.denied(401):
                result.result(timeout=5)


if __name__ == '__main__':
    unittest.main()
