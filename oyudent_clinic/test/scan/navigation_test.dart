import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/main.dart';

void main() {
  const patient = Patient(27, 'Second patient', '00000002');
  const clinic = Clinic([Patient(1, 'First patient', '00000001'), patient], []);

  Future<void> openClinic(WidgetTester tester, Size size) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = size;
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    final store = ClinicStore(
      clinic,
      (_) async => fail('Opening CBCT must not write to clinic records.'),
    );
    await tester.pumpWidget(ClinicApp(store: store));
    await tester.pumpAndSettle();
    expect(find.text('Clinic calendar'), findsOneWidget);
    expect(find.text('CBCT'), findsNothing);
    expect(find.text('Scan folders'), findsNothing);
  }

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  for (final size in const [Size(1360, 900), Size(1024, 480), Size(390, 844)]) {
    testWidgets('CBCT opens without a patient from Apps at $size', (
      tester,
    ) async {
      await openClinic(tester, size);
      await tap(tester, find.text('Apps'));
      await tap(tester, find.text('Jaw Studio'));
      expect(find.text('CBCT viewer'), findsOneWidget);
      expect(find.text('Open DICOM or ZIP'), findsOneWidget);
      expect(find.text('Try synthetic scan'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Jaw Studio'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  for (final size in const [Size(1190, 840), Size(700, 800)]) {
    testWidgets('CBCT opens the selected directory chart at $size', (
      tester,
    ) async {
      await openClinic(tester, size);
      await tap(tester, find.text('Patients'));
      expect(find.text('CBCT'), findsNothing);
      expect(
        find.byTooltip('Open 3D tooth chart for ${patient.name}'),
        findsNothing,
      );
      await tap(tester, find.text('Apps'));
      await tap(tester, find.text('Patient charts'));
      final row = find.widgetWithText(ListTile, patient.name);
      final scan = find.descendant(of: row, matching: find.text('CBCT'));
      await tap(tester, scan);
      expect(find.text('CBCT viewer  ·  ${patient.chart}'), findsOneWidget);
      expect(find.text('Open DICOM or ZIP'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(row, findsOneWidget);
      expect(scan, findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
