import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

void main() {
  final old = SharedPreferencesAsyncPlatform.instance;
  setUp(() {
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
  });
  tearDown(() {
    SharedPreferencesAsyncPlatform.instance = old;
    clinicLanguage.setLocale(const Locale('en'));
  });
  test(
    'First launch uses Mongolian and subsequent launches use the last choice',
    () async {
      await clinicLanguage.restore();
      expect(isMongolian, isTrue);
      expect(await clinicLanguage.choose(const Locale('en')), isTrue);
      final restarted = ClinicLanguage();
      await restarted.restore();
      expect(restarted.value.languageCode, 'en');
      await restarted.choose(const Locale('mn'));
      await clinicLanguage.restore();
      expect(isMongolian, isTrue);
      expect(serviceName('Custom service'), 'Custom service');
      expect(roomName('Custom room'), 'Custom room');
    },
  );

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f.first);
    await t.pumpAndSettle();
    await t.tap(f.first);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  Future<void> language(WidgetTester t, String code) async {
    await tap(t, find.byType(LanguageMenu));
    await tap(
      t,
      find.widgetWithText(
        CheckedPopupMenuItem<Locale>,
        code == 'mn' ? 'Монгол' : 'English',
      ),
    );
    expect(clinicLanguage.value.languageCode, code);
  }

  for (final width in [320.0, 390.0, 760.0, 960.0, 1280.0]) {
    testWidgets(
      'Mongolian front desk, filters, patient and hospital at $width',
      (t) async {
        t.view.physicalSize = Size(width, 840);
        t.view.devicePixelRatio = 1;
        addTearDown(t.view.resetPhysicalSize);
        addTearDown(t.view.resetDevicePixelRatio);
        final c = Clinic.demo(DateTime.now());
        final before = c.encode();
        final store = ClinicStore(
          c,
          (_) async => fail('Should not write any clinic data'),
        );
        await clinicLanguage.restore();
        await t.pumpWidget(ClinicApp(store: store));
        await t.pumpAndSettle();
        expect(t.takeException(), isNull);
        expect(find.text('Цагийн хуваарь'), findsOneWidget);
        expect(find.text('Өдрийн хуваарь'), findsOneWidget);
        expect(find.text('Удирдлага'), findsNothing);
        expect(find.text('Аппууд'), findsOneWidget);
        expect(find.text(tr('Patient records')), findsNothing);
        expect(find.text(tr('HR attendance')), findsNothing);
        expect(find.text('Зөвлөгөө'), findsWidgets);
        expect(find.text('Өнөөдөр'), findsWidgets);
        final material = MaterialLocalizations.of(
          t.element(find.byType(FrontDesk)),
        );
        expect(material.cancelButtonLabel.toLowerCase(), isNot('cancel'));
        for (final key in ['Week', 'Month', 'Day']) {
          await tap(t, find.text(tr(key)));
        }
        await tap(t, find.text('Хүлээж байна'));
        expect(find.text(c.person(1).name), findsNothing);
        await language(t, 'en');
        expect(find.text('Clinic calendar'), findsOneWidget);
        expect(find.text(c.person(1).name), findsNothing);
        await language(t, 'mn');
        await tap(t, find.text(tr('Hospital')));
        expect(find.text('Эмнэлгийн тохиргоо'), findsOneWidget);
        expect(find.text(tr('Patient records')), findsNothing);
        expect(find.text(tr('HR attendance')), findsNothing);
        await tap(t, find.byType(BackButton));
        await tap(t, find.text('Аппууд'));
        expect(find.text('Эмнэлгийн ажлын талбар'), findsOneWidget);
        expect(find.text('Удирдлагын самбар'), findsNothing);
        expect(find.text(tr('Clinical visits')), findsOneWidget);
        expect(find.text(tr('Patient charts')), findsOneWidget);
        expect(find.text('Clinical visits'), findsNothing);
        expect(find.text('Patient charts'), findsNothing);
        await tap(t, find.text(tr('Patient records')));
        await tap(
          t,
          find.descendant(
            of: find.byType(AlertDialog),
            matching: find.text(c.person(1).name),
          ),
        );
        expect(find.textContaining(c.person(1).chart), findsWidgets);
        await language(t, 'en');
        expect(
          find.widgetWithText(ChoiceChip, 'Patient records'),
          findsOneWidget,
        );
        expect(find.textContaining(c.person(1).chart), findsWidgets);
        await language(t, 'mn');
        for (final m in Module.values.where((m) => m.needsPatient)) {
          await tap(t, find.widgetWithText(ChoiceChip, tr(m.label)));
          expect(find.textContaining(c.person(1).chart), findsWidgets);
        }
        await tap(t, find.byType(BackButton));
        await t.pumpAndSettle();
        for (final label in [
          'Doctor dashboard',
          'Inventory',
          'Dental laboratory',
          'HR attendance',
        ]) {
          expect(find.text('Эмнэлгийн ажлын талбар'), findsOneWidget);
          await tap(t, find.text(tr(label)));
          await tap(t, find.byType(BackButton));
        }
        await tap(t, find.text(tr('Assistant')));
        expect(find.text(tr('Clinic assistant')), findsOneWidget);
        expect(store.clinic.encode(), before);
        expect(t.takeException(), isNull);
      },
    );
  }
}
