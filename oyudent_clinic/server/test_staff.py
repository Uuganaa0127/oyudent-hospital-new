"""Staff API integration tests on a fresh temporary SQLite database."""

from copy import deepcopy
from unittest.mock import patch

import hospital
import test_hospital


def shift(ident=1, start='2024-01-03T08:00:00.000', end=None, dentist='d1'):
    event = dict(actor='submitted actor', at='2024-01-05T10:15:00.000Z',
                 reason='Missed punch', inAt=start, outAt=end)
    return dict(id=ident, dentist=dentist, inAt=start, outAt=end, history=[event])


def adjust(row, **changes):
    row.update(changes)
    row['history'].append(dict(actor='other', at='2024-01-05T11:00:00.000Z',
                               reason='Corrected punch', inAt=row['inAt'], outAt=row['outAt']))


class StaffAPI(test_hospital.HospitalFixture):
    def test_revision_is_authenticated_lightweight_and_rejects_stale_updates(self):
        with self.denied(401):
            self.request('GET', 'revision')
        before = self.state()
        with patch.object(hospital, 'snapshot', side_effect=AssertionError('Must skip clinic JSON')):
            self.assertEqual(self.request('GET', 'revision', self.owner), {'revision': before['revision']})
        self.request('POST', 'branch', self.owner, dict(name='West'))
        with self.denied(409):
            self.save(before)
        doctor = self.user('doctor')
        with self.denied(403):
            self.request('GET', 'revision', doctor, branch=2)
        self.assertEqual(self.request('GET', 'revision', doctor)['revision'], before['revision'] + 2)
        self.request('POST', 'active', self.owner, dict(user='doctor-1', active=False))
        with self.denied(401):
            self.request('GET', 'revision', doctor)
        self.assertEqual(self.request('GET', 'revision', self.owner)['revision'], before['revision'] + 3)

    def test_account_is_not_an_approved_directory_entry(self):
        self.user('doctor')
        state = self.state()
        self.assertEqual([d['id'] for d in state['clinic']['doctors']], ['d1'])
        state['clinic']['doctors'].append(dict(id='member-fake', name='Unapproved doctor'))
        with self.denied(403):
            self.save(state)
        self.assertEqual(len(self.state()['clinic']['doctors']), 1)

    def test_hr_visibility_and_changes_are_branch_and_role_scoped(self):
        self.request('POST', 'branch', self.owner, dict(name='West'))
        doctor = self.user('doctor')
        reception = self.user('reception')
        patient = self.user('patient', patient=1)
        state = self.state()
        state['clinic']['tables']['attendance'] = [shift()]
        self.save(state)
        self.assertNotIn('attendance', self.state(branch=2)['clinic']['tables'])
        for token in (doctor, reception, patient):
            view = self.state(token)
            self.assertNotIn('attendance', view['clinic']['tables'])
            self.assertEqual(view['doctorRequests'], [])
            view['clinic']['tables']['attendance'] = [shift()]
            with self.denied(403):
                self.save(view, token)
        for token in (reception, patient):
            with self.denied(403):
                self.request('GET', 'doctor-requests', token)
        # A different role can save unrelated work without dropping HR rows.
        view = self.state(reception)
        view['clinic']['patients'][0]['name'] = 'Updated test name'
        self.save(view, reception)
        self.assertEqual(len(self.state()['clinic']['tables']['attendance']), 1)

    def test_clock_in_out_correction_audit_and_overnight_shifts(self):
        state = self.state()
        state['clinic']['tables']['attendance'] = [shift()]
        self.save(state)
        state = self.state()
        row = state['clinic']['tables']['attendance'][0]
        self.assertEqual(row['history'][0]['actor'], 'manager')
        adjust(row, outAt='2024-01-03T17:00:00.000')
        self.save(state)
        state = self.state()
        rows = state['clinic']['tables']['attendance']
        adjust(rows[0], inAt='2024-01-03T08:30:00.000', outAt='2024-01-03T16:00:00.000')
        rows.append(shift(2, '2024-01-03T16:00:00.000', '2024-01-04T01:00:00.000'))
        self.save(state)
        rows = self.state()['clinic']['tables']['attendance']
        self.assertEqual([ev['actor'] for ev in rows[0]['history']], ['manager'] * 3)
        self.assertIsNone(rows[0]['history'][0]['outAt'])
        self.assertEqual(rows[0]['history'][1]['outAt'], '2024-01-03T17:00:00.000')
        self.assertEqual(rows[0]['outAt'], '2024-01-03T16:00:00.000')
        self.assertEqual(rows[1]['outAt'], '2024-01-04T01:00:00.000')

    def test_approved_doctors_have_independent_attendance(self):
        invitation = self.request('POST', 'doctor-requests', self.owner,
                                  dict(user='new-doctor', name='Test doctor'))
        result = self.request('POST', 'doctor-invitation/respond', body=dict(
            code=invitation['code'], decision='approved', password=self.password))
        joined = result['doctorId']
        view = self.state()
        view['clinic']['tables']['attendance'] = [shift(), shift(2, dentist=joined)]
        self.save(view)
        rows = self.state()['clinic']['tables']['attendance']
        self.assertEqual([row['dentist'] for row in rows], ['d1', joined])
        self.request('POST', 'branch', self.owner, dict(name='West'))
        other = self.state(branch=2)['clinic']
        self.assertNotIn('attendance', other['tables'])
        self.assertNotIn(joined, [d['id'] for d in other['doctors']])

    def test_attendance_rejects_malformed_future_and_overlapping_shifts(self):
        closed = shift(end='2024-01-03T17:00:00.000')
        cases = [
            [shift(dentist='missing')], [shift(0)], [shift(1), shift(1)],
            [shift(start='2024-01-03')], [shift(start='2024-01-03T08:00:00.000Z')],
            [shift(start='2024-01-03T08:00:30.000')], [shift(start='2099-01-03T08:00:00.000')],
            [shift(end='2024-01-03T07:00:00.000')], [shift(end='2024-01-03T08:00:00.000')],
            [shift(), shift(2, '2024-01-04T08:00:00.000')],
            [closed, shift(2, '2024-01-03T16:59:00.000')],
            [shift(2, '2024-01-03T16:59:00.000', '2024-01-03T18:00:00.000'), closed],
            [dict(shift(), patient=1)], [dict(shift(), history=[])],
        ]
        for change in (dict(reason='  '), dict(reason='a' * 241),
                       dict(at='bad timestamp'), dict(at='2099-01-03T08:00:00.000Z'),
                       dict(inAt='2024-01-03T08:15:00.000')):
            row = shift()
            row['history'][0].update(change)
            cases.append([row])
        before = self.state()
        for i, rows in enumerate(cases):
            with self.subTest(case=i):
                state = deepcopy(before)
                state['clinic']['tables']['attendance'] = rows
                with self.denied(400):
                    self.save(state)
        self.assertEqual(before['revision'], self.state()['revision'])
        self.assertNotIn('attendance', self.state()['clinic']['tables'])

    def test_rejects_deletion_reassignment_and_rewritten_shift_history(self):
        state = self.state()
        state['clinic']['tables']['attendance'] = [shift(end='2024-01-03T17:00:00.000')]
        self.save(state)
        before = self.state()
        for action, status in [('remove',400), ('reassign',403), ('rewrite',403),
                               ('reopen',400), ('unchanged',400), ('no audit',400)]:
            with self.subTest(action=action):
                state = deepcopy(before)
                rows = state['clinic']['tables']['attendance']
                if action == 'remove':
                    rows.clear()
                elif action == 'rewrite':
                    rows[0]['history'][0]['reason'] = 'Changed past reason'
                elif action == 'reassign':
                    adjust(rows[0], dentist='another')
                elif action == 'reopen':
                    adjust(rows[0], outAt=None)
                elif action == 'unchanged':
                    adjust(rows[0])
                elif action == 'no audit':
                    rows[0]['outAt'] = '2024-01-03T16:00:00.000'
                with self.denied(status):
                    self.save(state)
        self.assertEqual(self.state()['clinic']['tables'], before['clinic']['tables'])
