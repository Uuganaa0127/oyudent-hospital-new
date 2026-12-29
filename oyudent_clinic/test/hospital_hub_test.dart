import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/scan_link.dart';

void main() {
  for (final size in [
    const Size(375, 760),
    const Size(800, 600),
    const Size(1280, 840),
  ]) {
    testWidgets('Reception, apps and hospital settings at $size', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final c = Clinic.demo(DateTime.now());
      final store = ClinicStore(
        c,
        (_) async => fail('navigation must not write data'),
      );
      await tester.pumpWidget(ClinicApp(store: store));
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.ensureVisible(f);
        await tester.pumpAndSettle();
        await tester.tap(f);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }

      const workflows = [
        'Clinical visits',
        'Patient charts',
        'Services',
        'Doctors',
        'Assistant',
        'Inventory',
        'Dental laboratory',
        'Doctor dashboard',
        'HR attendance',
      ];
      expect(find.text('Clinic calendar'), findsOneWidget);
      expect(find.text('Patients'), findsOneWidget);
      for (final label in [
        ...workflows,
        'CBCT',
        'Scan folders',
        for (final m in Module.values.where((m) => m.needsPatient)) m.label,
      ]) {
        expect(find.text(label), findsNothing);
      }

      // The demo has all permissions. The reception view still stays focused
      // on bookings, even when opening an existing patient's profile.
      await tap(find.text('Patients'));
      await tap(find.text(c.person(1).name));
      expect(find.text('Book appointment'), findsOneWidget);
      for (final m in Module.values.where((m) => m.needsPatient)) {
        expect(find.text(m.label), findsNothing);
      }
      expect(find.text('Open 3D tooth chart'), findsNothing);
      await tap(find.text('Close'));
      await tap(find.text('Hospital'));
      expect(find.text('Hospital settings'), findsOneWidget);
      expect(find.text('Shared hospital sign in'), findsOneWidget);
      for (final m in Module.values) {
        if (m.allowed(store)) expect(find.text(m.label), findsNothing);
      }
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Management'), findsNothing);
      await tap(find.text('Apps'));
      expect(find.text('Hospital workspace'), findsOneWidget);
      expect(find.text('Clinic calendar'), findsNothing);
      expect(find.text('Staff & branches'), findsNothing);
      expect(find.text('Doctor invitations'), findsNothing);
      for (final label in workflows) {
        expect(find.text(label), findsOneWidget);
      }
      for (final m in Module.values.where((m) => m.needsPatient)) {
        expect(find.text(m.label), findsOneWidget);
      }
      await tap(find.text('Patient records'));
      await tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text(c.person(1).name),
        ),
      );
      for (final m in Module.values.where((m) => m.needsPatient)) {
        await tap(find.widgetWithText(ChoiceChip, m.label));
        expect(find.textContaining('PT-0001'), findsWidgets);
        expect(find.textContaining('PT-0002'), findsNothing);
      }
      await tester.pageBack();
      await tester.pumpAndSettle();
      for (final (label, module) in const [
        ('Doctor dashboard', Module.dashboard),
        ('Inventory', Module.inventory),
        ('Dental laboratory', Module.laboratory),
        ('HR attendance', Module.attendance),
      ]) {
        expect(find.text('Hospital workspace'), findsOneWidget);
        await tap(find.text(label));
        expect(find.widgetWithText(AppBar, module.label), findsOneWidget);
        await tester.pageBack();
        await tester.pumpAndSettle();
      }
      await tap(find.text('Assistant'));
      expect(find.text('Clinic assistant'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Hospital workspace'), findsOneWidget);
      await tap(find.text('Schedule'));
      expect(find.text('Clinic calendar'), findsOneWidget);
      expect(find.text('Hospital workspace'), findsNothing);
    });
  }
  testWidgets('admin dashboard follows the active clinic data', (t) async {
    final session = HospitalSession()
      ..role = 'admin'
      ..branchName = 'Main office'
      ..scopes = {
        'hr',
        'schedule',
        'billing',
        'stock',
        'lab',
        'records',
        'team',
      };
    final store = ClinicStore(
      const Clinic(
        [],
        [],
        branchId: 1,
        tables: {
          'lab': [
            {'id': 1, 'stage': 'In production'},
            {'id': 2, 'stage': 'Fitted'},
          ],
          'stock': [
            {'quantity': 2, 'minimum': 2},
            {'quantity': 10, 'minimum': 2},
          ],
          'files': [
            {'kind': 'cbct'},
            {'kind': 'lower'},
            {'kind': 'document'},
          ],
          'invoices': [
            {'amount': 3500},
          ],
          'payments': [
            {'amount': 1200},
          ],
          'attendance': [
            {'outAt': null},
            {'outAt': '2026-12-20T18:00'},
          ],
        },
      ),
      (_) async {},
      session: session,
    );
    await t.pumpWidget(ClinicApp(store: store));
    await t.pumpAndSettle();
    expect(find.text('Management dashboard'), findsOneWidget);
    void metric(String name, String value) {
      expect(
        find.descendant(
          of: find.widgetWithText(Wrap, name),
          matching: find.text(value),
        ),
        findsOneWidget,
      );
    }

    metric('Open cases', '1');
    metric('Low stock', '1');
    metric('Outstanding', '₮2,300');
    expect(find.textContaining('Clocked in  1'), findsOneWidget);
    // Attachments can be shared between clinics. They are not branch totals.
    expect(find.textContaining('Linked scans'), findsNothing);
    await store.update(
      (clinic) => clinic.putRow('lab', {'id': 1, 'stage': 'Fitted'}),
    );
    await t.pumpAndSettle();
    metric('Open cases', '0');
  });

  testWidgets('Portal starts independently from local patient data', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(theme: clinicTheme(), home: const PortalLanding()),
    );
    expect(find.text('Patient sign in'), findsOneWidget);
    expect(find.text('Clinic calendar'), findsNothing);
    expect(find.text('Register patient'), findsNothing);
  });
  testWidgets('Shared portal only shows the assigned patient', (tester) async {
    final session = HospitalSession()
      ..patient = 2
      ..role = 'patient'
      ..scopes = {'portal'};
    final c = Clinic.demo(DateTime.now());
    final store = ClinicStore(
      c,
      (_) async => fail('Patient is read only'),
      session: session,
    );
    await tester.pumpWidget(MaterialApp(home: HospitalHub(store: store)));
    await tester.pumpAndSettle();
    expect(find.textContaining(c.person(2).chart), findsOneWidget);
    expect(find.textContaining(c.person(1).chart), findsNothing);
    expect(find.text('Management'), findsNothing);
    expect(find.text('Management dashboard'), findsNothing);
    expect(find.text('Hospital settings'), findsNothing);
    expect(find.text('Add reminder'), findsNothing);
  });
  testWidgets('A case cannot contain other patients’ attachments', (
    tester,
  ) async {
    final c = Clinic.demo(DateTime.now()).putRow('files', {
      'id': 1,
      'patient': 1,
      'kind': 'cbct',
      'blob': 'must not be read',
      'case': 'A',
    });
    final store = ClinicStore(c, (_) async {});
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: Text('test'))),
    );
    await expectLater(
      openCaseScans(
        tester.element(find.text('test')),
        store,
        2,
        c.rows('files'),
      ),
      throwsA(
        isA<FormatException>().having(
          (e) => e.message,
          'message',
          contains('patient and scan'),
        ),
      ),
    );
  });
}
