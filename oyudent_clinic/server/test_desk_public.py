"""Exercise private handoffs, queue tickets and anonymous patient endpoints on fake visits."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
import sqlite3
from threading import Thread
from unittest.mock import patch

import desk_public
import hospital
from test_hospital import HospitalFixture, DAY


class DeskPublic(HospitalFixture):
    def setUp(self):
        super().setUp()
        self.desk = self.user('reception')
        mock = patch.object(desk_public, 'datetime', wraps=datetime)
        self.clock = mock.start()
        self.addCleanup(mock.stop)
        self.clock.now.return_value = datetime.fromisoformat(DAY)
        initial = self.state()
        visits = initial['clinic']['visits']
        start = '2026-12-17T11:00:00.000'
        visits.append(dict(visits[0], id=3, start=start))
        self.save(initial)
        for stage, values in [('arrived', dict(checkedInAt=start)), ('finished', dict(startedAt=start, endedAt='2026-12-17T11:30:00.000'))]:
            snapshot = self.state()
            snapshot['clinic']['visits'][-1].update(stage=stage, **values)
            self.save(snapshot)

    def staff(self, action, token=None, branch=None, **values):
        return self.request('POST', 'desk-links', token or self.desk, dict(action=action, **values), branch)

    def issue(self, kind, visit=1, **more):
        return self.staff('issue', kind=kind, visit=visit, revision=self.state()['revision'], **more)

    def public(self, link, action='respond', phone='0000 0001', **more):
        req = dict(token=link['token'], action=action, phone=phone, **more)
        if action == 'respond':
            req.setdefault('kind', link['kind'])
        return self.request('POST', 'desk-submit', body=req)

    def test_private_checkin_and_waiting_room_board(self):
        with self.denied(409):
            self.issue('checkin', 2)
        with self.denied(409):
            self.staff('issue', kind='checkin', visit=1, revision=1)
        view = self.state()
        link = self.issue('checkin')
        tv = self.issue('tv', 0)
        self.assertEqual(self.public(link, 'open'), {'kind': 'verify'})
        self.assertEqual(self.public(link, 'verify', '00000002'), {'invalid': True})
        self.assertEqual(self.public(link, 'verify')['kind'], 'checkin')
        for number in ('+976 0000 0001', '00976-0000-0001'):
            self.assertEqual(self.public(link, 'verify', number)['kind'], 'checkin')
        with self.denied(400):
            self.public(link, visit=2)
        saved = self.public(link)
        self.assertRegex(saved['ticket'], r'^Q-\d{4}$')
        state = self.state()
        self.assertEqual(state['revision'], view['revision'] + 1)
        rows = state['clinic']['visits']
        self.assertEqual(rows[0]['stage'], 'arrived')
        self.assertTrue(rows[0]['checkedInAt'])
        self.assertEqual(rows[1:], view['clinic']['visits'][1:])
        self.assertEqual(state['clinic']['patients'], view['clinic']['patients'])
        self.assertEqual(self.public(tv, 'open'), dict(kind='tv', waiting=[saved['ticket']], called=[]))
        self.assertEqual(self.staff('tickets')['queue'], [dict(visit=1, ticket=saved['ticket'], called=False)])
        with self.denied(409):
            self.staff('call', visit=2, ticket=saved['ticket'])
        self.staff('call', visit=1, ticket=saved['ticket'])
        self.assertEqual(self.public(tv, 'open'), dict(kind='tv', waiting=[], called=[saved['ticket']]))
        with self.denied(410):
            self.public(link)
        self.assertEqual(self.staff('status', uid=link['uid']), dict(active=False, saved=True))
        rows[0].update(startedAt=DAY)
        self.save(state)
        self.assertEqual(self.public(tv, 'open'), dict(kind='tv', waiting=[], called=[]))

    def test_immutable_form_verification_refusal_and_audit(self):
        prompt = 'I have read this fictional form. <script>alert(1)</script>'
        with self.denied(400):
            self.issue('consent', prompt=prompt, reviewed=False)
        link = self.issue('consent', prompt=prompt, reviewed=True)
        self.assertNotIn(prompt, str(self.public(link, 'open')))
        self.assertEqual(self.public(link, 'verify'), dict(kind='consent', prompt=prompt))
        with self.denied(400):
            self.public(link, prompt=prompt, decision='accepted', signedBy='')
        with self.denied(400):
            self.public(link, prompt='text has changed', decision='declined')
        self.public(link, prompt=prompt, decision='declined')
        next_link = self.issue('consent', prompt=prompt, reviewed=True)
        self.public(next_link, prompt=prompt, decision='accepted', signedBy='Test signer')
        records = self.staff('results', visit=1)['items']
        self.assertEqual(sorted(r['decision'] for r in records), ['accepted','declined'])
        self.assertTrue(all(r['prompt'] == prompt for r in records))
        self.assertNotIn(prompt, str(self.state()['events']))
        self.assertNotIn('Test signer', str(self.state()['events']))
        self.assertNotIn(link['token'], json.dumps(self.staff('results')))
        self.assertEqual(self.staff('results', visit=2)['items'], [])

    def test_score_range_single_response_and_aggregation(self):
        self.assertEqual(desk_public.feedback(self.db, 1, '2026-12-17','2026-12-18')['count'], 0)
        with self.denied(409):
            self.issue('survey')
        link = self.issue('survey', 3)
        for score in (True, 0, 5.5, 6):
            with self.denied(400):
                self.public(link, score=score)
        self.public(link, score=4, note='Example only')
        with self.denied(409):
            self.issue('survey', 3)
        self.assertEqual(self.staff('results')['surveys'], dict(count=1, average=4))
        self.assertEqual(desk_public.feedback(self.db, 1, '2026-12-19','2026-12-20')['count'], 0)
        self.assertNotIn('Example only', str(self.state()['events']))

    def test_replacement_expiry_revocation_and_failure_cutoff(self):
        first = self.issue('checkin')
        second = self.issue('checkin')
        with self.denied(410):
            self.public(first)
        self.staff('revoke', uid=second['uid'])
        with self.denied(410):
            self.public(second)
        third = self.issue('checkin')
        with patch.object(desk_public.time, 'time', return_value=third['expires'] + 1):
            with self.denied(410):
                self.public(third)
        fourth = self.issue('checkin')
        for _ in range(5):
            self.assertTrue(self.public(fourth, 'verify', '00000002')['invalid'])
        with self.denied(410):
            self.public(fourth)
        fifth = self.issue('checkin')
        old = self.state()
        old['clinic']['visits'][0]['stage'] = 'cancelled'
        self.save(old)
        with self.denied(409):
            self.public(fifth)

    def test_permissions_and_branch_isolation(self):
        with self.denied(401):
            self.request('POST', 'desk-links', body={'action':'results'})
        for role in ('lab', 'stock', 'doctor', 'billing'):
            with self.denied(403):
                self.staff('results', self.user(role))
        link = self.issue('checkin')
        self.request('POST','branch',self.owner,dict(name='Other'))
        another = self.user('reception', branch=2)
        with self.denied(403):
            self.staff('results', another, branch=1)
        self.assertEqual(self.staff('results', another)['links'], [])
        self.staff('revoke', another, uid=link['uid'])
        self.assertEqual(self.public(link, 'verify')['kind'], 'checkin')
        backup = self.path.parent / 'snapshot.sqlite'
        hospital.backup(self.path, backup)
        with closing(sqlite3.connect(backup)) as copy:
            self.assertEqual(copy.execute('SELECT count(*) FROM desk_links').fetchone()[0], 0)
        self.request('POST', 'active', self.owner, dict(user='reception-1',active=False))
        with self.denied(410):
            self.public(link, 'verify')

    def test_only_one_checkin_when_two_screens_submit(self):
        link = self.issue('checkin')
        def submit(_):
            with closing(sqlite3.connect(self.path)) as db:
                db.row_factory = sqlite3.Row
                try:
                    with db:
                        db.execute('BEGIN IMMEDIATE')
                        hospital.api(db, 'POST', 'desk-submit', {}, dict(action='respond', token=link['token'],
                            kind='checkin', phone='00000001'))
                    return 200
                except hospital.Problem as e:
                    return e.status
        with ThreadPoolExecutor(max_workers=2) as workers:
            self.assertEqual(sorted(workers.map(submit, range(2))), [200,410])

    def test_local_screen_and_phone_link(self):
        web = ThreadingHTTPServer(('127.0.0.1',0), hospital.Handler)
        self.addCleanup(web.server_close)
        web.database = self.path
        thread = Thread(target=web.serve_forever, args=(.03,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(web.shutdown)
        origin = 'http://127.0.0.1:' + str(web.server_port)
        def call(method, endpoint, headers, body=None):
            with closing(HTTPConnection('127.0.0.1', web.server_port, timeout=5)) as conn:
                conn.request(method, '/api/'+endpoint, body=json.dumps(body) if body else None, headers=headers)
                r = conn.getresponse()
                data = r.read()
                self.assertEqual(r.getheader('Cache-Control'), 'no-store')
                self.assertEqual(r.status, 200)
                return json.loads(data) if method == 'POST' else data
        headers = {'Content-Type':'application/json','Authorization':'Bearer '+self.desk}
        payload = dict(action='issue', kind='checkin', visit=1, revision=self.state()['revision'])
        link = call('POST','desk-links',headers,payload)
        self.assertEqual(link['url'].partition('#')[0], origin + '/api/desk-screen')
        page = call('GET','desk-screen',{})
        self.assertIn(b'data-p="verify"', page)
        self.assertNotIn(link['url'].encode(), page)
        res = call('POST','desk-submit',{'Content-Type':'application/json','Origin':origin},
                   dict(action='respond', kind='checkin', phone='00000001', token=link['url'].partition('#')[2]))
        self.assertTrue(res['saved'])
        web.phone = type('Phone', (), {'origin':'https://192.168.1.2:8843'})()
        tv = call('POST','desk-links',headers,dict(action='issue',kind='tv',visit=0))
        self.assertRegex(tv['url'], r'^https://192\.168\.1\.2:8843/api/desk-screen#[\w-]{22}$')
