import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/tooth_chart.dart';
import 'package:oyudent_clinic/forms.dart';

void main() {
  for (final inChart in [true, false]) {
    testWidgets(
      'CBCT opens from ${inChart ? "chart" : "profile"} without changing the patient',
      (tester) async {
        tester.view.physicalSize = const Size(1190, 840);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        const person = Patient(1, 'Sample patient', '00000000');
        const clinic = Clinic([person], []);
        final store = ClinicStore(
          clinic,
          (_) async => fail('The scan route must not save a patient record.'),
        );
        await tester.pumpWidget(
          MaterialApp(
            home: inChart
                ? ToothChart(store: store, patient: person)
                : Scaffold(
                    body: PatientProfile(store: store, patient: person),
                  ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('CBCT'));
        await tester.pumpAndSettle();
        expect(find.text('CBCT viewer  ·  ${person.chart}'), findsOneWidget);
        expect(find.text('Open DICOM or ZIP'), findsOneWidget);
        expect(find.textContaining('Machine learning off'), findsOneWidget);
        await tester.pageBack();
        await tester.pumpAndSettle();
        expect(store.clinic, same(clinic));
        expect(find.text('CBCT'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
