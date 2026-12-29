import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/chairside.dart';
import 'package:oyudent_clinic/hospital/hub.dart';
import 'package:oyudent_clinic/hospital/scan_link.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/records.dart';
import 'package:oyudent_clinic/tooth_chart.dart';

RowData _file(int id, String group, {int patient = 1, String kind = 'cbct'}) =>
    {
      'id': id,
      'case': group,
      'patient': patient,
      'blob': 'blob-$id',
      'kind': kind,
      'size': 4,
      'name': kind == 'photo' ? 'same.png' : 'same.dcm',
      'date': '2026-02-04T04:01:00Z',
      'author': 'staff',
    };

Clinic _clinic(List<RowData> files, {String doctor = 'd1'}) => Clinic(
  const [Patient(1, 'First', '12345678'), Patient(2, 'Other', '87654321')],
  [Visit(4, 1, doctor, 'Cleaning', DateTime(2026, 2, 4), 30, Stage.arrived)],
  branchId: 1,
  actor: 'staff',
  doctors: const [Doctor('d1', 'Dentist'), Doctor('d2', 'Other doctor')],
  tables: {'files': files},
);

class _Api extends HospitalSession {
  _Api(this.latest) {
    role = 'doctor';
    doctorId = 'd1';
    user = 'staff';
    scopes = {'records'};
  }
  Clinic latest;
  final calls = <String>[];
  @override
  Future<RowData> call(String path, [RowData? data]) async {
    calls.add(path);
    if (path == 'revision') return {'revision': 3};
    if (path != 'state') fail('Unexpected API call $path');
    return {
      'revision': 3,
      'doctorId': doctorId,
      'accounts': [],
      'events': [],
      'branches': [
        {'id': 1, 'name': 'Office'},
      ],
      'clinic': jsonDecode(latest.encode()),
    };
  }
}

class _Store extends ClinicStore {
  _Store(Clinic initial, [_Api? api])
    : super(
        initial,
        (_) async => fail('No record edits expected'),
        session: api,
      );
  final reads = <String>[];
  Completer<Uint8List>? delay;
  @override
  Future<Uint8List> readBlob(String key) {
    reads.add(key);
    // Stop before the platform's native renderer for most widget tests.
    return delay?.future ??
        Future.error(const FormatException('Test download'));
  }
}

Future<void> _show(WidgetTester t, _Store store, {int visit = 4}) async {
  await t.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: ChairsideTools(
          store: store,
          patientId: 1,
          visitId: visit,
          full: true,
        ),
      ),
    ),
  );
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String label) async {
  await t.tap(find.text(label));
  await t.pumpAndSettle();
}

void main() {
  testWidgets('Splint reads only the selected arches even alongside CBCT', (
    t,
  ) async {
    final upper = _file(1, 'Scan', kind: 'upper')..['name'] = 'one.stl';
    final lower = _file(2, 'Scan', kind: 'lower')..['name'] = 'two.ply';
    final store = _Store(
      _clinic([upper, lower, _file(3, 'Scan'), _file(4, 'Scan')]),
    );
    store.delay = Completer<Uint8List>()..complete(Uint8List(4));
    await _show(t, store);
    final context = t.element(find.byType(ChairsideTools));
    var received = false;
    await openCaseScans(
      context,
      store,
      1,
      [lower, upper],
      openStudio: (files) async {
        expect(files.map((f) => f.kind), ['lower', 'upper']);
        expect(files.map((f) => f.ext), ['ply', 'stl']);
        received = true;
      },
    );
    expect(received, isTrue);
    expect(store.reads, ['blob-2', 'blob-1']);
    await expectLater(
      openCaseScans(context, store, 1, [
        _file(3, 'Scan'),
      ], openStudio: (_) async => fail('Incomplete study')),
      throwsFormatException,
    );
    expect(store.reads, ['blob-2', 'blob-1']);
  });
  test(
    'Secure chair URL uses only its origin and local preview keeps its API',
    () {
      expect(
        HospitalSession.apiBase(
          Uri.parse('https://clinic.test:8843/?chair=1&api=http://other'),
        ),
        'https://clinic.test:8843',
      );
      expect(
        HospitalSession.apiBase(Uri.parse('http://127.0.0.1:8791/?chair=1')),
        'http://127.0.0.1:8795',
      );
    },
  );
  testWidgets('Chair opens staff sign-in independently of the patient portal', (
    t,
  ) async {
    await t.pumpWidget(const MaterialApp(home: PortalLanding(chair: true)));
    expect(find.text('Staff sign in'), findsOneWidget);
    expect(find.text('Patient sign in'), findsNothing);
    expect(find.text('Clinic calendar'), findsNothing);
  });
  testWidgets('Patient chart has safe empty states with no sample case', (
    t,
  ) async {
    final store = _Store(_clinic([_file(1, 'Other', patient: 2)]));
    await t.pumpWidget(
      MaterialApp(
        home: ToothChart(
          store: store,
          patient: store.clinic.person(1),
          visitId: 4,
        ),
      ),
    );
    await t.pumpAndSettle();
    await _tap(t, 'CBCT');
    expect(find.text('No CBCT attached'), findsOneWidget);
    await _tap(t, 'Cancel');
    await _tap(t, 'Photos');
    expect(find.text('No photos attached'), findsOneWidget);
    await _tap(t, 'Patient records');
    expect(find.text('First'), findsWidgets);
    expect(find.text('Other'), findsNothing);
    expect(store.reads, isEmpty);
  });
  testWidgets('Only the selected patient and complete named series are read', (
    t,
  ) async {
    final store = _Store(
      _clinic([
        _file(1, 'A'),
        _file(2, 'B'),
        _file(3, 'B'),
        _file(4, 'B', patient: 2),
        _file(5, 'Private', patient: 2),
        _file(6, 'B', kind: 'photo'),
      ]),
    );
    await _show(t, store);
    await _tap(t, 'CBCT');
    expect(find.text('Choose a case'), findsOneWidget);
    expect(find.text('Private'), findsNothing);
    expect(store.reads, isEmpty);
    await _tap(t, 'B');
    expect(store.reads, ['blob-2', 'blob-3']);
    expect(find.text('Test download'), findsOneWidget);
  });
  testWidgets('The saved synthetic ZIP renders in the correct chair chart', (
    t,
  ) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(1150, 800);
    addTearDown(t.view.resetDevicePixelRatio);
    addTearDown(t.view.resetPhysicalSize);
    final fixture = (await t.runAsync(
      () => rootBundle.load('assets/scan/demo.zip'),
    ))!;
    final bytes = fixture.buffer.asUint8List(
      fixture.offsetInBytes,
      fixture.lengthInBytes,
    );
    final scan = {
      ..._file(1, 'Initial'),
      'size': bytes.length,
      'name': 'test.zip',
    };
    final store = _Store(_clinic([scan, _file(2, 'Initial', patient: 2)]))
      ..delay = (Completer<Uint8List>()..complete(bytes));
    await _show(t, store);
    await t.tap(find.text('CBCT'));
    for (var i = 0; i < 180; i++) {
      await t.pump(const Duration(milliseconds: 40));
      if (t
          .widgetList<RawImage>(find.byType(RawImage))
          .any((im) => im.image != null)) {
        break;
      }
      await t.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 40)),
      );
    }
    expect(store.reads, ['blob-1']);
    expect(find.text('CBCT viewer  ·  PT-0001  ·  Initial'), findsOneWidget);
    expect(
      t
          .widgetList<RawImage>(find.byType(RawImage))
          .any((im) => im.image != null),
      isTrue,
    );
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.text('CBCT'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
  testWidgets(
    'An explicit view sees the other station’s latest scan without auto sync',
    (t) async {
      final api = _Api(
        _clinic([_file(1, 'New case'), _file(2, 'New case', patient: 2)]),
      );
      final store = _Store(_clinic([]), api);
      await _show(t, store);
      expect(store.autoSync.value, isFalse);
      await _tap(t, 'CBCT');
      expect(api.calls, ['revision', 'state']);
      expect(store.reads, ['blob-1']);
      expect(store.clinic.visit(4).stage, Stage.arrived);
    },
  );
  testWidgets('A reassigned visit stops the chair before any bytes are read', (
    t,
  ) async {
    final initial = _clinic([_file(1, 'Test')]);
    final api = _Api(_clinic([_file(1, 'Test')], doctor: 'd2'));
    final store = _Store(initial, api);
    await _show(t, store);
    await _tap(t, 'CBCT');
    expect(find.textContaining('record or access changed'), findsOneWidget);
    expect(store.reads, isEmpty);
    expect(store.clinic, same(initial));
    expect(api.revision, -1);
  });
  testWidgets('Reception and mismatched appointments cannot open chair tools', (
    t,
  ) async {
    final c = _clinic([_file(1, 'A')]);
    final api = _Api(c)..role = 'reception';
    final store = _Store(c, api);
    await _show(t, store);
    expect(find.text('CBCT'), findsNothing);
    expect(find.text('Photos'), findsNothing);
    api.role = 'doctor';
    await _show(t, store, visit: 8);
    expect(find.text('CBCT'), findsNothing);
    expect(api.calls, isEmpty);
  });
  testWidgets('No partial, duplicate or forged stack starts a download', (
    t,
  ) async {
    final a = _file(1, 'A'), b = _file(2, 'A');
    final store = _Store(_clinic([a, b]));
    await _show(t, store);
    final context = t.element(find.byType(ChairsideTools));
    for (final bad in [
      [a],
      [a, a],
      [
        a,
        {...b, 'patient': 2},
      ],
      [
        a,
        {...b, 'blob': 'other'},
      ],
    ]) {
      await expectLater(
        openCaseScans(context, store, 1, bad),
        throwsFormatException,
      );
    }
    expect(store.reads, isEmpty);
  });
  testWidgets('Closing a chart while downloading stops later batches', (
    t,
  ) async {
    final store = _Store(
      _clinic([for (var i = 0; i < 8; i++) _file(i, 'Test')]),
    )..delay = Completer();
    await _show(t, store);
    await t.tap(find.text('CBCT'));
    await t.pump();
    expect(store.reads.length, 4);
    await t.pumpWidget(const MaterialApp(home: Text('New screen')));
    store.delay!.complete(Uint8List(4));
    await t.pumpAndSettle();
    expect(store.reads.length, 4);
    expect(find.text('New screen'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
