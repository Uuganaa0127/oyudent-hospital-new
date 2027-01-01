"""Invitation and roster integration using a private SQLite workspace per test."""

import json
import unittest
from copy import deepcopy
from datetime import datetime, timedelta

import test_hospital as base


class DoctorRequests(base.HospitalFixture):
    def invite(self, user='dental-demo', *, branch=1, **kwargs):
        proposal = dict(user=user, name='Test dentist', room='Chair 3',
                        specialty='General', phone='00000123', email='test@example.invalid')
        proposal.update(kwargs)
        return self.request('POST', 'doctor-requests', self.owner, proposal, branch)

    def preview(self, code):
        return self.request('POST', 'doctor-invitation/preview', body={'code': code})

    def respond(self, code, decision='approved', **kwargs):
        return self.request('POST', 'doctor-invitation/respond',
                            body=dict(code=code, decision=decision, **kwargs))

    def revision(self):
        return self.request('GET', 'revision', self.owner)['revision']

    def test_accept_existing_roster_keeps_bookings_and_protects_identity(self):
        before = self.state()['clinic']
        original = before['doctors'][0]
        with self.denied(409):
            self.invite(doctorId='outside')
        link = self.invite(doctorId=original['id'])
        code = link['code']
        self.assertEqual(self.preview(code)['request']['name'], original['name'])
        with self.denied(409):
            self.invite('other', doctorId=original['id'])
        for invalid in ({'room':'Changed'}, {'name':'Alias'}, {'phone':'1'*41},
                        {'email':'bad'}, {'doctorId':'outside'}, ['x']):
            with self.denied(400):
                self.respond(code, password=self.password, profile=invalid)
        self.respond(code, password=self.password,
                     profile={'specialty':'Crown', 'email':'new@example.invalid', 'phone':'8675'})
        token = self.request('POST','login',body=dict(user='dental-demo',password=self.password))['token']
        view = self.state(token)
        self.assertEqual(view['doctorId'], original['id'])
        self.assertEqual(len(view['clinic']['doctors']), len(before['doctors']))
        self.assertEqual(view['clinic']['doctors'][0]['phone'], '8675')
        self.assertEqual(view['clinic']['doctors'][0]['room'], original['room'])
        self.assertTrue(view['clinic']['visits'])
        self.assertEqual(view['clinic']['visits'], [v for v in before['visits'] if v['dentist']==original['id']])
        with self.denied(409):
            self.invite('other', doctorId=original['id'])

    def test_cancel_releases_roster_and_inbox_confirms_contact(self):
        doctor = self.user('doctor')
        link = self.invite(doctorId='d1')['request']
        self.request('POST', 'doctor-requests/cancel', self.owner, dict(id=link['id']))
        link = self.invite('doctor-1', doctorId='d1')['request']
        self.assertFalse(self.state(doctor)['clinic']['visits'])
        self.request('POST','doctor-requests/respond',doctor,
                     dict(id=link['id'],decision='approved',profile={'specialty':'Surgery'}))
        self.assertEqual(self.state(doctor)['doctorId'], 'd1')
        self.assertEqual(self.state()['doctorRequests'][0]['specialty'], 'Surgery')

    def test_new_login_and_roster_entry_created_together_on_approval(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        before = self.state(branch=2)
        entry = self.invite(branch=2)
        code, proposal = entry['code'], entry['request']
        self.assertEqual((proposal['branch'], proposal['branchName']), (2, 'West'))
        self.assertEqual((proposal['status'], proposal['mode']), ('pending', 'code'))
        created, expires = (datetime.fromisoformat(proposal[key].replace('Z', '+00:00'))
                            for key in ('created', 'expires'))
        self.assertEqual(expires - created, timedelta(hours=72))
        pending = self.state(branch=2)
        self.assertGreater(pending['revision'], before['revision'])
        self.assertEqual(pending['accounts'], before['accounts'])
        self.assertEqual(pending['clinic']['doctors'], before['clinic']['doctors'])
        self.assertEqual(pending['doctorRequests'], [proposal])
        self.assertNotIn(code, json.dumps(pending))
        self.assertNotIn('code_digest', proposal)
        self.assertNotIn(code, str(tuple(self.db.execute('SELECT * FROM doctor_requests').fetchone())))
        self.assertEqual(self.state()['doctorRequests'], [])
        self.assertEqual(self.preview(code), {'request': proposal})

        # A failed account creation must leave a usable invitation, no new
        # permissions, no added doctor and no revision change.
        with self.denied(400):
            self.respond(code, password='short')
        self.assertEqual(self.state(branch=2), pending)
        self.respond(code, password=self.password)
        accepted = self.state(branch=2)
        self.assertGreater(accepted['revision'], pending['revision'])
        self.assertEqual(accepted['doctorRequests'][0]['status'], 'approved')
        self.assertNotIn(code, json.dumps(accepted))
        self.assertEqual(len(accepted['clinic']['doctors']), len(before['clinic']['doctors']) + 1)
        doctor = accepted['clinic']['doctors'][-1]
        for field in ('name', 'specialty', 'room', 'phone', 'email'):
            self.assertEqual(doctor[field], proposal[field])
        self.assertEqual(self.state()['clinic']['doctors'], before['clinic']['doctors'])
        account = self.request('POST', 'login',
                               body={'user': proposal['user'], 'password': self.password})
        self.assertEqual((account['role'], account['branch']), ('doctor', 2))
        doctor_view = self.state(account['token'])
        self.assertIn(doctor, doctor_view['clinic']['doctors'])
        self.assertEqual(doctor_view['doctorId'], doctor['id'])
        self.assertEqual(doctor_view['doctorRequests'], [])
        self.assertIsNone(self.state(branch=2)['doctorId'])
        with self.denied(403):
            self.state(account['token'], branch=1)
        with self.denied(409):
            self.save(pending, branch=2)
        with self.denied(404):
            self.respond(code, password=self.password)
        with self.denied(404):
            self.preview(code)
        with self.denied(409):
            self.invite(branch=2)
        self.assertEqual(self.state(branch=2)['clinic']['doctors'], accepted['clinic']['doctors'])

    def test_existing_doctor_inbox_is_private_and_requires_the_invited_login(self):
        invited = self.user('doctor')
        self.request('POST', 'account', self.owner, dict(user='colleague', role='doctor',
                     branch=1, password=self.password))
        colleague = self.request('POST', 'login',
                                 body=dict(user='colleague', password=self.password))['token']
        reception = self.user('reception')
        before = self.state()
        entry = self.invite('doctor-1')
        proposal = entry['request']
        self.assertNotIn('code', entry)
        self.assertEqual(proposal['mode'], 'inbox')
        self.assertEqual(self.state(invited)['doctorRequests'], [proposal])
        self.assertIsNone(self.state(invited)['doctorId'])
        self.assertEqual(self.request('GET', 'doctor-requests', invited), {'doctorRequests': [proposal]})
        self.assertEqual(self.state(colleague)['doctorRequests'], [])
        self.assertEqual(self.state(reception)['doctorRequests'], [])
        self.assertEqual(self.state()['clinic']['doctors'], before['clinic']['doctors'])
        action = dict(id=proposal['id'], decision='approved')
        for token in (self.owner, reception, colleague):
            with self.denied(403):
                self.request('POST', 'doctor-requests/respond', token, action)
        with self.denied(403):
            self.request('POST', 'doctor-requests/cancel', invited, action)
        # A saved room edit while the invitation is pending must survive approval.
        latest = self.state()
        latest['clinic']['doctors'][0]['room'] = 'New chair'
        self.save(latest)
        revision = self.revision()
        self.request('POST', 'doctor-requests/respond', invited, action)
        self.assertGreater(self.revision(), revision)
        approved = self.state()
        self.assertEqual(approved['accounts'], before['accounts'])
        self.assertEqual(len(approved['clinic']['doctors']), 2)
        self.assertEqual(approved['clinic']['doctors'][0]['room'], 'New chair')
        self.assertEqual(approved['doctorRequests'][0]['status'], 'approved')
        self.assertEqual(self.state(invited)['doctorId'], approved['clinic']['doctors'][-1]['id'])
        self.assertIsNone(self.state(colleague)['doctorId'])
        with self.denied(409):
            self.request('POST', 'doctor-requests/respond', invited, action)
        self.assertEqual(self.state(), approved)
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        self.assertEqual(self.state(branch=2)['clinic']['doctors'], latest['clinic']['doctors'])

    def test_unlinked_doctor_cannot_read_or_change_clinical_records(self):
        # Matching the username and display name to the starter dentist must
        # not grant that dentist's schedule or authorize a clinical write.
        self.request('POST', 'account', self.owner, dict(
            user='d1', role='doctor', branch=1, password=self.password))
        token = self.request('POST', 'login', body=dict(user='d1', password=self.password))['token']
        key = self.request('POST', 'blob', self.owner, b'test')['key']
        state = self.state()
        state['clinic']['tables'].update(base.billing_data())
        state['clinic']['tables']['files'] = [
            dict(id=1, patient=1, blob=key, kind='upper', name='synthetic.stl',
                 author='manager', date=base.DAY, case='Baseline', size=4)]
        self.save(state)
        invitation = self.invite('d1', name='Demo dentist')['request']
        for status in ('pending', 'declined'):
            if status == 'declined':
                self.request('POST', 'doctor-requests/respond', token,
                             dict(id=invitation['id'], decision='declined'))
            view = self.state(token)
            self.assertIsNone(view['doctorId'])
            self.assertEqual(view['doctorRequests'][0]['status'], status)
            for name in ('patients', 'visits', 'entries', 'tables'):
                self.assertFalse(view['clinic'][name])
            with self.denied(403):
                self.request('GET', 'blob/' + key, token)
            with self.denied(403):
                self.request('POST', 'blob', token, b'test')
            view['clinic']['doctorId'] = 'd1'
            view['clinic']['patients'] = base.seed()['patients']
            with self.denied(403):
                self.save(view, token)

    def test_own_queue_preserves_other_visits_and_shared_treatment_history(self):
        # Two clinicians with identical display names have separate schedules.
        first, a = self.joined_doctor('one')
        second, b = self.joined_doctor('two')
        front = self.user('reception')
        day = base.DAY
        booking = base.seed()['visits'][0]
        view = self.state(front)
        view['clinic']['visits'].extend([
            dict(booking, id=3, dentist=a, start=day.replace('09:', '11:')),
            dict(booking, id=4, dentist=b, start=day.replace('09:', '13:')),
            dict(booking, id=5, dentist=a, start=day.replace('09:', '14:')),
        ])
        self.save(view, front)
        view = self.state(front)
        for visit in view['clinic']['visits'][2:4]:
            visit.update(stage='arrived', checkedInAt=day)
        self.save(view, front)
        self.assertEqual([v['id'] for v in self.state(first)['clinic']['visits']], [3, 5])
        self.assertEqual([v['id'] for v in self.state(second)['clinic']['visits']], [4])
        self.assertEqual(len(self.state(front)['clinic']['visits']), 5)

        for changes in (dict(stage='arrived', checkedInAt=day), dict(stage='cancelled')):
            view = self.state(first)
            view['clinic']['visits'][1].update(changes)
            with self.denied(403):
                self.save(view, first)
        for ident in (1, 4, 6):  # Hidden booked row, hidden queue row, or new booking
            view = self.state(first)
            view['clinic']['visits'].append(dict(booking, id=ident, dentist=a))
            with self.denied(403):
                self.save(view, first)
        view = self.state(first)
        view['clinic']['visits'][0].update(startedAt=day, examined=[11])
        self.save(view, first)
        cancelled = self.state(first)
        cancelled['clinic']['visits'][0].update(stage='cancelled', endedAt=day)
        with self.denied(403):
            self.save(cancelled, first)
        # The patient is already in treatment in a hidden appointment.
        blocked = self.state(second)
        blocked['clinic']['visits'][0].update(startedAt=day)
        with self.denied(400):
            self.save(blocked, second)

        view = self.state(first)
        view['clinic']['entries'].append(dict(
            id=1, patient=1, tooth=11, serviceId=1, service='Consultation', dentist=a,
            price=30000, date=day, material='', lot='', note='Prior treatment', visitId=3))
        view['clinic']['visits'][0].update(stage='finished', endedAt=day.replace('09:', '12:'))
        self.save(view, first)
        other = self.state(second)
        previous = other['clinic']['entries'][0]
        self.assertEqual(previous['note'], 'Prior treatment')
        self.assertIsNone(previous['visitId'])
        forged = deepcopy(other)
        forged['clinic']['entries'].append(dict(previous, id=2, visitId=3))
        with self.denied(403):
            self.save(forged, second)
        other['clinic']['visits'][0].update(startedAt=day, examined=[12])
        other['clinic']['entries'].append(dict(previous, id=2, dentist=b, visitId=4, tooth=12))
        self.save(other, second)
        self.assertEqual([e['visitId'] for e in self.state(first)['clinic']['entries']], [3, None])
        full = self.state()['clinic']
        self.assertEqual([e['visitId'] for e in full['entries']], [3, 4])
        self.assertEqual([v['id'] for v in full['visits']], [1, 2, 3, 4, 5])
        self.assertEqual(full['visits'][2]['stage'], 'finished')
        self.assertEqual(full['visits'][3]['examined'], [12])
        self.assertEqual(self.state(front)['clinic']['entries'], [])

        # A waiting patient may be cancelled before starting treatment.
        view = self.state(front)
        view['clinic']['visits'][-1].update(stage='arrived', checkedInAt=day)
        self.save(view, front)
        view = self.state(first)
        view['clinic']['visits'][-1].update(stage='cancelled')
        self.save(view, first)
        self.assertEqual(self.state(front)['clinic']['visits'][-1]['stage'], 'cancelled')

    def test_decline_revokes_code_and_allows_reinvitation_without_sign_up(self):
        before = self.state()
        code = self.invite()['code']
        revision = self.revision()
        self.respond(code, 'declined')
        after = self.state()
        self.assertGreater(after['revision'], revision)
        self.assertEqual(after['doctorRequests'][0]['status'], 'declined')
        self.assertEqual(after['accounts'], before['accounts'])
        self.assertEqual(after['clinic'], before['clinic'])
        replacement = self.invite()['code']
        self.assertNotEqual(code, replacement)
        with self.denied(404):
            self.respond(code, password=self.password)
        self.assertEqual(self.preview(replacement)['request']['status'], 'pending')

    def test_pending_user_is_reserved_and_cancellation_is_branch_scoped(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        entry = self.invite()
        with self.denied(409):
            self.invite('DENTAL-DEMO')
        with self.denied(409):
            self.request('POST', 'account', self.owner, dict(user='dental-demo',
                         password=self.password, branch=1, role='doctor'))
        action = {'id': entry['request']['id']}
        with self.denied(404):
            self.request('POST', 'doctor-requests/cancel', self.owner, action, 2)
        revision = self.revision()
        self.request('POST', 'doctor-requests/cancel', self.owner, action)
        self.assertGreater(self.revision(), revision)
        self.assertEqual(self.state()['doctorRequests'][0]['status'], 'cancelled')
        with self.denied(404):
            self.respond(entry['code'], password=self.password)
        self.assertEqual(len(self.state()['accounts']), 1)

    def test_expired_and_unknown_codes_cannot_be_redeemed(self):
        entry = self.invite()
        with self.db:
            self.db.execute('UPDATE doctor_requests SET expires=1 WHERE id=?',
                            (entry['request']['id'],))
        self.assertEqual(self.state()['doctorRequests'][0]['status'], 'expired')
        for code, status in (('not-a-valid-code', 404), (entry['code'], 409)):
            with self.denied(status):
                self.preview(code)
            with self.denied(status):
                self.respond(code, password=self.password)
        self.assertEqual(len(self.state()['accounts']), 1)
        self.assertEqual(len(self.state()['clinic']['doctors']), 1)
        self.assertNotEqual(self.invite()['code'], entry['code'])

    def test_doctor_request_permissions_and_invalid_target_accounts(self):
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        doctor = self.user('doctor')
        self.user('doctor', branch=2)
        receptionist = self.user('reception')
        for token in (doctor, receptionist):
            with self.denied(403):
                self.request('POST', 'doctor-requests', token, dict(user='new', name='New'))
        with self.denied(401):
            self.request('POST', 'doctor-requests', body=dict(user='new', name='New'))
        self.request('POST', 'active', self.owner, dict(user='doctor-1', active=False))
        for user in ('manager', 'reception-1', 'doctor-1', 'doctor-2'):
            with self.denied(409):
                self.invite(user)
        for changes in (dict(name='  '), dict(user='x'), dict(email='invalid')):
            with self.denied(400):
                self.invite(**changes)
        self.assertEqual(self.state()['doctorRequests'], [])


if __name__ == '__main__':
    unittest.main()
