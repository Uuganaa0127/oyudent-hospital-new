import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/chairside.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/scan/case_file.dart';
import 'package:oyudent_clinic/scan/studio_macos.dart';

class _MacStore extends ClinicStore {
  _MacStore({required bool withStudy})
    : super(
        Clinic(
          const [Patient(1, 'Sample', '12345678')],
          const [],
          tables: {
            'files': [
              if (withStudy)
                {
                  'id': 1,
                  'patient': 1,
                  'case': 'Study A',
                  'blob': 'private-file-id',
                  'kind': 'cbct',
                  'name': 'private-name.dcm',
                  'size': 3,
                  'date': '2026-01-01T10:00:00Z',
                },
            ],
          },
        ),
        (_) async => fail('No record writes'),
      );
  final reads = <String>[];

  @override
  Future<Uint8List> readBlob(String key) async {
    reads.add(key);
    return Uint8List.fromList([1, 2, 3]);
  }
}

void main() {
  final entry = Uri.parse('http://127.0.0.1:48776/index.html');
  test(
    'Mac launches pass typed scan bytes and keep the URL clear of patient data',
    () {
      expect(const MacStudio().creationParams(entry), entry.toString());
      final files = [
        CaseFile('cbct', 'dcm', Uint8List.fromList([1, 2, 3])),
      ];
      for (final tracking in [false, true]) {
        final args =
            MacStudio(files: files, tracking: tracking).creationParams(entry)
                as Map;
        expect(args.keys, unorderedEquals(['url', 'files', 'tracking']));
        expect(args['url'], entry.toString());
        expect(args['tracking'], tracking);
        expect(args['files'], [files.single.asMap()]);
      }
    },
  );

  for (final withStudy in [false, true]) {
    testWidgets(
      'Mac chart launches the correct camera mode withStudy=$withStudy',
      (t) async {
        debugDefaultTargetPlatformOverride = TargetPlatform.macOS;
        try {
          final store = _MacStore(withStudy: withStudy);
          await t.pumpWidget(
            MaterialApp(
              home: Scaffold(
                body: ChairsideTools(store: store, patientId: 1, full: true),
              ),
            ),
          );
          await t.pumpAndSettle();
          await t.tap(find.text('Camera'));
          if (withStudy) {
            await t.pumpAndSettle();
            expect(find.text('Camera only'), findsOneWidget);
            expect(store.reads, isEmpty);
            await t.tap(find.text('Study A'));
          }
          await t.pump();
          await t.pump(const Duration(seconds: 1));
          await t.pump();
          final mac = t.widget<MacStudio>(find.byType(MacStudio));
          expect(mac.tracking, isTrue);
          expect(mac.files.length, withStudy ? 1 : 0);
          expect(store.reads, withStudy ? ['private-file-id'] : isEmpty);
          final args = mac.creationParams(entry) as Map;
          expect(args['url'], entry.toString());
          expect(args['tracking'], isTrue);
          expect(args.toString(), isNot(contains('private-')));
          expect(find.text('Try synthetic scan'), findsNothing);
          expect(find.text('Quick viewer'), findsNothing);
          await t.pumpWidget(const SizedBox.shrink());
        } finally {
          debugDefaultTargetPlatformOverride = null;
        }
      },
    );
  }
  testWidgets('Mac CBCT defaults to Jaw Studio, with a separate Quick viewer', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(800, 600);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    debugDefaultTargetPlatformOverride = TargetPlatform.macOS;
    try {
      final store = ClinicStore(
        const Clinic([], []),
        (_) async => fail('No record writes'),
      );
      await tester.pumpWidget(ClinicApp(store: store));
      await tester.pumpAndSettle();
      expect(find.text('CBCT'), findsNothing);
      await tester.tap(find.text('Apps'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Jaw Studio'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Jaw Studio'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(MacStudio), findsOneWidget);
      expect(find.text('Quick viewer'), findsOneWidget);
      expect(find.text('Try synthetic scan'), findsNothing);
      await tester.tap(find.text('Quick viewer'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await tester.pump();
      expect(find.text('Try synthetic scan'), findsOneWidget);
      await tester.pageBack();
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(MacStudio), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    } finally {
      debugDefaultTargetPlatformOverride = null;
    }
  });
}
