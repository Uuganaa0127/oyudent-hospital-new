import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/worker.dart';

void main() {
  test(
    'Worker can render, reject malformed input, reuse the study and close cleanly',
    () async {
      final worker = ScanWorker();
      addTearDown(worker.dispose);
      final info = await worker.open(['assets/scan/demo.zip'], demo: true);
      expect(info.demo, true);
      expect(info.planes, ['Axial', 'Coronal', 'Sagittal']);
      expect(info.threshold, 555);
      final r = (
        width: 256,
        height: 192,
        view: 0,
        index: 0,
        center: 525.0,
        window: 3072.0,
        yaw: -.4,
        pitch: -.21,
        zoom: 1.0,
        preview: true,
        threshold: 555.0,
      );
      final frame = await worker.frame(r);
      expect(frame.triangles, 1093832);
      await expectLater(worker.open(['pubspec.yaml']), throwsFormatException);
      final second = await worker.frame(r);
      expect(
        second.bytes.materialize().asUint8List(),
        orderedEquals(frame.bytes.materialize().asUint8List()),
      );
      await worker.features();
      worker.dispose();
      await expectLater(worker.frame(r), throwsFormatException);
    },
  );
}
