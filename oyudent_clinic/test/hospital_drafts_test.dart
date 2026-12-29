import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/drafts.dart';
import 'package:oyudent_clinic/records.dart';

void main() {
  final day = DateTime(2026, 4, 5, 10);
  final clinic =
      Clinic(
            const [
              Patient(1, 'Test one', '000001'),
              Patient(2, 'Test two', '000002'),
            ],
            [
              Visit(
                1,
                1,
                dentists.first,
                'Consultation',
                day,
                30,
                Stage.finished,
                examined: const [12, 14],
              ),
              Visit(2, 2, dentists.first, 'Cleaning', day, 30, Stage.finished),
            ],
            entries: [
              ToothEntry(
                1,
                1,
                12,
                3,
                'Restoration',
                120000,
                'Resin',
                'R1',
                'Recorded finding',
                dentists.first,
                day,
                visitId: 1,
              ),
              ToothEntry(
                2,
                1,
                15,
                3,
                'Restoration',
                120000,
                'Resin',
                'R2',
                'Unlinked treatment',
                dentists.first,
                day,
              ),
            ],
          )
          .putRow('history', {
            'patient': 1,
            'author': 'Demo',
            'date': day.toIso8601String(),
            'category': 'Progress note',
            'text': 'Earlier history',
          })
          .putRow('history', {
            'patient': 2,
            'author': 'Demo',
            'date': day.toIso8601String(),
            'category': 'Progress note',
            'text': 'Other history',
          });

  test(
    'Draft only includes reviewed encounter sources for this visit and patient',
    () {
      final source = encounterSource(clinic, 1, 1);
      expect(source, contains('Examined teeth · 12, 14'));
      expect(source, contains('Recorded finding'));
      expect(source, isNot(contains('Unlinked treatment')));
      expect(source, isNot(contains('Earlier history')));
      expect(() => encounterSource(clinic, 1, 2), throwsFormatException);
    },
  );

  Future<void> open(WidgetTester tester, ClinicStore store) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(950, 960);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: DocumentationDrafts(store: store, patientId: 1),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('Search is patient-scoped across visits, notes and treatments', (
    tester,
  ) async {
    final store = ClinicStore(
      clinic,
      (_) async => fail('Search must not write to a record.'),
    );
    await open(tester, store);
    for (final search in ['history', 'resin', 'consultation']) {
      await tester.enterText(find.byType(TextField), search);
      await tester.pumpAndSettle();
      expect(
        find.byType(SelectableText),
        findsNWidgets(search == 'resin' ? 2 : 1),
      );
      expect(find.textContaining('Other history'), findsNothing);
    }
    expect(find.text('Draft note'), findsOneWidget);
  });

  testWidgets(
    'Saving requires review after the last edit and keeps source data intact',
    (tester) async {
      final store = ClinicStore(clinic, (_) async {});
      await open(tester, store);
      await tester.tap(find.text('Draft note'));
      await tester.pumpAndSettle();
      final save = find.widgetWithText(FilledButton, 'Save to history');
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
      await tester.enterText(
        find
            .descendant(
              of: find.byType(AlertDialog),
              matching: find.byType(TextField),
            )
            .first,
        'Reviewed text',
      );
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pumpAndSettle();
      await tester.tap(save);
      await tester.pumpAndSettle();
      final summary = store.clinic.rows('history').last;
      expect(summary['patient'], 1);
      expect(summary['visit'], 1);
      expect(summary['reviewed'], isTrue);
      expect(summary['text'], 'Reviewed text');
      expect(summary['localRewrite'], isFalse);
      expect(store.clinic.entries, same(clinic.entries));
      expect(tester.takeException(), isNull);
    },
  );
}
