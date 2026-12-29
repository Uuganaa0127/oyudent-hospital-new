import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/care.dart';
import 'package:oyudent_clinic/hospital/care_model.dart';
import 'package:oyudent_clinic/hospital/session.dart';

void main() {
  const clinic = Clinic([
    Patient(1, 'Test One', '00000001'),
    Patient(2, 'Test Two', '00000002'),
  ], []);
  final firstDue = DateTime(2028, 1, 31);
  const lines = [
    {'phase': 1, 'tooth': 21, 'serviceId': 3, 'amount': 120000},
    {'phase': 2, 'tooth': 11, 'serviceId': 4, 'amount': 200000},
  ];
  Clinic draft(Clinic c, {int? id}) => c.savePlan(
    patient: 1,
    dentist: dentists.first,
    title: 'Two-stage restoration',
    lines: lines,
    id: id,
  );
  Clinic review(Clinic c, bool approved) => c.reviewPlan(
    patient: 1,
    id: 1,
    approved: approved,
    note: approved ? 'Reviewed with patient' : 'Revise cost',
  );
  Clinic invoice(Clinic c, {int patient = 1}) =>
      c.issueInvoice(patient: patient, planId: 1, count: 3, firstDue: firstDue);

  test(
    'Draft, review, revision, approval and invoices retain their history and quoted fees',
    () {
      final d = draft(clinic);
      expect(() => invoice(d), throwsFormatException);
      final declined = review(d, false);
      expect(() => review(declined, true), throwsFormatException);
      final approved = review(
        draft(declined, id: 1).copy(actor: 'Reviewer'),
        true,
      );
      expect(() => draft(approved, id: 1), throwsFormatException);
      expect(() => invoice(approved, patient: 2), throwsFormatException);
      final billed = invoice(
        approved.saveService(
          id: 3,
          name: 'Changed',
          price: 555,
          minutes: 30,
          category: 'Test',
        ),
      );
      expect(() => invoice(billed), throwsFormatException);
      final restored = Clinic.decode(billed.encode());
      final plan = restored.rows('plans').single;
      expect(careItems(plan, 'history').map((row) => row['event']), [
        'Draft created',
        'Declined',
        'Draft revised',
        'Approved',
      ]);
      expect(careItems(plan, 'history').last['actor'], 'Reviewer');
      final bill = restored.rows('invoices').single;
      expect(bill['amount'], 320000);
      expect(careItems(bill, 'lines').first['service'], 'Restoration');
      expect(careItems(bill, 'lines').last['phase'], 2);
    },
  );

  test(
    'Invalid patient, tooth, service, phase and negative fee are rejected',
    () {
      for (final invalid in [
        {'tooth': 49},
        {'serviceId': 999},
        {'phase': 0},
        {'amount': -1},
      ]) {
        expect(
          () => clinic.savePlan(
            patient: 1,
            dentist: dentists.first,
            title: 'Estimate',
            lines: [
              {...lines.first, ...invalid},
            ],
          ),
          throwsFormatException,
        );
      }
      expect(
        () => clinic.issueInvoice(
          patient: 99,
          dentist: dentists.first,
          description: 'Test',
          amount: 100,
          firstDue: firstDue,
          count: 1,
        ),
        throwsFormatException,
      );
    },
  );

  test(
    'Monthly installments sum exactly, handle leap days, and accept partial receipts once',
    () {
      final issued = invoice(review(draft(clinic), true));
      final bill = issued.rows('invoices').single;
      final due = careItems(bill, 'installments');
      expect(careTotal(due), 320000);
      expect(due.map((term) => DateTime.parse(term['due']).day), [31, 29, 31]);
      expect(due.map((term) => term['amount']), [106667, 106667, 106666]);
      expect(() => paymentSchedule(2, firstDue, 3), throwsFormatException);
      final partial = issued.recordPayment(
        patient: 1,
        invoiceId: 1,
        amount: 150000,
        method: 'Cash',
        reference: 'A01',
      );
      final paid = careTotal(partial.paymentsFor(bill));
      expect(paid, 150000);
      expect(remainingSchedule(bill, paid).map((i) => i['balance']), [
        0,
        63334,
        106666,
      ]);
      for (final amount in [0, -1, 170001]) {
        expect(
          () => partial.recordPayment(
            patient: 1,
            invoiceId: 1,
            amount: amount,
            method: 'Cash',
          ),
          throwsFormatException,
        );
      }
      expect(
        () => partial.recordPayment(
          patient: 2,
          invoiceId: 1,
          amount: 1,
          method: 'Cash',
        ),
        throwsFormatException,
      );
      final settled = partial.recordPayment(
        patient: 1,
        invoiceId: 1,
        amount: 170000,
        method: 'Card',
      );
      expect(careTotal(settled.paymentsFor(bill)), 320000);
      expect(settled.forPatient('payments', 2), isEmpty);
      expect(
        () => settled.recordPayment(
          patient: 1,
          invoiceId: 1,
          amount: 1,
          method: 'Cash',
        ),
        throwsFormatException,
      );
    },
  );

  Future<void> show(WidgetTester tester, Widget page) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: page,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) async {
    final item = find.text(label).last;
    await tester.ensureVisible(item);
    await tester.pumpAndSettle();
    await tester.tap(item);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'Narrow screen creates a multi-tooth plan, approves, invoices and records a partial payment',
    (tester) async {
      String? saved;
      final store = ClinicStore(clinic, (s) async {
        saved = s;
      });
      await show(tester, TreatmentPlans(store: store, patientId: 1));
      await tap(tester, 'New plan');
      await tester.enterText(find.byType(TextField).first, 'Two teeth');
      await tap(tester, '11');
      await tap(tester, '12');
      await tap(tester, 'Add service');
      await tap(tester, 'Save draft');
      expect(find.text('Two teeth'), findsOneWidget);
      expect(store.clinic.rows('plans').single['amount'], 60000);
      await tap(tester, 'Approve plan');
      await tap(tester, 'Confirm approval');
      await tap(tester, 'Create invoice');
      await tester.enterText(find.byType(TextField).last, '3');
      await tap(tester, 'Issue invoice');
      expect(
        careItems(store.clinic.rows('invoices').single, 'installments'),
        hasLength(3),
      );
      await show(tester, Billing(store: store, patientId: 1));
      await tap(tester, 'Record payment');
      await tester.enterText(find.byType(TextField).first, '23000');
      await tap(tester, 'Save payment');
      expect(find.text('Part paid'), findsOneWidget);
      expect(Clinic.decode(saved!).rows('payments').single['amount'], 23000);
      expect(find.text('₮37,000'), findsWidgets);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Staff can issue a separate charge and save a portal reminder', (
    tester,
  ) async {
    final store = ClinicStore(clinic, (_) async {});
    await show(tester, Billing(store: store, patientId: 2));
    await tap(tester, 'New invoice');
    await tester.enterText(find.byType(TextField).at(0), 'Independent service');
    await tester.enterText(find.byType(TextField).at(1), '16000');
    await tap(tester, 'Issue invoice');
    final invoice = store.clinic.forPatient('invoices', 2).single;
    expect(invoice['amount'], 16000);
    expect(invoice['plan'], isNull);
    await show(tester, PatientPortal(store: store, patientId: 2));
    await tap(tester, 'Add reminder');
    await tester.enterText(find.byType(TextField).first, 'Bring your aligners');
    await tap(tester, 'Save reminder');
    expect(find.text('Bring your aligners'), findsOneWidget);
    expect(store.clinic.forPatient('reminders', 1), isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Portal is limited to the signed-in patient and has no staff actions',
    (tester) async {
      final c = invoice(review(draft(clinic), true))
          .recordPayment(
            patient: 1,
            invoiceId: 1,
            amount: 5000,
            method: 'Cash',
            reference: 'Internal receipt',
          )
          .addReminder(patient: 1, due: firstDue, message: 'Bring retainers')
          .addReminder(patient: 2, due: firstDue, message: 'Other reminder')
          .book(
            1,
            dentists.first,
            'Cleaning',
            DateTime.now().add(const Duration(days: 1)).copyWith(hour: 10),
            30,
          );
      final session = HospitalSession()
        ..patient = 1
        ..role = 'patient'
        ..scopes = {'portal'};
      final store = ClinicStore(
        c,
        (_) async => fail('Read-only'),
        session: session,
      );
      await show(tester, PatientPortal(store: store, patientId: 1));
      expect(find.text('Cleaning'), findsOneWidget);
      expect(find.text('Bring retainers'), findsOneWidget);
      expect(find.text('Other reminder'), findsNothing);
      expect(find.text('Two-stage restoration'), findsOneWidget);
      expect(find.textContaining('Internal receipt'), findsNothing);
      expect(find.text('Add reminder'), findsNothing);
      expect(find.text('Record payment'), findsNothing);
      await show(tester, PatientPortal(store: store, patientId: 2));
      expect(find.text('Other reminder'), findsNothing);
      expect(find.textContaining('unavailable'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
