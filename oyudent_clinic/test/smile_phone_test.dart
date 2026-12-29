import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/smile/smile_page.dart';

// Synthetic solid 4x3 JPEG. No patient data.
const _jpeg =
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==';
const _address = 'https://192.168.1.10:8843/phone';

class _PhoneSession extends HospitalSession {
  _PhoneSession() {
    scopes = {'records'};
    user = 'clinic';
    role = 'admin';
    branch = 7;
  }
  final requests = <String>[];
  int expiry = 180;
  String url = _address;
  String? incoming;
  Completer<RowData>? pending;

  @override
  Future<RowData> call(String path, [RowData? data]) async {
    if (path == 'phone/start') {
      expect(data, isEmpty);
      requests.add('POST');
      return {'url': url, 'code': '00123456', 'expires': expiry};
    }
    expect(path, 'phone/00123456');
    expect(data, isNull);
    requests.add('GET');
    if (pending != null) return pending!.future;
    return incoming == null
        ? {'status': 'waiting'}
        : {'status': 'ready', 'image': incoming};
  }

  @override
  Future<void> cancelPhonePhoto(String code) async {
    expect(code, '00123456');
    requests.add('DELETE');
  }
}

Future<ClinicStore> _show(WidgetTester t, _PhoneSession api) async {
  await t.binding.setSurfaceSize(const Size(1270, 850));
  addTearDown(() => t.binding.setSurfaceSize(null));
  final store = ClinicStore(
    const Clinic([], [], branchId: 7, actor: 'clinic'),
    (_) async => fail('No implicit save'),
    session: api,
  );
  await t.pumpWidget(
    MaterialApp(
      theme: clinicTheme(),
      home: SmilePage(store: store),
    ),
  );
  await t.tap(find.text('Receive from phone'));
  await t.pump();
  expect(api.requests, isEmpty);
  await t.tap(find.byType(Checkbox));
  await t.pumpAndSettle();
  await t.tap(find.text('Receive from phone'));
  await t.pump();
  await t.pump();
  return store;
}

Future<void> _until(WidgetTester t, Finder finder) async {
  for (int i = 0; i < 100 && finder.evaluate().isEmpty; i++) {
    await t.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 10)),
    );
    await t.pump();
  }
  expect(finder, findsOneWidget);
  await t.pumpAndSettle();
}

void main() {
  testWidgets(
    'One-time code, photo review, explicit consent and editor handoff',
    (t) async {
      final api = _PhoneSession();
      await _show(t, api);
      expect(api.requests, ['POST']);
      expect(find.text('00123456'), findsOneWidget);
      expect(find.text(_address), findsOneWidget);
      expect(find.textContaining('unknown certificate'), findsOneWidget);
      await t.pump(const Duration(seconds: 2));
      expect(api.requests, ['POST', 'GET']);
      api.incoming = _jpeg;
      await t.pump(const Duration(seconds: 2));
      await _until(t, find.text('Review phone photo'));
      expect(find.text('00123456'), findsNothing);
      await t.pump(const Duration(seconds: 6));
      expect(api.requests, ['POST', 'GET', 'GET']);
      await t.tap(find.text('Use this photo'));
      await t.pump();
      expect(find.text('Review phone photo'), findsOneWidget);
      await t.tap(find.byType(Checkbox));
      await t.pump();
      await t.tap(find.text('Use this photo'));
      await _until(t, find.text('Save to chart'));
      expect(find.text('Review phone photo'), findsNothing);
      expect(api.requests, ['POST', 'GET', 'GET']);
    },
  );

  testWidgets('Cancel invalidates code and ignores an outstanding read', (
    t,
  ) async {
    final api = _PhoneSession()..pending = Completer<RowData>();
    await _show(t, api);
    await t.pump(const Duration(seconds: 6));
    expect(api.requests, ['POST', 'GET']);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    api.pending!.complete({'status': 'ready', 'image': _jpeg});
    await t.pump(const Duration(seconds: 5));
    expect(api.requests, ['POST', 'GET', 'DELETE']);
    expect(find.text('Receive from phone'), findsOneWidget);
    expect(find.text('Review phone photo'), findsNothing);
  });

  testWidgets('Expired codes are cleared and cannot receive another photo', (
    t,
  ) async {
    final api = _PhoneSession()..expiry = 3;
    await _show(t, api);
    await t.pump(const Duration(seconds: 4));
    expect(find.text('00123456'), findsNothing);
    expect(find.text('Request new code'), findsOneWidget);
    expect(api.requests, ['POST', 'GET', 'DELETE']);
  });

  testWidgets('Rejects non-clinic URL before displaying pairing code', (
    t,
  ) async {
    final api = _PhoneSession()..url = 'https://outside.invalid:8843/phone';
    await _show(t, api);
    expect(find.text('00123456'), findsNothing);
    expect(find.textContaining('Phone transfer unavailable'), findsOneWidget);
    expect(api.requests, ['POST', 'DELETE']);
  });
}
