import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/shared_sync.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

class _Api extends HospitalSession {
  _Api() {
    user = 'test';
    role = 'admin';
    scopes = {
      'team',
      'hr',
      'schedule',
      'patients',
      'records',
      'care',
      'billing',
      'stock',
      'lab',
      'portal',
      'dashboard',
      'assistant',
      'catalog',
    };
  }
  var latest = 1;
  var checks = 0;
  var loads = 0;
  var offline = false;
  Completer<void>? delay;
  @override
  Future<RowData> call(String path, [RowData? data]) async {
    if (path == 'logout') return {};
    if (path == 'revision') {
      checks++;
      if (offline) throw const FormatException('Offline');
      return {'revision': latest};
    }
    if (path == 'save') {
      expect(data!['revision'], revision);
      latest++;
      return {'revision': latest};
    }
    expect(path, 'state');
    loads++;
    final rev = latest;
    final snapshot = {
      'revision': rev,
      'branches': [
        {'id': 1, 'name': 'Branch $rev'},
      ],
      'accounts': [],
      'events': [],
      'doctorRequests': [],
      'clinic': jsonDecode(
        Clinic([Patient(1, 'Version $rev', '00000001')], const []).encode(),
      ),
    };
    await delay?.future;
    return snapshot;
  }
}

void main() {
  final previous = SharedPreferencesAsyncPlatform.instance;
  setUp(
    () => SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty(),
  );
  tearDown(() => SharedPreferencesAsyncPlatform.instance = previous);

  test(
    'sync is opt-in, remembers the setting and only reads changes',
    () async {
      final api = _Api();
      final store = await ClinicStore.shared(api);
      Future<void> poll() => store.pollChanges(canApply: () => true);
      await poll();
      expect(api.checks, 0);
      expect(await store.setAutoSync(true), isTrue);
      expect((await ClinicStore.shared(_Api())).autoSync.value, isTrue);
      await poll();
      expect(api.checks, 1);
      expect(api.loads, 1);
      api.offline = true;
      await poll();
      expect(store.syncStatus.value.issue, 'Offline');
      expect(api.revision, 1);
      api.offline = false;
      api.latest = 2;
      await poll();
      expect(store.clinic.person(1).name, 'Version 2');
      expect(store.syncStatus.value.issue, isNull);
      expect(api.loads, 2);
      await store.setAutoSync(false);
      expect((await ClinicStore.shared(_Api())).autoSync.value, isFalse);
    },
  );

  test(
    'ignore late or overlapping loads without advancing a stale write revision',
    () async {
      final api = _Api();
      final store = await ClinicStore.shared(api);
      await store.setAutoSync(true);
      api.latest = 2;
      api.delay = Completer<void>();
      var safe = true;
      final waiting = store.pollChanges(canApply: () => safe);
      await Future<void>.delayed(Duration.zero);
      await store.pollChanges(canApply: () => true);
      expect(api.checks, 1);
      expect(api.loads, 2);
      safe = false;
      api.delay!.complete();
      await waiting;
      expect(store.clinic.person(1).name, 'Version 1');
      expect(api.branchName, 'Branch 1');
      expect(api.revision, 1);

      api.delay = Completer<void>();
      final racing = store.pollChanges(canApply: () => true);
      await Future<void>.delayed(Duration.zero);
      await store.update((c) => c.register('Local save', '00000002'));
      api.delay!.complete();
      await racing;
      expect(store.clinic.person(2).name, 'Local save');
      expect(api.revision, 3);
    },
  );

  testWidgets(
    'foreground sync pauses during a form, resumes and stops when disabled',
    (t) async {
      final api = _Api();
      final store = await ClinicStore.shared(api);
      await t.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: SharedSyncView(
            store: store,
            child: Scaffold(
              body: Column(
                children: [
                  SharedSyncPanel(store: store),
                  Builder(
                    builder: (context) => TextButton(
                      onPressed: () => showDialog<void>(
                        context: context,
                        builder: (ctx) => AlertDialog(
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(ctx),
                              child: const Text('Close form'),
                            ),
                          ],
                        ),
                      ),
                      child: const Text('Edit'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      await t.tap(find.text('Auto sync'));
      await t.pumpAndSettle();
      expect(api.checks, 1);
      await t.pump(const Duration(seconds: 20));
      expect(api.checks, 2);
      await t.tap(find.text('Edit'));
      await t.pumpAndSettle();
      await t.pump(const Duration(seconds: 40));
      expect(api.checks, 2);
      await t.tap(find.text('Close form'));
      await t.pumpAndSettle();
      expect(api.checks, 3);
      await t.tap(find.text('Auto sync'));
      await t.pumpAndSettle();
      await t.pump(const Duration(minutes: 1));
      expect(api.checks, 3);
      expect(t.takeException(), isNull);
    },
  );

  Future<void> openHospital(
    WidgetTester t,
    _Api api, {
    double width = 800,
  }) async {
    t.view.physicalSize = Size(width, 760);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    final store = await ClinicStore.shared(api);
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: HospitalHub(store: store),
      ),
    );
    await t.pumpAndSettle();
    expect(find.text('Auto sync'), findsNothing);
    expect(
      find.text('Management dashboard'),
      api.admin ? findsOneWidget : findsNothing,
    );
    expect(t.takeException(), isNull);
  }

  Future<void> tap(WidgetTester t, Finder target) async {
    await t.ensureVisible(target);
    await t.pumpAndSettle();
    await t.tap(target);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  testWidgets('shared settings keep administration and HR launches in Apps', (
    t,
  ) async {
    await openHospital(t, _Api());
    expect(find.text('HR attendance'), findsNothing);
    expect(find.text('Doctor workload'), findsOneWidget);
    await tap(t, find.text('Hospital'));
    expect(find.text('Hospital settings'), findsOneWidget);
    expect(find.text('Auto sync'), findsOneWidget);
    expect(find.text('Management dashboard'), findsNothing);
    for (final m in Module.values) {
      if (m != Module.directory && m != Module.team) {
        expect(find.text(m.label), findsNothing);
      }
    }
    await tap(t, find.text('Doctor invitations'));
    expect(find.text('Invite doctor'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Staff & branches'));
    expect(find.text('New account'), findsOneWidget);
    expect(find.text('New branch'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Management'));
    expect(find.text('Management dashboard'), findsOneWidget);
    await tap(t, find.text('Apps'));
    await tap(t, find.text('HR attendance'));
    expect(find.text('Clock in'), findsWidgets);
  });

  testWidgets('unlinked doctors start in their inbox without clinical access', (
    t,
  ) async {
    final api = _Api()
      ..role = 'doctor'
      ..scopes = {
        'schedule',
        'patients',
        'records',
        'care',
        'lab',
        'stock',
        'dashboard',
        'assistant',
      };
    await openHospital(t, api);
    expect(find.text('Link your doctor profile'), findsOneWidget);
    expect(find.text('Patient records'), findsNothing);
    expect(find.text('Treatment plans'), findsNothing);
    expect(find.text('Clinical visits'), findsNothing);
    expect(find.text('Billing'), findsNothing);
    expect(find.text('HR attendance'), findsNothing);
    expect(find.text('Doctor invitations · 0'), findsOneWidget);
    expect(find.text('No pending invitations.'), findsOneWidget);
    expect(find.text('Invite doctor'), findsNothing);
    expect(find.text('Hospital'), findsNothing);
    await tap(t, find.text('Account'));
    expect(find.text('My account'), findsOneWidget);
    expect(find.text('Auto sync'), findsOneWidget);
    expect(find.text('Sign out'), findsOneWidget);
    expect(find.text('Staff & branches'), findsNothing);
  });

  testWidgets('shared desktop switches workflows without signing out', (
    t,
  ) async {
    final api = _Api();
    await openHospital(t, api, width: 1280);
    expect(find.text('Management dashboard'), findsOneWidget);
    await tap(t, find.text('Apps'));
    expect(find.text('Patient records'), findsOneWidget);
    expect(find.text('HR attendance'), findsOneWidget);
    expect(find.text('Staff & branches'), findsOneWidget);
    await tap(t, find.text('Schedule'));
    expect(find.text('Clinic calendar'), findsOneWidget);
    expect(find.text('Patient records'), findsNothing);
    expect(find.text('HR attendance'), findsNothing);
    expect(find.text('Auto sync'), findsNothing);
    await tap(t, find.text('Hospital'));
    expect(find.text('Staff & branches'), findsOneWidget);
    expect(find.text('Auto sync'), findsOneWidget);
    expect(find.text('Doctor invitations'), findsOneWidget);
    await tap(t, find.text('Management'));
    expect(find.text('Management dashboard'), findsOneWidget);
    expect(find.text('Staff & branches'), findsNothing);
    expect(api.loads, 1);
  });

  for (final width in [375.0, 1280.0]) {
    testWidgets('reception has no management or clinical tools at $width', (
      t,
    ) async {
      final api = _Api()
        ..role = 'reception'
        ..scopes = {'schedule', 'patients', 'billing', 'portal', 'assistant'};
      await openHospital(t, api, width: width);
      expect(find.text('Clinic calendar'), findsOneWidget);
      expect(find.text('Assistant'), findsOneWidget);
      for (final denied in [
        'Management',
        'Clinical visits',
        'Patient charts',
        'Billing',
        'Patient portal',
        'CBCT',
        'Dental lab',
        'Inventory',
        'Services',
        'Doctors',
        'HR attendance',
        'Doctor dashboard',
        'Clinical tools',
        'My day',
        'Hospital',
      ]) {
        expect(find.text(denied), findsNothing);
      }
      await tap(t, find.text('Assistant'));
      expect(find.text('Waiting list'), findsOneWidget);
      expect(find.text('Examined teeth'), findsNothing);
      expect(find.text('Doctor minutes'), findsNothing);
      await t.enterText(find.byType(TextField).first, 'Examined teeth today');
      await tap(t, find.byTooltip('Send request'));
      expect(
        find.text('Ask about the schedule, waiting list or available times.'),
        findsOneWidget,
      );
      await tap(t, find.text('Patients'));
      expect(find.text('Register patient'), findsOneWidget);
      await tap(t, find.text('Version 1'));
      expect(find.text('Book appointment'), findsOneWidget);
      expect(find.text('Billing'), findsNothing);
      expect(find.text('Patient portal'), findsNothing);
      expect(find.text('Patient records'), findsNothing);
      expect(find.text('Open 3D tooth chart'), findsNothing);
      await tap(t, find.text('Close'));
      await tap(t, find.text('Account'));
      expect(find.text('Auto sync'), findsOneWidget);
      expect(find.text('Hospital settings'), findsNothing);
      expect(find.text('Sign out'), findsOneWidget);
      expect(find.text('Staff & branches'), findsNothing);
      expect(find.text('Doctor invitations'), findsNothing);
      expect(find.text('Management'), findsNothing);
    });
  }

  for (final (role, link, width) in const [
    ('lab', 'Dental lab', 1280.0),
    ('stock', 'Inventory', 375.0),
    ('billing', 'Billing', 800.0),
  ]) {
    testWidgets('shared $role can navigate without schedule access', (t) async {
      final api = _Api()
        ..role = role
        ..scopes = {role, if (role == 'billing') 'portal'};
      await openHospital(t, api, width: width);
      expect(
        find.text(switch (role) {
          'lab' => 'Laboratory dashboard',
          'stock' => 'Inventory dashboard',
          _ => 'Billing dashboard',
        }),
        findsOneWidget,
      );
      expect(find.text('Management'), findsNothing);
      expect(find.text('Staff & branches'), findsNothing);
      expect(find.text('Doctor invitations'), findsNothing);
      expect(find.text(link), findsOneWidget);
      for (final denied in [
        'Schedule',
        'Patients',
        'Patient records',
        'Clinical visits',
        'Patient charts',
        'Services',
        'Doctors',
        'Assistant',
        'HR attendance',
        if (role != 'lab') 'Dental lab',
        if (role != 'stock') 'Inventory',
        if (role != 'billing') 'Billing',
      ]) {
        expect(find.text(denied), findsNothing);
      }
      await tap(t, find.text(link));
      if (role == 'billing') {
        expect(find.text('Select patient'), findsOneWidget);
        await tap(t, find.text('Version 1'));
      }
      final title = role == 'lab' ? 'Dental laboratory' : link;
      expect(find.widgetWithText(AppBar, title), findsOneWidget);
    });
  }
}
