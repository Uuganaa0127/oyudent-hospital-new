"""Isolated lab handover, signed inspections and certificate lot linkage."""
import hashlib
import json
from copy import deepcopy

import passports
from test_hospital import HospitalFixture, DAY


class LabWorkflow(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.doctor,self.dentist=self.joined_doctor()
        self.lab=self.user('lab')
        self.order=dict(id=1,patient=1,dentist=self.dentist,teeth=[24,25,26],tooth=24,work='Bridge',
                        lab='Training',shade='A2',instructions='Review training prescription only.',
                        stage='Prescribed',created='2020-02-01',due='2020-02-08',
                        history=[dict(actor='spoof',stage='Prescribed',at=DAY)])
        s=self.state(self.doctor)
        s['clinic']['tables']['lab']=[self.order]
        self.save(s,self.doctor)

    def advance(self,token,stage,**extra):
        s=self.state(token)
        r=s['clinic']['tables']['lab'][0]
        r['stage']=stage
        r['history'].append(dict(actor='spoof',stage=stage,at=DAY,**extra))
        self.save(s,token)

    def test_hold_resolution_and_matching_lot(self):
        production='In production'
        issue=dict(labId=1,kind='Bridge',brand='Training material',lot='SIM-LOT-12',produced='2020-02-02',
                   terms='Test terms',care='Test care',contact='lab@example.invalid')
        self.advance(self.lab,production)
        with self.denied(409):
            self.advance(self.doctor,'Received')
        with self.denied(400):
            self.advance(self.lab,production,qc='hold',note=' ')
        self.advance(self.lab,production,qc='hold',note='Check the recorded shade.')
        with self.denied(409):
            self.advance(self.owner,'Received')
        with self.denied(409):
            self.request('POST','passports',self.lab,issue)
        signed=dict(qc='cleared',lot=issue['lot'],note='Private shade correction.',orderChecked=True,finishChecked=True)
        with self.denied(403):
            self.advance(self.doctor,production,**signed)
        for changes in (dict(lot=' '),dict(note=''),dict(orderChecked=False),dict(finishChecked=1)):
            with self.denied(400):
                self.advance(self.lab,production,**dict(signed,**changes))
        stale=self.state(self.lab)
        self.advance(self.lab,production,**signed)
        with self.denied(409):
            self.save(stale,self.lab)
        s=self.state(self.lab)
        review=s['clinic']['tables']['lab'][0]['history'][-1]
        self.assertEqual(review['actor'],'lab-1')
        self.assertNotEqual(review['at'],DAY)
        review['lot']='ALTERED'
        with self.denied(403):
            self.save(s,self.lab)
        self.advance(self.doctor,'Received')
        with self.denied(403):
            self.advance(self.lab,'Fitted')
        with self.denied(409):
            self.request('POST','passports',self.lab,dict(issue,lot='OTHER'))
        for change in (dict(kind='Denture'),dict(terms=signed['note'])):
            with self.denied(400):
                self.request('POST','passports',self.lab,dict(issue,**change))
        cert=self.request('POST','passports',self.lab,issue)['id']
        with self.denied(409):
            self.advance(self.owner,'Cancelled')
        self.advance(self.doctor,'Fitted')
        public=json.dumps(passports.public_record(self.db,cert))
        for field in (issue['lot'],signed['note'],'lab-1','Demo patient','history'):
            self.assertNotIn(field,public)
        self.request('POST','passports/claim',self.doctor,dict(id=cert,reason='Training defect'))
        claim=self.request('GET','passports',self.lab)['passports'][0]['claims'][0]
        self.request('POST','passports/review',self.lab,dict(id=cert,claimId=claim['id'],status='Approved',decision='Training response'))
        final=self.request('GET','passports',self.doctor)['passports'][0]
        self.assertEqual(final['claims'][0]['status'],'Approved')
        self.assertEqual(final['lot'],issue['lot'])

    def test_scoped_scan_and_prescription_ids(self):
        other,other_id=self.joined_doctor('second')
        data=bytes(80)+(1).to_bytes(4,'little')+bytes(50)
        key=self.request('POST','blob',self.lab,data)['key']
        s=self.state(self.lab)
        s['clinic']['tables']['lab'][0].update(filename='example.stl',blob=key,sha256=hashlib.sha256(data).hexdigest())
        self.save(s,self.lab)
        self.assertEqual(self.request('GET','blob/'+key,self.doctor),data)
        with self.denied(404):
            self.request('GET','blob/'+key,other)
        s=self.state(other)
        self.assertNotIn('lab',s['clinic']['tables'])
        self.assertEqual(s['clinic']['nextLabId'],2)
        s['clinic']['tables']['lab']=[dict(deepcopy(self.order),dentist=other_id)]
        with self.denied(403):
            self.save(s,other)
        s['clinic']['tables']['lab'][0]['id']=2
        self.save(s,other)
        self.assertEqual([r['id'] for r in self.state(self.lab)['clinic']['tables']['lab']],[1,2])
        self.assertEqual([r['id'] for r in self.state(other)['clinic']['tables']['lab']],[2])
