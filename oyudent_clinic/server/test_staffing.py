"""Branch staffing checks with independent sessions on a disposable SQLite database."""

from copy import deepcopy

import test_hospital


def plan(**changes):
    row = dict(id=1, dentist='d1', day='2026-12-18', shift=[540, 1080], leave=[780, 840])
    row.update(changes)
    return row


class StaffingAPI(test_hospital.HospitalFixture):
    def test_five_sessions_reject_stale_edits_and_preserve_visits(self):
        sessions = [self.owner] + [
            self.request('POST', 'login', body=dict(user='manager', password=self.password))['token']
            for _ in range(4)
        ]
        snapshots = [self.state(token) for token in sessions]
        visits = deepcopy(snapshots[0]['clinic']['visits'])
        snapshots[0]['clinic']['tables']['staffing'] = [plan()]
        self.save(snapshots[0])
        for token, stale in zip(sessions[1:], snapshots[1:]):
            stale['clinic']['tables']['staffing'] = [plan(shift=[600, 900])]
            with self.denied(409):
                self.save(stale, token)
            current = self.state(token)['clinic']
            self.assertEqual(current['tables']['staffing'], [plan()])
            self.assertEqual(current['visits'], visits)
            self.assertNotIn('attendance', current['tables'])
        state = self.state(sessions[1])
        state['clinic']['tables']['staffing'] = [plan(shift=None, leave=None)]
        self.save(state, sessions[1])
        state = self.state(sessions[3])
        self.assertEqual(state['clinic']['tables']['staffing'], [plan(shift=None, leave=None)])
        state['clinic']['tables']['staffing'] = [plan(leave=[0, 1440])]
        self.save(state, sessions[3])
        self.assertEqual(self.state(sessions[4])['clinic']['tables']['staffing'], [plan(leave=[0, 1440])])

    def test_admins_only_and_no_branch_leak(self):
        other_admin = self.user('admin')
        staff = [self.user(role) for role in ('reception', 'doctor', 'billing', 'lab', 'stock')]
        staff.append(self.user('patient', patient=1))
        current = self.state()
        current['clinic']['tables']['staffing'] = [plan()]
        self.save(current)
        self.request('POST', 'branch', self.owner, dict(name='West'))
        self.assertNotIn('staffing', self.state(branch=2)['clinic']['tables'])
        self.assertEqual(self.state(other_admin)['clinic']['tables']['staffing'], [plan()])
        for token in staff:
            forbidden = self.state(token)
            self.assertNotIn('staffing', forbidden['clinic']['tables'])
            forbidden['clinic']['tables']['staffing'] = [plan()]
            with self.denied(403):
                self.save(forbidden, token)
        view = self.state(staff[0])
        view['clinic']['patients'][0]['name'] = 'Test patient'
        self.save(view, staff[0])
        self.assertEqual(self.state()['clinic']['tables']['staffing'], [plan()])

    def test_validate_identity_day_bounds_and_absence(self):
        tests = [[plan(**fields)] for fields in [
            dict(day='2026-02-29'), dict(day='2026-12-18T09:00:00'), dict(shift=[500, 500]),
            dict(leave=[False, 1440]), dict(leave=[0, 1441]), dict(leave=[12, 1440]),
            dict(shift=[200, 1440]), dict(leave=[220, 10]), dict(dentist='unknown'),
            dict(patient=1), dict(shift=None, leave=None), dict(shift=[480.5, 520]),
        ]]
        tests.append([plan(), plan(id=2)])
        for rows in tests:
            with self.subTest(rows=rows):
                state = self.state()
                state['clinic']['tables']['staffing'] = rows
                with self.denied(400):
                    self.save(state)
        valid = self.state()
        valid['clinic']['tables']['staffing'] = [plan()]
        self.save(valid)
        changed = self.state()
        changed['clinic']['tables']['staffing'] = [plan(day='2026-12-19')]
        with self.denied(403):
            self.save(changed)
