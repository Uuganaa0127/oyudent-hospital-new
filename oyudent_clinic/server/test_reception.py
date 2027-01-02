"""Reception-to-dentist alerts use only synthetic visits."""
from test_hospital import HospitalFixture, DAY


class WaitingRoom(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.desk = self.user('reception')
        view = self.state(self.desk)
        view['clinic']['visits'][0].update(stage='arrived', checkedInAt=DAY)
        self.save(view, self.desk)

    def link(self):
        invite = self.request('POST', 'doctor-requests', self.owner, dict(
            user='testdent', name='Demo dentist', doctorId='d1', room='One'))
        self.request('POST', 'doctor-invitation/respond', body=dict(
            code=invite['code'], decision='approved', password=self.password))
        return self.request('POST', 'login', body=dict(user='testdent', password=self.password))['token']

    def page(self, actor, action='send', visit=1, revision=None):
        if revision is None:
            revision = self.state(actor)['revision']
        return self.request('POST', 'desk-page', actor, dict(action=action, visit=visit, revision=revision))

    def test_send_deduplicate_acknowledge_and_remove_in_treatment(self):
        doctor = self.link()
        self.assertEqual(self.state(doctor)['doctorId'], 'd1')
        old = self.state(self.desk)['revision']
        sent = self.page(self.desk)
        self.assertEqual(sent['revision'], old + 1)
        self.assertEqual(self.state(doctor)['waitingCalls'], {'1': 'sent'})
        self.assertEqual(self.page(self.desk), sent)
        with self.denied(409):
            self.page(doctor, 'seen', revision=old)
        seen = self.page(doctor, 'seen')
        self.assertEqual(self.page(doctor, 'seen'), seen)
        self.assertEqual(self.state(self.desk)['waitingCalls'], {'1': 'seen'})
        full = self.state()
        full['clinic']['visits'][0].update(startedAt=DAY+'124Z')
        self.save(full)
        self.assertEqual(self.state(self.desk)['waitingCalls'], {})
        with self.denied(409):
            self.page(self.desk)

    def test_missing_doctor_and_wrong_recipients(self):
        with self.denied(409):
            self.page(self.desk)
        doctor = self.link()
        other, _ = self.joined_doctor()
        with self.denied(409):
            self.page(self.desk, visit=2)
        self.page(self.desk)
        self.assertEqual(self.state(other)['waitingCalls'], {})
        with self.denied(409):
            self.page(other, 'seen')
        with self.denied(403):
            self.page(self.desk, 'seen')
        with self.denied(403):
            self.page(doctor)
        self.assertEqual(self.state(doctor)['waitingCalls'], {'1': 'sent'})
        self.assertEqual(self.state(self.user('lab'))['waitingCalls'], {})
