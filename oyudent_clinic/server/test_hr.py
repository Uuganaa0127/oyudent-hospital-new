"""HR integration tests using temporary stores and fictional personnel only."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_hospital import HospitalFixture
from test_workforce import person, request


class HR(HospitalFixture):
    def setUp(self):
        super().setUp()
        view = self.state()
        view['clinic']['tables']['employees'] = [
            person(doctorId=None, role='nurse'),
            person(id=2, payType='monthly', rate=3200000)]
        self.save(view)

    def get(self, branch=None):
        return self.request('GET', 'hr', self.owner, branch=branch)

    def act(self, action, **fields):
        data = self.get()
        payload = dict(action=action, revision=data['revision'], version=data['version'])
        return self.request('POST', 'hr', self.owner, dict(payload, **fields))

    def test_private_profiles_and_revision_guards(self):
        base = self.get()
        profile = dict(employee=1, phone='11112', email='demo@example.invalid',
                       department='Clinical', title='Assistant', stage='active', contract='Full-time')
        row = self.act('profile', **profile)['profiles'][0]
        self.assertEqual(row['actor'], 'manager')
        self.assertEqual(row['department'], 'Clinical')
        with self.denied(409):
            self.act('profile', version=base['version'], **profile)
        with self.denied(409):
            self.act('profile', revision=base['revision'] + 1, **profile)
        with self.denied(400):
            self.act('profile', **dict(profile, email='invalid'))
        with self.denied(400):
            self.act('profile', actor='other', **profile)
        with self.denied(404):
            self.act('profile', **dict(profile, employee=999))
        self.assertEqual(self.get()['version'], 1)
        self.request('POST', 'branch', self.owner, dict(name='West'))
        self.assertEqual(self.get(2)['profiles'], [])
        self.assertEqual(self.get(2)['version'], 0)
        self.assertNotIn(profile['email'], str(self.state()['events']))
        for role in ('doctor', 'billing', 'lab', 'stock', 'reception', 'patient'):
            token = self.user(role, patient=1 if role == 'patient' else None)
            with self.denied(403):
                self.request('GET', 'hr', token)
            with self.denied(403):
                self.request('POST', 'hr', token, dict(profile, action='profile'))
            self.assertNotIn(profile['email'], str(self.state(token)))

    def test_staff_shift_integrity_and_history(self):
        start = '2026-05-01T08:00'
        shift = self.act('clock', employee=1, inAt=start)['timesheets'][0]
        with self.denied(409):
            self.act('clock', employee=1, inAt='2026-05-01T09:00')
        with self.denied(409):
            self.act('clock', employee=2, inAt=start)
        update = dict(employee=1, id=shift['id'], inAt=start, outAt='2026-05-01T16:00', overtime=60)
        with self.denied(400):
            self.act('clock', **dict(update, overtime=481))
        self.act('clock', **update)
        with self.denied(400):
            self.act('clock', **dict(update, overtime=0))
        row = self.act('clock', **dict(update, overtime=30, reason='Review'))['timesheets'][0]
        self.assertEqual(row['overtime'], 30)
        self.assertEqual([r['overtime'] for r in row['history']], [0, 60, 30])
        for date in ('2026-05-02T08:01', '2026-05-01T07:59', '2026-05-01T08:00'):
            with self.denied(400):
                self.act('clock', employee=1, inAt=start, outAt=date)
        with self.denied(400):
            self.act('clock', employee=1, inAt='2025-12-31T23:59')

    def test_linking_a_doctor_preserves_existing_clock(self):
        clock = dict(employee=1, inAt='2026-05-01T08:00')
        shift = self.act('clock', **clock)['timesheets'][0]
        state = self.state()
        tables = state['clinic']['tables']
        tables['employees'][1]['doctorId'] = None
        tables['employees'][0].update(doctorId='d1', role='doctor')
        hours = dict(inAt='2026-05-01T12:00:00', outAt='2026-05-01T16:00:00')
        event = dict(**hours, actor='manager', reason='Shift', at='2026-05-01T11:00:00Z')
        tables['attendance'] = [dict(**hours, id=1, dentist='d1', history=[event])]
        self.save(state)
        self.act('clock', **clock, id=shift['id'], outAt='2026-05-01T13:00')
        draft = dict(employee=1, month='2026-05', minutes=480)
        run = self.act('draft', **draft)['runs'][0]
        self.assertEqual([s['source'] for s in run['basis']['intervals']], ['staff', 'doctor'])
        with self.denied(409):
            self.act('approve', id=run['id'])
        self.act('cancel', id=run['id'])
        self.act('clock', **clock, id=shift['id'], outAt='2026-05-01T12:00', reason='Overlap')
        run = self.act('draft', **draft)['runs'][0]
        self.assertEqual(self.act('approve', id=run['id'])['runs'][0]['status'], 'approved')

    def test_hourly_review_payment_and_fixed_snapshot(self):
        draft = dict(employee=1, month='2026-05', minutes=480, overtime=60, premium=150,
                     bonus=5000, advance=25000, deductions=12500)
        with self.denied(400):
            self.act('draft', **dict(draft, advance=150000))
        with self.denied(400):
            self.act('draft', **dict(draft, net=999))
        run = self.act('draft', **draft)['runs'][0]
        self.assertEqual((run['base'], run['overtimePay'], run['gross'], run['net']),
                         (120000, 22500, 147500, 110000))
        key = run['id']
        with self.denied(409):
            self.act('paid', id=key, reference='premature')
        with self.denied(409):
            self.act('draft', **draft)
        self.act('approve', id=key)
        with self.denied(400):
            self.act('paid', id=key, reference='  ')
        paid = self.act('paid', id=key, reference='DEMO-RECEIPT')['runs'][0]
        self.assertEqual([x['status'] for x in paid['history']], ['draft','approved','paid'])
        self.assertEqual(paid['history'][-1]['reference'], 'DEMO-RECEIPT')
        with self.denied(409):
            self.act('cancel', id=key)
        view = self.state()
        view['clinic']['tables']['employees'][0]['rate'] += 500
        self.save(view)
        self.assertEqual(self.get()['runs'][0], paid)

    def test_payroll_checks_for_changes_and_open_shifts(self):
        draft = dict(employee=1, month='2026-05', minutes=480)
        key = self.act('draft', **draft)['runs'][0]['id']
        clock = dict(employee=1, inAt='2026-05-10T08:00')
        shift = self.act('clock', **clock)['timesheets'][0]
        with self.denied(409):
            self.act('approve', id=key)
        self.act('clock', **clock, id=shift['id'], outAt='2026-05-10T16:00')
        with self.denied(409):
            self.act('approve', id=key)
        self.act('cancel', id=key)
        key = self.act('draft', **draft)['runs'][0]['id']
        self.assertEqual(self.act('approve', id=key)['runs'][0]['status'], 'approved')

    def test_monthly_approved_leave_changes_require_new_review(self):
        draft = dict(employee=2, month='2026-05', minutes=9600, standard=160, overtime=30, premium=150)
        row = self.act('draft', **draft)['runs'][0]
        self.assertEqual(row['gross'], 3215000)
        view = self.state()
        view['clinic']['tables']['leaveRequests'] = [request(employee=2)]
        self.save(view)
        view = self.state()
        view['clinic']['tables']['leaveRequests'][0]['status'] = 'approved'
        self.save(view)
        with self.denied(409):
            self.act('approve', id=row['id'])
        self.act('cancel', id=row['id'])
        new = self.act('draft', **draft)['runs'][0]
        self.assertEqual(new['basis']['approvedLeave'], [1])

    def test_doctor_invite_through_leave_and_payroll(self):
        invite = self.request('POST', 'doctor-requests', self.owner, dict(
            user='hr-doctor', doctorId='d1', name='Demo dentist', room='One'))
        self.request('POST', 'doctor-invitation/respond', body=dict(
            code=invite['code'], decision='approved', password=self.password))
        token = self.request('POST', 'login', body=dict(
            user='hr-doctor', password=self.password))['token']
        self.assertEqual(self.state(token)['doctorId'], 'd1')
        with self.denied(403):
            self.request('GET', 'hr', token)
        self.act('profile', employee=2, stage='active', department='Dentistry')
        view = self.state()
        tables = view['clinic']['tables']
        tables['staffing'] = [dict(id=1, dentist='d1', day='2026-12-18',
                                   shift=[480, 1080], leave=None)]
        tables['leaveRequests'] = [request(employee=2, start='2026-12-18', end='2026-12-18')]
        shift = dict(inAt='2026-05-01T08:00:00', outAt='2026-05-01T16:00:00')
        history = dict(**shift, actor='manager', reason='Shift', at='2026-05-01T11:00:00Z')
        tables['attendance'] = [dict(**shift, id=1, dentist='d1', history=[history])]
        self.save(view)
        conflicts = self.get()['bookingConflicts']
        self.assertEqual(conflicts[1], ['2026-12-18T09:00','2026-12-18T10:00'])
        view = self.state()
        view['clinic']['tables']['leaveRequests'][0]['status'] = 'approved'
        self.save(view)
        self.assertEqual(self.get()['bookingConflicts'], conflicts)
        self.assertEqual(len(self.state(token)['clinic']['visits']), 2)
        run = self.act('draft', employee=2, month='2026-05', minutes=480,
                       bonus=25000, advance=40000, deductions=10000)['runs'][0]
        self.assertEqual(run['basis']['intervals'][0]['source'], 'doctor')
        self.assertEqual((run['gross'], run['net']), (185000, 135000))
        self.act('approve', id=run['id'])
        paid = self.act('paid', id=run['id'], reference='FICTIONAL-PAYMENT')
        self.assertEqual(paid['runs'][0]['status'], 'paid')
        self.assertEqual(paid['payrollBlocks'], {})
        with self.denied(409):
            self.act('paid', id=run['id'], reference='FICTIONAL-PAYMENT')
        self.assertNotIn('FICTIONAL-PAYMENT', str(self.state()['events']))

    def test_payment_rechecks_attendance_and_rate_after_approval(self):
        args = dict(employee=1, month='2026-05', minutes=480)
        key = self.act('draft', **args)['runs'][0]['id']
        self.act('approve', id=key)
        shift = dict(employee=1, inAt='2026-05-01T08:00')
        clock = self.act('clock', **shift)
        self.assertEqual(clock['payrollBlocks'], {key:'open'})
        with self.denied(409):
            self.act('paid', id=key, reference='demo')
        closed = self.act('clock', **shift, id=clock['timesheets'][0]['id'],
                          outAt='2026-05-01T16:00')
        self.assertEqual(closed['payrollBlocks'], {key:'changed'})
        with self.denied(409):
            self.act('paid', id=key, reference='demo')
        self.act('cancel', id=key)
        key = self.act('draft', **args)['runs'][0]['id']
        self.act('approve', id=key)
        view = self.state()
        view['clinic']['tables']['employees'][0]['rate'] += 500
        self.save(view)
        self.assertEqual(self.get()['payrollBlocks'], {key:'contract'})
        with self.denied(409):
            self.act('paid', id=key, reference='demo')
        self.assertEqual(self.get()['runs'][0]['status'], 'approved')
        self.assertEqual(self.act('cancel', id=key)['payrollBlocks'], {})

    def test_leave_decision_rechecks_payroll_and_releases_conflicts(self):
        view = self.state()
        view['clinic']['tables']['leaveRequests'] = [
            request(employee=2), request(id=2, employee=2, start='2026-12-18', end='2026-12-18')]
        self.save(view)
        key = self.act('draft', employee=2, month='2026-05', minutes=480)['runs'][0]['id']
        self.act('approve', id=key)
        view = self.state()
        leave = view['clinic']['tables']['leaveRequests']
        leave[0]['status'] = 'approved'
        leave[1]['status'] = 'rejected'
        self.save(view)
        latest = self.get()
        self.assertFalse(latest['bookingConflicts'])
        self.assertEqual(latest['payrollBlocks'], {key:'changed'})
        with self.denied(409):
            self.act('paid', id=key, reference='demo')


if __name__ == '__main__':
    unittest.main()
