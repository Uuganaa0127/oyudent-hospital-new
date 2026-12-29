import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/lab_segmentation.dart';
import 'package:oyudent_clinic/hospital/supplies_transfer.dart';

void main() {
  testWidgets(
    'mark visible triangles, undo, and export an STL for each tooth',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1100, 840);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final bytes = ascii.encode('''solid sample
facet normal 0 0 1
outer loop
vertex -2 -1 0
vertex 0 -1 0
vertex -1 1 0
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0 -1 0
vertex 2 -1 0
vertex 1 1 0
endloop
endfacet
endsolid sample
''');
      final LabExport input = (
        chart: 'TEST',
        doctor: 'Test dentist',
        mesh: bytes,
        order: {
          'id': 2,
          'lab': 'North',
          'tooth': 11,
          'teeth': [11, 21],
          'work': 'Review',
          'created': '2026-12-20',
          'due': '2026-12-24',
          'shade': 'A2',
          'instructions': '',
          'filename': 'test.stl',
          'blob': 'mock',
          'sha256': stlDigest(bytes),
        },
      );
      Uint8List? saved;
      await tester.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: LabSegmentationPage(
            input: input,
            onExport: (data) async {
              saved = data;
            },
          ),
        ),
      );
      Future<void> waitFor(bool Function() check) async {
        for (var i = 0; i < 150 && !check(); i++) {
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 25)),
          );
          await tester.pump(const Duration(milliseconds: 25));
          expect(tester.takeException(), isNull);
        }
        expect(check(), isTrue);
      }

      final canvas = find.byKey(const ValueKey('lab-surface'));
      await waitFor(
        () => find
            .descendant(of: canvas, matching: find.byType(RawImage))
            .evaluate()
            .isNotEmpty,
      );
      final bounds = tester.getRect(canvas);
      Future<void> mark(double position) async {
        await tester.tapAt(
          Offset(bounds.left + bounds.width * position, bounds.center.dy),
        );
        await tester.pump();
      }

      await mark(.27);
      expect(find.text('11 ✓'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, '21'));
      await tester.pump();
      await mark(.73);
      expect(find.text('21 ✓'), findsOneWidget);
      await tester.tap(find.byTooltip('Undo'));
      await tester.pump();
      expect(find.text('21 ✓'), findsNothing);
      await tester.tap(find.byTooltip('Redo'));
      await tester.pump();
      expect(find.text('21 ✓'), findsOneWidget);
      final export = find.text('Export marked ZIP');
      await tester.ensureVisible(export);
      await tester.tap(export);
      await tester.pump();
      await waitFor(() => saved != null);
      final files = ZipDecoder().decodeBytes(saved!);
      expect(files.findFile('scan.stl')!.content, bytes);
      for (final id in [11, 21]) {
        expect(files.findFile('segments/tooth-$id.stl')!.content.length, 134);
      }
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    },
  );
}
