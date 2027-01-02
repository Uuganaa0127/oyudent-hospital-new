"""Fictional source records and privacy boundaries for the integrated desk."""
from datetime import date, timedelta
from test_hospital import DAY, HospitalFixture, seed
import hospital


class DeskTests(HospitalFixture):
    def test_desk_windows_mask_hr_and_do_not_offer_approved_leave(self):
        start=date.today()
        day=lambda n:(start+timedelta(days=n)).isoformat()
        state=self.state()
        t=state['clinic']['tables']
        t['employees']=[dict(id=1,name='Fictional',role='doctor',doctorId='d1',start=day(-2),
                             end=day(3),licenseExpiry=None,payType='monthly',rate=11111,leaveDays=12)]
        t['staffing']=[dict(id=i+1,dentist='d1',day=day(i),shift=[540,960],
                            leave=[710,740] if i==0 else None) for i in range(2)]
        t['leaveRequests']=[dict(id=1,employee=1,start=day(1),end=day(2),status='pending',actor='manager')]
        self.save(state)
        state=self.state()
        state['clinic']['tables']['leaveRequests'][0]['status']='approved'
        self.save(state)
        desk=self.state(self.user('reception'))
        self.assertFalse(set(desk['clinic']['tables']) & {'employees','staffing','leaveRequests'})
        grid={r['day']:r for r in desk['deskAvailability']}
        self.assertEqual(grid[day(0)],dict(dentist='d1',day=day(0),shift=[540,960],leave=[710,740]))
        for i in [1,2,4]:
            self.assertEqual(grid[day(i)],dict(dentist='d1',day=day(i),shift=None,leave=None))
        self.assertNotIn(day(3),grid)
        self.assertNotIn(day(31),grid)
        self.assertEqual(self.state(self.user('lab'))['deskAvailability'],[])

    def prepare(self):
        self.token, self.dentist=self.joined_doctor()
        s=self.state()
        s['clinic']['visits'].append(dict(seed()['visits'][0],id=3,dentist=self.dentist,start=DAY.replace('09:', '12:')))
        self.save(s)
        s=self.state()
        s['clinic']['visits'][-1].update(stage='arrived',checkedInAt=DAY)
        self.save(s)
        self.draft=dict(id=17,visit=3,patient=1,actor='forged',at=DAY,kind='general',
                        icd='K02.1',dmf=['decayed'],actions=['caries'],initial=True,rehabilitated=None)

    def submit(self,token=None,revision=None,**changes):
        return self.request('POST','dental-source',token or self.token,dict(
            revision=revision or self.state()['revision'],record=dict(self.draft,**changes)))

    def finish(self):
        s=self.state(self.token)
        s['clinic']['visits'][0]['stage']='finished'
        self.save(s,self.token)

    def test_source_to_admin_correction_and_lock(self):
        self.prepare()
        with self.denied(400):
            self.submit()
        self.finish()
        rev=self.state()['revision']
        self.submit(revision=rev)
        with self.denied(409):
            self.submit(revision=rev)
        self.submit(icd='K02.0')
        admin=self.state()
        row,=admin['dentalSources']
        self.assertEqual((row['id'],row['actor'],row['icd']),(2,'joined-doctor','K02.0'))
        self.assertNotIn('tailan',admin['clinic']['tables'])
        self.assertEqual(admin['dentalSources'],self.state(self.token)['dentalSources'])
        admin['clinic']['tables']['tailan']=[dict(row,id=1)]
        self.save(admin)
        self.assertEqual(self.state()['dentalSources'],[])
        doctor=self.state(self.token)
        self.assertEqual(doctor['reviewedDentalVisits'],[3])
        self.assertNotIn('tailan',doctor['clinic']['tables'])
        with self.denied(409):
            self.submit()
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM dental_sources').fetchone()[0],2)

    def test_own_completed_visits_only(self):
        self.prepare()
        self.finish()
        for change in (dict(icd='invalid'),dict(actions=['implant']),dict(note='extra')):
            with self.denied(400):
                self.submit(**change)
        for change in (dict(patient=2),dict(visit=1)):
            with self.denied(403):
                self.submit(**change)
        self.submit()
        other,_=self.joined_doctor('someone-else')
        self.assertEqual(self.state(other)['dentalSources'],[])
        with self.denied(403):
            self.submit(other)
        for role in ['reception','billing','lab','stock','patient']:
            token=self.user(role,patient=1 if role=='patient' else None)
            self.assertNotIn('dentalSources',self.state(token))
            with self.denied(403):
                self.submit(token)
        self.request('POST','branch',self.owner,dict(name='Other'))
        self.assertEqual(self.state(branch=2)['dentalSources'],[])
