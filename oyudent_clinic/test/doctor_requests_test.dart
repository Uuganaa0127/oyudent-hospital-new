import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/doctor_requests.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';

const _clinic = Clinic([], []);
RowData _request({
  String user = 'doc',
  String mode = 'inbox',
  int branch = 1,
}) => {
  'id': 1,
  'user': user,
  'name': 'Dr. Test',
  'branch': branch,
  'branchName': 'Central',
  'specialty': 'General',
  'room': 'Room 2',
  'phone': '',
  'email': '',
  'status': 'pending',
  'created': '2026-12-20T09:00:00Z',
  'expires': '2026-12-23T09:00:00Z',
  'mode': mode,
};

class _Fake extends HospitalSession {
  _Fake(String who) {
    role = who;
    user = who == 'admin' ? 'manager' : 'doc';
    scopes = who == 'admin' ? {'team', 'catalog'} : {};
    branchName = 'Central';
    accounts = [
      {'active': 1, 'role': 'doctor', 'branch': 1, 'user': 'doc'},
      {'active': 1, 'role': 'doctor', 'branch': 3, 'user': 'elsewhere'},
      {'active': 0, 'role': 'doctor', 'branch': 1, 'user': 'disabled'},
      {'active': 1, 'role': 'reception', 'branch': 1, 'user': 'desk'},
    ];
  }

  int refreshes = 0;
  bool offline = false;
  final calls = <(String, RowData)>[];
  @override
  Future<String> read() async {
    refreshes++;
    if (offline) throw const FormatException('Offline');
    return _clinic.encode();
  }

  @override
  Future<RowData> call(String path, [RowData? data]) async {
    final body = data!;
    calls.add((path, body));
    switch (path) {
      case 'doctor-requests':
        final old = body['user'] == 'doc';
        final row = _request(user: body['user'], mode: old ? 'inbox' : 'code');
        doctorRequests.add(row);
        return {'request': row, if (!old) 'code': 'synthetic-once'};
      case 'doctor-requests/cancel':
      case 'doctor-requests/respond':
        doctorRequests.first['status'] = body['decision'] ?? 'cancelled';
        return {};
      case 'doctor-invitation/preview':
        if (body['code'] != 'sample') {
          throw const FormatException(
            'This invitation is unavailable or has expired.',
          );
        }
        return {'request': _request(mode: 'code')};
      case 'doctor-invitation/respond':
        return {'status': body['decision']};
      default:
        fail('Unexpected call $path');
    }
  }
}

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  tearDown(() => clinicLanguage.setLocale(const Locale('en')));
  Future<void> open(WidgetTester t, _Fake api, {bool narrow = false}) async {
    final store = ClinicStore(
      _clinic,
      (_) async =>
          fail('Invitation UI cannot write a doctor to the directory.'),
      session: api,
    );
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = narrow ? const Size(360, 760) : const Size(1080, 900);
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: Builder(
            builder: (ctx) => SingleChildScrollView(
              child: Column(
                children: [
                  TextButton(
                    onPressed: () => inviteDoctor(ctx, store),
                    child: const Text('Invite'),
                  ),
                  TextButton(
                    onPressed: () => redeemDoctorInvitation(ctx, api),
                    child: const Text('Redeem'),
                  ),
                  DoctorRequests(store: store),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, String label) async {
    final f = find.text(tr(label)).last;
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  testWidgets(
    'New login shows its private code once, even after refresh failure',
    (t) async {
      final api = _Fake('admin')..offline = true;
      await open(t, api, narrow: true);
      await tap(t, 'Invite');
      await tap(t, 'Send invitation');
      expect(api.calls, isEmpty);
      await t.enterText(
        find.byKey(const ValueKey('invite-user')),
        '  doctor.new  ',
      );
      await t.enterText(find.byKey(const ValueKey('invite-name')), 'Dr. Test');
      await tap(t, 'Send invitation');
      expect(api.calls.single.$1, 'doctor-requests');
      expect(api.calls.single.$2['user'], 'doctor.new');
      expect(api.refreshes, 1);
      expect(find.text('synthetic-once'), findsOneWidget);
      expect(
        find.text('Saved. Refresh the hospital to see the changes.'),
        findsOneWidget,
      );
      await tap(t, 'Close');
      expect(find.text('synthetic-once'), findsNothing);
    },
  );

  testWidgets(
    'Pick only active doctors in this branch and cancel after confirmation',
    (t) async {
      final api = _Fake('admin');
      await open(t, api);
      await tap(t, 'Invite');
      await tap(t, 'New username');
      for (final name in ['disabled', 'elsewhere', 'desk']) {
        expect(find.text(name), findsNothing);
      }
      await tap(t, 'doc');
      expect(find.byKey(const ValueKey('invite-user')), findsNothing);
      await t.enterText(find.byKey(const ValueKey('invite-name')), 'Dr. Test');
      await tap(t, 'Send invitation');
      expect(api.calls.single.$2['user'], 'doc');
      expect(find.text('Invitation sent'), findsOneWidget);
      expect(find.byType(SelectableText), findsNothing);
      await tap(t, 'Close');
      await tap(t, 'Cancel invitation');
      await tap(t, 'Cancel');
      expect(api.calls, hasLength(1));
      await tap(t, 'Cancel invitation');
      await tap(t, 'Cancel invitation');
      expect(api.calls.last.$1, 'doctor-requests/cancel');
      expect(api.calls.last.$2, {'id': 1});
      expect(api.refreshes, 2);
    },
  );

  testWidgets('A request invalidated while being reviewed cannot be approved', (
    t,
  ) async {
    final api = _Fake('doctor')..doctorRequests = [_request()];
    await open(t, api);
    await tap(t, 'Review invitation');
    api.doctorRequests.single['status'] = 'cancelled';
    await tap(t, 'Approve and join');
    expect(api.calls, isEmpty);
    expect(
      find.text('This invitation is unavailable or has expired.'),
      findsOneWidget,
    );
    await tap(t, 'Cancel');
    expect(find.text('Review invitation'), findsNothing);
  });

  for (final approved in [true, false]) {
    testWidgets(
      'Doctor inbox filters unrelated requests and responds ($approved)',
      (t) async {
        final api = _Fake('doctor')
          ..doctorRequests = [
            _request(),
            _request(user: 'other'),
            _request(branch: 2),
            _request(mode: 'code'),
          ];
        await open(t, api, narrow: true);
        await tap(t, 'Invite');
        expect(find.text('Send invitation'), findsNothing);
        expect(find.text('Review invitation'), findsOneWidget);
        expect(find.text('Cancel invitation'), findsNothing);
        await tap(t, 'Review invitation');
        expect(find.text('Central'), findsOneWidget);
        expect(find.byType(TextField), findsNothing);
        await tap(t, approved ? 'Approve and join' : 'Decline');
        expect(api.calls.single.$1, 'doctor-requests/respond');
        expect(api.calls.single.$2, {
          'id': 1,
          'decision': approved ? 'approved' : 'declined',
        });
        expect(api.refreshes, 1);
        expect(find.text('Review invitation'), findsNothing);
      },
    );
  }

  testWidgets(
    'New doctor previews and approves only with matching valid passwords',
    (t) async {
      final api = _Fake('');
      await open(t, api, narrow: true);
      await tap(t, 'Redeem');
      await t.enterText(find.byType(TextField), 'bad');
      await tap(t, 'Review invitation');
      expect(
        find.text('This invitation is unavailable or has expired.'),
        findsOneWidget,
      );
      await t.enterText(find.byType(TextField), 'sample');
      await tap(t, 'Review invitation');
      expect(api.calls.last.$1, 'doctor-invitation/preview');
      expect(find.text('Dr. Test'), findsOneWidget);
      expect(find.byType(TextField), findsNWidgets(2));
      await t.enterText(find.byType(TextField).first, 'example-only-password');
      await tap(t, 'Approve and join');
      expect(api.calls, hasLength(2));
      await t.enterText(find.byType(TextField).last, 'example-only-password');
      await tap(t, 'Approve and join');
      expect(api.calls.last.$1, 'doctor-invitation/respond');
      expect(api.calls.last.$2, {
        'code': 'sample',
        'decision': 'approved',
        'password': 'example-only-password',
      });
      expect(find.text('Sign in with your new password.'), findsOneWidget);
    },
  );

  testWidgets('Declining a code in Mongolian never sends a password', (
    t,
  ) async {
    clinicLanguage.setLocale(const Locale('mn'));
    final api = _Fake('');
    await open(t, api, narrow: true);
    await tap(t, 'Redeem');
    await t.enterText(find.byType(TextField), 'sample');
    await tap(t, 'Review invitation');
    await tap(t, 'Decline');
    expect(api.calls.last.$2, {'code': 'sample', 'decision': 'declined'});
    expect(find.text(tr('Invitation declined')), findsOneWidget);
  });
}
