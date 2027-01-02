"""Synthetic Mac update tests. No windows, networking or real application paths."""
from hashlib import sha256
import json
import os
from pathlib import Path
import plistlib
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

import update_mac as m


def files(version, build):
    resources = {'Resources/server/desktop_app.py': b'# fixture',
                 'Resources/server/desktop_update.py': b'# fixture',
                 'Resources/server/update_mac.py': b'# fixture',
                 'Resources/web/hub/version.js': b'/* fixture */',
                 'Resources/web/version.json': json.dumps(dict(
                     app_name='oyudent_clinic', package_name='oyudent_clinic',
                     version=version, build_number=str(build))).encode()}
    seal = {path: {'hash2': sha256(data).digest()} for path, data in resources.items()}
    info = dict(CFBundleIdentifier=m.ID, CFBundlePackageType='APPL',
                CFBundleExecutable='OyudentHospital', CFBundleVersion=str(build),
                CFBundleShortVersionString=version)
    # Structural fixtures only. Native signing is checked on the real package in CI.
    binary = bytearray(32768 + 32)
    struct.pack_into('>II', binary, 0, 0xcafebabe, 2)
    for i, cpu in enumerate((0x1000007, 0x100000c)):
        start = 16384 * (i+1)
        struct.pack_into('>5I', binary, 8+i*20, cpu, 0, start, 32, 14)
        struct.pack_into('<II', binary, start, 0xfeedfacf, cpu)
    return {**resources, 'Info.plist': plistlib.dumps(info),
            m.SEAL: plistlib.dumps({'files2':seal}), m.EXE:bytes(binary)}


class MacUpdate(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.app = self.home / m.APP
        self.folder = self.home / (m.STAGE + 'test')
        self.folder.mkdir(mode=0o700)
        self.candidate = self.folder / m.APP
        self.archive = self.home / 'release.zip'
        for key, data in files('1.0.0', 7).items():
            dest = self.app / 'Contents' / key
            dest.parent.mkdir(exist_ok=True, parents=True)
            dest.write_bytes(data)
        self.fixture = files('1.1.0', 10)

    def package(self, extra=None):
        with ZipFile(self.archive, 'w') as z:
            for key, data in self.fixture.items():
                info = ZipInfo(m.APP + '/Contents/' + key)
                info.external_attr = (0o100755 if key == m.EXE else 0o100644) << 16
                z.writestr(info, data)
            if extra:
                info = ZipInfo(extra[0])
                info.external_attr = extra[1] << 16
                z.writestr(info, b'do not extract')
        return sha256(self.archive.read_bytes()).hexdigest()

    def stage(self):
        with patch.object(m, '_trust', return_value=None), patch.object(m, '_probe'):
            return m._stage(self.app, self.archive, '1.1.0', 10, self.package(), self.folder)

    def test_source_tree_does_not_qualify_as_an_installed_mac_app(self):
        self.assertFalse(m.is_supported())
        with self.assertRaises(ValueError):
            m.prepare(self.archive, '1.1.0', 10, '00'*32)

    def test_unsafe_paths_links_modes_and_aliases(self):
        for i, (name, mode) in enumerate((
            ('../outside', 0o100644), ('Other.app/file', 0o100644),
            (m.APP + '/Contents/../../outside', 0o100644),
            (m.APP + '/Contents/Resources/outsidelink', 0o120777),
            (m.APP + '/Contents/info.plist', 0o100644),
            (m.APP + '/Contents/Resources/run', 0o100755),
            (m.APP + r'/Contents/Resources/..\outside', 0o100644)
        )):
            with self.subTest(name=name), self.assertRaises(ValueError):
                m._extract(self.archive, self.folder / str(i), self.package((name, mode)))
        self.assertFalse((self.home / 'outside').exists())

    def test_corruption_downgrade_and_wrong_build_rejected_before_execution(self):
        digest = self.package()
        with patch.object(m, '_probe') as probe:
            for version, build, checksum in [('1.1.0', 10, '00'*32), ('1.0.0', 7, digest),
                                             ('0.9.9', 89, digest), ('1.1.0', 11, digest)]:
                with self.assertRaises(ValueError):
                    m._stage(self.app, self.archive, version, build, checksum, self.folder)
            probe.assert_not_called()

    def test_wrong_architecture_and_resource_tampering(self):
        for i, target in enumerate((m.EXE, 'Resources/web/hub/version.js', 'Info.plist')):
            self.fixture = files('1.1.0', 10)
            if target == 'Info.plist':
                info = plistlib.loads(self.fixture[target])
                info['CFBundleIdentifier'] = 'example.other'
                self.fixture[target] = plistlib.dumps(info)
            else:
                self.fixture[target] = b'wrong'
            with self.assertRaises(ValueError):
                m._stage(self.app, self.archive, '1.1.0', 10, self.package(), self.folder / str(i))

    def test_rejects_a_different_team_before_startup(self):
        with patch.object(m, '_trust', side_effect=[b'TEAM1', b'TEAM2']), patch.object(m, '_probe') as probe:
            with self.assertRaisesRegex(ValueError, 'publisher'):
                m._stage(self.app, self.archive, '1.1.0', 10, self.package(), self.folder)
            probe.assert_not_called()

    def test_stage_is_pinned_after_download_is_removed(self):
        requested, pin = self.stage()
        self.archive.unlink()
        binary = self.candidate / 'Contents' / m.EXE
        binary.write_bytes(binary.read_bytes()[:-1] + b'X')
        with patch.object(m, '_exchange') as exchange, self.assertRaises(ValueError):
            m._install(self.app, self.candidate, requested, pin)
        exchange.assert_not_called()
        self.assertEqual(m._identity(self.app), (1, 0, 0, 7))

    def test_rollback_relaunch_and_upgrade_keep_separate_profile(self):
        requested, pin = self.stage()
        profile = self.home / 'private-data'
        profile.write_bytes(b'synthetic')

        def fake_swap(app, candidate):
            held = self.home / 'held'
            app.rename(held)
            candidate.rename(app)
            held.rename(candidate)

        with patch.object(m, '_trust'), patch.object(m, '_probe'), \
             patch.object(m, '_exchange', fake_swap), \
             patch.object(m, '_launch', side_effect=[OSError('open failed'), None, None]) as launch:
            with self.assertRaisesRegex(OSError, 'open failed'):
                m._install(self.app, self.candidate, requested, pin)
            self.assertEqual(m._identity(self.app), (1, 0, 0, 7))
            self.assertEqual(launch.call_count, 2)
            m._install(self.app, self.candidate, requested, pin)
        self.assertEqual(m._identity(self.app), requested)
        self.assertEqual(m._identity(self.candidate), (1, 0, 0, 7))
        self.assertEqual(profile.read_bytes(), b'synthetic')

    def test_only_native_confirmation_arms_the_exchange(self):
        for confirm in (False, True):
            requested, pin = self.stage()
            reader, writer = os.pipe()
            self.addCleanup(os.close, reader)
            if confirm:
                with patch.object(m, '_confirmation', writer):
                    m.confirm_restart()
                    m.confirm_restart()
            else:
                os.close(writer)
            with (self.app / 'Contents/Info.plist').open('rb') as lock, \
                 patch.object(m, '_installed', return_value=self.app), \
                 patch.object(os, 'geteuid', return_value=self.folder.stat().st_uid, create=True), \
                 patch.object(m.stat, 'S_IMODE', return_value=0o700), \
                 patch.object(m, '_running', return_value=False), patch.object(m, '_install') as install:
                m._finish(str(self.folder), 100, 101, lock.fileno(), reader, requested, pin)
                self.assertEqual(install.called, confirm)
                self.assertEqual(self.folder.exists(), confirm)
            self.folder.mkdir(exist_ok=True, mode=0o700)
