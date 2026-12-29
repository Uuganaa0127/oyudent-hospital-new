import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/dashboard.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/records.dart';
import 'package:oyudent_clinic/tooth_chart.dart';

class _DoctorSession extends HospitalSession {
  _DoctorSession(String id) {
    user = 'dentist.login';
    role = 'doctor';
    branchName = 'Test branch';
    doctorId = id;
    scopes = {
      'schedule',
      'patients',
      'records',
      'care',
      'stock',
      'lab',
      'dashboard',
      'assistant',
    };
  }

  @override
  Future<void> logout() async {}

  @override
  Future<RowData> call(String path, [RowData? data]) async {
    expect(path, 'state');
    return {
      'revision': 2,
      'doctorId': 'member-2',
      'branches': [
        {'id': branch, 'name': branchName},
      ],
      'events': [],
      'accounts': [],
      'clinic': jsonDecode(_branch().encode()),
    };
  }
}

// Include another dentist's appointments in the fixture even though the API
// filters them. Identical display names must never merge the two schedules.
Clinic _branch() {
  final now = DateTime.now();
  DateTime at(int offset, int hour) =>
      DateTime(now.year, now.month, now.day + offset, hour);
  return Clinic(
    const [
      Patient(1, 'Earlier arrival', '00000001'),
      Patient(2, 'Waiting patient', '00000002'),
      Patient(3, 'Today booking', '00000003'),
      Patient(4, 'Tomorrow booking', '00000004'),
      Patient(5, 'Other arrival', '00000005'),
      Patient(6, 'Other booking', '00000006'),
    ],
    [
      Visit(
        12,
        2,
        'member-2',
        'Cleaning',
        at(0, 9),
        30,
        Stage.arrived,
        checkedInAt: now.subtract(const Duration(minutes: 5)).toUtc(),
      ),
      Visit(
        11,
        1,
        'member-2',
        'Consultation',
        at(-1, 16),
        30,
        Stage.arrived,
        checkedInAt: at(-1, 16).toUtc(),
      ),
      Visit(13, 3, 'member-2', 'Restoration', at(0, 12), 30, Stage.booked),
      Visit(14, 4, 'member-2', 'Cleaning', at(1, 11), 30, Stage.booked),
      Visit(15, 5, 'member-1', 'Consultation', at(0, 9), 30, Stage.arrived),
      Visit(16, 6, 'member-1', 'Cleaning', at(0, 12), 30, Stage.booked),
    ],
    doctors: const [
      Doctor('member-1', 'Dr. Test', room: 'Room A'),
      Doctor('member-2', 'Dr. Test', room: 'Room B'),
    ],
    branchId: 1,
  );
}

void main() {
  Future<ClinicStore> open(
    WidgetTester t, {
    double width = 1280,
    String id = 'member-2',
    String language = 'en',
  }) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = Size(width, 840);
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    clinicLanguage.setLocale(Locale(language));
    addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
    final store = ClinicStore(
      _branch(),
      (_) async {},
      session: _DoctorSession(id),
    );
    await t.pumpWidget(ClinicApp(store: store));
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    return store;
  }

  Future<void> press(WidgetTester t, Finder finder) async {
    await t.ensureVisible(finder.first);
    await t.pumpAndSettle();
    await t.tap(finder.first);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  Finder queue(int visit) => find.byKey(ValueKey('queue-$visit'));

  void expectOwnSchedule() {
    expect(find.textContaining('Other arrival'), findsNothing);
    expect(find.textContaining('Other booking'), findsNothing);
    expect(queue(15), findsNothing);
    for (final label in [
      'Management',
      'Clinic calendar',
      'Book appointment',
      'Register patient',
      'Check in',
      'Assistant',
      'Hospital',
    ]) {
      expect(find.text(tr(label)), findsNothing);
    }
  }

  for (final (width, language) in [(1280.0, 'en'), (375.0, 'mn')]) {
    testWidgets(
      'doctor has a personal schedule and persistent queue at $width',
      (t) async {
        await open(t, width: width, language: language);
        for (final label in [
          'My day',
          'My schedule',
          'Waiting patients',
          'Clinical tools',
        ]) {
          if (language == 'mn') expect(tr(label), isNot(label));
          expect(find.textContaining(tr(label)), findsWidgets);
        }
        expectOwnSchedule();
        expect(find.textContaining('Today booking'), findsWidgets);
        expect(find.textContaining('Tomorrow booking'), findsNothing);
        expect(
          t.getTopLeft(queue(11)).dy,
          lessThan(t.getTopLeft(queue(12)).dy),
        );
        await press(t, find.byTooltip(tr('Next day')));
        expect(find.textContaining('Today booking'), findsNothing);
        expect(find.textContaining('Tomorrow booking'), findsWidgets);
        expect(queue(11), findsOneWidget);
        expect(queue(12), findsOneWidget);
        expectOwnSchedule();
        await press(t, find.byTooltip(tr('Previous day')));
        expect(find.textContaining('Today booking'), findsWidgets);
        await press(t, find.byKey(const ValueKey('schedule-13')));
        expect(find.byType(AlertDialog), findsOneWidget);
        expect(find.text(tr('Check in')), findsNothing);
        expect(find.text(tr('Cancel visit')), findsNothing);
        await press(t, find.text(tr('Close')));
      },
    );
  }

  testWidgets('waiting patient opens the assigned chart through completion', (
    t,
  ) async {
    final store = await open(t);
    await press(t, queue(12));
    final chart = t.widget<ToothChart>(find.byType(ToothChart));
    expect(chart.visitId, 12);
    expect(chart.patient.id, 2);
    await press(t, find.text('Start treatment'));
    final started = store.clinic.visit(12).startedAt;
    expect(started, isNotNull);
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.textContaining('In treatment'), findsWidgets);
    expectOwnSchedule();
    await press(t, queue(12));
    expect(find.text('Start treatment'), findsNothing);
    await press(t, find.text('Mark examined'));
    await press(t, find.text('Complete visit'));
    await t.pageBack();
    await t.pumpAndSettle();
    final done = store.clinic.visit(12);
    expect(done.stage, Stage.finished);
    expect(done.startedAt, started);
    expect(done.endedAt, isNotNull);
    expect(done.examined, [11]);
    expect(queue(12), findsNothing);
    expect(queue(11), findsOneWidget);
    expect(store.clinic.visit(15).startedAt, isNull);
    expect(t.takeException(), isNull);
  });

  testWidgets('personal report never offers the branch-wide dentist selector', (
    t,
  ) async {
    await open(t);
    await press(t, find.text('Clinical tools'));
    await press(t, find.text('My activity'));
    expect(find.byType(DoctorDashboard), findsOneWidget);
    expect(find.text('All dentists'), findsNothing);
    expect(find.byType(DropdownButtonFormField<String>), findsNothing);
    expect(find.textContaining('Today booking'), findsWidgets);
    expectOwnSchedule();
  });

  testWidgets('an unknown doctor ID cannot fall back to the branch schedule', (
    t,
  ) async {
    final store = await open(t, id: 'missing');
    expect(find.text('Clinical tools'), findsNothing);
    expect(find.text('Link your doctor profile'), findsOneWidget);
    expect(find.textContaining('Today booking'), findsNothing);
    expect(queue(11), findsNothing);
    expectOwnSchedule();
    await store.refresh();
    await t.pumpAndSettle();
    expect(find.text('Clinical tools'), findsOneWidget);
    expect(queue(11), findsOneWidget);
    expectOwnSchedule();
  });
}
