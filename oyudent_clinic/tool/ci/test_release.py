"""Exercise publication with an in-memory GitHub stub and two synthetic ZIPs."""
from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import release
import check_public_update

SHA, TAG = 'a' * 40, 'v1.1.1+11'


class Gateway:
    def __init__(self):
        self.head = SHA
        self.draft = None
        self.published = None
        self.assets = []
        self.corrupt = False
        self.latest = None

    def __call__(self, path, method='GET', body=None, *, missing=False, asset=None):
        if path == 'git/ref/heads/main':
            return {'object': {'sha': self.head}}
        if path == 'releases/latest':
            return self.latest
        if path.startswith('git/ref/tags/'):
            return None
        if path.startswith('releases/tags/'):
            return self.published
        if path == 'releases?per_page=100':
            return [self.draft] if self.draft else []
        if path == 'releases' and method == 'POST':
            self.draft = dict(body, id=7, html_url='test')
            return self.draft
        if path == 'releases/7/assets':
            return self.assets
        if path == 'releases/7':
            if method == 'PATCH':
                self.draft.update(body)
                if not self.draft['draft']:
                    self.published = self.draft
            return self.draft
        if path.startswith('releases/assets/') and method == 'DELETE':
            self.assets = [a for a in self.assets if str(a['id']) != path.split('/')[-1]]
            return None
        if path.startswith('releases/7/assets?name=') and method == 'POST':
            data = asset.read_bytes()
            digest = 'bad' if self.corrupt else 'sha256:' + sha256(data).hexdigest()
            self.assets.append(dict(name=asset.name, size=len(data), id=len(self.assets),
                                    digest=digest, state='uploaded'))
            return self.assets[-1]
        raise AssertionError((path, method))


class Release(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.api = Gateway()
        mock = patch.object(release, 'request', self.api)
        mock.start()
        self.addCleanup(mock.stop)
        for platform, prefix in [('Windows-x64', 'Oyudent-Hospital-1.1.1/'),
                                 ('macOS-universal', 'Oyudent Hospital.app/Contents/Resources/')]:
            with ZipFile(self.folder / f'Oyudent-Hospital-1.1.1-{platform}.zip', 'w') as archive:
                archive.writestr(prefix + 'server/desktop_update.py', 'fixture')
                archive.writestr(prefix + 'web/version.json', json.dumps(dict(version='1.1.1', build_number='11')))

    def test_verified_publication_skips_duplicate_and_older_versions(self):
        files = release.assets(self.folder, '1.1.1', '11')
        self.assertTrue(release.candidate(SHA, TAG))
        release.upload(SHA, TAG, files)
        self.assertEqual(len(self.api.assets), 3)
        self.assertEqual(self.api.published['tag_name'], TAG)
        self.assertFalse(release.candidate(SHA, TAG))
        self.api.published = None
        self.api.latest = dict(tag_name='v1.1.1+12')
        self.assertFalse(release.candidate(SHA, TAG))
        self.assertTrue(release.candidate(SHA, 'v1.10.0+13'))
        self.assertFalse(release.candidate(SHA, 'v1.2.0+12'))

    def test_framework_paths_across_platforms(self):
        path = next(self.folder.glob('*Windows*.zip'))
        with ZipFile(path, 'w') as archive:
            archive.writestr(r'Oyudent-Hospital-1.1.1\server\desktop_update.py', 'fixture')
            archive.writestr(r'Oyudent-Hospital-1.1.1\web\version.json',
                             json.dumps(dict(version='1.1.1', build_number='11')))
        release.validate(path, 'Windows-x64', '1.1.1', '11')
        with ZipFile(path, 'a') as archive:
            archive.writestr(r'Oyudent-Hospital-1.1.1\..\notes', 'fixture')
        with self.assertRaisesRegex(RuntimeError, 'Unsafe archive path'):
            release.validate(path, 'Windows-x64', '1.1.1', '11')

    def test_anonymous_client_checks_both_packages_and_checksums(self):
        files = release.assets(self.folder, '1.1.1', '11')
        release.upload(SHA, TAG, files)
        client = check_public_update.client
        payloads = {client.FEED: json.dumps([dict(self.api.published, assets=self.api.assets)]).encode()}
        payloads.update({client.DOWNLOAD + 'v1.1.1%2B11/' + p.name: p.read_bytes() for p in files})
        fetched = []

        def fetch(url, stream, limit, progress=None):
            fetched.append(url)
            data = payloads[url]
            self.assertLessEqual(len(data), limit)
            stream.write(data)
            return len(data), sha256(data).hexdigest()

        version = dict(version='1.1.1', build_number='11')
        check_public_update.check(version, fetch)
        self.assertEqual(set(fetched), set(payloads))
        with self.assertRaisesRegex(RuntimeError, 'not yet'):
            check_public_update.check(dict(version='1.1.2', build_number='12'), fetch)
        payloads[next(u for u in payloads if u.endswith('macOS-universal.zip'))] = b'corrupt'
        with self.assertRaises(client.IntegrityError):
            check_public_update.check(version, fetch)

    def test_bad_digest_stays_draft_and_retry_recovers(self):
        files = release.assets(self.folder, '1.1.1', '11')
        self.api.corrupt = True
        with self.assertRaisesRegex(RuntimeError, 'verification failed'):
            release.upload(SHA, TAG, files)
        self.assertIsNone(self.api.published)
        self.api.corrupt = False
        release.upload(SHA, TAG, files)
        self.assertEqual(self.api.published['tag_name'], TAG)

    def test_existing_manual_draft_and_stale_push_are_protected(self):
        self.api.draft = dict(draft=True, tag_name=TAG, body='human draft')
        with self.assertRaisesRegex(RuntimeError, 'manually'):
            release.upload(SHA, TAG, {})
        self.api.head = 'b' * 40
        self.assertFalse(release.candidate(SHA, TAG))

    def test_missing_or_unexpected_data_blocks_publication(self):
        with self.assertRaises(RuntimeError):
            release.assets(self.folder, '1.1.1', '12')
        with self.assertRaises(FileNotFoundError):
            release.assets(self.folder, '1.1.2', '11')
        with ZipFile(next(self.folder.glob('*Windows*.zip')), 'a') as archive:
            archive.writestr('data/clinic.sqlite', 'fixture')
        with self.assertRaisesRegex(RuntimeError, 'local data'):
            release.assets(self.folder, '1.1.1', '11')
