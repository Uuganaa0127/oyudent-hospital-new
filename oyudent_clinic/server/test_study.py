"""Append-only studio review checks using isolated, fictional clinic data."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
import json
import sqlite3
from threading import Barrier
import unittest

import hospital
from test_hospital import DAY, HospitalFixture


PHOTO = dict(kind='rim', view='front', site='', angle=1.2, first=None, radius=2, sensitivity=0.8)
GAP = dict(band=0.1, within=72.4, negative=4.1)
ARCH = dict(kind='arch', axis='-Z', tiltX=2, tiltY=-1, step=0.12, distances=[5.2], gap=None)


def review(ident=1, report=PHOTO, files=(1,), **changes):
    return dict(dict(patient=1, case='Training', files=list(files), requestId=f'{ident:032x}',
                     report=report, comment='Шалгасан'), **changes)


class StudioHistory(HospitalFixture):
    def setUp(self):
        super().setUp()
        rows = []
        for i, (patient, case, kind, ext) in enumerate([
                (1, 'Training', 'photo', 'jpg'),
                (1, 'Training', 'upper', 'STL'),
                (1, 'Training', 'lower', 'stl'),
                (2, 'Training', 'photo', 'png'),
                (1, 'Other', 'photo', 'webp'),
                (1, 'Other', 'upper', 'ply'),
                (1, 'Training', 'photo', 'png'),
                (1, 'Training', 'document', 'pdf'),
                (2, 'Training', 'lower', 'stl'),
                (1, 'Other', 'lower', 'stl')], 1):
            data = f'fixture {i}'.encode()
            key = self.request('POST', 'blob', self.owner, data)['key']
            rows.append(dict(id=i, patient=patient, author='ignored', date=DAY, case=case,
                             kind=kind, name=f'sample-{i}.{ext}', size=len(data), blob=key))
        current = self.state()
        current['clinic']['tables']['files'] = rows
        self.save(current)

    def post(self, body, token=None, branch=None):
        return self.request('POST', 'study', token or self.owner, body, branch)

    def test_photo_round_trip_in_flutter_history_and_no_audit_details(self):
        body = review(report=dict(PHOTO, view='left', site='superior', angle=-89, first=89))
        before = self.state()
        result = self.post(body)
        self.assertEqual(result, dict(id=1, revision=before['revision']+1, duplicate=False))
        state = self.state()
        entry, = state['clinic']['tables']['history']
        self.assertEqual(entry['category'], 'Studio measurement')
        self.assertEqual(entry['branchId'], 1)
        self.assertEqual(entry['author'], 'manager')
        self.assertEqual(entry['date'], entry['createdAt'])
        self.assertTrue(entry['date'].endswith('Z'))
        hospital.date(entry['date'])
        self.assertEqual(entry['study'], hospital.without(body, 'patient', 'case'))
        for phrase in ('-89.00°', 'superior', 'repeat difference 2.00°', '2 px',
                       'Evaluation only', body['comment']):
            self.assertIn(phrase, entry['text'])
        self.assertEqual(state['events'][0]['action'], 'Saved studio measurement')
        # Clinic v4 preserves arbitrary table records through decode/encode.
        state = json.loads(json.dumps(state))
        state['clinic']['patients'][0]['phone'] = '00001234'
        self.save(state)
        self.assertEqual(self.state()['clinic']['tables']['history'][0], entry)
        self.assertEqual(self.post(body), dict(result, revision=state['revision']+1, duplicate=True))
        self.assertEqual(self.state()['revision'], state['revision']+1)
        self.assertEqual([e['action'] for e in self.state()['events']].count('Saved studio measurement'), 1)

    def test_authorization_and_global_history(self):
        body = review(report=dict(PHOTO, kind='smile', view='smile', radius=8, sensitivity=None))
        doctor, _ = self.joined_doctor()
        self.request('POST', 'branch', self.owner, dict(name='Second'))
        with self.denied(401):
            self.request('POST', 'study', body=body)
        with self.denied(403):
            self.post(body, doctor, branch=2)
        self.post(body, doctor)
        history = self.state(branch=2)['clinic']['tables']['history']
        self.assertEqual(history[0]['author'], 'joined-doctor')
        self.assertIn('Lip corners', history[0]['text'])
        self.assertEqual(self.state(doctor)['clinic']['tables']['history'], history)
        for role in ('reception', 'lab', 'stock', 'billing', 'patient', 'doctor'):
            with self.subTest(role=role):
                token = self.user(role, patient=1 if role == 'patient' else None)
                with self.denied(403):
                    self.post(body, token)
                self.assertNotIn('history', self.state(token)['clinic']['tables'])
        with self.denied(409):
            self.post(body)  # another author cannot claim a retry
        self.request('POST', 'active', self.owner, dict(user='joined-doctor', active=False))
        with self.denied(401):
            self.post(body, doctor)

    def test_single_and_paired_stl_reports(self):
        self.post(review(1, ARCH, [2]))
        self.post(review(2, dict(ARCH, axis='+Z', tiltX=-30, distances=[1.42]*8), [3]))
        self.post(review(3, dict(ARCH, distances=[], gap=GAP), [2, 3]))
        upper, lower, pair = self.state()['clinic']['tables']['history']
        self.assertIn('3D chords 5.2 mm', upper['text'])
        self.assertIn('lower', lower['text'])
        self.assertIn('72.4 mm²', pair['text'])
        self.assertIn('4.1 mm²', pair['text'])

    def test_patient_case_file_type_membership_and_pair_order(self):
        revision = self.state()['revision']
        for invalid in [
                review(patient=2), review(patient=9), review(case='Unknown'), review(files=[]),
                review(files=[1, 1]), review(files=[1, 7]), review(files=[9]), review(files=[4]),
                review(files=[5]), review(files=[8]), review(files=[2]), review(files=[999]),
                review(files=[True]), review(files=['1']), review(report=ARCH, files=[1]),
                review(report=ARCH, files=[6], case='Other'), review(report=ARCH, files=[2, 3]),
                review(report=dict(ARCH, gap=GAP), files=[2]),
                review(report=dict(ARCH, gap=GAP), files=[2, 9]),
                review(report=dict(ARCH, gap=GAP), files=[2, 10]),
                review(report=dict(ARCH, gap=GAP), files=[3, 2])]:
            with self.subTest(invalid=invalid), self.denied(400):
                self.post(invalid)
        self.assertEqual(self.state()['revision'], revision)

    def test_ill_formed_reports_never_change_revision(self):
        revision = self.state()['revision']
        failures = [review(requestId='A'*32), review(requestId='a'*31), review(patient=True),
                    review(author='someone'), review(comment='<script>'), review(comment='x'*601),
                    review(comment='a\0b'), review(comment=None), review(image='bytes'),
                    review(report=hospital.without(PHOTO, 'angle')), review(report=[])]
        for field, values in dict(kind=['unknown', 'smile'], view=['smile', 'side', 'left'],
                                  site=['other', 'inferior'], radius=[0, 3, True, 1.1],
                                  angle=[float('inf'), float('nan'), 90.01, -91, '1', False],
                                  first=[91, True, -100], sensitivity=[91, -1, True],
                                  landmark=[{'x': 0}]).items():
            failures += [review(report=dict(PHOTO, **{field: v})) for v in values]
        for field, values in dict(axis=['Z', '+A'], tiltX=[31], tiltY=[-31, False],
                                  step=[0, 1e-9, 11], distances=[[], [0], [-2], [True], [1]*9,
                                                                [float('nan')], [5000], None]).items():
            failures += [review(report=dict(ARCH, **{field: v}), files=[2]) for v in values]
        for gap in [dict(GAP, band=True), dict(GAP, band=0.4), dict(GAP, negative=-1),
                    dict(GAP, within=4e6), dict(GAP, density=0), dict(GAP, within=float('nan'))]:
            failures.append(review(report=dict(ARCH, gap=gap), files=[2, 3]))
        for bad in failures:
            with self.subTest(invalid=bad), self.denied(400):
                self.post(bad)
        self.assertEqual(self.state()['revision'], revision)

    def test_history_cannot_be_forged_modified_or_deleted_via_save(self):
        self.post(review())
        for shortcut in [dict(category='Studio measurement'), dict(category='STUDIO MEASUREMENT '),
                         dict(study=review())]:
            changed = self.state()
            note = dict(id=2, patient=1, author='manager', category='Clinical note',
                        text='A note', createdAt=DAY, date=DAY)
            changed['clinic']['tables']['history'].append(dict(note, **shortcut))
            with self.denied(403):
                self.save(changed)
        changed = self.state()
        changed['clinic']['tables']['history'][0]['study']['comment'] = 'replacement'
        with self.denied(403):
            self.save(changed)
        changed['clinic']['tables']['history'].clear()
        with self.denied(400):
            self.save(changed)
        self.assertEqual(len(self.state()['clinic']['tables']['history']), 1)

    def test_duplicate_identity_must_match_entire_signed_request(self):
        self.request('POST', 'branch', self.owner, dict(name='Second'))
        self.post(review())
        for body in [review(comment='changed'), review(files=[7]), review(files=[4], patient=2),
                     review(files=[5], case='Other'), review(report=dict(PHOTO, first=3))]:
            with self.denied(409):
                self.post(body)
        with self.denied(409):
            self.post(review(), branch=2)
        self.assertTrue(self.post(review())['duplicate'])

    def test_parallel_signatures_and_a_concurrent_chart_write(self):
        # Two copies of one request, two different reviews and one ordinary
        # chart edit race on five independent connections to the same DB.
        initial = self.state()
        changed = deepcopy(initial)
        changed['clinic']['patients'][0]['phone'] = '00000044'
        barrier = Barrier(5)

        def worker(i):
            with closing(sqlite3.connect(self.path, timeout=10)) as db:
                db.row_factory = sqlite3.Row
                headers = {'Authorization': 'Bearer ' + self.owner}
                route, data = ('save', changed) if i == 0 else ('study', review(max(1, i-1)))
                barrier.wait(timeout=10)
                try:
                    with db:
                        db.execute('BEGIN IMMEDIATE')
                        return hospital.api(db, 'POST', route, headers, data)
                except hospital.Problem as exc:
                    if not i and exc.status == 409:
                        return None
                    raise

        with ThreadPoolExecutor(max_workers=5) as pool:
            saved, *reports = pool.map(worker, range(5))
        if saved is None:
            refreshed = self.state()
            refreshed['clinic']['patients'][0]['phone'] = '00000044'
            self.save(refreshed)
        self.assertEqual(sum(r['duplicate'] for r in reports), 1)
        self.assertEqual(reports[0]['id'], reports[1]['id'])
        final = self.state()
        self.assertEqual(final['revision'], initial['revision']+4)
        self.assertEqual(final['clinic']['patients'][0]['phone'], '00000044')
        self.assertEqual({r['id'] for r in final['clinic']['tables']['history']}, {1, 2, 3})
        self.assertEqual(len(final['clinic']['tables']['files']), 10)


if __name__ == '__main__':
    unittest.main()
