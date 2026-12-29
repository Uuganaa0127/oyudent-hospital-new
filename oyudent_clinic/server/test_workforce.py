"""End-to-end validation with synthetic branch records only."""
import test_hospital


def person(**fields):
    row = dict(id=1, name='Demo name', role='doctor', doctorId='d1',
               start='2026-01-01', end=None, licenseExpiry='2027-05-01',
               payType='hourly', rate=15000, leaveDays=3)
    return dict(row, **fields)


def request(**fields):
    row = dict(id=1, employee=1, start='2026-05-16', end='2026-05-18',
               status='pending', actor='forged')
    return dict(row, **fields)


class WorkforceAPI(test_hospital.HospitalFixture):
    def submit(self, people, requests):
        view = self.state()
        view['clinic']['tables'].update(employees=people, leaveRequests=requests)
        self.save(view)

    def test_branch_and_account_isolation_and_revisions(self):
        second = self.user('admin')
        restricted = [self.user(role) for role in ('doctor', 'billing', 'reception', 'lab', 'stock')]
        restricted.append(self.user('patient', patient=1))
        stale = self.state(second)
        self.submit([person()], [request()])
        stale['clinic']['tables']['employees'] = [person(rate=0)]
        with self.denied(409):
            self.save(stale, second)
        current = self.state(second)
        tables = current['clinic']['tables']
        self.assertEqual(tables['employees'], [person()])
        self.assertEqual(tables['leaveRequests'], [request(actor='manager')])
        tables['leaveRequests'][0].update(status='approved', actor='forged')
        self.save(current, second)
        self.assertEqual(self.state()['clinic']['tables']['leaveRequests'],
                         [request(status='approved', actor='admin-1')])
        self.request('POST', 'branch', self.owner, dict(name='West'))
        for key, row in [('employees', person()), ('leaveRequests', request())]:
            self.assertNotIn(key, self.state(branch=2)['clinic']['tables'])
            for token in restricted:
                view = self.state(token)
                self.assertNotIn(key, view['clinic']['tables'])
                view['clinic']['tables'][key] = [row]
                with self.denied(403):
                    self.save(view, token)

    def test_profiles_are_valid_and_doctor_link_unique(self):
        for fields in [dict(rate=-1), dict(leaveDays=True), dict(name='  '),
                       dict(doctorId='missing'), dict(payType='daily'),
                       dict(licenseExpiry='2026-02-29'), dict(end='2025-12-01'),
                       dict(role='patient'), dict(patient=1), dict(rate=1.5)]:
            with self.subTest(fields=fields), self.denied(400):
                self.submit([person(**fields)], [])
        with self.denied(400):
            self.submit([person(), person(id=2)], [])
        self.submit([person(), person(id=2, role='nurse', doctorId=None)], [])

    def test_approval_is_final_and_balances_reset_each_year(self):
        for fields in [dict(employee=999), dict(start='2025-01-01', end='2025-01-02'),
                       dict(end='2027-01-03'), dict(end='2026-04-01')]:
            with self.subTest(fields=fields), self.denied(400):
                self.submit([person()], [request(**fields)])
        with self.denied(403):
            self.submit([person()], [request(status='approved')])
        self.submit([person()], [request()])
        with self.denied(403):
            self.submit([person()], [request(start='2026-05-17', status='approved')])
        with self.denied(400):
            self.submit([person()], [request(), request(id=2, start='2026-05-18')])
        approved = request(status='approved', actor='manager')
        second = request(id=2, start='2026-06-01', end='2026-06-01')
        self.submit([person()], [approved, second])
        with self.denied(403):
            self.submit([person()], [request(status='rejected'), second])
        with self.denied(400):
            self.submit([person()], [approved, dict(second, status='approved')])
        with self.denied(400):
            self.submit([person(leaveDays=2)], [approved, second])
        with self.denied(400):
            self.submit([person(end='2026-05-31')], [approved, second])
        rejected = dict(second, status='rejected', actor='manager')
        third = request(id=3, start='2027-01-01', end='2027-01-03')
        self.submit([person()], [approved, rejected, third])
        self.submit([person()], [approved, rejected, dict(third, status='approved'), dict(second, id=4)])
