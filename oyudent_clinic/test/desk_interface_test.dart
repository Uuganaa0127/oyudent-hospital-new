import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/main.dart';

void main() {
  Future<void> start(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = ClinicStore(
      Clinic.demo(DateTime.now()),
      (_) async => fail('Browsing must not modify data'),
    );
    await tester.pumpWidget(ClinicApp(store: store));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f.first);
    await t.pumpAndSettle();
    await t.tap(f.first);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  testWidgets(
    'Status filters, date and dentist controls follow the selected day',
    (t) async {
      await start(t, const Size(1280, 800));
      await tap(t, find.text('Waiting'));
      expect(find.text('Bilguun Enkh'), findsOneWidget);
      expect(find.text('Ariunaa Bold'), findsNothing);
      await tap(t, find.text('In treatment'));
      expect(find.text('No appointments for this selection.'), findsOneWidget);
      await tap(t, find.text('Show all appointments'));
      await tap(t, find.byTooltip('Filter by dentist'));
      await tap(t, find.byType(PopupMenuItem<String>).last);
      expect(find.text('Ariunaa Bold'), findsNothing);
      expect(find.text('Nomin Ganbaatar'), findsOneWidget);
      await tap(t, find.byTooltip('Next day'));
      expect(find.text('No appointments for this selection.'), findsOneWidget);
      await tap(t, find.text('Today'));
      expect(find.text('Nomin Ganbaatar'), findsOneWidget);
    },
  );
  testWidgets('Desk views and collapsing sidebar keep schedule state', (
    t,
  ) async {
    await start(t, const Size(1152, 800));
    await tap(t, find.byTooltip('Chair view'));
    expect(find.text('Chair 1'), findsOneWidget);
    await tap(t, find.byTooltip('Collapse sidebar'));
    expect(find.text('Chair 1'), findsOneWidget);
    await tap(t, find.byTooltip('Expand sidebar'));
    await tap(t, find.byTooltip('List view'));
    expect(find.text('Chair 1'), findsNWidgets(2));
    await t.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await t.sendKeyEvent(LogicalKeyboardKey.keyK);
    await t.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await t.pumpAndSettle();
    expect(find.text('Select patient'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'PT-0003');
    await t.pumpAndSettle();
    expect(find.text('Nomin Ganbaatar'), findsWidgets);
    await tap(
      t,
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text('Nomin Ganbaatar'),
      ),
    );
    expect(find.text('Book appointment'), findsWidgets);
    expect(find.byType(AlertDialog), findsOneWidget);
  });
  for (final width in [320.0, 390.0, 720.0, 900.0, 1024.0]) {
    testWidgets('All calendar modes fit at $width', (t) async {
      await start(t, Size(width, 740));
      for (final mode in ['Week', 'Month', 'Day']) {
        await tap(t, find.text(mode));
        expect(find.text('Daily schedule'), findsOneWidget);
      }
      await tap(t, find.text('Patients'));
      expect(find.text('Nomin Ganbaatar'), findsOneWidget);
    });
  }
}
