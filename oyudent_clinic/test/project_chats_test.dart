import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/workspace/project_chats.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

ClinicStore _store({
  String user = 'alpha',
  int branch = 1,
  String role = 'admin',
}) {
  final session = HospitalSession(base: 'https://clinic.invalid')
    ..user = user
    ..branch = branch
    ..role = role;
  return ClinicStore(
    Clinic(const [], const [], branchId: branch, actor: user),
    (_) async => fail('A project note must never write to the hospital.'),
    session: session,
  );
}

void main() {
  final old = SharedPreferencesAsyncPlatform.instance;
  setUpAll(() => initializeDateFormatting('mn'));
  setUp(() {
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
    for (final path in projects.values) {
      rootBundle.evict(path);
    }
  });
  tearDown(() {
    SharedPreferencesAsyncPlatform.instance = old;
    clinicLanguage.setLocale(const Locale('en'));
  });

  Future<void> open(
    WidgetTester t,
    ClinicStore store, {
    Size size = const Size(1260, 1040),
  }) async {
    await t.binding.setSurfaceSize(size);
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(const SizedBox.shrink());
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: ProjectChats(store: store),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder target) async {
    await t.ensureVisible(target.first);
    await t.pumpAndSettle();
    await t.tap(target.first);
    await t.pumpAndSettle();
  }

  final draft = find.byKey(const ValueKey('project-draft'));
  Future<void> add(
    WidgetTester t,
    String text, {
    String action = 'Save request',
  }) async {
    await t.enterText(draft, text);
    await t.pump();
    await tap(t, find.text(action));
  }

  testWidgets(
    'All 15 briefs exist and requests and follow-ups survive reopening per project',
    (t) async {
      final store = _store();
      await open(t, store);
      expect(projects.length, 15);
      expect(projects.values.toSet(), hasLength(15));
      for (final path in projects.values) {
        expect(
          await rootBundle.loadString(path),
          contains('## Project chat starter'),
        );
      }
      expect(find.textContaining('No messages are sent'), findsOneWidget);
      expect(find.textContaining('Leave out patient'), findsOneWidget);
      await add(t, 'Show a weekly count.');
      await add(t, 'Use a bigger number.', action: 'Save follow-up');
      expect(find.text('Local history  ·  2'), findsOneWidget);
      await tap(t, find.byKey(const ValueKey('project-Booking')));
      expect(find.text('Show a weekly count.'), findsNothing);
      await add(t, 'Use a day view.');
      expect((await SharedPreferencesAsync().getKeys()).length, 2);
      await open(t, store);
      expect(find.text('Show a weekly count.'), findsOneWidget);
      expect(find.text('Use a bigger number.'), findsOneWidget);
      expect(find.text('Use a day view.'), findsNothing);
      await tap(t, find.byKey(const ValueKey('project-Booking')));
      expect(find.text('Use a day view.'), findsOneWidget);
    },
  );

  testWidgets(
    'User and branch isolation, non-admin denial and unsaved draft lifetime',
    (t) async {
      await open(t, _store());
      await add(t, 'Only alpha 1');
      await t.enterText(draft, 'Draft only');
      await tap(t, find.byKey(const ValueKey('project-HR')));
      expect(t.widget<TextField>(draft).controller!.text, isEmpty);
      await tap(t, find.byKey(const ValueKey('project-Hospital home')));
      expect(t.widget<TextField>(draft).controller!.text, 'Draft only');
      await open(t, _store(user: 'beta'));
      expect(find.text('Only alpha 1'), findsNothing);
      await open(t, _store(branch: 2));
      expect(find.text('Only alpha 1'), findsNothing);
      await open(t, _store(role: 'reception'));
      expect(find.text('Administrator access required.'), findsOneWidget);
      await open(t, _store());
      expect(find.text('Only alpha 1'), findsOneWidget);
      expect(t.widget<TextField>(draft).controller!.text, isEmpty);
    },
  );

  testWidgets(
    'Remove and clear require confirmation and cannot alter a different project',
    (t) async {
      await open(t, _store());
      await add(t, 'Original');
      await tap(t, find.byKey(const ValueKey('project-HR')));
      await add(t, 'Shift');
      await add(t, 'Roster', action: 'Save follow-up');
      await tap(t, find.byTooltip('Remove entry'));
      await tap(t, find.text('Cancel'));
      expect(find.text('Roster'), findsOneWidget);
      await tap(t, find.byTooltip('Remove entry'));
      await tap(t, find.text('Remove'));
      expect(find.text('Roster'), findsNothing);
      expect(find.text('Shift'), findsOneWidget);
      await tap(t, find.text('Clear history'));
      await tap(t, find.text('Cancel'));
      expect(find.text('Shift'), findsOneWidget);
      await tap(t, find.text('Clear history'));
      await tap(t, find.widgetWithText(FilledButton, 'Clear history'));
      expect(find.text('Shift'), findsNothing);
      expect((await SharedPreferencesAsync().getKeys()).length, 1);
      await tap(t, find.byKey(const ValueKey('project-Hospital home')));
      expect(find.text('Original'), findsOneWidget);
    },
  );

  testWidgets(
    'Clipboard only includes the selected brief and text, and stale writes are refused',
    (t) async {
      await open(t, _store());
      for (
        int i = 0;
        i < 30 && find.text('Project brief').evaluate().isEmpty;
        i++
      ) {
        await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 10)),
        );
        await t.pump();
      }
      expect(find.text('Project brief'), findsOneWidget);
      String copied = '';
      final messenger = t.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = call.arguments['text'];
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
      );
      await add(t, 'Keep this separate');
      await t.enterText(draft, 'Copy only this');
      await t.pumpAndSettle();
      await tap(t, find.text('Copy for ChatGPT'));
      expect(copied, contains('Oyudent Hospital / Hospital home'));
      expect(copied, endsWith('Copy only this'));
      expect(copied, isNot(contains('Keep this separate')));
      final prefs = SharedPreferencesAsync();
      final key = (await prefs.getKeys()).single;
      final fresh = jsonEncode([
        {
          'time': DateTime.now().toUtc().toIso8601String(),
          'text': 'Other window',
          'followUp': false,
        },
      ]);
      await prefs.setString(key, fresh);
      await tap(t, find.text('Save follow-up'));
      expect(await prefs.getString(key), fresh);
      expect(find.text('Other window'), findsOneWidget);
      expect(t.widget<TextField>(draft).controller!.text, 'Copy only this');
    },
  );

  testWidgets(
    'Mongolian phone layout can save locally and select a different project',
    (t) async {
      clinicLanguage.setLocale(const Locale('mn'));
      await open(t, _store(), size: const Size(360, 720));
      await add(t, 'Шинэ харагдац', action: 'Хүсэлт хадгалах');
      expect(find.text('Нэмэлт хадгалах'), findsOneWidget);
      await tap(t, find.byType(DropdownButtonFormField<String>));
      await tap(t, find.text('Цаг захиалга').last);
      expect(find.text('Хүсэлт хадгалах'), findsOneWidget);
      expect(find.text('Шинэ харагдац'), findsNothing);
      expect(t.takeException(), isNull);
    },
  );
}
