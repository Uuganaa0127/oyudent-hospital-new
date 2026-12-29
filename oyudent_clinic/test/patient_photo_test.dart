import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show LogicalKeyboardKey;
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/hospital/patient_photo.dart';

final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
);

Map<String, dynamic> _photo(
  int id, {
  int patient = 1,
  String group = 'Visit A',
}) => {
  'id': id,
  'patient': patient,
  'kind': 'photo',
  'case': group,
  'name': 'image-$id.png',
  'blob': 'blob-$id',
  'size': _png.length,
};

class _Store extends ClinicStore {
  _Store()
    : super(
        Clinic(
          const [Patient(1, 'One', '00000001'), Patient(2, 'Two', '00000002')],
          const [],
          tables: {
            'files': [
              _photo(1),
              _photo(2),
              _photo(3, patient: 2),
              _photo(4, group: 'Visit B'),
              {..._photo(5), 'size': 129 * 1024 * 1024},
              {..._photo(6), 'kind': 'cbct'},
            ],
          },
        ),
        (_) async {},
      );

  bool allowed = true;
  final reads = <String>[];
  Future<Uint8List>? response;

  @override
  bool can(String scope) => scope == 'records' && allowed;

  @override
  Future<Uint8List> readBlob(String key) {
    reads.add(key);
    return response ?? Future.value(_png);
  }

  void replaceRecords() {
    clinic = clinic.copy();
    notifyListeners();
  }
}

Future<BuildContext> _home(WidgetTester tester) async {
  await tester.pumpWidget(
    const MaterialApp(home: Scaffold(body: Text('chart'))),
  );
  return tester.element(find.text('chart'));
}

// Allow the engine's image decoder to finish outside the test's fake clock.
Future<void> _waitForPhoto(WidgetTester tester) async {
  await tester.pump();
  for (var i = 0; i < 200 && find.byType(RawImage).evaluate().isEmpty; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 10)),
    );
    await tester.pump();
  }
  expect(find.byType(RawImage), findsOneWidget);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Zoom, pan and fit one case and reset when switching photos', (
    t,
  ) async {
    final store = _Store();
    final context = await _home(t);
    final closed = openPatientPhotos(context, store, 1, [
      _photo(1),
      _photo(2),
    ], initialIndex: 1);
    await _waitForPhoto(t);
    expect(store.reads, ['blob-2']);
    expect(find.text('image-2.png'), findsOneWidget);
    expect(find.text('2 / 2'), findsOneWidget);
    expect(find.text('100%'), findsOneWidget);

    Future<void> press(String tooltip) async {
      await t.tap(find.byTooltip(tooltip));
      await t.pumpAndSettle();
    }

    await press('Zoom in');
    expect(find.text('150%'), findsOneWidget);
    final view = find.byType(InteractiveViewer);
    final matrix = t.widget<InteractiveViewer>(view).transformationController!;
    final start = matrix.value.getTranslation().x;
    await t.drag(view, const Offset(60, 10));
    await t.pumpAndSettle();
    expect(matrix.value.getTranslation().x, greaterThan(start));
    await press('Zoom out');
    expect(matrix.value, Matrix4.identity());

    await t.sendEventToBinding(
      PointerScrollEvent(
        position: t.getCenter(view),
        scrollDelta: const Offset(0, -48),
      ),
    );
    await t.pumpAndSettle();
    expect(matrix.value.getMaxScaleOnAxis(), greaterThan(1));
    await press('Fit to screen');
    expect(matrix.value, Matrix4.identity());
    await press('Zoom in');
    await t.tap(find.byTooltip('Previous photo'));
    await _waitForPhoto(t);
    expect(find.text('100%'), findsOneWidget);
    expect(find.text('image-1.png'), findsOneWidget);
    await t.tap(find.byTooltip('Next photo'));
    await _waitForPhoto(t);
    expect(store.reads, ['blob-2', 'blob-1', 'blob-2']);
    await t.tap(find.byType(CloseButton));
    await t.pumpAndSettle();
    await closed;
    expect(find.byType(RawImage), findsNothing);
  });

  testWidgets(
    'Pinch and double-tap zoom around a point, keyboard restores fit',
    (t) async {
      final store = _Store();
      final context = await _home(t);
      final closed = openPatientPhotos(context, store, 1, [_photo(1)]);
      await _waitForPhoto(t);
      final view = find.byType(InteractiveViewer);
      final matrix = t
          .widget<InteractiveViewer>(view)
          .transformationController!;
      final center = t.getCenter(view);
      final left = await t.startGesture(center - const Offset(40, 0));
      final right = await t.startGesture(center + const Offset(40, 0));
      await left.moveBy(const Offset(-40, 0));
      await t.pump();
      await right.moveBy(const Offset(60, 0));
      await t.pump();
      await right.up();
      await left.up();
      await t.pumpAndSettle();
      expect(matrix.value.getMaxScaleOnAxis(), greaterThan(1));
      await t.sendKeyEvent(LogicalKeyboardKey.digit0);
      await t.pumpAndSettle();
      expect(matrix.value, Matrix4.identity());
      final local = t.getSize(view).center(Offset.zero) / 2;
      final point = t.getTopLeft(view) + local;
      await t.tapAt(point);
      await t.pump(const Duration(milliseconds: 100));
      await t.tapAt(point);
      await t.pumpAndSettle();
      expect(find.text('250%'), findsOneWidget);
      expect((matrix.toScene(local) - local).distance, lessThan(0.01));
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      await closed;
      expect(find.byType(RawImage), findsNothing);
    },
  );

  testWidgets(
    'Never fetch mixed, mismatched, oversized or unauthorized records',
    (t) async {
      final store = _Store();
      final context = await _home(t);
      final rows = store.clinic.rows('files');
      for (final invalid in [
        ...rows.skip(2),
        {..._photo(2), 'blob': 'blob-3'},
        {..._photo(2), 'name': 'replaced.png'},
        _photo(1),
      ]) {
        await openPatientPhotos(context, store, 1, [_photo(1), invalid]);
      }
      await openPatientPhotos(context, store, 2, [_photo(1)]);
      await openPatientPhotos(context, store, 1, [_photo(1)], initialIndex: 1);
      store.allowed = false;
      await openPatientPhotos(context, store, 1, [_photo(1)]);
      await t.pump();
      expect(find.textContaining('record or access changed'), findsOneWidget);
      expect(find.byType(InteractiveViewer), findsNothing);
      expect(store.reads, isEmpty);
    },
  );

  testWidgets(
    'Discard in-flight images on a record change, even on small screens',
    (t) async {
      await t.binding.setSurfaceSize(const Size(375, 600));
      addTearDown(() => t.binding.setSurfaceSize(null));
      final pending = Completer<Uint8List>();
      final store = _Store()..response = pending.future;
      final context = await _home(t);
      final closed = openPatientPhotos(context, store, 1, [
        _photo(1),
        _photo(2),
      ]);
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text('image-1.png'), findsOneWidget);
      expect(store.reads, ['blob-1']);
      store.replaceRecords();
      pending.complete(_png);
      await t.pumpAndSettle();
      expect(find.byType(RawImage), findsNothing);
      expect(find.text('image-1.png'), findsNothing);
      expect(find.textContaining('record or access changed'), findsOneWidget);
      await t.tap(find.byType(CloseButton));
      await t.pumpAndSettle();
      await closed;
    },
  );

  testWidgets(
    'Case thumbnails drop the prior patient image and bypass the image cache',
    (t) async {
      final store = _Store();
      final cache = PaintingBinding.instance.imageCache;
      final initial = cache.currentSize;
      Future<void> thumbnail(int patientId) => t.pumpWidget(
        MaterialApp(
          home: PatientPhotoThumbnail(
            store: store,
            patientId: patientId,
            file: _photo(1),
          ),
        ),
      );
      await thumbnail(1);
      await _waitForPhoto(t);
      expect(cache.currentSize, initial);
      await thumbnail(2);
      expect(find.byType(RawImage), findsNothing);
      expect(find.byIcon(Icons.broken_image_outlined), findsOneWidget);
      expect(store.reads, ['blob-1']);
      expect(cache.currentSize, initial);
    },
  );

  testWidgets('Mismatched byte count is reported without decoding the image', (
    t,
  ) async {
    final store = _Store()..response = Future.value(Uint8List(1));
    final context = await _home(t);
    final closed = openPatientPhotos(context, store, 1, [_photo(1)]);
    await t.pumpAndSettle();
    expect(
      find.text('This photograph could not be displayed.'),
      findsOneWidget,
    );
    expect(find.byType(RawImage), findsNothing);
    await t.tap(find.byType(CloseButton));
    await t.pumpAndSettle();
    await closed;
  });
}
