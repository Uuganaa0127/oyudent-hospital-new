"""Certificate, privacy, order ownership and warranty tests with synthetic records."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
import sqlite3
from threading import Barrier, Thread
from types import SimpleNamespace
import unittest

import hospital
import passports
from test_hospital import HospitalFixture


ISSUE = dict(labId=1, kind='Crown', brand='Demo ceramic', lot='PRIVATE-LOT',
             produced='2020-02-02', terms='Example terms\nLine two', care='Example care',
             contact='lab@example.invalid')


class PassportTests(HospitalFixture):
    def order(self, dentist='d1', stage='Received', branch=1, ident=1):
        state = self.state(branch=branch)
        row = dict(id=ident, patient=1, dentist=dentist, tooth=21, work='Private case',
                   lab='Private lab', shade='A3', instructions='Example private instructions',
                   created='2020-02-01', due='2020-02-08', history=[])
        state['clinic']['tables'].setdefault('lab', []).append(row)
        for phase in ('Prescribed', 'In production', 'Received', 'Fitted'):
            if phase=='Received':
                row['history'].append(dict(stage='In production',actor='manager',at='2020-02-01T09:00:00Z',
                                            qc='cleared',note='',lot=ISSUE['lot'],orderChecked=True,finishChecked=True))
                self.save(state,branch=branch)
                state=self.state(branch=branch)
                row=state['clinic']['tables']['lab'][-1]
            row['stage'] = phase
            row['history'].append(dict(stage=phase, actor='manager', at='2020-02-01T09:00:00Z'))
            state['revision'] = self.save(state, branch=branch)['revision']
            if phase == stage:
                return

    def records(self, token, branch=1):
        return self.request('GET', 'passports', token, branch=branch)['passports']

    def test_backup_keeps_certificate_and_claim_without_sessions(self):
        self.order()
        ident = self.request('POST', 'passports', self.owner, ISSUE)['id']
        self.request('POST', 'passports/claim', self.owner, dict(id=ident, reason='Private request'))
        dest = self.path.with_name('passport-backup.sqlite')
        hospital.backup(self.path, dest)
        with closing(sqlite3.connect(dest)) as copy:
            copy.row_factory = sqlite3.Row
            self.assertEqual(passports.public_record(copy, ident), passports.public_record(self.db, ident))
            self.assertEqual(copy.execute('SELECT reason FROM warranty_claims WHERE passport=?', (ident,)).fetchone()[0],
                             'Private request')
            self.assertEqual(copy.execute('SELECT count(*) FROM sessions').fetchone()[0], 0)
        with self.assertRaises(FileExistsError):
            hospital.backup(self.path, dest)

    def test_issue_claim_and_immutable_review(self):
        doctor, dentist = self.joined_doctor()
        lab = self.user('lab')
        self.order(dentist)
        previous = self.state()['revision']
        receipt = self.request('POST', 'passports', lab, ISSUE)
        ident = receipt['id']
        self.assertRegex(ident, r'^[a-zA-Z0-9_-]{22}$')
        self.assertEqual(receipt['revision'], previous + 1)
        certificate = self.records(doctor)[0]
        self.assertEqual(certificate['issuedBy'], 'lab-1')
        self.assertEqual(certificate['claims'], [])
        self.assertEqual({k: certificate[k] for k in ISSUE}, ISSUE)
        with self.denied(409):
            self.request('POST', 'passports', self.owner, ISSUE)
        claim = dict(id=ident, reason='Private request')
        self.request('POST', 'passports/claim', doctor, claim)
        with self.denied(409):
            self.request('POST', 'passports/claim', self.owner, claim)
        pending = self.records(lab)[0]['claims'][0]
        self.assertEqual(pending['status'], 'Pending')
        self.assertEqual(pending['submittedBy'], 'joined-doctor')
        self.assertIsNone(pending['reviewedAt'])
        self.assertIsNone(pending['decision'])
        review = dict(id=ident, claimId=pending['id'], status='Approved', decision='Private response')
        with self.denied(400):
            self.request('POST', 'passports/review', lab, dict(review, decision=' '))
        with self.denied(400):
            self.request('POST', 'passports/review', lab, dict(review, status='Completed'))
        self.request('POST', 'passports/review', lab, review)
        with self.denied(409):
            self.request('POST', 'passports/review', self.owner, dict(review, status='Declined'))
        decision = self.records(doctor)[0]['claims'][0]
        self.assertEqual(decision['reviewedBy'], 'lab-1')
        self.assertEqual(decision['status'], 'Approved')
        self.assertEqual(decision['decision'], 'Private response')
        self.assertIn('Approved warranty request', self.state()['events'][0]['action'])
        self.request('POST', 'passports/claim', self.owner, claim)
        second = self.records(lab)[0]['claims'][0]
        self.request('POST', 'passports/review', self.owner,
                     dict(review, claimId=second['id'], status='Declined'))
        self.assertEqual([c['status'] for c in self.records(doctor)[0]['claims']],
                         ['Declined', 'Approved'])
        hospital.init(self.path)
        self.assertEqual(self.records(doctor), self.records(lab))
        public = passports.public_record(self.db, ident)
        self.assertEqual(public, dict(id=ident, **{k: ISSUE[k] for k in
                         ('kind', 'brand', 'produced', 'terms', 'care', 'contact')}))
        for invalid in (None, 1, 'x' * 22, ident + '/', ident[:-1], 'lab-1'):
            self.assertIsNone(passports.public_record(self.db, invalid))
        self.assertNotIn(ident, json.dumps(self.state()))
        self.assertNotIn('Private request', json.dumps(self.state()))

    def test_auth_branch_and_own_dentist_only(self):
        doctor, dentist = self.joined_doctor()
        other, _ = self.joined_doctor('different-doctor')
        self.order(dentist)
        self.request('POST', 'branch', self.owner, dict(name='Second branch'))
        self.order(branch=2, stage='Fitted')
        ident = self.request('POST', 'passports', self.owner, ISSUE)['id']
        second = self.request('POST', 'passports', self.owner, ISSUE, 2)['id']
        self.assertNotEqual(ident, second)
        self.assertEqual([c['id'] for c in self.records(self.owner, 2)], [second])
        self.assertEqual([c['id'] for c in self.records(doctor)], [ident])
        self.assertEqual(self.records(other), [])
        with self.denied(401):
            self.records(None)
        for role in ('reception', 'billing', 'stock', 'patient', 'doctor'):
            hidden = self.user(role, patient=1 if role == 'patient' else None)
            with self.subTest(role=role), self.denied(403):
                self.records(hidden)
        with self.denied(403):
            self.records(doctor, 2)
        with self.denied(403):
            self.request('POST', 'passports', doctor, ISSUE)
        claim = dict(id=ident, reason='Private reason')
        with self.denied(404):
            self.request('POST', 'passports/claim', other, claim)
        with self.denied(404):
            self.request('POST', 'passports/claim', self.owner, claim, 2)
        with self.denied(403):
            self.request('POST', 'passports/claim', self.user('lab'), claim)
        self.request('POST', 'passports/claim', doctor, claim)
        self.assertEqual(self.records(other), [])
        claim_id = self.records(doctor)[0]['claims'][0]['id']
        review = dict(id=ident, claimId=claim_id, status='Approved', decision='Example decision')
        with self.denied(403):
            self.request('POST', 'passports/review', doctor, review)
        with self.denied(409):
            self.request('POST', 'passports/review', self.owner, dict(review, id=second), 2)
        self.assertEqual(self.records(doctor)[0]['claims'][0]['status'], 'Pending')
        self.request('POST', 'active', self.owner, dict(user='joined-doctor', active=False))
        with self.denied(401):
            self.records(doctor)

    def test_production_fields_and_prescription_integrity(self):
        self.order(stage='In production')
        with self.denied(409):
            self.request('POST', 'passports', self.owner, ISSUE)
        self.order(stage='Fitted', ident=2)
        form = dict(ISSUE, labId=2, kind='Implant restoration', contact='+976 0000 9999')
        for invalid in (dict(labId=True), dict(kind='Other'), dict(brand=' '), dict(lot='a' * 101),
                        dict(produced='2020-01-31'), dict(produced='2020-02-30'),
                        dict(produced='9999-01-01'), dict(contact='lab'), dict(patient=1),
                        dict(care='Demo Patient 1'), dict(terms='Private note'),
                        dict(contact='0000 0001'), dict(care='Example private instructions'),
                        dict(care='https://example.invalid/scan.stl'), dict(brand='<b>hi</b>')):
            with self.subTest(fields=invalid), self.denied(400):
                self.request('POST', 'passports', self.owner, dict(form, **invalid))
        with self.denied(404):
            self.request('POST', 'passports', self.owner, dict(form, labId=999))
        self.assertEqual(self.records(self.owner), [])
        self.request('POST', 'passports', self.owner, form)
        state = self.state()
        state['clinic']['tables']['lab'][1]['patient'] = 2
        with self.denied(403):
            self.save(state)
        state = self.state()
        state['clinic']['tables']['passports'] = [form]
        with self.denied(400):
            self.save(state)
        self.assertEqual(self.records(self.owner)[0]['labId'], 2)

    def test_concurrent_issue_and_requests(self):
        self.order()

        def race(path, payload):
            barrier = Barrier(2, timeout=10)

            def station(_):
                with closing(sqlite3.connect(self.path)) as db:
                    db.row_factory = sqlite3.Row
                    barrier.wait()
                    try:
                        with db:
                            db.execute('BEGIN IMMEDIATE')
                            hospital.api(db, 'POST', path,
                                         {'Authorization': 'Bearer ' + self.owner}, payload)
                        return 200
                    except hospital.Problem as err:
                        return err.status
            with ThreadPoolExecutor(2) as pool:
                self.assertEqual(sorted(pool.map(station, range(2))), [200, 409])

        race('passports', ISSUE)
        ident = self.records(self.owner)[0]['id']
        race('passports/claim', dict(id=ident, reason='Test'))
        claim = self.records(self.owner)[0]['claims'][0]
        race('passports/review', dict(id=ident, claimId=claim['id'], status='Approved',
                                      decision='Test review'))
        records = self.records(self.owner)
        self.assertEqual(len(records), 1)
        self.assertEqual(len(records[0]['claims']), 1)

    def test_host_controls_public_origin(self):
        self.assertEqual(self.request('GET', 'passports', self.owner)['baseUrl'],
                         'http://127.0.0.1:8791')
        with ThreadingHTTPServer(('127.0.0.1', 0), hospital.Handler) as server:
            server.database = self.path
            server.phone = SimpleNamespace(origin='https://clinic.example.invalid')
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for origin in [server.phone.origin, 'http://192.168.1.2:8797']:
                    with closing(HTTPConnection('127.0.0.1', server.server_port, timeout=5)) as conn:
                        conn.request('GET', '/api/passports', headers={
                            'Authorization': 'Bearer ' + self.owner,
                            'X-Forwarded-Host': 'untrusted.example.invalid'})
                        response = conn.getresponse()
                        self.assertEqual(response.status, 200)
                        self.assertEqual(json.loads(response.read())['baseUrl'], origin)
                    server.passport_origin = 'http://192.168.1.2:8797'
            finally:
                server.shutdown()
                thread.join()


if __name__ == '__main__':
    unittest.main()
