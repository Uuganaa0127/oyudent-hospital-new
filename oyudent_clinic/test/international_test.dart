import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/exchange/bundle.dart';
import 'package:oyudent_clinic/exchange/exchange.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/staffing/plan.dart';
import 'package:oyudent_clinic/workspace/priorities.dart';

final day = DateTime(2026, 12, 30);
final sample = Clinic(
  [
    Patient(
      1,
      'Test One',
      '12345678',
      birthDate: DateTime(2001, 1, 2),
      medicalNotes: 'Private record',
      allergies: 'Private allergy',
    ),
    const Patient(2, 'Test Two', '88112233'),
  ],
  [
    Visit(
      1,
      1,
      'Dr. Anu',
      'Service A',
      day.add(const Duration(hours: 9)),
      30,
      Stage.booked,
    ),
    Visit(2, 1, 'Dr. Temuulen', 'Service B', day, 60, Stage.finished),
    Visit(3, 2, 'Dr. Anu', 'Service C', day, 30, Stage.arrived),
    Visit(4, 1, 'Dr. Anu', 'Cancelled visit', day, 30, Stage.cancelled),
    Visit(5, 1, 'Dr. Anu', 'Service D', day, 30, Stage.arrived),
  ],
  branchId: 1,
);

ClinicStore access(String role, {bool linked = true}) => ClinicStore(
  sample,
  (_) async {},
  session: HospitalSession()
    ..role = role
    ..user = 'test'
    ..branchName = 'Clinic A'
    ..doctorId = (role == 'doctor' && linked) ? 'Dr. Anu' : null
    ..scopes = {'records', 'schedule', 'patients', 'hr'},
);

void main() {
  test(
    'Record export defaults to one name and organization, no stable ID or notes',
    () {
      final store = access('admin');
      final text = patientBundle(store, 1);
      expect(text, contains('Test One'));
      expect(text, contains('Clinic A'));
      for (final omitted in [
        'Test Two',
        '12345678',
        'birthDate',
        'Private',
        'Appointment',
        'PT-0001',
        'Dr. Anu',
      ]) {
        expect(text, isNot(contains(omitted)));
      }
      final json = jsonDecode(text);
      expect(json['resourceType'], 'Bundle');
      expect(json['type'], 'collection');
      expect(json['entry'], hasLength(2));
      expect(
        jsonDecode(patientBundle(store, 1))['entry'][0]['fullUrl'],
        isNot(json['entry'][0]['fullUrl']),
      );
    },
  );

  test(
    'Each R4 reference resolves, duplicate practitioner suppressed and adjacent visits excluded',
    () {
      final text = patientBundle(
        access('admin'),
        1,
        contact: true,
        appointments: true,
      );
      expect(text, contains('12345678'));
      expect(text, contains('2001-01-02'));
      for (final value in [
        'Service C',
        'Test Two',
        'Private',
        'Cancelled visit',
      ]) {
        expect(text, isNot(contains(value)));
      }
      final rows = jsonDecode(text)['entry'] as List;
      final resources = {for (final r in rows) r['fullUrl']: r['resource']};
      expect(resources.length, rows.length);
      for (final uri in resources.keys) {
        expect(
          uri,
          matches(
            RegExp(
              r'^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
            ),
          ),
        );
      }
      expect(
        resources.values.where((r) => r['resourceType'] == 'Practitioner'),
        hasLength(2),
      );
      final apps = resources.values.where(
        (r) => r['resourceType'] == 'Appointment',
      );
      expect(
        apps.map((r) => r['status']),
        unorderedEquals(['arrived', 'fulfilled', 'booked']),
      );
      for (final a in apps) {
        expect((a['start'] as String).endsWith('Z'), isTrue);
        expect(
          DateTime.parse(
            a['end'],
          ).difference(DateTime.parse(a['start'])).inMinutes,
          a['minutesDuration'],
        );
        final types = [
          for (final p in a['participant'])
            resources[p['actor']['reference']]['resourceType'],
        ];
        expect(types, ['Patient', 'Practitioner']);
      }
      expect(
        resources[rows[1]['resource']['managingOrganization']['reference']]['resourceType'],
        'Organization',
      );
      expect(
        patientBundle(access('doctor'), 1, appointments: true),
        isNot(contains('Service B')),
      );
    },
  );

  test(
    'Account, scope and active branch are checked at export and navigation',
    () {
      final doctor = access('doctor');
      expect(Module.workforce.allowed(doctor), isFalse);
      expect(Module.exchange.allowed(doctor), isTrue);
      doctor.session!.scopes.remove('schedule');
      expect(
        () => patientBundle(doctor, 1, appointments: true),
        throwsStateError,
      );
      for (final user in [
        access('reception'),
        access('billing'),
        access('patient'),
        access('doctor', linked: false),
        access('admin')..session!.branch = 9,
      ]) {
        for (final module in [
          Module.coordination,
          Module.exchange,
          Module.workforce,
        ]) {
          expect(module.allowed(user), isFalse);
        }
        expect(() => patientBundle(user, 1), throwsStateError);
      }
    },
  );

  test(
    'Approved full-day absence overrides coverage while preserving the original shift',
    () {
      final c = sample.copy(
        tables: {
          'employees': [
            {
              'id': 7,
              'role': 'doctor',
              'doctorId': 'Dr. Anu',
              'licenseExpiry': '2027-01-02',
              'end': '2026-12-31',
            },
          ],
          'leaveRequests': [
            {
              'employee': 7,
              'status': 'approved',
              'start': '2026-12-29',
              'end': '2026-12-30',
            },
            {
              'employee': 7,
              'status': 'pending',
              'start': '2026-12-31',
              'end': '2026-12-31',
            },
          ],
          'coordination': [
            {'status': 'waiting', 'due': '2026-12-29', 'dentist': 'Dr. Anu'},
            {
              'status': 'active',
              'due': '2026-12-30',
              'dentist': 'Dr. Temuulen',
            },
            {'status': 'done', 'due': '2026-12-28', 'dentist': 'Dr. Anu'},
          ],
        },
      );
      final roster = withSharedPlan(
        c,
        day,
        'Dr. Anu',
        DoctorPlan(
          shift: RosterPeriod(480, 960),
          leave: RosterPeriod(650, 700),
        ),
      );
      expect(branchCoverage(roster, day)['Dr. Anu']!.coveredMinutes, 0);
      expect(
        branchCoverage(roster, day)['Dr. Anu']!.check(sample.visits.first),
        Coverage.onLeave,
      );
      expect(sharedPlans(roster, day)['Dr. Anu']!.coveredMinutes, 430);
      expect(approvedAbsences(roster, DateTime(2026, 12, 31)), isEmpty);
      final alerts = ClinicPriorities(c, day, includeHR: true);
      expect(
        [
          alerts.leave,
          alerts.renewals,
          alerts.open,
          alerts.dueToday,
          alerts.lateCount,
        ],
        [1, 1, 2, 1, 1],
      );
      final personal = ClinicPriorities(c, day, doctor: 'Dr. Anu');
      expect(
        [personal.open, personal.dueToday, personal.leave, personal.renewals],
        [1, 0, 0, 0],
      );
    },
  );

  testWidgets(
    'Keyboard search opens exactly one destination and escape clears',
    (t) async {
      clinicLanguage.setLocale(const Locale('en'));
      await t.pumpWidget(ClinicApp(store: ClinicStore(sample, (_) async {})));
      await t.pumpAndSettle();
      await t.tap(find.text(tr('Apps')));
      await t.pumpAndSettle();
      final field = find.byKey(const ValueKey('app-search'));
      await t.sendKeyDownEvent(LogicalKeyboardKey.metaLeft);
      await t.sendKeyEvent(LogicalKeyboardKey.keyK);
      await t.sendKeyUpEvent(LogicalKeyboardKey.metaLeft);
      await t.pumpAndSettle();
      expect(t.widget<TextField>(field).focusNode!.hasFocus, isTrue);
      await t.enterText(field, 'FHIR');
      await t.pumpAndSettle();
      expect(find.text('Record exchange'), findsOneWidget);
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(t.widget<TextField>(field).controller!.text, isEmpty);
      await t.enterText(field, 'payroll');
      await t.pumpAndSettle();
      await t.testTextInput.receiveAction(TextInputAction.search);
      await t.pumpAndSettle();
      expect(find.byType(BackButton), findsOneWidget);
      expect(t.takeException(), isNull);
    },
  );

  for (final lang in ['en', 'mn']) {
    testWidgets('Compact review and cancel the exact JSON $lang', (t) async {
      t.view.physicalSize = const Size(350, 760);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.resetPhysicalSize);
      addTearDown(t.view.resetDevicePixelRatio);
      clinicLanguage.setLocale(Locale(lang));
      addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: RecordExchange(store: access('admin'), patientId: 1),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
      final button = find.byIcon(Icons.preview_outlined);
      await t.ensureVisible(button);
      await t.tap(button);
      await t.pumpAndSettle();
      expect(find.byType(SelectableText), findsOneWidget);
      expect(
        t.widget<SelectableText>(find.byType(SelectableText)).data,
        isNot(contains('12345678')),
      );
      await t.tap(find.text(tr('Cancel')));
      await t.pumpAndSettle();
      expect(find.byType(SelectableText), findsNothing);
      expect(t.takeException(), isNull);
    });
  }
}
