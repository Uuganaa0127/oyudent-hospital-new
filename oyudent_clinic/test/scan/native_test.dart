import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/native.dart';

void main() {
  test(
    'Rust CPU engine reconstructs, rotates, slices and releases the sample',
    () {
      final study = CpuStudy.open(['assets/scan/demo.zip']);
      addTearDown(study.dispose);
      expect(study.volume.dims, [256, 224, 208]);
      final n = study.rebuild(555);
      expect(n, 1093832);
      Uint8List frame(int view, double yaw, {bool preview = false}) =>
          Uint8List.fromList(
            study.pixels(
              width: 320,
              height: 240,
              view: view,
              index: 90,
              center: 525,
              window: 3072,
              yaw: yaw,
              pitch: -.21,
              zoom: 1,
              preview: preview,
            ),
          );
      final a = frame(0, -.4);
      expect(a.length, 320 * 240 * 4);
      expect(a.toSet().length, greaterThan(20));
      expect(frame(0, .6), isNot(orderedEquals(a)));
      expect(frame(0, .6, preview: true).toSet().length, greaterThan(20));
      for (int plane = 1; plane <= 3; plane++) {
        expect(frame(plane, 0).toSet().length, greaterThan(10));
      }
      expect(study.rebuild(1200), isNot(n));
      expect(study.rebuild(3000), 0);
      expect(study.rebuild(555), n);
    },
  );
}
