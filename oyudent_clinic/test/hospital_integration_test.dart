import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/attendance_model.dart';
import 'package:oyudent_clinic/hospital/care_model.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/supplies_model.dart';
import 'package:oyudent_clinic/hospital/supplies_transfer.dart';
import 'package:oyudent_clinic/hospital/twin.dart';

String _testPython() {
  final override = Platform.environment['OYUDENT_TEST_PYTHON']?.trim();
  if (override != null && override.isNotEmpty) return override;
  if (!Platform.isWindows) return 'python3';
  final bundled = File('../tooth-ai/runtime/python.exe').absolute;
  return bundled.existsSync() ? bundled.path : 'python';
}

// Let the OS choose the port. The child also shuts down on EOF if the runner
// exits early. Never launch the CLI or open the user's hospital database.
const _server = '''
import os
import sys
from threading import Thread

# The isolated Windows runtime omits the working directory from sys.path.
sys.path.insert(0, os.getcwd())
import hospital

hospital.init(sys.argv[1])
with hospital.ThreadingHTTPServer(('127.0.0.1', 0), hospital.Handler) as server:
    server.database = sys.argv[1]
    worker = Thread(target=server.serve_forever, args=(0.05,))
    worker.start()
    print(server.server_port, flush=True)
    sys.stdin.buffer.readline()
    server.shutdown()
    worker.join()
''';

Future<String> _startServer() async {
  final dir = await Directory.systemTemp.createTemp('oyudent-hospital-');
  addTearDown(() => dir.delete(recursive: true));
  final process = await Process.start(_testPython(), [
    '-B',
    '-c',
    _server,
    '${dir.path}/test.sqlite',
  ], workingDirectory: 'server');
  final errors = process.stderr.transform(utf8.decoder).join();
  addTearDown(() async {
    try {
      await process.stdin.close();
      await process.exitCode.timeout(const Duration(seconds: 5));
    } catch (_) {
      process.kill();
      await process.exitCode;
      rethrow;
    }
  });
  final ports = await process.stdout
      .transform(utf8.decoder)
      .transform(const LineSplitter())
      .map(int.parse)
      .take(1)
      .toList()
      .timeout(const Duration(seconds: 15));
  if (ports.isEmpty) {
    fail('Could not start the temporary hospital: ${await errors}');
  }
  return 'http://127.0.0.1:${ports.single}';
}

void main() {
  test(
    'sync pulls invitations, approved doctor, and audited hours via the real shared API',
    () async {
      final base = await _startServer();
      final admin = HospitalSession(base: base);
      final peer = HospitalSession(base: base);
      final doctor = HospitalSession(base: base);
      final password = base64Url.encode(
        List.generate(24, (_) => Random.secure().nextInt(256)),
      );
      await admin.signIn(
        'owner',
        password,
        seed: Clinic.demo(DateTime.now()).encode(),
      );
      await peer.signIn('owner', password);
      final manager = await ClinicStore.shared(admin);
      final remote = await ClinicStore.shared(peer);
      manager.autoSync.value = true;
      remote.autoSync.value = true;
      final original = manager.clinic.doctorIds;
      final result = await admin.call('doctor-requests', {
        'name': 'New dentist',
        'user': 'new.dentist',
        'specialty': 'Test',
        'room': 'Trial room',
      });
      final code = result['code'] as String;
      await remote.pollChanges(canApply: () => true);
      expect(peer.doctorRequests.single['status'], 'pending');
      expect(remote.clinic.doctorIds, original);
      final preview = await doctor.call('doctor-invitation/preview', {
        'code': code,
      });
      expect(preview['request']['branchName'], admin.branchName);
      await doctor.call('doctor-invitation/respond', {
        'code': code,
        'password': password,
        'decision': 'approved',
      });
      await doctor.signIn('new.dentist', password);
      final clinician = await ClinicStore.shared(doctor);
      expect(clinician.can('hr'), isFalse);
      await manager.pollChanges(canApply: () => true);
      expect(admin.doctorRequests.single['status'], 'approved');
      final id = manager.clinic.doctorIds.last;
      expect(doctor.doctorId, id);
      expect(clinician.clinic.visits, isEmpty);
      expect(manager.clinic.doctor(id).name, 'New dentist');
      final shiftDay = DateTime(2025, 1, 20, 8);
      await manager.update(
        (clinic) => recordShift(
          clinic,
          dentist: id,
          start: shiftDay,
          end: shiftDay.add(const Duration(hours: 9)),
          reason: 'Original entry',
        ),
      );
      await remote.pollChanges(canApply: () => true);
      final previously = DoctorShift(remote.clinic.rows('attendance').single);
      await remote.update(
        (clinic) => recordShift(
          clinic,
          dentist: id,
          previous: previously,
          start: shiftDay.add(const Duration(minutes: 15)),
          end: shiftDay.add(const Duration(hours: 9, minutes: 45)),
          reason: 'Corrected times',
        ),
      );
      await manager.pollChanges(canApply: () => true);
      final hours = doctorHours(manager.clinic, shiftDay)[id]!;
      expect(hours.minutes, 570);
      expect(hours.overtime, 90);
      expect(hours.shifts.single.history.length, 2);
      await clinician.refresh();
      expect(clinician.clinic.rows('attendance'), isEmpty);
      for (final session in [admin, peer, doctor]) {
        await session.logout();
      }
    },
  );
  test(
    'A linked doctor can load another chair’s patient files, reception cannot',
    () async {
      final base = await _startServer();
      final admin = HospitalSession(base: base);
      final doctor = HospitalSession(base: base);
      final front = HospitalSession(base: base);
      final random = Random.secure();
      String password() =>
          base64Url.encode(List.generate(24, (_) => random.nextInt(256)));
      await admin.signIn(
        'owner',
        password(),
        seed: Clinic.demo(DateTime.now()).encode(),
      );
      final invite = await admin.call('doctor-requests', {
        'name': 'Second chair',
        'user': 'chair.two',
      });
      final secret = password();
      final approval = await doctor.call('doctor-invitation/respond', {
        'code': invite['code'],
        'password': secret,
        'decision': 'approved',
      });
      await doctor.signIn('chair.two', secret);
      final deskPassword = password();
      await admin.call('account', {
        'user': 'front.desk',
        'password': deskPassword,
        'role': 'reception',
        'branch': admin.branch,
      });
      await front.signIn('front.desk', deskPassword);
      final uploader = await ClinicStore.shared(admin);
      final reader = await ClinicStore.shared(doctor);
      final desk = await ClinicStore.shared(front);
      expect(doctor.doctorId, approval['doctorId'] as String);

      // Reuse the case and file names across charts to detect a patient mix-up.
      // These synthetic payloads exercise file transport, not image decoding.
      final patient = uploader.clinic.patients.last.id;
      final other = uploader.clinic.patients.first.id;
      final payloads = {
        (other, AttachmentKind.cbct, 'slice.dcm'): [99, 1, 2],
        (patient, AttachmentKind.cbct, 'slice.dcm'): [0, 255, 10, 7],
        (patient, AttachmentKind.photo, 'photo.png'): [137, 80, 78, 71, 0],
      };
      for (final item in payloads.entries) {
        final (id, kind, name) = item.key;
        await savePatientFiles(uploader, id, 'Baseline', kind, [
          XFile.fromData(
            Uint8List.fromList(item.value),
            name: name,
            path: name,
          ),
        ]);
      }
      expect(reader.clinic.rows('files'), isEmpty);
      await reader.refresh();
      await desk.refresh();
      expect(desk.clinic.rows('files'), isEmpty);
      final files = reader.clinic.rows('files');
      expect(files, hasLength(payloads.length));
      for (final item in payloads.entries) {
        final (id, kind, name) = item.key;
        final row = files.singleWhere(
          (f) =>
              f['patient'] == id &&
              f['case'] == 'Baseline' &&
              f['kind'] == kind.name &&
              f['name'] == name,
        );
        final blob = row['blob'] as String;
        expect(await reader.readBlob(blob), orderedEquals(item.value));
        await expectLater(desk.readBlob(blob), throwsFormatException);
      }
      for (final session in [admin, doctor, front]) {
        await session.logout();
      }
    },
  );
  test(
    'Shared clinic saves care, scans, prescriptions and payments across staff accounts',
    () async {
      final base = await _startServer();
      final random = Random.secure();
      String password() =>
          base64Url.encode(List.generate(24, (_) => random.nextInt(256)));
      final owner = HospitalSession(base: base);
      expect((await owner.call('status'))['setup'], isTrue);
      await owner.signIn(
        'owner',
        password(),
        seed: Clinic.demo(DateTime.now()).encode(),
      );
      final main = await ClinicStore.shared(owner);
      expect(main.can('team'), isTrue);
      final otherVisits = main.clinic.visits;
      final now = DateTime.now();
      final nextWeek = now.add(const Duration(days: 7));

      Future<ClinicStore> account(String role, {int? patient}) async {
        final secret = password();
        final name = 'integration-$role';
        await owner.call('account', {
          'user': name,
          'password': secret,
          'role': role,
          'branch': main.clinic.branchId,
          if (role == 'patient') 'patient': patient,
        });
        final session = HospitalSession(base: base);
        await session.signIn(name, secret);
        return ClinicStore.shared(session);
      }

      await owner.call('branch', {'name': 'West clinic'});
      final doctor = await account('doctor');
      final login = doctor.session!;
      expect(login.doctorId, isNull);
      expect(doctor.clinic.visits, isEmpty);
      await owner.call('doctor-requests', {
        'name': 'Assigned dentist',
        'user': login.user,
      });
      await doctor.refresh();
      final invitation = login.doctorRequests.single;
      expect(invitation['mode'], 'inbox');
      expect(login.doctorId, isNull);
      final approval = await login.call('doctor-requests/respond', {
        'id': invitation['id'],
        'decision': 'approved',
      });
      await doctor.refresh();
      final dentist = approval['doctorId'] as String;
      expect(login.doctorId, dentist);
      expect(doctor.clinic.doctor(dentist).name, 'Assigned dentist');
      expect(doctor.clinic.visits, isEmpty);

      final front = await account('reception');
      expect(front.can('billing'), isFalse);
      expect(front.can('portal'), isFalse);
      expect(front.can('records'), isFalse);
      await front.update((c) => c.register('Туршилт', '0000 0012'));
      final patient = front.clinic.patients.last.id;
      await front.update(
        (c) => c.book(
          patient,
          dentist,
          c.catalog.first.name,
          DateTime(now.year, now.month, now.day, 10),
          30,
        ),
      );
      final visit = front.clinic.visits.singleWhere(
        (v) => v.dentist == dentist,
      );
      await doctor.refresh();
      expect(doctor.clinic.visits.single.id, visit.id);
      expect(doctor.clinic.visits.single.stage, Stage.booked);
      await front.update((c) => c.change(visit.id, Stage.arrived, at: now));
      await expectLater(
        main.update((c) => c.register('Stale record', '0000 0013')),
        throwsFormatException,
      );
      expect(main.clinic.searchPatients('Stale record'), isEmpty);

      final stock = await account('stock');
      await stock.update(
        (c) => addStockLot(
          c,
          material: 'Resin',
          lot: 'A1',
          unit: 'capsule',
          quantity: 8,
          minimum: 2,
          expiry: nextWeek,
          received: now,
        ),
      );

      doctor.autoSync.value = true;
      await doctor.pollChanges(canApply: () => true);
      expect(login.doctorId, dentist);
      expect(doctor.clinic.visits.single.id, visit.id);
      expect(doctor.clinic.visits.single.stage, Stage.arrived);
      expect(doctor.can('records'), isTrue);
      expect(doctor.can('billing'), isFalse);
      await doctor.update((c) => c.startTreatment(visit.id, at: now));
      await front.refresh();
      final inChair = front.clinic.visit(visit.id);
      expect(inChair.inTreatment, isTrue);
      expect(inChair.startedAt, isNull);
      expect(inChair.examined, isEmpty);
      await doctor.update(
        (c) => c.recordTooth(
          patient: patient,
          dentist: dentist,
          tooth: 21,
          serviceId: 3,
          date: now,
          visitId: visit.id,
          material: 'Resin',
          lot: 'A1',
          units: 2,
          note: 'Synthetic entry',
        ),
      );
      await doctor.update(
        (c) => c.change(
          visit.id,
          Stage.finished,
          at: now.add(const Duration(minutes: 10)),
        ),
      );
      await front.refresh();
      expect(front.clinic.visit(visit.id).inTreatment, isFalse);
      expect(front.clinic.visit(visit.id).stage, Stage.finished);
      expect(front.clinic.visit(visit.id).examined, isEmpty);
      await doctor.update(
        (c) => c.putRow('history', {
          'patient': patient,
          'author': c.actor,
          'case': 'Baseline',
          'tooth': 21,
          'category': 'Progress note',
          'text': 'Synthetic history',
          'date': now.toUtc().toIso8601String(),
          'createdAt': now.toUtc().toIso8601String(),
        }),
      );

      // These small synthetic payloads test transport only, without a scanner.
      final mesh = Uint8List(134);
      ByteData.sublistView(mesh).setUint32(80, 1, Endian.little);
      XFile scan(String name, Uint8List bytes) =>
          XFile.fromData(bytes, path: name, name: name);
      await savePatientFiles(doctor, patient, 'Baseline', AttachmentKind.cbct, [
        scan('1.dcm', Uint8List.fromList([1, 2])),
        scan('2.dcm', Uint8List.fromList([3, 4])),
      ]);
      await savePatientFiles(
        doctor,
        patient,
        'Baseline',
        AttachmentKind.upper,
        [scan('upper.stl', mesh)],
      );
      final original = doctor.clinic.rows('files').last['blob'] as String;
      final labCopy = await doctor.saveBlob(await doctor.readBlob(original));
      expect(labCopy, isNot(original));
      await doctor.update(
        (c) => prescribeLab(
          c,
          patient: patient,
          dentist: dentist,
          tooth: 21,
          lab: 'Example lab',
          work: 'Ceramic crown',
          due: nextWeek,
          attachment: (
            blob: labCopy,
            filename: 'upper.stl',
            sha256: stlDigest(mesh),
          ),
        ),
      );
      await doctor.update(
        (c) => c.savePlan(
          patient: patient,
          dentist: dentist,
          title: 'Two visits',
          lines: const [
            {'phase': 1, 'tooth': 21, 'serviceId': 3, 'amount': 120000},
          ],
        ),
      );
      await doctor.update(
        (c) => c.reviewPlan(
          patient: patient,
          id: 1,
          approved: true,
          note: 'Internal review',
        ),
      );

      final lab = await account('lab');
      expect(lab.clinic.rows('files'), isEmpty);
      await expectLater(lab.readBlob(original), throwsFormatException);
      expect(await lab.readBlob(labCopy), orderedEquals(mesh));
      await lab.update((c) => updateLabStage(c, 1, 'In production'));

      await stock.refresh();
      expect(stock.clinic.patients, isEmpty);
      expect(stock.clinic.rows('stock').single['quantity'], 6);
      expect(stock.clinic.rows('usage').last.containsKey('patient'), isFalse);
      await stock.update((c) => changeStock(c, 1, 2, kind: 'Receive', on: now));

      final billing = await account('billing');
      expect(
        billing.clinic.rows('plans').single.containsKey('history'),
        isFalse,
      );
      await billing.update(
        (c) => c.issueInvoice(
          patient: patient,
          planId: 1,
          count: 3,
          firstDue: nextWeek,
        ),
      );
      await billing.update(
        (c) => c.recordPayment(
          patient: patient,
          invoiceId: 1,
          amount: 40000,
          method: 'Card',
          reference: 'Internal reference',
        ),
      );
      await billing.update(
        (c) => c.addReminder(
          patient: patient,
          due: nextWeek,
          message: 'Follow-up',
        ),
      );
      final portal = await account('patient', patient: patient);
      expect(portal.clinic.patients.single.id, patient);
      expect(portal.clinic.entries, isEmpty);
      expect(portal.clinic.rows('payments').single['amount'], 40000);
      expect(
        portal.clinic.rows('payments').single.containsKey('reference'),
        isFalse,
      );
      expect(portal.clinic.rows('reminders').single['message'], 'Follow-up');
      await expectLater(portal.update((c) => c), throwsFormatException);

      await main.refresh();
      expect(main.clinic.visit(visit.id).stage, Stage.finished);
      expect(main.clinic.visits, hasLength(otherVisits.length + 1));
      for (final other in otherVisits) {
        expect(main.clinic.visit(other.id).toJson(), other.toJson());
      }
      expect(main.clinic.rows('lab').single['stage'], 'In production');
      expect(main.clinic.rows('usage')[1]['patient'], patient);
      expect(
        main.clinic.rows('payments').single['reference'],
        'Internal reference',
      );
      final westId =
          owner.branches.singleWhere((b) => b['name'] == 'West clinic')['id']
              as int;
      final west = await ClinicStore.shared(owner.atBranch(westId));
      expect(west.clinic.searchPatients('Туршилт'), hasLength(1));
      expect(west.clinic.rows('history').single['text'], 'Synthetic history');
      expect(west.clinic.rows('files'), hasLength(3));
      expect(await west.readBlob(original), orderedEquals(mesh));
      await expectLater(west.readBlob(labCopy), throwsFormatException);
      expect(west.clinic.visits, isEmpty);
      expect(west.clinic.entries, isEmpty);
      for (final table in [
        'stock',
        'usage',
        'lab',
        'invoices',
        'payments',
        'plans',
      ]) {
        expect(west.clinic.rows(table), isEmpty, reason: table);
      }
      await owner.logout();
      await expectLater(west.refresh(), throwsFormatException);
    },
    timeout: const Timeout(Duration(minutes: 2)),
  );
}
