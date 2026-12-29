import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/care_model.dart';
import 'package:oyudent_clinic/hospital/operations_home.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/supplies_model.dart';
import 'package:oyudent_clinic/l10n/language.dart';

void main() {
  const initial = Clinic([
    Patient(1, 'Example One', '001'),
    Patient(2, 'Example Two', '002'),
  ], []);
  final now = DateTime.now();
  final yesterday = now.subtract(const Duration(days: 1));
  final later = now.add(const Duration(days: 100));
  final dentist = initial.doctors.first.id;

  Future<void> showHome(
    WidgetTester t,
    String role,
    Clinic clinic, {
    Set<String>? scopes,
  }) async {
    final session = HospitalSession()
      ..role = role
      ..branchName = 'West'
      ..scopes = scopes ?? {role, if (role == 'billing') 'portal'};
    final store = ClinicStore(
      clinic,
      (_) async => fail('Unexpected write'),
      session: session,
    );
    await t.pumpWidget(
      MaterialApp(
        locale: clinicLanguage.value,
        supportedLocales: ClinicLanguage.supported,
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(child: OperationsHome(store: store)),
        ),
      ),
    );
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  testWidgets('billing opens the selected debtor and hides settled accounts', (
    t,
  ) async {
    var clinic = initial;
    for (final person in initial.patients) {
      clinic = clinic
          .issueInvoice(
            dentist: dentist,
            patient: person.id,
            amount: 5000,
            description: 'Example charge',
            firstDue: now,
            count: 1,
          )
          .recordPayment(
            patient: person.id,
            invoiceId: person.id,
            amount: person.id == 1 ? 5000 : 2300,
            method: 'Cash',
          );
    }
    await showHome(t, 'billing', clinic);
    expect(find.text('Billing dashboard'), findsOneWidget);
    expect(find.text('Patient portal'), findsOneWidget);
    expect(find.text('₮10,000'), findsOneWidget);
    expect(find.text('₮7,300'), findsOneWidget);
    expect(find.text('₮2,700'), findsNWidgets(2));
    expect(find.text('Example One'), findsNothing);
    await t.tap(find.text('Example Two'));
    await t.pumpAndSettle();
    expect(find.widgetWithText(AppBar, 'Billing'), findsOneWidget);
    expect(find.textContaining('PT-0002'), findsOneWidget);
    expect(find.text('Record payment'), findsOneWidget);
  });

  testWidgets(
    'lab prioritizes overdue cases and opens only the selected patient',
    (t) async {
      var clinic = initial;
      for (final id in [1, 2, 3]) {
        clinic = prescribeLab(
          clinic,
          patient: id == 2 ? 2 : 1,
          dentist: dentist,
          tooth: 26,
          lab: 'West lab',
          work: 'Crown $id',
          created: yesterday,
          due: id == 1 ? later : yesterday,
        );
      }
      clinic = updateLabStage(clinic, 3, labVoid);
      await showHome(t, 'lab', clinic);
      final first = find.textContaining('LAB-0002');
      final last = find.textContaining('LAB-0001');
      expect(find.text('Laboratory dashboard'), findsOneWidget);
      expect(t.getTopLeft(first).dy, lessThan(t.getTopLeft(last).dy));
      expect(find.textContaining('LAB-0003'), findsNothing);
      expect(find.textContaining('Overdue  '), findsOneWidget);
      await t.tap(first);
      await t.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Dental laboratory'), findsOneWidget);
      expect(find.textContaining('Crown 2'), findsOneWidget);
      expect(find.textContaining('Crown 1'), findsNothing);
      expect(find.text('Record payment'), findsNothing);
      expect(t.takeException(), isNull);
    },
  );

  testWidgets('small inventory home flags low and expiring lots in Mongolian', (
    t,
  ) async {
    t.view.physicalSize = const Size(320, 780);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    clinicLanguage.setLocale(const Locale('mn'));
    addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
    var clinic = const Clinic([], []);
    for (final (lot, expiry, quantity) in [
      ('Low', later, 1),
      ('Expired', yesterday, 10),
      ('Soon', now, 5),
      ('Regular', later, 5),
    ]) {
      clinic = addStockLot(
        clinic,
        material: 'Resin',
        lot: lot,
        unit: 'unit',
        quantity: quantity,
        minimum: 1,
        expiry: expiry,
      );
    }
    await showHome(t, 'stock', clinic);
    expect(find.text('Агуулахын самбар'), findsOneWidget);
    expect(find.textContaining('Шалгах цувралууд  ·  3'), findsOneWidget);
    for (final lot in ['Low', 'Expired', 'Soon']) {
      expect(find.textContaining('Цуврал $lot'), findsOneWidget);
    }
    expect(find.textContaining('Regular'), findsNothing);
    expect(find.text('Нөөц бага'), findsNWidgets(2));
    expect(find.text('Хугацаа дууссан'), findsNWidgets(2));
  });

  testWidgets('inventory reveals additional flagged lots in batches', (
    t,
  ) async {
    final clinic = Clinic(
      [],
      [],
      tables: {
        'stock': List.generate(
          13,
          (index) => {
            'id': index + 1,
            'material': 'Resin',
            'lot': 'R$index',
            'unit': 'unit',
            'expiry': supplyDate(later.add(Duration(days: index))),
            'quantity': 1,
            'minimum': 2,
          },
        ),
      },
    );
    await showHome(t, 'stock', clinic);
    expect(find.textContaining('Lots to review  ·  13'), findsOneWidget);
    expect(find.textContaining('Lot R12'), findsNothing);
    final more = find.text('Show more');
    await t.ensureVisible(more);
    await t.pumpAndSettle();
    await t.tap(more);
    await t.pumpAndSettle();
    expect(find.textContaining('Lot R12'), findsOneWidget);
    expect(more, findsNothing);
  });

  testWidgets(
    'no operational shortcuts for unauthorized roles or missing scopes',
    (t) async {
      await showHome(t, 'reception', initial, scopes: {'billing', 'portal'});
      expect(find.textContaining('dashboard'), findsNothing);
      await showHome(t, 'billing', initial, scopes: {'portal'});
      expect(find.textContaining('dashboard'), findsNothing);
      await showHome(t, 'billing', initial, scopes: {'billing'});
      expect(find.text('Billing dashboard'), findsOneWidget);
      expect(find.text('Patient portal'), findsNothing);
      expect(find.text('No outstanding balances.'), findsOneWidget);
    },
  );
}
