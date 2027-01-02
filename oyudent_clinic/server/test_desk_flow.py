"""In-process tests with two disposable clinics and artificial records."""
from datetime import datetime, timedelta
import json
from unittest.mock import patch

import desk_flow
from test_hospital import HospitalFixture


class DeskFlow(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.token = self.user('reception')
        self.now = datetime(2026,12,18,8,0)
        clock = patch.object(desk_flow,'_now',side_effect=lambda:self.now)
        clock.start()
        self.addCleanup(clock.stop)

    def desk(self, token=None, branch=None):
        return self.request('GET','desk-flow',token or self.token,branch=branch)

    def post(self, action, view=None, token=None, **fields):
        view = view or self.desk()
        return self.request('POST','desk-flow',token or self.token,
                            dict(action=action,version=view['version'],revision=view['revision'],
                                 dayKey=view['day'],**fields))

    def test_permissions_summary_confirmation_callback_and_delay(self):
        for role in ['doctor','billing','lab','stock']:
            with self.denied(403):
                self.desk(self.user(role))
        previous = self.desk()
        self.assertNotIn('Emergency contact',json.dumps(previous))
        self.assertNotIn('Demo patient',json.dumps(previous))
        self.assertNotIn('doctor@example.invalid',json.dumps(previous))
        self.assertEqual(self.post('confirm',visit=1,value=True)['confirmed'],[1])
        with self.denied(409):
            self.post('confirm',view=previous,visit=2,value=True)
        result = self.post('delay',doctor='d1',minutes=20)
        self.assertEqual(result['delays'][0]['visits'],[1,2])
        self.assertEqual(self.post('delay',doctor='d1',minutes=0)['delays'],[])
        result = self.post('callback',patient=2,due='2026-12-18T12:15',note='Call after lunch')
        self.assertEqual(desk_flow.summary(self.db,1)['callbacks'],1)
        self.assertNotIn('Call after lunch',str(self.state()['events']))
        with self.denied(409):
            self.post('callback',patient=2,due='2026-12-18T12:15')
        with self.denied(400):
            self.post('callback',patient=2,due='2026-12-18T06:30')
        self.post('close-call',id=result['callbacks'][0]['id'])
        self.assertEqual(self.desk()['callbacks'],[])

    def test_message_approval_and_confirmation_are_distinct(self):
        msg=dict(visit=1,kind='reminder',patient=1)
        with self.denied(409): self.post('sent',**msg)
        with self.denied(409): self.post('approve',**dict(msg,patient=2))
        result=self.post('approve',text='Must never store message bodies',**msg)
        self.assertNotIn('Must never',str(result))
        self.assertEqual(result['reminded'],[])
        with self.denied(409): self.post('sent',token=self.owner,**msg)
        result=self.post('sent',**msg)
        self.assertEqual(result['reminded'],[1])
        self.assertEqual(result['confirmed'],[])
        with self.denied(409): self.post('sent',**msg)
        self.now=datetime(2026,12,17,18)
        self.assertEqual(self.desk()['summary']['unconfirmed'],2)
        self.post('confirm',visit=1,value=True)
        self.assertEqual(self.desk()['unconfirmed'],[2])
        with self.denied(409): self.post('delay',view=result,doctor='d1',minutes=10)

    def test_cancelled_opening_is_offered_only_to_a_matching_patient(self):
        fields=dict(patient=2,doctor='d1',service=1,through='2026-12-19',**{'from':'2026-12-18'})
        initial=self.post('wait',**fields)
        item=initial['waitlist'][0]['id']
        with self.denied(409): self.post('wait',**fields)
        self.assertEqual(initial['cancellations'],[])
        snapshot=self.state(self.token)
        snapshot['clinic']['visits'][0].update(stage='cancelled')
        self.save(snapshot,self.token)
        proposal=self.desk()['cancellations'][0]
        self.assertEqual(proposal['matches'],[item])
        self.post('approve',visit=1,kind='offer',item=item,patient=2)
        selection=dict(target=1,patient=2,doctor='d1',start=proposal['start'],service=1,wait=item)
        with self.denied(409):
            self.post('book',verified=False,**selection)
        result=self.post('book',verified=True,**selection)
        self.assertEqual(result['waitlist'],[])
        self.assertEqual(result['cancellations'],[])
        self.assertEqual(self.state()['clinic']['visits'][-1]['patient'],2)
        with self.denied(409):
            self.post('book',verified=True,**selection)

    def test_multi_branch_booking_shares_only_availability_and_blocks_patient_collisions(self):
        self.request('POST','branch',self.owner,{'name':'Branch Two'})
        data=self.desk()
        self.assertEqual(len(data['branches']),2)
        with self.denied(403):
            self.desk(branch=2)
        fields=dict(target=2,doctor='d1',patient=1,service=1)
        slots=self.post('search',day='2026-12-18',minute=540,**fields)['slots']
        self.assertEqual(slots[0]['start'],'2026-12-18T09:30')
        with self.denied(409):
            self.post('book',start='2026-12-18T09:00',verified=True,**fields)
        result=self.post('book',start=slots[0]['start'],verified=True,**fields)
        self.assertEqual(result['reserved']['target'],2)
        self.assertEqual(self.state(self.owner,2)['clinic']['visits'][0]['patient'],1)
        self.assertEqual(len(self.state(self.token)['clinic']['visits']),2)
        self.assertNotIn('Private note',str(result))
        local=self.state(self.token)
        visits=local['clinic']['visits']
        visits.append(dict(visits[0],id=3,start='2026-12-18T09:30:00.000'))
        with self.denied(409): self.save(local,self.token)
        with self.denied(409):
            self.post('book',verified=True,start=slots[0]['start'],**dict(fields,patient=2))

    def test_assigned_shifts_and_leave_restrict_offers_and_booking(self):
        calendar=[dict(dentist='d1',day='2026-12-19',shift=[540,660],leave=[570,630])]
        q=dict(target=1,doctor='d1',patient=1,service=1)
        with patch.object(desk_flow.h,'desk_availability',return_value=calendar):
            slots=self.post('search',day='2026-12-19',minute=480,**q)['slots']
            self.assertEqual([s['start'][-5:] for s in slots],['09:00','10:30'])
            self.assertTrue(all(s['known'] for s in slots))
            with self.denied(409):
                self.post('book',start='2026-12-19T09:30',verified=True,**q)
            self.post('book',start='2026-12-19T10:30',**q)
        with self.denied(400):
            self.post('search',day='2027-01-25',minute=540,**q)
