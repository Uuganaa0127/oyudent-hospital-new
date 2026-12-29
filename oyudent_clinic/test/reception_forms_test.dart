import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/forms.dart';
import 'package:oyudent_clinic/hospital/session.dart';

void main() {
  const person = Patient(
    1,
    'Test Patient',
    '00000001',
    address: 'Sample street',
    allergies: 'Private allergy',
    medicalNotes: 'Private note',
  );
  final appointment = Visit(
    1,
    person.id,
    dentists.first,
    'Consultation',
    DateTime(2026, 12, 12, 9),
    30,
    Stage.booked,
  );
  final clinic = Clinic([person], [appointment]);

  Future<void> tap(WidgetTester t, String label) async {
    final target = find.text(label).last;
    await t.ensureVisible(target);
    await t.pumpAndSettle();
    await t.tap(target);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  void expectReception() {
    for (final value in [
      'Allergies',
      'Medical notes',
      person.allergies,
      person.medicalNotes,
      'Open 3D tooth chart',
      'CBCT',
      'Patient records',
      'Digital dental twin',
      'Treatment plans',
      'Resume visit',
      'Actual treatment',
      'Examined teeth',
    ]) {
      expect(find.text(value), findsNothing);
    }
  }

  Widget profile(ClinicStore store) => MaterialApp(
    home: Scaffold(
      body: PatientProfile(store: store, patient: person, receptionOnly: true),
    ),
  );

  testWidgets('registration edits and check-in stay at the front desk', (
    t,
  ) async {
    final store = ClinicStore(clinic, (_) async {});
    await t.pumpWidget(profile(store));
    await t.pumpAndSettle();
    expectReception();
    expect(find.text(person.address), findsOneWidget);
    expect(find.text('Billing'), findsNothing);
    expect(find.text('Patient portal'), findsNothing);
    await tap(t, 'Edit');
    expectReception();
    await t.enterText(find.byType(TextFormField).at(1), '00000002');
    await tap(t, 'Save patient');
    final saved = store.clinic.person(person.id);
    expect(saved.phone, '00000002');
    expect(saved.allergies, person.allergies);
    expect(saved.medicalNotes, person.medicalNotes);
    await tap(t, appointment.service);
    expectReception();
    await tap(t, 'Check in');
    expect(store.clinic.visits.single.stage, Stage.arrived);
    expect(find.byType(PatientProfile), findsOneWidget);
    expect(find.text('Clinical visit'), findsNothing);
    await tap(t, appointment.service);
    expectReception();
    expect(find.text('Cancel visit'), findsNothing);
  });

  testWidgets('reception hides billing and portal even with legacy scopes', (
    t,
  ) async {
    final session = HospitalSession()
      ..role = 'reception'
      ..scopes = {'patients', 'schedule', 'billing', 'portal'};
    final store = ClinicStore(clinic, (_) async {}, session: session);
    await t.pumpWidget(profile(store));
    await t.pumpAndSettle();
    expectReception();
    expect(find.text(person.phone), findsOneWidget);
    expect(find.text(person.address), findsNothing);
    expect(find.text('Billing'), findsNothing);
    expect(find.text('Patient portal'), findsNothing);
    await tap(t, 'Edit');
    expect(find.byType(TextFormField), findsNWidgets(2));
    expectReception();
  });

  testWidgets('booking picker keeps new patient registration non-clinical', (
    t,
  ) async {
    final store = ClinicStore(clinic, (_) async {});
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: BookingForm(
            store: store,
            day: appointment.start,
            receptionOnly: true,
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    await tap(t, 'Select patient');
    await tap(t, 'Register patient');
    expect(find.byType(PatientForm), findsOneWidget);
    expectReception();
    expect(find.text('Address'), findsOneWidget);
  });
}
