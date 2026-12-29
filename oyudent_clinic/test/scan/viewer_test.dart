import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/screen_native.dart';

void main() {
  testWidgets(
    'Offline sample loads in the desktop screen, rotates and switches planes without ML',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1150, 800);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        const MaterialApp(home: Scaffold(body: ScanBody())),
      );
      Future<void> waitForImage([Object? old]) async {
        for (var i = 0; i < 160; i++) {
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 40)),
          );
          await tester.pump(const Duration(milliseconds: 45));
          final images = tester.widgetList<RawImage>(find.byType(RawImage));
          if (images.any(
            (image) => image.image != null && image.image != old,
          )) {
            return;
          }
        }
        fail(
          'The CPU scan frame did not arrive. Visible text was ${tester.widgetList<Text>(find.byType(Text)).map((t) => t.data).join(" ")}',
        );
      }

      await tester.runAsync(() async {
        await tester.tap(find.text('Try synthetic scan'));
      });
      await waitForImage();
      expect(find.text('1093832 triangles'), findsOneWidget);
      expect(find.byType(SwitchListTile), findsNothing);
      await tester.tap(find.text('ML'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value,
        isFalse,
      );
      await tester.tap(find.text('CBCT viewer'));
      await tester.pumpAndSettle();
      final first = tester.widget<RawImage>(find.byType(RawImage)).image;
      await tester.drag(find.byType(RawImage), const Offset(82, 15));
      await waitForImage(first);
      for (final plane in ['Axial', 'Coronal', 'Sagittal', '3D']) {
        final previous = tester.widget<RawImage>(find.byType(RawImage)).image;
        await tester.tap(find.text(plane));
        await waitForImage(previous);
        expect(tester.takeException(), isNull);
      }
      await tester.tap(find.text('ML'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Local ML suggestions'));
      await tester.pumpAndSettle();
      expect(find.text('Demo studies stay out of learning.'), findsOneWidget);
      await tester.tap(find.text('Local ML suggestions'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value,
        isFalse,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
