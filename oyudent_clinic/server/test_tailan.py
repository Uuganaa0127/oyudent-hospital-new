"""End-to-end tests of the clinic-level reporting ledger using synthetic data."""
from test_hospital import DAY, HospitalFixture


class TailanTests(HospitalFixture):
    def setUp(self):
        super().setUp()
        state = self.state()
        state['clinic']['visits'][0].update(stage='arrived', checkedInAt=DAY)
        self.save(state)
        state = self.state()
        state['clinic']['visits'][0].update(stage='finished')
        self.save(state)
        self.row = dict(id=1, patient=1, visit=1, kind='general', actor='not-me',
                        at='2020-01-01T00:00:00.000Z', initial=True, rehabilitated=None,
                        icd='K02.1', dmf=['decayed'], actions=['caries'])

    def append(self, **changes):
        state = self.state()
        state['clinic']['tables'].setdefault('tailan', []).append(dict(self.row, **changes))
        self.save(state)

    def test_ledger(self):
        self.append()
        state = self.state()
        previous = state['clinic']['tables']['tailan'][0]
        self.assertEqual(previous['actor'], 'manager')
        previous['icd'] = 'K02.0'
        with self.denied(403):
            self.save(state)
        self.append(id=2, icd='K02.0')
        self.assertEqual([r['icd'] for r in self.state()['clinic']['tables']['tailan']],
                         ['K02.1', 'K02.0'])

    def test_validation(self):
        for change in [dict(patient=2), dict(patient=2, visit=2), dict(id=7),
                       dict(actions=['implant']), dict(dmf=['missing','missing']),
                       dict(initial=1), dict(icd='=CALC()'), dict(extra='text')]:
            with self.subTest(change=change), self.denied(400):
                self.append(**change)

    def test_isolation(self):
        self.append()
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        self.assertNotIn('tailan', self.state(branch=2)['clinic']['tables'])
        doctor, _ = self.joined_doctor()
        for token in [self.user('reception'), self.user('patient', patient=1), doctor]:
            state = self.state(token)
            self.assertNotIn('tailan', state['clinic']['tables'])
            state['clinic']['tables']['tailan'] = [dict(self.row, id=2)]
            with self.denied(403):
                self.save(state, token)

    def test_annual_census(self):
        state = self.state()
        row = dict(id=1, year=2026, at='2020-01-01T00:00:00.000Z',
                   dentists=2, nurses=1, assistants=0, otherStaff=None,
                   chairs=-1, xray=1, sterilizers=1, staffChecked=False,
                   buildingChecked=True, equipmentChecked=True, infrastructureChecked=False)
        state['clinic']['tables']['annualResources'] = [row]
        with self.denied(400):
            self.save(state)
        row['chairs'] = 3
        self.save(state)
        census = self.state()['clinic']['tables']['annualResources'][0]
        self.assertEqual(census['actor'], 'manager')
        self.assertIsNone(census['otherStaff'])
        self.assertNotIn('annualResources', self.state(self.user('reception'))['clinic']['tables'])
        self.request('POST', 'branch', self.owner, {'name': 'West'})
        self.assertNotIn('annualResources', self.state(branch=2)['clinic']['tables'])
