import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/dashboard.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/records.dart';

void main() {
  Clinic activity(DateTime date) {
    final start = DateTime(date.year, date.month, date.day, 10);
    final tomorrow = DateTime(date.year, date.month, date.day + 1, 9);
    return Clinic(
      const [
        Patient(1, 'Sample One', '00000001'),
        Patient(2, 'Sample Two', '00000002'),
      ],
      [
        Visit(
          1,
          1,
          dentists[0],
          'Cleaning',
          start,
          45,
          Stage.finished,
          startedAt: start.toUtc(),
          endedAt: start.add(const Duration(minutes: 34)).toUtc(),
        ),
        Visit(2, 2, dentists[0], 'Consultation', start, 30, Stage.cancelled),
        Visit(3, 2, dentists[1], 'Restoration', tomorrow, 45, Stage.booked),
      ],
      entries: [
        ToothEntry(
          1,
          1,
          16,
          2,
          'Cleaning',
          90000,
          '',
          '',
          '',
          dentists.first,
          start,
        ),
      ],
      tables: {
        'invoices': [
          {
            'id': 1,
            'patient': 1,
            'date': start.toIso8601String(),
            'dentist': dentists.first,
            'amount': 80000,
          },
          {
            'id': 2,
            'patient': 2,
            'date': start.toIso8601String(),
            'dentist': dentists[1],
            'amount': 22000,
          },
        ],
        'payments': [
          {
            'id': 1,
            'patient': 1,
            'date': tomorrow.toIso8601String(),
            'dentist': dentists.first,
            'amount': 70000,
          },
        ],
      },
    );
  }

  test('Productivity and revenue obey dentist, interval and posting dates', () {
    final day = DateTime(2027, 1, 31);
    final c = activity(day);
    final all = DoctorActivity(c, day, ActivityPeriod.day);
    expect(all.invoiced, 102000);
    expect(all.collected, 0);
    expect(all.fees, 90000);
    expect(all.scheduled, 1);
    expect(all.cancelled, 1);
    expect(all.completed, 1);
    expect(all.chairMinutes, 34);
    expect(all.patients, 1);
    final first = DoctorActivity(
      c,
      day,
      ActivityPeriod.month,
      dentist: dentists.first,
    );
    expect(first.invoiced, 80000);
    expect(first.collected, 0);
    final next = DoctorActivity(
      c,
      DateTime(2027, 2, 1),
      ActivityPeriod.week,
      dentist: dentists.first,
    );
    expect(next.collected, 70000);
    expect(next.invoiced, 0);
    expect(next.visits, isEmpty);
    expect(next.treatments, isEmpty);
  });
  testWidgets(
    'Narrow doctor dashboard changes dentist and day without writing to the clinic',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(370, 800);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final store = ClinicStore(
        activity(DateTime.now()),
        (_) async => fail('Read only'),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(18),
              child: DoctorDashboard(store: store),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Tooth 16 · Cleaning'), findsOneWidget);
      expect(find.text('₮102,000'), findsOneWidget);
      await tester.tap(find.byType(DropdownButtonFormField<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text(dentists[1]).last);
      await tester.pumpAndSettle();
      expect(find.text('Tooth 16 · Cleaning'), findsNothing);
      expect(find.text('₮22,000'), findsOneWidget);
      await tester.tap(find.byTooltip('Next period'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Restoration ·'), findsOneWidget);
      expect(find.text('₮22,000'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('Dashboard hides all activity from a patient account', (
    tester,
  ) async {
    final store = ClinicStore(
      activity(DateTime.now()),
      (_) async => fail('Read only'),
      session: HospitalSession()
        ..patient = 1
        ..scopes = {'portal'},
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: DoctorDashboard(store: store)),
      ),
    );
    expect(find.text('Revenue by dentist'), findsNothing);
    expect(find.textContaining('Sample One'), findsNothing);
  });
}
