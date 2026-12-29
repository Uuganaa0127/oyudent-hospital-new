import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/hospital/team_admin.dart';

const _clinic = Clinic([Patient(7, 'Demo patient', '00000001')], []);

class _FakeAdmin extends HospitalSession {
  _FakeAdmin() {
    role = 'admin';
    user = 'manager';
    scopes = {'team'};
    branchName = 'Main';
    branches = [
      {'id': 1, 'name': 'Main'},
    ];
    accounts = [
      {'user': user, 'active': 1, 'branch': 1, 'role': role},
      {'user': 'dental', 'active': 1, 'branch': 1, 'role': 'doctor'},
    ];
    events = [
      {'date': '2026-12-17 01:02:03', 'user': user, 'action': 'Signed in'},
    ];
  }
  int refreshes = 0;
  bool stale = false;
  @override
  Future<String> read() async {
    refreshes++;
    return _clinic.encode();
  }

  @override
  Future<RowData> call(String path, [RowData? data]) async {
    if (stale) {
      throw const FormatException(
        'Another change was saved. Refresh the hospital and review your changes.',
      );
    }
    final item = data!;
    switch (path) {
      case 'branch':
        branches.add({'id': 2, 'name': item['name']});
      case 'active':
        accounts.singleWhere((a) => a['user'] == item['user'])['active'] =
            item['active'] ? 1 : 0;
      case 'account':
        accounts.add({...item, 'active': 1}..remove('password'));
      default:
        fail('Unexpected call');
    }
    return {};
  }
}

void main() {
  Future<_FakeAdmin> show(WidgetTester tester) async {
    final session = _FakeAdmin();
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(370, 820);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = ClinicStore(
      _clinic,
      (_) async => fail('Do not save clinic data.'),
      session: session,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: TeamAdmin(store: store),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return session;
  }

  Future<void> press(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) =>
      press(tester, find.text(label).last);

  testWidgets(
    'Narrow team view confirms access changes and refreshes after writes',
    (tester) async {
      final session = await show(tester);
      expect(find.text('Disable'), findsOneWidget);
      expect(find.text('Signed in'), findsOneWidget);
      await tap(tester, 'Disable');
      await tap(tester, 'Cancel');
      expect(session.refreshes, 0);
      await tap(tester, 'Disable');
      await tap(tester, 'Confirm disable');
      expect(session.accounts.last['active'], 0);
      await tap(tester, 'Enable');
      await tap(tester, 'Confirm enable');
      expect(session.accounts.last['active'], 1);
      expect(session.refreshes, 2);
      await tap(tester, 'New branch');
      await tester.enterText(find.byType(TextField), 'South');
      await tap(tester, 'Create branch');
      expect(session.refreshes, 3);
      expect(find.text('South'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Patient account requires a chart and passes the branch and patient ID',
    (tester) async {
      final session = await show(tester);
      await tap(tester, 'New account');
      await tester.enterText(find.byType(TextField).first, 'sample');
      await press(tester, find.byType(DropdownButtonFormField<String>));
      await tap(tester, 'Patient');
      await tap(tester, 'Create account');
      expect(find.text('Choose the patient chart.'), findsOneWidget);
      await press(tester, find.byType(DropdownButtonFormField<int>).last);
      await tap(tester, 'Demo patient · PT-0007');
      for (final i in [1, 2]) {
        await tester.enterText(
          find.byType(TextField).at(i),
          'test-only-secret',
        );
      }
      await tap(tester, 'Create account');
      expect(session.refreshes, 1);
      expect(session.accounts.last, {
        'user': 'sample',
        'role': 'patient',
        'patient': 7,
        'branch': 1,
        'active': 1,
      });
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Conflicting writes ask for a manual refresh', (tester) async {
    final session = await show(tester);
    session.stale = true;
    await tap(tester, 'Disable');
    await tap(tester, 'Confirm disable');
    expect(find.textContaining('Refresh the hospital'), findsOneWidget);
    expect(session.refreshes, 0);
    expect(session.accounts.last['active'], 1);
  });
}
