"""Fictional patients in a disposable SQLite clinic."""
import unittest

import coordination
import hospital
import test_hospital


def task(owner='d1', kind='referral', ident=1):
    state = dict(status='open', due='2026-12-30', dentist=owner)
    return dict(id=ident, patient=1, kind=kind, subject='Fictional referral',
                history=[dict(actor='unverified', at='2026-11-01T08:00:00Z',
                              note='Review request', **state)], **state)


def update(row, status='active', owner=None, due='2026-12-31'):
    now = dict(status=status, dentist=owner or row['dentist'], due=due)
    row.update(now)
    row['history'].append(dict(at='2026-12-01T08:00:00Z', actor='forged',
                               note='Update', **now))


class CoordinationValidation(unittest.TestCase):
    def data(self, *rows):
        return dict(patients=[dict(id=1),dict(id=2)], doctors=[dict(id='d1')], coordination=list(rows))

    def test_valid_initial_types_and_illegal_changes(self):
        coordination.validate(self.data(*(task(kind=k, ident=i+1) for i,k in enumerate(coordination.KINDS))), {})
        old = self.data(task())
        for field,value in [('kind','other'),('patient',2),('subject','Changed'),('status','bad'),
                            ('due','2026-14-01'),('dentist','missing'),('extra',True)]:
            row = task()
            update(row)
            row[field] = value
            with self.subTest(field=field), self.assertRaises(hospital.Problem):
                coordination.validate(self.data(row),old)
        with self.assertRaises(hospital.Problem):
            coordination.validate(self.data(),old)
        for mutate in (dict(at='nonsense'),dict(at='2099-01-01T00:00:00Z'),dict(at='2024-01-01T00:00:00Z'),dict(actor=''),
                       dict(note=' '),dict(note='A'*801),dict(due='2025-03-10'),dict(status='waiting')):
            row=task()
            update(row)
            row['history'][-1].update(mutate)
            with self.subTest(mutate=mutate), self.assertRaises(hospital.Problem):
                coordination.validate(self.data(row),old)

    def test_no_late_rewrite_or_forged_initial_history(self):
        row=task()
        update(row)
        with self.assertRaises(hospital.Problem):
            coordination.validate(self.data(row),{})
        row['history'][0]['actor']='modified'
        with self.assertRaises(hospital.Problem):
            coordination.validate(self.data(row),self.data(task()))
        for role,doctor in [('doctor',None), ('reception','d1'), ('lab','d1'), ('patient',None)]:
            with self.assertRaises(hospital.Problem):
                coordination.authorize(None,task(),'account',role,doctor)


class CoordinationAPI(test_hospital.HospitalFixture):
    def test_shared_assignment_history_and_stale_edit(self):
        a,first=self.joined_doctor('first')
        b,second=self.joined_doctor('second')
        state=self.state(a)
        state['clinic']['tables']['coordination']=[task(first)]
        self.save(state,a)
        before=self.state()
        self.assertEqual(before['clinic']['tables']['coordination'][0]['history'][0]['actor'],'first')
        unauthorized=self.state(b)
        update(unauthorized['clinic']['tables']['coordination'][0],owner=second)
        with self.denied(403):
            self.save(unauthorized,b)
        assigned=self.state(a)
        update(assigned['clinic']['tables']['coordination'][0],'waiting',second)
        self.save(assigned,a)
        with self.denied(409):
            self.save(before)
        changed=self.state(a)
        update(changed['clinic']['tables']['coordination'][0],'done')
        with self.denied(403):
            self.save(changed,a)
        finished=self.state(b)
        update(finished['clinic']['tables']['coordination'][0],'done')
        self.save(finished,b)
        closed=self.state()
        row=closed['clinic']['tables']['coordination'][0]
        self.assertEqual([e['actor'] for e in row['history']],['first','first','second'])
        self.assertEqual(row['status'],'done')
        update(row,'active')
        with self.denied(400):
            self.save(closed)
        reopened=self.state()
        update(reopened['clinic']['tables']['coordination'][0],'open')
        self.save(reopened)
        self.assertEqual(self.state()['clinic']['visits'],before['clinic']['visits'])

    def test_hidden_for_nonclinical_roles_and_other_branch(self):
        state=self.state()
        state['clinic']['tables']['coordination']=[task()]
        self.save(state)
        for role in ('reception','lab','billing','patient','doctor'):
            token=self.user(role,patient=1 if role=='patient' else None)
            self.assertNotIn('coordination',self.state(token)['clinic']['tables'])
        self.request('POST','branch',self.owner,{'name':'Other'})
        self.assertNotIn('coordination',self.state(branch=2)['clinic']['tables'])
        for action in ('erase','rewrite','skip'):
            state=self.state()
            row=state['clinic']['tables']['coordination'][0]
            if action=='erase':
                state['clinic']['tables']['coordination']=[]
            elif action=='rewrite':
                update(row)
                row['history'][0]['note']='substituted'
            else:
                row['status']='done'
            with self.assertRaises(hospital.Problem):
                self.save(state)
