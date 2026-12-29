import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/supplies.dart';
import 'package:oyudent_clinic/hospital/supplies_model.dart';
import 'package:oyudent_clinic/l10n/language.dart';

void main() {
  final today = dayOf(DateTime.now());
  final clinic = Clinic.demo(today);

  Future<void> open(
    WidgetTester tester,
    Widget child, {
    bool small = false,
  }) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = small
        ? const Size(365, 760)
        : const Size(1200, 920);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    await tester.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    final label = find.text(tr(text)).last;
    final field = find.ancestor(
      of: label,
      matching: find.byType(InputDecorator),
    );
    final target = field.evaluate().isEmpty ? label : field.first;
    await tester.ensureVisible(target);
    await tester.tap(target);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  }

  Future<void> search(WidgetTester tester, String query) async {
    await tester.enterText(find.byType(TextField).last, query);
    await tester.pumpAndSettle();
  }

  testWidgets('Save a multi-tooth prescription and reuse its lab', (
    tester,
  ) async {
    final store = ClinicStore(clinic, (_) async {});
    await open(tester, Laboratory(store: store));
    await tap(tester, 'New prescription');
    await tap(tester, 'Patient');
    await search(tester, 'PT-0002');
    await tap(tester, clinic.person(2).name);
    await tap(tester, 'Prescribing dentist');
    await tap(tester, clinic.doctors.first.name);
    await tap(tester, 'Laboratory');
    await search(tester, 'Test Lab');
    await tap(tester, 'Use “Test Lab”');
    await tap(tester, 'Shade (optional)');
    await search(tester, 'a3');
    await tap(tester, 'A3.5');
    await tap(tester, '11');
    await tap(tester, '21');
    await tap(tester, '22');
    await tap(tester, '21');
    expect(find.text('Selected (2) · 11, 22'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, 'Ceramic crowns');
    await tap(tester, 'Due date');
    await tap(tester, 'OK');
    expect(find.text('From oral scan folder'), findsOneWidget);
    await tap(tester, 'Save order');

    final order = store.clinic.rows('lab').single;
    expect(order['patient'], 2);
    expect(order['lab'], 'Test Lab');
    expect(order['shade'], 'A3.5');
    expect(labTeeth(order), [11, 22]);
    expect(find.text('Ceramic crowns · Teeth 11, 22'), findsOneWidget);
    await tap(tester, 'Mark in production');
    expect(find.textContaining('Teeth 11, 22\n'), findsOneWidget);
    await tap(tester, 'Go back');

    await tap(tester, 'New prescription');
    await tap(tester, 'Laboratory');
    await search(tester, 'teST');
    await tap(tester, 'Test Lab');
    expect(find.text('Test Lab'), findsNWidgets(2));
    await tap(tester, 'Cancel');
  });

  testWidgets(
    'Search includes later teeth, past orders and the current patient only',
    (tester) async {
      Clinic add(
        Clinic c,
        int patient,
        List<int> teeth,
        String lab,
        String shade,
      ) => prescribeLab(
        c,
        patient: patient,
        dentist: c.doctors.first.id,
        teeth: teeth,
        work: 'Guard',
        lab: lab,
        shade: shade,
        due: today,
      );
      var saved = add(clinic, 1, [13], 'West lab', 'A1');
      saved = add(saved, 1, [31, 32, 33], 'North lab', 'D3');
      saved = add(saved, 2, [33], 'East lab', 'D3');
      final store = ClinicStore(saved, (_) async {});
      await open(tester, Laboratory(store: store, patientId: 1));
      expect(find.text('East lab'), findsNothing);
      expect(find.text('Guard · Tooth 13'), findsOneWidget);
      for (final q in ['33', 'd3', 'nORth']) {
        await search(tester, q);
        expect(find.text('West lab'), findsNothing);
        expect(find.text('East lab'), findsNothing);
        expect(find.text('North lab'), findsOneWidget);
      }
      await search(tester, 'unknown');
      expect(find.text('No orders match this filter.'), findsOneWidget);
      await tester.tap(find.byTooltip('Clear search'));
      await tester.pumpAndSettle();
      expect(find.text('West lab'), findsOneWidget);
      expect(find.text('North lab'), findsOneWidget);
    },
  );

  testWidgets(
    'Tooth chart entry, arch controls and custom shade on a narrow screen',
    (tester) async {
      clinicLanguage.setLocale(const Locale('mn'));
      addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
      final store = ClinicStore(clinic, (_) async {});
      await open(
        tester,
        LabOrderButton(store: store, patient: clinic.person(1), tooth: 45),
        small: true,
      );
      await tap(tester, 'Lab prescription');
      expect(find.text("${tr('Selected')} (1) · 45"), findsOneWidget);
      await tap(tester, 'All upper');
      expect(find.textContaining('(17) · 45, 18'), findsOneWidget);
      await tap(tester, 'All lower');
      expect(find.textContaining('(32) · 45, 18'), findsOneWidget);
      await tap(tester, 'All upper');
      expect(find.textContaining('(16) · 45, 48'), findsOneWidget);
      await tap(tester, 'Clear selection');
      expect(
        find.text(tr('Select one or more teeth for this order.')),
        findsOneWidget,
      );
      await tap(tester, 'Shade (optional)');
      await search(tester, 'BL2');
      await tap(tester, '“BL2” сонгох');
      await tap(tester, 'BL2');
      await tap(tester, 'Clear shade');
      expect(find.text('BL2'), findsNothing);
      await tap(tester, 'Cancel');
    },
  );
}
