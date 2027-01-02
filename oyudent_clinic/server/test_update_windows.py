"""Windows ZIP update checks. No tests start an installed app or access network."""
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

import update_windows as updater


def metadata(version, build):
    return json.dumps(dict(app_name='oyudent_clinic', package_name='oyudent_clinic',
                           version=version, build_number=str(build))).encode('ascii')


class WindowsUpdate(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        # Hosted Windows runners can spell TEMP using an 8.3 user directory alias.
        self.folder = Path(temp.name).resolve(strict=True)
        self.old = self.folder / 'Oyudent-Hospital-1.1.0'
        (self.old / 'web').mkdir(parents=True)
        (self.old / 'web/version.json').write_bytes(metadata('1.1.0', 10))
        (self.old / updater.EXE).write_bytes(b'old')
        self.new = self.folder / 'Oyudent-Hospital-1.1.1'
        self.profile = self.folder / 'preview-local' / 'test'
        self.profile.parent.mkdir()
        self.profile.write_bytes(b'unchanged')
        self.archive = self.folder / 'update.zip'
        check = patch.object(updater, '_health_check')
        self.check = check.start()
        self.addCleanup(check.stop)

    def tearDown(self):
        self.assertEqual(self.profile.read_bytes(), b'unchanged')
        self.assertEqual((self.old / updater.EXE).read_bytes(), b'old')
        self.assertEqual(list(self.folder.glob('.hospital-*')), [])

    def package(self, *, version='1.1.1', build=11, extra='', link=False, missing=None,
                separator='/', root=None, details=None):
        top = (root or 'Oyudent-Hospital-' + version) + separator
        with ZipFile(self.archive, 'w') as z:
            for file in sorted(updater.REQUIRED - {missing}):
                data = (details or metadata(version, build)) if file == 'web/version.json' else b'fixture'
                z.writestr(top + file.replace('/', separator), data)
            if extra:
                info = ZipInfo(top + extra)
                if link:
                    info.external_attr = (stat.S_IFLNK | 0o755) << 16
                z.writestr(info, b'other')
        return hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def install(self, digest):
        return updater.install(self.old, self.archive, '1.1.1', 11, digest)

    def test_sibling_works_with_both_platform_zip_styles_and_retries(self):
        for separator in ('\\', '/'):
            self.assertEqual(self.install(self.package(separator=separator)), self.new)
            self.assertEqual((self.new / updater.EXE).read_bytes(), b'fixture')
        (self.new / 'unexpected.dll').write_bytes(b'other')
        with self.assertRaises(ValueError):
            self.install(self.package())
        self.assertEqual((self.new / 'unexpected.dll').read_bytes(), b'other')

    def test_no_overwrite_or_downgrade(self):
        self.new.mkdir()
        (self.new / updater.EXE).write_bytes(b'pre-existing')
        with self.assertRaises(ValueError):
            self.install(self.package())
        self.assertEqual((self.new / updater.EXE).read_bytes(), b'pre-existing')
        with self.assertRaises(ValueError):
            updater.install(self.old, self.archive, '1.1.0', 10, self.package())
        build = updater.install(self.old, self.archive, '1.1.0', 11,
                                self.package(version='1.1.0', build=11))
        self.assertEqual(build.name, 'Oyudent-Hospital-1.1.0-build-11')

    def test_unsafe_entries_and_bad_metadata_never_run(self):
        for name in ('../outside.dll', '..\\outside.dll', '/root.bin', 'C:/absolute',
                     'nested/../../escape', 'web/version.json:secret', 'web/Version.json',
                     'dir./test', 'COM1.txt', 'NUL', 'preview-local/sample', 'server/clinic.sqlite'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.install(self.package(extra=name))
        for args in [dict(root='Wrong'), dict(missing='server/hospital.py'),
                     dict(details=metadata('1.1.2', 12)), dict(link=True, extra='web/link')]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.install(self.package(**args))
        with self.assertRaises(ValueError):
            self.install('a' * 64)
        self.check.assert_not_called()
        self.assertFalse(self.new.exists())

    def test_failed_health_check_or_changed_files_keep_previous_install(self):
        self.check.side_effect = RuntimeError('startup failed')
        with self.assertRaises(RuntimeError):
            self.install(self.package())
        self.check.side_effect = lambda root: (root / updater.EXE).write_bytes(b'unexpected')
        with self.assertRaises(ValueError):
            self.install(self.package())
        self.assertFalse(self.new.exists())

    def test_ready_signal_is_written_only_after_verification(self):
        token = self.package()
        log = io.StringIO()
        with patch.object(updater, 'ROOT', self.old), patch.object(updater, 'is_supported', return_value=True), redirect_stdout(log):
            with self.assertRaises(ValueError):
                updater.prepare(self.archive, '1.1.1', 11, '0' * 64)
            self.assertFalse(log.getvalue())
            updater.prepare(self.archive, '1.1.1', 11, token)
        self.assertRegex(log.getvalue(), r'^STAGED 1\.1\.1\+11 [a-f0-9]{64}\n$')


if __name__ == '__main__':
    unittest.main()
