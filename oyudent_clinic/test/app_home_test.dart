import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/studios/studios.dart';
import 'package:oyudent_clinic/workspace/app_home.dart';
import 'package:oyudent_clinic/workspace/project_chats.dart';
import 'package:flutter/services.dart' show rootBundle;

void main() {
  testWidgets('Each project has its own bundled chat brief', (t) async {
    expect(projects.values.toSet(), hasLength(15));
    for (final entry in projects.entries) {
      final text = await rootBundle.loadString(entry.value);
      expect(text, contains('Oyudent Hospital / ${entry.key}'));
      expect(text, contains('My change request'));
    }
  });
  for (final width in [355.0, 960.0, 1366.0]) {
    for (final lang in ['mn', 'en']) {
      testWidgets('App home, search, reports and bookings $lang $width', (
        t,
      ) async {
        t.view.physicalSize = Size(width, 800);
        t.view.devicePixelRatio = 1;
        addTearDown(t.view.resetPhysicalSize);
        addTearDown(t.view.resetDevicePixelRatio);
        clinicLanguage.setLocale(Locale(lang));
        addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
        final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
        await t.pumpWidget(ClinicApp(store: store));
        await t.pumpAndSettle();
        await t.tap(find.text(tr('Apps')));
        await t.pumpAndSettle();
        expect(find.byType(AppHome), findsOneWidget);
        for (final item in [
          'Auto Splint',
          'Smile AI',
          'Oyudent Ortho',
          'HandCue',
          tr('HR attendance'),
          tr('Shift planner'),
        ]) {
          expect(find.text(item), findsOneWidget);
        }
        expect(t.takeException(), isNull);
        final field = find.byKey(const ValueKey('app-search'));
        await t.enterText(field, lang == 'mn' ? 'тайлан' : 'reports');
        await t.pumpAndSettle();
        expect(find.text('HandCue'), findsNothing);
        await t.tap(find.text(tr('Clinic reports')));
        await t.pumpAndSettle();
        expect(find.text(lang == 'mn' ? 'Жилээр' : 'Annual'), findsOneWidget);
        await t.tap(find.byType(BackButton));
        await t.pumpAndSettle();
        await t.enterText(field, '');
        await t.pumpAndSettle();
        await t.tap(find.text(tr('Book appointment')));
        await t.pumpAndSettle();
        expect(find.byType(AlertDialog), findsOneWidget);
        expect(t.takeException(), isNull);
      });
    }
  }
  test('No studio or reporting shortcuts for non-clinicians', () {
    for (final role in [
      'patient',
      'reception',
      'billing',
      'stock',
      'lab',
      'doctor',
    ]) {
      final s = HospitalSession()
        ..role = role
        ..scopes = {'team', 'hr', 'records', 'schedule'};
      final store = ClinicStore(const Clinic([], []), (_) async {}, session: s);
      expect(AppHome.allowed(store), isFalse);
      expect(Module.tailan.allowed(store), isFalse);
      expect(Module.staffing.allowed(store), isFalse);
    }
  });
  test('Only supported files enter each studio, working arch first', () {
    final rows = <ScanRow>[
      {'kind': 'upper', 'name': 'up.obj'},
      {'kind': 'cbct', 'name': 'a.dcm'},
      {'kind': 'lower', 'name': 'low.STL'},
    ];
    expect(studioScans(Studio.ortho, rows), [rows[1], rows[2]]);
    expect(studioScans(Studio.splint, rows, working: 'lower'), [
      rows[2],
      rows[0],
    ]);
  });
}
