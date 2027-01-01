"""Attendance corrections against a temporary clinic and fictional patients."""
from datetime import datetime, timedelta, timezone
import unittest

import test_hospital as base


class NoShows(base.HospitalFixture):
    def book(self, *, ident=10, dentist='d1', start='2019-01-10T10:00:00+08:00'):
        state = self.state()
        state['clinic']['visits'].append(dict(base.seed()['visits'][0],
                                              id=ident, dentist=dentist, start=start))
        self.save(state)

    def change(self, token, *, restore=False, **edits):
        state = self.state(token)
        row = next(v for v in state['clinic']['visits'] if v['id']==10)
        if restore:
            row.pop('missed')
            row['stage']='booked'
        else:
            row.update(stage='cancelled', missed=True)
        row.update(edits)
        self.save(state, token)

    def test_reception_admin_can_mark_and_undo_with_legacy_round_trip(self):
        self.book()
        front = self.user('reception')
        original = self.state()['clinic']['visits']
        for who, other in [(front, self.owner), (self.owner, front)]:
            self.change(who)
            current = self.state(other)
            row = current['clinic']['visits'][-1]
            self.assertEqual(row, dict(original[-1], stage='cancelled', missed=True))
            row.pop('missed')
            current['clinic']['patients'][0]['name']='Updated profile'
            self.save(current, other)
            self.assertIs(self.state()['clinic']['visits'][-1]['missed'], True)
            with self.denied(403):
                self.change(other, restore=True, patient=2)
            self.change(other, restore=True)
            self.assertEqual(self.state()['clinic']['visits'], original)

    def test_missed_requires_booking_to_have_ended(self):
        now = datetime.now(timezone.utc)
        for delta in [timedelta(minutes=-10), timedelta(days=1)]:
            with self.subTest(delta=delta):
                # A 30-minute booking is still open ten minutes after its start.
                ident = 10 if delta.days < 0 else 11
                self.book(ident=ident, start=(now+delta).isoformat())
                state = self.state()
                state['clinic']['visits'][-1].update(stage='cancelled', missed=True)
                with self.denied(409):
                    self.save(state)

    def test_no_reclassification_or_clinical_tampering(self):
        front = self.user('reception')
        state = self.state()
        state['clinic']['visits'].append(dict(base.seed()['visits'][0],
                                              id=10, stage='cancelled', missed=True))
        with self.denied(403):
            self.save(state)
        self.book()
        for edits in [dict(missed=1), dict(missed=False), dict(stage='booked'),
                      dict(examined=[11]), dict(checkedInAt=base.DAY),
                      dict(minutes=15), dict(patient=2), dict(start=base.DAY)]:
            with self.subTest(edits=edits), self.denied(403):
                self.change(front, **edits)
        state = self.state(front)
        state['clinic']['visits'][-1].update(stage='arrived', checkedInAt=base.DAY)
        self.save(state, front)
        with self.denied(403):
            self.change(self.owner)
        state = self.state()
        state['clinic']['visits'][-1]['stage']='cancelled'
        self.save(state)
        with self.denied(403):
            self.change(front)

    def test_no_restore_if_released_slot_rebooked(self):
        self.book()
        self.change(self.owner)
        self.book(ident=11)
        with self.denied(409):
            self.change(self.owner, restore=True)
        self.assertIs(self.state()['clinic']['visits'][-2]['missed'], True)

    def test_limited_visibility_and_authority(self):
        doctor, dentist = self.joined_doctor()
        self.book(dentist=dentist)
        with self.denied(403):
            self.change(doctor)
        self.change(self.owner)
        self.assertIs(self.state(doctor)['clinic']['visits'][0]['missed'], True)
        with self.denied(403):
            self.change(doctor, restore=True)
        for who in [self.user('billing'), self.user('patient', patient=1)]:
            rows = self.state(who)['clinic']['visits']
            self.assertEqual(rows[-1]['stage'], 'cancelled')
            self.assertNotIn('missed', rows[-1])
            with self.denied(403):
                self.change(who)


if __name__=='__main__':
    unittest.main()
