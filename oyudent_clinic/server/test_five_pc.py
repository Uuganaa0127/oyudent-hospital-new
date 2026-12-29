"""Five independent hospital sessions sharing one temporary HTTPS chair server.

All requests except the local administrator bootstrap use the production Chair
handler over verified loopback TLS. No real accounts, LAN ports or clinic files.
"""

from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from http.client import HTTPSConnection
from pathlib import Path
from threading import Barrier
import base64
import json
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_chairs
from test_hospital import DAY


def simultaneous(items, work):
    """Start all clients together, without relying on sleep or write ordering."""
    start = Barrier(len(items), timeout=15)

    def run(item):
        start.wait()
        return work(item)

    with ThreadPoolExecutor(max_workers=len(items)) as pool:
        return list(pool.map(run, items))


class Workstation:
    def __init__(self, host, name, branch=1):
        self.host = host
        self.name = name
        self.branch = branch
        self.token = None
        self.snapshot = None

    def call(self, route, data=None, expected=(200,), branch=None):
        server = self.host.server
        headers = {'Host': server.authority,
                   'X-Oyudent-Branch': str(self.branch if branch is None else branch)}
        if self.token:
            headers['Authorization'] = 'Bearer ' + self.token
        if data is not None:
            headers['Origin'] = server.origin
            if isinstance(data, bytes):
                headers['Content-Type'] = 'application/octet-stream'
            else:
                headers['Content-Type'] = 'application/json'
                data = json.dumps(data).encode()
        conn = HTTPSConnection('127.0.0.1', server.server_port,
                               context=self.host.context, timeout=15)
        try:
            conn.request('GET' if data is None else 'POST', '/api/' + route,
                         body=data, headers=headers)
            response = conn.getresponse()
            raw = response.read()
            self.host.assertIn(response.status, expected, (self.name, route))
            self.host.assertEqual(response.getheader('Cache-Control'), 'no-store')
            if response.getheader('Content-Type') == 'application/json':
                raw = json.loads(raw)
            return response.status, raw
        finally:
            conn.close()

    def sign_in(self):
        _, session = self.call('login', {'user': self.name, 'password': self.host.password})
        self.host.assertEqual(session['branch'], self.branch)
        self.token = session['token']
        return session['role']

    def poll(self):
        # Same read protocol as ClinicStore.pollChanges. No implicit save/retry.
        _, result = self.call('revision')
        if self.snapshot is not None and result['revision'] == self.snapshot['revision']:
            return False
        _, state = self.call('state')
        self.host.assertEqual(state['revision'], result['revision'])
        self.snapshot = state
        return True

    @property
    def clinic(self):
        return self.snapshot['clinic']

    def write(self, updated, expected=(200,)):
        status, response = self.call('save', {'revision': self.snapshot['revision'],
                                              'clinic': updated}, expected)
        if status == 200:
            self.host.assertEqual(response['revision'], self.snapshot['revision'] + 1)
            self.snapshot = dict(self.snapshot, revision=response['revision'], clinic=updated)
        return status


class FivePC(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Reuse only the test harness for OpenSSL, trusted context and temp web
        # assets. Test cases run independently, with a fresh synthetic SQLite DB.
        cls.addClassCleanup(test_chairs.ChairHTTPS.doClassCleanups)
        test_chairs.ChairHTTPS.setUpClass()

    def setUp(self):
        self.host = test_chairs.ChairHTTPS()
        self.addCleanup(self.host.doCleanups)
        self.host.setUp()

    def test_five_clients_share_one_chart_without_losing_concurrent_edits(self):
        owner = Workstation(self.host, 'manager')
        owner.token = self.host.owner
        owner.call('branch', {'name': 'West'})
        owner.call('account', {'user': 'front', 'branch': 1, 'role': 'reception',
                               'password': self.host.password})
        for user, branch in [('chair-a', 1), ('chair-b', 1), ('chair-west', 2)]:
            _, invite = owner.call('doctor-requests', {'user': user, 'name': 'Demo ' + user},
                                   branch=branch)
            owner.call('doctor-invitation/respond', {'code': invite['code'],
                       'decision': 'approved', 'password': self.host.password})
        owner.call('logout', {})
        owner.token = None

        desk = Workstation(self.host, 'front')
        first = Workstation(self.host, 'chair-a')
        second = Workstation(self.host, 'chair-b')
        west = Workstation(self.host, 'chair-west', 2)
        all_pcs = [desk, first, second, west, owner]
        clinical = all_pcs[1:]
        self.assertEqual(simultaneous(all_pcs, Workstation.sign_in),
                         ['reception', 'doctor', 'doctor', 'doctor', 'admin'])
        self.assertEqual(len({pc.token for pc in all_pcs}), 5)
        self.assertEqual(simultaneous(all_pcs, Workstation.poll), [True] * 5)
        self.assertEqual(simultaneous(all_pcs, Workstation.poll), [False] * 5)

        # PC 1 creates one new patient and books a chair. The same chart ID
        # appears on all five PCs, while the booking is visible by role.
        updated = deepcopy(desk.clinic)
        patient_id = max(r['id'] for r in updated['patients']) + 1
        person = dict(id=patient_id, name='Fictional PC test', phone='00009003',
                      birthDate=None, gender='', emergency='', address='', allergies='', medicalNotes='')
        updated['patients'].append(person)
        appointment = dict(updated['visits'][0], id=3, patient=patient_id,
                           dentist=first.snapshot['doctorId'], start='2026-12-18T14:00:00.000')
        updated['visits'].append(appointment)
        desk.write(updated)
        self.assertEqual(simultaneous(all_pcs, Workstation.poll), [False, True, True, True, True])
        for pc in all_pcs:
            self.assertEqual([r for r in pc.clinic['patients'] if r['id'] == patient_id], [person])
            booked = [v['id'] for v in pc.clinic['visits'] if v['patient'] == patient_id]
            self.assertEqual(booked, [3] if pc in (desk, first, owner) else [])

        # PC 2 attaches a tiny synthetic PNG and an encounter note. Until
        # claimed by a successful save the upload must remain inaccessible.
        image = base64.b64decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
        _, blob = first.call('blob', image)
        endpoint = 'blob/' + blob['key']
        second.call(endpoint, expected=(404,))
        updated = deepcopy(first.clinic)
        updated['patients'][-1].update(medicalNotes='Synthetic chart', allergies='Synthetic allergy')
        updated['tables']['history'] = [dict(id=1, patient=patient_id, author=first.name,
            date=DAY, createdAt=DAY, category='Progress note', text='Synthetic note')]
        updated['tables']['files'] = [dict(id=1, patient=patient_id, author=first.name,
            kind='photo', date=DAY, name='test.png', case='Synthetic', blob=blob['key'], size=len(image))]
        first.write(updated)
        self.assertEqual(simultaneous(all_pcs, Workstation.poll), [True, False, True, True, True])
        self.assertEqual(simultaneous(clinical, lambda pc: pc.call(endpoint)[1]), [image] * 4)
        for pc in clinical:
            self.assertEqual(pc.clinic['patients'][-1]['medicalNotes'], 'Synthetic chart')
            self.assertEqual(pc.clinic['tables']['history'], updated['tables']['history'])
            self.assertEqual(pc.clinic['tables']['files'], updated['tables']['files'])
        self.assertEqual(desk.clinic['patients'][-1], person)
        self.assertNotIn('history', desk.clinic['tables'])
        self.assertNotIn('files', desk.clinic['tables'])
        desk.call(endpoint, expected=(403,))
        west.call('state', branch=1, expected=(403,))
        forbidden = deepcopy(desk.clinic)
        forbidden['patients'][-1]['medicalNotes'] = 'Invalid update'
        desk.write(forbidden, expected=(403,))

        # Two different branches race on the same revision. Exactly one can
        # commit. The other must reread, review and explicitly resubmit.
        edits = [(second, 'address', 'Synthetic street'), (west, 'emergency', 'Synthetic contact')]

        def change(edit):
            pc, field, value = edit
            updated = deepcopy(pc.clinic)
            updated['patients'][-1][field] = value
            return pc.write(updated, expected=(200, 409))

        statuses = simultaneous(edits, change)
        self.assertCountEqual(statuses, [200, 409])
        retry, missing_field, _ = edits[statuses.index(409)]
        _, saved_field, committed = edits[statuses.index(200)]
        self.assertTrue(retry.poll())
        self.assertEqual(retry.clinic['patients'][-1][saved_field], committed)
        self.assertEqual(retry.clinic['patients'][-1][missing_field], '')
        self.assertEqual(change(edits[statuses.index(409)]), 200)
        simultaneous(all_pcs, Workstation.poll)

        # A final legitimate front-desk contact change must not wipe any
        # hidden clinical fields from this redacted receptionist snapshot.
        updated = deepcopy(desk.clinic)
        updated['patients'][-1]['phone'] = '00009004'
        desk.write(updated)
        self.assertEqual(simultaneous(all_pcs, Workstation.poll), [False, True, True, True, True])
        self.assertEqual(len({pc.snapshot['revision'] for pc in all_pcs}), 1)
        for pc in clinical:
            patients = [row for row in pc.clinic['patients'] if row['id'] == patient_id]
            self.assertEqual(patients, [dict(person, phone='00009004', address='Synthetic street',
                emergency='Synthetic contact', medicalNotes='Synthetic chart', allergies='Synthetic allergy')])
        self.assertEqual(desk.clinic['patients'][-1], dict(person, phone='00009004'))
        simultaneous(all_pcs, lambda pc: pc.call('logout', {}))
        simultaneous(all_pcs, lambda pc: pc.call('revision', expected=(401,)))


if __name__ == '__main__':
    unittest.main()
