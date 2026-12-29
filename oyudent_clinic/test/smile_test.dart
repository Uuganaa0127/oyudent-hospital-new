import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/smile/capture_io.dart';
import 'package:oyudent_clinic/smile/smile_model.dart';
import 'package:oyudent_clinic/smile/smile_page.dart';
import 'package:oyudent_clinic/smile/smile_preview.dart';

final _photo = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
);

class _Store extends ClinicStore {
  _Store({bool allowSave = false})
    : super(
        Clinic(
          const [
            Patient(3, 'Example', '00000003'),
            Patient(4, 'Other', '00000004'),
          ],
          const [],
          tables: {
            'files': [
              {
                'id': 1,
                'case': 'Smile planning',
                'patient': 3,
                'name': 'photo.png',
                'blob': 'valid',
                'kind': 'photo',
                'size': _photo.length,
              },
              {
                'id': 2,
                'patient': 42,
                'name': 'orphan.png',
                'blob': 'orphan',
                'kind': 'photo',
                'size': _photo.length,
              },
              {
                'id': 3,
                'patient': 3,
                'name': 'scan.dcm',
                'blob': 'other',
                'kind': 'cbct',
                'size': _photo.length,
              },
            ],
          },
        ),
        (_) async {
          if (!allowSave) fail('Unexpected write');
        },
      );

  bool allowed = true;
  final reads = <String>[];
  final writes = <Uint8List>[];

  @override
  Future<String> saveBlob(Uint8List bytes) async {
    writes.add(bytes);
    return 'comparison';
  }

  @override
  bool can(String scope) => allowed && scope == 'records';

  @override
  Future<Uint8List> readBlob(String key) async {
    reads.add(key);
    return _photo;
  }

  void revoke() {
    allowed = false;
    notifyListeners();
  }
}

Future<void> _waitForImage(WidgetTester t) async {
  for (
    int i = 0;
    i < 100 && find.byTooltip('Clear photo').evaluate().isEmpty;
    i++
  ) {
    await t.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 10)),
    );
    await t.pump();
  }
  expect(find.byTooltip('Clear photo'), findsOneWidget);
  await t.pumpAndSettle();
}

void main() {
  test('Image proposal follows a light band and declines blank inputs', () {
    const w = 100, h = 80;
    final pixels = Uint8List(w * h * 4);
    expect(proposeSmile(pixels, w, h), isNull);
    for (int y = 44; y < 54; y++) {
      for (int x = 34; x < 80; x++) {
        if (x == 56) continue;
        pixels.setAll((y * w + x) * 4, [223, 208, 185, 255]);
      }
    }
    final fit = proposeSmile(pixels, w, h)!;
    expect(fit.width, closeTo(.46, .01));
    expect(fit.height, closeTo(.125, .001));
    expect(fit.center.dx, closeTo(.565, .001));
    expect(fit.center.dy, closeTo(.606, .001));
    pixels.fillRange(0, pixels.length, 255);
    expect(proposeSmile(pixels, w, h), isNull);
  });

  test('Rejects invalid camera fits and limits positioning sliders', () {
    final bytes = Uint8List.fromList([255, 216, 255, 217]);
    expect(
      () => SmileInput.capture(bytes, '[0.5,0.5,0.2,1.1,0]'),
      throwsFormatException,
    );
    expect(() => SmileInput.capture(_photo, ''), throwsFormatException);
    final fit = SmileInput.capture(
      bytes,
      '[0.45,0.6,0.3,0.11,0.04]',
    ).landmarks!;
    expect(fit.angle, .04);
    final moved = fit.bounded(
      center: const Offset(-1, 2),
      angle: -3,
      height: 2,
    );
    expect(moved.angle, -.55);
    expect(moved.center.dx, .15);
    expect(moved.center.dy, closeTo(.67, .001));
  });

  test(
    'Desktop camera bridge refuses untrusted requests and returns one photo',
    () async {
      await HttpOverrides.runWithHttpOverrides(() async {
        final bridge = SmileBridge();
        final client = HttpClient();
        addTearDown(() {
          client.close(force: true);
          bridge.close();
        });
        final url = await bridge.start();
        expect(url.host, '127.0.0.1');
        Future<int> get(Uri uri) async {
          final res = await (await client.getUrl(uri)).close();
          await res.drain<void>();
          return res.statusCode;
        }

        expect(await get(url.resolve('ping')), 204);
        expect(await get(url.resolve('/missing/ping')), 403);
        expect(await get(url.resolve('model/unknown')), 404);
        Future<int> post(String origin, List<int> bytes) async {
          final request = await client.postUrl(url.resolve('capture'));
          request.headers
            ..set('origin', origin)
            ..set('x-smile-fit', '[0.5,0.5,0.47,0.23,0.1]')
            ..contentType = ContentType.parse('image/jpeg');
          request.contentLength = bytes.length;
          request.add(bytes);
          final res = await request.close();
          await res.drain<void>();
          return res.statusCode;
        }

        const payload = [255, 216, 255, 217];
        expect(await post('https://outside.invalid', payload), 403);
        expect(await post(url.origin, [1, 2, 3, 4]), 400);
        expect(await post(url.origin, payload), 200);
        final result = await bridge.result;
        expect(result?.landmarks?.width, .47);
        expect(result?.bytes, payload);
      }, _NoOverrides());
    },
  );

  testWidgets(
    'Consent blocks patient data, chart rows are scoped, access revocation clears the preview',
    (t) async {
      final store = _Store();
      await t.binding.setSurfaceSize(const Size(1260, 840));
      addTearDown(() => t.binding.setSurfaceSize(null));
      await t.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: SmilePage(store: store),
        ),
      );
      await t.tap(find.text('Use chart photo'));
      await t.pumpAndSettle();
      expect(find.text('Choose a chart photo'), findsNothing);
      expect(store.reads, isEmpty);
      await t.tap(find.byType(Checkbox));
      await t.pumpAndSettle();
      await t.tap(find.text('Use chart photo'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 350));
      expect(find.textContaining('orphan.png'), findsNothing);
      expect(find.textContaining('scan.dcm'), findsNothing);
      await t.tap(find.textContaining('photo.png'));
      await t.pump();
      await _waitForImage(t);
      expect(store.reads, ['valid']);
      expect(find.text('PT-0003'), findsOneWidget);
      store.revoke();
      await t.pumpAndSettle();
      expect(find.textContaining('access required'), findsOneWidget);
      expect(find.text('Export PNG'), findsNothing);
      expect(find.text('PT-0003'), findsNothing);
    },
  );

  testWidgets(
    'Chart save locks source patient, requires review, and persists one labeled PNG',
    (t) async {
      final store = _Store(allowSave: true);
      await t.binding.setSurfaceSize(const Size(1260, 880));
      addTearDown(() => t.binding.setSurfaceSize(null));
      await t.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: SmilePage(store: store),
        ),
      );
      await t.tap(find.byType(Checkbox));
      await t.pumpAndSettle();
      await t.tap(find.text('Use chart photo'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 350));
      await t.tap(find.textContaining('photo.png'));
      await t.pump();
      await _waitForImage(t);
      await t.tap(find.text('Save to chart'));
      for (
        int i = 0;
        i < 200 && find.text('Attach comparison').evaluate().isEmpty;
        i++
      ) {
        await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 10)),
        );
        await t.pump();
      }
      await t.pump(const Duration(milliseconds: 350));
      expect(find.text('PT-0003 / Smile planning'), findsOneWidget);
      expect(find.text('Change'), findsNothing);
      expect(find.textContaining('PT-0004'), findsNothing);
      expect(
        t
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Attach comparison'),
            )
            .onPressed,
        isNull,
      );
      expect(store.writes, isEmpty);
      await t.tap(find.byType(Checkbox));
      await t.pump();
      await t.tap(find.text('Attach comparison'));
      await t.pumpAndSettle();
      expect(store.writes.single.take(8), [137, 80, 78, 71, 13, 10, 26, 10]);
      final saved = store.clinic.rows('files').last;
      expect(saved['patient'], 3);
      expect(saved['case'], 'Smile planning');
      expect(saved['name'], startsWith('Smile-AI-simulation-'));
      expect(saved['blob'], 'comparison');
      expect(saved['kind'], 'photo');
      expect(find.text('Saved to chart'), findsOneWidget);
    },
  );

  testWidgets(
    'Illustration switches shapes, compares, renders PNG and clears',
    (t) async {
      final store = _Store();
      await t.binding.setSurfaceSize(const Size(1340, 860));
      addTearDown(() => t.binding.setSurfaceSize(null));
      await t.pumpWidget(
        MaterialApp(
          theme: clinicTheme(),
          home: SmilePage(store: store),
        ),
      );
      await t.tap(find.text('Try the example'));
      await _waitForImage(t);
      expect(store.reads, isEmpty);
      expect(find.text('Save to chart'), findsNothing);
      SmilePreview preview() => t
          .widgetList<CustomPaint>(find.byType(CustomPaint))
          .map((e) => e.painter)
          .whereType<SmilePreview>()
          .single;
      expect(preview().split, .5);
      await t.tap(find.text('Square'));
      await t.pumpAndSettle();
      expect(preview().design.shape, SmileShape.square);
      await t.tap(find.text('6'));
      await t.pumpAndSettle();
      expect(preview().design.teeth, 6);
      await t.tap(find.text('Preview'));
      await t.pumpAndSettle();
      expect(preview().split, 0);
      final original = preview().image, design = preview().design;
      final bytes = await t.runAsync(
        () => smileComparison(original, design, mongolian: false),
      );
      expect(bytes!.take(8), [137, 80, 78, 71, 13, 10, 26, 10]);
      await t.runAsync(() async {
        final codec = await ui.instantiateImageCodec(bytes);
        final output = (await codec.getNextFrame()).image;
        final pixels = await output.toByteData(
          format: ui.ImageByteFormat.rawRgba,
        );
        final left = (370 * output.width + 500) * 4;
        expect(
          pixels!.getUint32(left),
          isNot(pixels.getUint32(left + 1058 * 4)),
        );
        output.dispose();
        codec.dispose();
      });
      await t.tap(find.text('Export PNG'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 350));
      await t.tap(find.text('Cancel'));
      await t.pumpAndSettle();
      await t.tap(find.byTooltip('Clear photo'));
      await t.pumpAndSettle();
      expect(find.text('Try the example'), findsOneWidget);
      expect(t.widget<Checkbox>(find.byType(Checkbox)).value, false);
    },
  );

  testWidgets('Narrow Mongolian layout and role check', (t) async {
    clinicLanguage.setLocale(const Locale('mn'));
    addTearDown(() => clinicLanguage.setLocale(const Locale('en')));
    await t.binding.setSurfaceSize(const Size(360, 680));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final store = _Store();
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: SmilePage(store: store),
      ),
    );
    expect(find.text('Жишээг турших'), findsOneWidget);
    await t.tap(find.text('Жишээг турших'));
    for (
      int i = 0;
      i < 100 && find.byTooltip('Зураг арилгах').evaluate().isEmpty;
      i++
    ) {
      await t.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 10)),
      );
      await t.pump();
    }
    expect(find.byTooltip('Зураг арилгах'), findsOneWidget);
    await t.pumpAndSettle();
    await t.drag(find.byType(ListView), const Offset(0, -300));
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    store.revoke();
    await t.pumpAndSettle();
    expect(find.textContaining('хандах эрх'), findsOneWidget);
  });
}

class _NoOverrides extends HttpOverrides {}
