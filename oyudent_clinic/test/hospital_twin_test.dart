import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/twin.dart';

const _clinic = Clinic(
  [
    Patient(1, 'Demo one', '00000001', allergies: 'Example allergy'),
    Patient(2, 'Demo two', '00000002'),
  ],
  [],
  actor: 'Example user',
);

class _Store extends ClinicStore {
  _Store({SaveClinic? write}) : super(_clinic, write ?? (_) async {});
  final blobs = <String, Uint8List>{};

  @override
  Future<String> saveBlob(Uint8List bytes) async {
    final id = 'blob-${blobs.length}';
    blobs[id] = bytes;
    return id;
  }

  @override
  Future<void> deleteBlob(String key) async => blobs.remove(key);
}

XFile _file(String name, {int? length}) => XFile.fromData(
  Uint8List.fromList([1, 2, 3]),
  name: name,
  path: name,
  length: length,
);

void main() {
  test(
    'Case files keep their patient, author, source and order after restart',
    () async {
      final store = _Store();
      await savePatientFiles(store, 1, 'Case A', AttachmentKind.cbct, [
        _file('a.DCM'),
        _file('b.dcm'),
      ]);
      await savePatientFiles(store, 1, 'Case A', AttachmentKind.upper, [
        _file('upper.ply'),
      ]);
      await savePatientFiles(store, 1, 'Case A', AttachmentKind.lower, [
        _file('lower.obj'),
      ]);
      await savePatientFiles(store, 2, 'Case A', AttachmentKind.cbct, [
        _file('scan.zip'),
      ]);
      await savePatientFiles(store, 1, 'Case B', AttachmentKind.upper, [
        _file('oral.stl'),
      ]);
      final rows = Clinic.decode(store.clinic.encode()).rows('files');
      expect(rows.map((r) => r['id']), [1, 2, 3, 4, 5, 6]);
      expect(rows.map((r) => r['kind']), [
        'cbct',
        'cbct',
        'upper',
        'lower',
        'cbct',
        'upper',
      ]);
      expect(rows[4]['patient'], 2);
      expect(rows.last['case'], 'Case B');
      expect(
        rows.every(
          (r) =>
              r['author'] == 'Example user' &&
              store.blobs.containsKey(r['blob']),
        ),
        isTrue,
      );
    },
  );

  test(
    'Invalid batches fail before upload and failed commits release their blobs',
    () async {
      final store = _Store(
        write: (_) async => throw StateError('Write failed'),
      );
      for (final invalid in [
        [_file('a.zip'), _file('b.dcm')],
        [_file('a.obj')],
        [_file('bad.dcm', length: 129 * 1024 * 1024)],
        [
          for (var i = 0; i < 3; i++)
            _file('$i.dcm', length: 100 * 1024 * 1024),
        ],
      ]) {
        await expectLater(
          savePatientFiles(store, 1, 'A', AttachmentKind.cbct, invalid),
          throwsFormatException,
        );
      }
      await expectLater(
        savePatientFiles(store, 1, 'A', AttachmentKind.cbct, [
          _file('1.dcm'),
          _file('2.dcm'),
        ]),
        throwsStateError,
      );
      expect(store.blobs, isEmpty);
      expect(store.clinic.rows('files'), isEmpty);
    },
  );

  Future<void> mount(
    WidgetTester tester,
    Widget body, {
    double width = 1050,
  }) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = Size(width, 820);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    await tester.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(body: SingleChildScrollView(child: body)),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    'History note validates FDI, persists and links to the dental twin',
    (tester) async {
      final store = _Store();
      await mount(tester, PatientRecords(store: store, patientId: 1));
      expect(find.text('Example allergy'), findsOneWidget);
      await tester.tap(find.text('Add note'));
      await tester.pumpAndSettle();
      final inputs = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      );
      await tester.enterText(inputs.first, '88');
      await tester.enterText(inputs.last, 'Fictional follow-up');
      await tester.tap(find.text('Save note'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Enter a permanent tooth'), findsOneWidget);
      await tester.enterText(inputs.first, '36');
      await tester.tap(find.text('Save note'));
      await tester.pumpAndSettle();
      final decoded = Clinic.decode(store.clinic.encode());
      expect(decoded.rows('history').single['tooth'], 36);
      await mount(tester, DentalTwin(store: store, patientId: 1));
      expect(find.text('Fictional follow-up'), findsOneWidget);
      await tester.ensureVisible(find.text('Tooth 36'));
      await tester.tap(find.text('Tooth 36'));
      await tester.pumpAndSettle();
      expect(find.text('Tooth 36 · First molar'), findsOneWidget);
      await mount(tester, DentalTwin(store: store, patientId: 2), width: 360);
      expect(find.text('Fictional follow-up'), findsNothing);
      expect(find.text('Tooth 36 · First molar'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Case list isolates patients and exposes reopening only for scans',
    (tester) async {
      final store = _Store();
      await savePatientFiles(store, 1, 'Baseline', AttachmentKind.document, [
        _file('records.pdf'),
      ]);
      await savePatientFiles(store, 2, 'Baseline', AttachmentKind.cbct, [
        _file('model.zip'),
      ]);
      await mount(
        tester,
        PatientRecords(store: store, patientId: 1),
        width: 380,
      );
      expect(find.text('records.pdf'), findsOneWidget);
      expect(find.text('model.zip'), findsNothing);
      expect(find.text('Open case scans'), findsNothing);
      await mount(tester, DentalTwin(store: store, patientId: 2));
      expect(find.text('Open case scans'), findsOneWidget);
      expect(find.text('model.zip'), findsOneWidget);
      expect(find.text('records.pdf'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
