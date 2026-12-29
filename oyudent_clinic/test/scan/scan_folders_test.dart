import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/scan/case_file.dart';
import 'package:oyudent_clinic/scan/scan_folder_model.dart';
import 'package:oyudent_clinic/scan/scan_folders.dart';

class _Source implements ScanFolderStore {
  final locations = <ScanKind, ScanLocation>{};
  final opened = <String>[];
  final names = [
    'Case 1/vol.zip',
    'Case 2/002.DCM',
    'Case 2/001.dicom',
    'Case 2/upper.STL',
    'Case 2/lower.ply',
    'Initial.stl',
    'note.txt',
  ];
  @override
  bool supported = true;
  @override
  Future<ScanLocation?> saved(ScanKind kind) async => locations[kind];
  @override
  Future<ScanLocation?> choose(ScanKind kind) async =>
      locations[kind] = ScanLocation('Folder ${kind.name}');
  @override
  Future<void> forget(ScanKind kind) async {
    locations.remove(kind);
  }

  @override
  Future<List<ScanEntry>> files(ScanKind kind) async => [
    for (final (i, path) in names.indexed)
      ScanEntry(
        path: path,
        size: 1,
        modified: DateTime(2025, 1, 1, i),
        open: () async {
          opened.add(path);
          return XFile.fromData(
            Uint8List.fromList([i]),
            path: path.split('/').last,
            name: path.split('/').last,
          );
        },
      ),
  ];
}

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  late _Source source;
  setUp(() => source = _Source());
  tearDown(() => clinicLanguage.setLocale(const Locale('en')));

  test(
    'DICOM files group only within a folder, and lab orders only list STL',
    () async {
      final entries = await source.files(ScanKind.cbct);
      final cbct = scanBatches(ScanSlot.cbct, entries);
      expect(cbct.map((b) => b.path), ['Case 2', 'Case 1/vol.zip']);
      expect(cbct.first.entries.map((e) => e.filename), [
        '001.dicom',
        '002.DCM',
      ]);
      expect(cbct.first.matches('002.dcm'), isTrue);
      expect(scanBatches(ScanSlot.lab, entries).map((b) => b.path), [
        'Initial.stl',
        'Case 2/upper.STL',
      ]);
      expect(scanBatches(ScanSlot.lower, entries), hasLength(3));
      expect(source.opened, isEmpty);
    },
  );

  test('rejects oversized files before reading', () async {
    final batch = ScanBatch('oversize.stl', [
      ScanEntry(
        path: 'oversize.stl',
        size: 101 * 1024 * 1024,
        modified: DateTime(2025),
        open: () async => fail('Should not open'),
      ),
    ]);
    await expectLater(batch.open(ScanSlot.lab), throwsFormatException);
  });

  Future<void> tap(WidgetTester t, String text, {bool last = false}) async {
    final finder = last ? find.text(tr(text)).last : find.text(tr(text)).first;
    await t.ensureVisible(finder);
    await t.tap(finder);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  }

  Future<void> settings(
    WidgetTester t,
    List<CaseFile> opened, {
    double width = 1100,
  }) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = Size(width, 840);
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: ScanFoldersPage(
          store: source,
          meshes: true,
          onOpen: opened.addAll,
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  testWidgets(
    'connect both folders, review, then send CBCT and two different surfaces to the viewer',
    (t) async {
      final opened = <CaseFile>[];
      await settings(t, opened);
      await tap(t, 'Choose folder');
      await tap(t, 'Choose folder');
      expect(source.locations.length, 2);
      Future<void> select(String slot, String name) async {
        await tap(t, slot);
        await tap(t, name, last: true);
        await tap(t, 'Use scan');
      }

      await select('CBCT', 'Case 2');
      await select('Upper scan', 'Case 2/upper.STL');
      await select('Lower scan', 'Case 2/upper.STL');
      expect(
        find.text('Choose a different scan for each arch.'),
        findsOneWidget,
      );
      await select('Lower scan', 'Case 2/lower.ply');
      expect(source.opened, isEmpty);
      await tap(t, 'Open in Jaw Studio');
      expect(source.opened, [
        'Case 2/001.dicom',
        'Case 2/002.DCM',
        'Case 2/upper.STL',
        'Case 2/lower.ply',
      ]);
      expect(opened.map((e) => e.kind), ['cbct', 'cbct', 'upper', 'lower']);
      expect(opened.map((e) => e.ext), ['dicom', 'dcm', 'stl', 'ply']);
      await tap(t, 'Forget folder', last: true);
      expect(find.text('Case 2/upper.STL'), findsNothing);
      expect(source.locations.keys, [ScanKind.cbct]);
      expect(find.text('Case 2'), findsOneWidget);
    },
  );

  testWidgets('browse and forget in Mongolian on a narrow screen', (t) async {
    clinicLanguage.setLocale(const Locale('mn'));
    await settings(t, [], width: 360);
    await tap(t, 'Choose folder');
    await tap(t, 'Choose folder');
    await tap(t, 'Upper scan');
    await tap(t, 'Initial.stl');
    await tap(t, 'Use scan');
    await tap(t, 'Forget folder', last: true);
    expect(source.opened, isEmpty);
  });

  testWidgets(
    'lab picker refreshes on demand, searches, and returns a single STL',
    (t) async {
      List<XFile>? picked;
      await t.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () async {
                  picked = await pickSavedScan(
                    context,
                    ScanSlot.lab,
                    store: source,
                  );
                },
                child: const Text('Attach'),
              ),
            ),
          ),
        ),
      );
      await tap(t, 'Attach');
      await tap(t, 'Choose folder');
      expect(find.text('Case 2/lower.ply'), findsNothing);
      source.names.add('new/arch.STL');
      await t.tap(find.byTooltip('Refresh folder'));
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextField), 'NEW/');
      await t.pumpAndSettle();
      expect(find.text('Initial.stl'), findsNothing);
      await tap(t, 'new/arch.STL');
      expect(source.opened, isEmpty);
      await tap(t, 'Use scan');
      expect(picked!.single.name, 'arch.STL');
      expect(source.opened, ['new/arch.STL']);
    },
  );
}
