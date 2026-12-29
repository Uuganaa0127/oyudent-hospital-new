import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/staffing/plan.dart';
import 'package:oyudent_clinic/staffing/staffing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

class _PlanningApi extends HospitalSession {
  _PlanningApi() {
    user = 'test-admin';
    role = 'admin';
    scopes = {'hr', 'schedule'};
  }

  Clinic remote = const Clinic([], []);
  int latest = 1;
  int attempts = 0;

  @override
  Future<RowData> call(String path, [RowData? data]) async {
    if (path == 'revision') return {'revision': latest};
    if (path == 'save') {
      attempts++;
      if (data!['revision'] != latest)
        throw const FormatException('Revision conflict.');
      remote = Clinic.fromMap(data['clinic']);
      return {'revision': ++latest};
    }
    expect(path, 'state');
    return {
      'revision': latest,
      'branches': [
        {'id': 1, 'name': 'East'},
      ],
      'accounts': [],
      'events': [],
      'clinic': jsonDecode(remote.encode()),
    };
  }
}

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  final old = SharedPreferencesAsyncPlatform.instance;
  setUp(
    () => SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty(),
  );
  tearDown(() {
    SharedPreferencesAsyncPlatform.instance = old;
    clinicLanguage.setLocale(const Locale('en'));
  });
  final day = dayOf(DateTime.now());
  testWidgets(
    'admin plans are shared, stale writes stop, and reload fetches another PC’s plan',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(860, 860));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final api = _PlanningApi();
      final store = await ClinicStore.shared(api);
      final key = planKey(store, day);
      // A leftover, invalid local value must never affect a shared branch.
      await SharedPreferencesAsync().setString(key, 'not a plan');
      await tester.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: Scaffold(
            body: SingleChildScrollView(child: Staffing(store: store)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> press(Finder target) async {
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      final doctor = find.byKey(const ValueKey('plan-Dr. Anu'));
      expect(find.text('East'), findsOneWidget);
      await press(doctor);
      await press(find.text('Save plan'));
      expect(sharedPlans(api.remote, day)['Dr. Anu']!.coveredMinutes, 540);
      await press(doctor);
      api.remote = withSharedPlan(
        api.remote,
        day,
        'Dr. Anu',
        DoctorPlan(shift: RosterPeriod(600, 840)),
      );
      api.latest++;
      await press(find.text('Time off'));
      await press(find.text('Save plan'));
      expect(find.textContaining('Save not confirmed'), findsOneWidget);
      expect(api.attempts, 2);
      expect(sharedPlans(store.clinic, day)['Dr. Anu']!.coveredMinutes, 540);
      await press(find.byTooltip('Reload plan'));
      expect(find.textContaining('Planned 04:00'), findsOneWidget);
      await press(doctor);
      await press(find.text('Planned shift'));
      await press(find.text('Remove plan'));
      expect(sharedPlans(api.remote, day), isEmpty);
      expect(api.remote.rows('staffing').single['id'], 1);
      expect(await SharedPreferencesAsync().getString(key), 'not a plan');
    },
  );
  Visit at(
    int minutes, {
    int length = 30,
    Stage stage = Stage.booked,
    String doctor = 'Dr. Anu',
  }) => Visit(
    minutes,
    7,
    doctor,
    'Visit',
    day.add(Duration(minutes: minutes)),
    length,
    stage,
  );

  test(
    'coverage uses half-open intervals, actual leave overlap and active bookings only',
    () {
      final plan = DoctorPlan(
        shift: RosterPeriod(540, 1080),
        leave: RosterPeriod(780, 840),
      );
      expect(plan.coveredMinutes, 480);
      expect(plan.check(at(510)), Coverage.outsideShift);
      expect(plan.check(at(750)), Coverage.scheduled);
      expect(plan.check(at(751)), Coverage.onLeave);
      expect(plan.check(at(839)), Coverage.onLeave);
      expect(plan.check(at(840)), Coverage.scheduled);
      expect(plan.check(at(1051)), Coverage.outsideShift);
      expect(
        DoctorPlan(
          shift: RosterPeriod(540, 1080),
          leave: RosterPeriod(1000, 1160),
        ).coveredMinutes,
        460,
      );
      expect(
        DoctorPlan(leave: RosterPeriod(0, 1440)).check(at(390)),
        Coverage.onLeave,
      );
      expect(const DoctorPlan().check(at(390)), Coverage.noShift);
      expect(() => RosterPeriod(540, 540), throwsFormatException);
      expect(() => RosterPeriod(1080, 300), throwsFormatException);
      final clinic = Clinic([], [
        at(720, stage: Stage.finished),
        at(780),
        at(840, stage: Stage.cancelled),
        at(900, doctor: 'Dr. Other'),
        at(960, stage: Stage.arrived),
        at(1500),
      ]);
      expect(scheduledVisits(clinic, day, 'Dr. Anu').map((v) => v.id), [
        780,
        960,
      ]);
    },
  );

  test(
    'storage scope separates branch, date, server, demo and login, and guards access',
    () {
      final api = HospitalSession(base: 'https://example.org')
        ..user = 'admin'
        ..role = 'admin'
        ..scopes = {'hr', 'schedule'};
      final store = ClinicStore(
        const Clinic([], [], branchId: 1),
        (_) async {},
        session: api,
      );
      final key = planKey(store, day);
      expect(canPlan(store), isTrue);
      expect(key, isNot(contains('admin')));
      expect(planKey(store, day.add(const Duration(days: 1))), isNot(key));
      api.user = 'other';
      expect(planKey(store, day), isNot(key));
      api.user = 'admin';
      api.branch = 2;
      expect(canPlan(store), isFalse);
      store.clinic = store.clinic.copy(branchId: 2);
      expect(planKey(store, day), isNot(key));
      api.role = 'doctor';
      expect(canPlan(store), isFalse);
      final alt = ClinicStore(
        const Clinic([], [], branchId: 1),
        (_) async {},
        session: HospitalSession(base: 'https://other.org')..user = 'admin',
      );
      expect(planKey(alt, day), isNot(key));
      final demo = ClinicStore(const Clinic([], [], branchId: 1), (_) async {});
      expect(canPlan(demo), isTrue);
      expect(planKey(demo, day), isNot(key));
    },
  );

  test(
    'refuse stale edits and access changes without losing prior changes',
    () async {
      final initial = await DayPlan.load('local');
      final edited = await initial.save(
        'doctor',
        DoctorPlan(leave: RosterPeriod(0, 1440)),
        current: () => true,
      );
      await expectLater(
        initial.save('doctor', const DoctorPlan(), current: () => true),
        throwsStateError,
      );
      await expectLater(
        edited.save('doctor', const DoctorPlan(), current: () => false),
        throwsStateError,
      );
      final read = await DayPlan.load('local');
      expect(read.entries['doctor']!.leave!.fullDay, isTrue);
      final empty = await read.save(
        'doctor',
        const DoctorPlan(),
        current: () => true,
      );
      expect(empty.entries, isEmpty);
      await SharedPreferencesAsync().setString(
        'local',
        '{"doctor":{"shift":[480,420],"leave":null}}',
      );
      await expectLater(DayPlan.load('local'), throwsFormatException);
    },
  );

  testWidgets(
    'plan a partial absence, inspect the warning, reload and remove without chart writes',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(820, 860));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final clinic = Clinic([], [at(780)]);
      final store = ClinicStore(
        clinic,
        (_) async => fail('Unexpected clinic write'),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: Scaffold(
            body: SingleChildScrollView(child: Staffing(store: store)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> press(Finder f) async {
        await tester.ensureVisible(f);
        await tester.pumpAndSettle();
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      final doctor = find.byKey(const ValueKey('plan-Dr. Anu'));
      await press(doctor);
      await press(find.text('Time off'));
      await press(find.text('All day'));
      expect(find.text('From  13:00'), findsOneWidget);
      expect(find.textContaining('During time off'), findsOneWidget);
      await press(find.text('Save plan'));
      await press(find.byTooltip('Reload plan'));
      expect(find.textContaining('Planned 08:00'), findsOneWidget);
      expect(find.textContaining('During time off'), findsOneWidget);
      await press(doctor);
      await press(find.text('Time off'));
      await press(find.text('Planned shift'));
      await press(find.text('Remove plan'));
      expect(find.textContaining('During time off'), findsNothing);
      expect(store.clinic, same(clinic));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('phone planner fits Mongolian labels', (tester) async {
    await tester.binding.setSurfaceSize(const Size(320, 700));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    clinicLanguage.setLocale(const Locale('mn'));
    final store = ClinicStore(Clinic([], [at(720)]), (_) async {});
    await tester.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(child: Staffing(store: store)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Ээлж, чөлөө'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('plan-Dr. Anu')));
    await tester.pumpAndSettle();
    expect(find.text('Хадгалах'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
