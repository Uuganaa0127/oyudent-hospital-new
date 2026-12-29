import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/attendance.dart';
import 'package:oyudent_clinic/hospital/attendance_model.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  tearDown(() => clinicLanguage.setLocale(const Locale('en')));
  const clinic = Clinic([], [], actor: 'manager');
  DateTime stamp(int day, int hour, [int minute = 0]) =>
      DateTime(2025, 1, day, hour, minute);
  Clinic add(
    Clinic c,
    DateTime start,
    DateTime? end, {
    int index = 0,
    DoctorShift? prior,
    String reason = 'Corrected log',
  }) => recordShift(
    c,
    dentist: dentists[index],
    start: start,
    end: end,
    reason: reason,
    now: stamp(34, 10),
    previous: prior,
  );

  test(
    'split and overnight shifts calculate overtime per doctor and per start day',
    () {
      var c = add(clinic, stamp(30, 8), stamp(30, 12));
      c = add(c, stamp(30, 13), stamp(30, 18, 30));
      c = add(c, stamp(31, 22), stamp(32, 5));
      c = add(c, stamp(30, 7), stamp(30, 15), index: 1);
      c = add(c, stamp(32, 8), null);
      final report = doctorHours(
        Clinic.decode(c.encode()),
        stamp(1, 0),
        monthly: true,
      );
      final hours = report[dentists.first]!;
      expect(hours.days, 2);
      expect(hours.minutes, 990);
      expect(hours.overtime, 90);
      expect(report[dentists[1]]!.overtime, 0);
      expect(report[dentists[2]]!.minutes, 0);
      expect(
        doctorHours(
          c,
          stamp(30, 0),
          dailyMinutes: 420,
        )[dentists.first]!.overtime,
        150,
      );
      final next = doctorHours(c, stamp(32, 0))[dentists.first]!;
      expect(next.active!.start, stamp(32, 8));
      expect(next.minutes, 0);
    },
  );

  test(
    'records open shift, clock-out and corrections with immutable history',
    () {
      final first = add(clinic, stamp(20, 8), null);
      final active = DoctorShift(first.rows('attendance').single);
      final closed = add(first, stamp(20, 8), stamp(20, 17), prior: active);
      final old = DoctorShift(closed.rows('attendance').single);
      final corrected = add(
        closed.copy(actor: 'other'),
        stamp(20, 9),
        stamp(20, 18, 15),
        prior: old,
        reason: 'Verified',
      );
      final result = DoctorShift(corrected.rows('attendance').single);
      expect(result.minutes, 555);
      expect(active.history, hasLength(1));
      expect(old.history, hasLength(2));
      expect(result.history, hasLength(3));
      expect(result.history.last['reason'], 'Verified');
      expect(result.history.last['actor'], 'other');
      expect(result.history.last['inAt'], '2025-01-20T09:00:00.000');
      expect(result.history.last['at'], endsWith('Z'));
      expect(
        () => add(corrected, stamp(20, 8), stamp(20, 17), prior: old),
        throwsFormatException,
      );
      expect(
        () => add(corrected, stamp(20, 9), null, prior: result),
        throwsFormatException,
      );
      expect(
        () => add(
          corrected,
          stamp(20, 9),
          stamp(20, 18),
          prior: result,
          index: 1,
        ),
        throwsFormatException,
      );
    },
  );

  test(
    'rejects future, overlapping or duplicate open shifts and missing audit reasons',
    () {
      final c = add(clinic, stamp(30, 20), stamp(31, 7));
      final open = add(c, stamp(31, 7), null);
      expect(() => add(c, stamp(30, 21), stamp(31, 8)), throwsFormatException);
      expect(() => add(c, stamp(30, 19), null), throwsFormatException);
      expect(() => add(open, stamp(31, 10), null), throwsFormatException);
      expect(
        () => add(open, stamp(31, 11), stamp(31, 12)),
        throwsFormatException,
      );
      expect(() => add(c, stamp(32, 12), stamp(32, 12)), throwsFormatException);
      expect(
        () => add(c, stamp(32, 12), stamp(32, 13), reason: ' '),
        throwsFormatException,
      );
      expect(() => add(c, stamp(32, 12), stamp(35, 13)), throwsFormatException);
    },
  );

  Future<void> open(
    WidgetTester t,
    ClinicStore store, {
    double width = 1090,
  }) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = Size(width, 810);
    addTearDown(t.view.resetDevicePixelRatio);
    addTearDown(t.view.resetPhysicalSize);
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: DoctorAttendance(store: store),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder target) async {
    await t.ensureVisible(target);
    await t.tap(target);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  testWidgets('HR clocks in and displays the open shift immediately', (
    t,
  ) async {
    final store = ClinicStore(clinic, (_) async {});
    await open(t, store);
    await tap(t, find.text('Clock in').first);
    expect(find.text('Clock out'), findsOneWidget);
    expect(store.clinic.rows('attendance').single['outAt'], isNull);
    await tap(t, find.text('Month'));
    expect(find.text('Clock out'), findsNothing);
    await tap(t, find.textContaining('Days worked'));
    expect(find.textContaining('On duty'), findsOneWidget);
  });

  testWidgets(
    'manual shift, required reason, editable in/out and history on narrow screens',
    (t) async {
      final store = ClinicStore(clinic, (_) async {});
      await open(t, store, width: 365);
      await tap(t, find.byTooltip('Previous period'));
      await tap(t, find.text('Add shift').first);
      await tap(t, find.text('Save shift'));
      expect(
        find.text('Enter a reason of up to 240 characters.'),
        findsOneWidget,
      );
      await t.enterText(find.byType(TextFormField).last, 'Missed punches');
      await tap(t, find.text('Save shift'));
      expect(store.clinic.rows('attendance'), hasLength(1));
      await tap(t, find.byTooltip('Edit times'));
      await t.enterText(find.byType(TextFormField).at(0), '08:00');
      await t.enterText(find.byType(TextFormField).at(1), '18:30');
      await t.enterText(find.byType(TextFormField).last, 'Paper log');
      await tap(t, find.text('Save shift'));
      final shift = DoctorShift(store.clinic.rows('attendance').single);
      expect(shift.minutes, 630);
      expect(find.text('2:30'), findsOneWidget);
      await tap(t, find.byTooltip('Shift history'));
      expect(find.text('Paper log'), findsOneWidget);
      expect(find.text('Missed punches'), findsOneWidget);
    },
  );

  testWidgets('an open overnight shift can be clocked out from today', (
    t,
  ) async {
    final today = DateTime.now();
    final start = DateTime(today.year, today.month, today.day - 1, 22);
    final c = recordShift(
      clinic,
      dentist: dentists.first,
      start: start,
      end: null,
      reason: 'Clock in',
      now: start,
    );
    final store = ClinicStore(c, (_) async {});
    await open(t, store);
    await tap(t, find.text('Clock out'));
    final shift = DoctorShift(store.clinic.rows('attendance').single);
    expect(shift.start, start);
    expect(shift.end!.isAfter(start), isTrue);
    expect(shift.history.last['reason'], 'Clock out');
    expect(
      doctorHours(store.clinic, start)[dentists.first]!.minutes,
      shift.minutes,
    );
    expect(find.text('Clock out'), findsNothing);
  });

  testWidgets('Mongolian mobile attendance and access restriction', (t) async {
    clinicLanguage.setLocale(const Locale('mn'));
    await open(t, ClinicStore(clinic, (_) async {}), width: 360);
    await tap(t, find.text('Ирсэн').first);
    expect(find.text('Явсан'), findsOneWidget);
    await open(
      t,
      ClinicStore(
        clinic,
        (_) async => fail('access denied'),
        session: HospitalSession()..role = 'doctor',
      ),
      width: 360,
    );
    expect(find.text(dentists.first), findsNothing);
    expect(find.text(tr('Clock in')), findsNothing);
  });
}
