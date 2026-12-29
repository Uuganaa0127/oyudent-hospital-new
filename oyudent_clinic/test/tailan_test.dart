import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/attendance_model.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/records.dart';
import 'package:oyudent_clinic/tailan/editor.dart';
import 'package:oyudent_clinic/tailan/register.dart';
import 'package:oyudent_clinic/tailan/report.dart';
import 'package:oyudent_clinic/tailan/tailan.dart';

final anchor = DateTime(2026, 12, 31, 23, 58);
final period = ReportPeriod(anchor);
final sample = Clinic(
  [
    Patient(
      1,
      'Internal sample',
      '12345678',
      gender: 'Female',
      birthDate: DateTime(2014, 12, 31),
    ),
    const Patient(2, 'Excluded person', '87654321'),
  ],
  [
    Visit(
      1,
      1,
      'Dr. Anu',
      'Private description',
      DateTime(2026, 11, 30),
      30,
      Stage.finished,
      startedAt: anchor,
      examined: const [11, 11, 12],
    ),
    Visit(
      2,
      1,
      'Dr. Anu',
      'Private description',
      DateTime(2026, 12, 1),
      30,
      Stage.finished,
    ),
    Visit(3, 2, 'Dr. Anu', 'Service', anchor, 30, Stage.cancelled),
    Visit(4, 2, 'Dr. Anu', 'Service', anchor, 30, Stage.booked),
    Visit(5, 2, 'Dr. Anu', 'Service', anchor, 30, Stage.arrived),
    Visit(6, 2, 'Dr. Anu', 'Service', DateTime(2027), 30, Stage.finished),
  ],
  branchId: 10,
  entries: [
    ToothEntry(
      1,
      1,
      11,
      1,
      'Service',
      100,
      'Private material',
      'LOT',
      'Secret',
      'Dr. Anu',
      anchor,
      visitId: 1,
    ),
    ToothEntry(
      2,
      1,
      11,
      1,
      'Service',
      100,
      'Private material',
      'LOT',
      'Secret',
      'Dr. Anu',
      anchor,
    ),
  ],
);

const first = Classification(
  kind: DentalKind.general,
  initial: true,
  rehabilitated: false,
  icd: 'K02.1',
  dmf: {'decayed'},
  actions: {'caries'},
);
const revised = Classification(
  kind: DentalKind.prevention,
  initial: false,
  rehabilitated: true,
  icd: 'Z01.2',
  dmf: {'filled'},
  actions: {'sealant', 'fluoride'},
);

class _TestSession extends HospitalSession {
  _TestSession(int id) {
    role = 'admin';
    scopes = {'team'};
    branch = id;
    branchName = id == 1 ? 'Central' : 'West';
    branches = [
      {'id': 1, 'name': 'Central'},
      {'id': 2, 'name': 'West'},
    ];
  }
  @override
  HospitalSession atBranch(int id) => _TestSession(id);
  @override
  Future<String> read() async =>
      (branch == 1 ? Clinic.demo(DateTime.now()) : const Clinic([], []))
          .encode();
}

Widget page(ClinicStore store) => MaterialApp(
  theme: clinicTheme(),
  home: Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Tailan(store: store),
    ),
  ),
);

void main() {
  testWidgets('Annual resources preserve missing counts separately from zero', (
    tester,
  ) async {
    final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
    await tester.pumpWidget(page(store));
    await tester.tap(find.text('Annual'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('31 December  /  Resources'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('dentists')), '4');
    await tester.enterText(find.byKey(const ValueKey('assistants')), '0');
    await tester.tap(find.text('Save census'));
    await tester.pumpAndSettle();
    final year = ReportPeriod(DateTime.now(), annual: true);
    final r = ClinicReport(store.clinic, year);
    expect(r.census?['dentists'], 4);
    expect(r.census?['assistants'], 0);
    expect(r.census?['nurses'], isNull);
    expect(
      r.lines.where((line) => line.section.startsWith('Missing count')).length,
      5,
    );
    expect(ClinicReport(store.clinic, year.move(-1)).census, isNull);
    expect(
      ClinicReport(store.clinic, ReportPeriod(DateTime.now())).census,
      isNull,
    );
    expect(tester.takeException(), isNull);
  });

  test(
    'Calendar periods include leap days and roll into the following year',
    () {
      final leap = ReportPeriod(DateTime(2024, 2, 1));
      expect(leap.includes(DateTime(2024, 2, 29, 23, 59)), isTrue);
      expect(leap.includes(DateTime(2024, 3)), isFalse);
      expect(leap.due, DateTime(2024, 3, 2));
      expect(period.due, DateTime(2027, 1, 2));
      expect(period.move(1).key, '2027-01');
      final year = ReportPeriod(anchor, annual: true);
      expect(year.start, DateTime(2026));
      expect(year.due, DateTime(2027, 1, 10));
      expect(year.move(-1).key, '2025');
    },
  );

  test(
    'Only completed visits, actual dates, visit ages and shift starts count',
    () {
      final clinic = recordShift(
        sample,
        dentist: 'Dr. Anu',
        start: anchor,
        end: DateTime(2027, 1, 1, 0, 28),
        reason: 'Test',
        now: DateTime(2027, 1, 2),
      );
      final r = ClinicReport(clinic, period);
      expect(r.branchId, 10);
      expect(r.visits.map((e) => e.visit.id), [1, 2]);
      expect(r.visits.map((e) => e.age), [Group.twelve, Group.other]);
      expect(r.unique, {1});
      expect(r.examined, 2);
      expect(r.openVisits, 1);
      expect(r.unlinked, 1);
      expect(r.treatments, 1);
      expect(r.shiftDoctors, {'Dr. Anu'});
      expect(r.shiftMinutes, 30);
      expect(r.pending, 2);
      expect(ClinicReport(clinic, period.move(1)).shiftMinutes, 0);
    },
  );

  test(
    'Latest classification wins and CSV excludes patient and chart data',
    () {
      var clinic = first.append(sample, sample.visit(1));
      clinic = revised.append(clinic, clinic.visit(1));
      final r = ClinicReport(Clinic.decode(clinic.encode()), period);
      expect(r.visits.first.history.length, 2);
      expect(r.codes, {'Z01.2': 1});
      expect(r.actions[(DentalKind.prevention, 'sealant')], 1);
      expect(r.flags, {'filled': 1});
      expect(r.rehabilitated, {1});
      expect(r.classified, 1);
      expect(r.pending, 1);
      final csv = utf8.decode(r.csv('  =DANGER, "clinic"'));
      expect(csv, contains("\u0027=DANGER, \"\"clinic\"\""));
      expect(csv, contains('Z01.2'));
      expect(csv, contains('not submitted'));
      expect(csv, contains('2027-01-02'));
      for (final name in [
        'Internal sample',
        '12345678',
        'Private',
        'Secret',
        'LOT',
        'Dr. Anu',
        'K02.1',
      ]) {
        expect(csv, isNot(contains(name)));
      }
    },
  );

  test('Invalid tags, codes and uncompleted visits cannot be saved', () {
    expect(() => first.append(sample, sample.visit(3)), throwsFormatException);
    for (final invalid in [
      const Classification(
        kind: DentalKind.child,
        initial: true,
        rehabilitated: null,
        icd: '=1',
      ),
      const Classification(
        kind: DentalKind.surgery,
        initial: true,
        rehabilitated: null,
        icd: 'K02',
        actions: {'aligner'},
      ),
    ]) {
      expect(
        () => invalid.append(sample, sample.visit(1)),
        throwsFormatException,
      );
    }
  });

  testWidgets(
    'An administrator can inspect a different branch without switching the host',
    (tester) async {
      final session = _TestSession(1);
      final store = ClinicStore(
        Clinic.demo(DateTime.now()).copy(branchId: 1),
        (_) async {},
        session: session,
      );
      await tester.pumpWidget(page(store));
      expect(find.text('Central'), findsOneWidget);
      await tester.tap(find.text('Central'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('West').last);
      await tester.pumpAndSettle();
      expect(find.text('No completed visits in this period.'), findsOneWidget);
      expect(store.clinic.visits, isNotEmpty);
      expect(session.branch, 1);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Reception cannot access reports', (tester) async {
    final session = _TestSession(1)..role = 'reception';
    final store = ClinicStore(
      Clinic.demo(DateTime.now()),
      (_) async {},
      session: session,
    );
    await tester.pumpWidget(page(store));
    expect(find.text('Export draft CSV'), findsNothing);
    expect(find.text('Completed visits'), findsNothing);
  });

  testWidgets('Classify a demo visit in the worksheet', (tester) async {
    final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
    await tester.pumpWidget(page(store));
    final classify = find.widgetWithText(OutlinedButton, 'Classify');
    await tester.ensureVisible(classify);
    await tester.tap(classify);
    await tester.pumpAndSettle();
    expect(find.byType(ReviewVisit), findsOneWidget);
    await tester.tap(find.byType(DropdownButtonFormField<DentalKind>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('General dentistry').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<bool>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Initial').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField), 'k02.1');
    await tester.tap(find.text('Save entry'));
    await tester.pumpAndSettle();
    expect(store.clinic.rows('tailan').single['icd'], 'K02.1');
    expect(tester.takeException(), isNull);
  });

  testWidgets('Narrow Mongolian layout and annual worksheet', (tester) async {
    tester.view.physicalSize = const Size(320, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    clinicLanguage.setLocale(const Locale('mn'));
    addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
    final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
    await tester.pumpWidget(page(store));
    await tester.tap(find.text('Жилээр'));
    await tester.pumpAndSettle();
    expect(find.textContaining('1 сарын 10'), findsOneWidget);
    final details = find.text('Экспортын нэгтгэл');
    await tester.ensureVisible(details);
    await tester.tap(details);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
