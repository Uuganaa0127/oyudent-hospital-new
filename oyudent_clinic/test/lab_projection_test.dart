import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/hospital/lab_projection.dart';

LabProjection render(
  List<double> points, {
  int width = 101,
  int height = 101,
  double yaw = 0,
  double pitch = 0,
  double panX = 0,
  double panY = 0,
  double zoom = 1,
}) => projectLabMesh((
  vertices: Float32List.fromList(points),
  width: width,
  height: height,
  yaw: yaw,
  pitch: pitch,
  panX: panX,
  panY: panY,
  zoom: zoom,
));

int face(LabProjection p, int x, int y) => p.faces[y * p.width + x];
const triangle = <double>[-1, -1, 0, 1, -1, 0, 0, 1, 0];

void main() {
  test(
    'front-most original triangle wins independent of winding and order',
    () {
      const raised = <double>[0, 1, 1, 1, -1, 1, -1, -1, 1];
      final front = render([...triangle, ...raised]);
      final back = render([...raised, ...triangle]);
      expect(face(front, 50, 50), 1);
      expect(face(back, 50, 50), 0);
      expect(front.light, render(triangle).light);
      expect(front.light[5100], inInclusiveRange(1, 255));
      expect(front.light[0], 0);
      expect(face(front, 0, 0), -1);
      expect(face(front, 20, 80), 1);
      expect(face(front, 20, 20), -1);
    },
  );

  test('depth is interpolated across crossing triangles', () {
    final p = render([...triangle, -1, -1, -1, 1, -1, 1, 0, 1, 0]);
    expect(face(p, 30, 70), 0);
    expect(face(p, 70, 70), 1);
    expect(p.light[70 * 101 + 30], isNot(p.light[70 * 101 + 70]));
  });

  test('rotation exposes the side and flips depth with a half-turn', () {
    const side = <double>[0, -1, 1, 0, -1, -1, 0, 1, 0];
    expect(face(render(side), 50, 50), -1);
    expect(face(render(side, yaw: math.pi / 2), 50, 50), 0);
    expect(face(render(triangle, pitch: math.pi / 2), 50, 50), -1);
    final p = render([
      ...triangle,
      -1,
      -1,
      1,
      1,
      -1,
      1,
      0,
      1,
      1,
    ], pitch: math.pi);
    expect(face(p, 50, 50), 0);
  });

  test('fit keeps proportions, pan is in screen pixels, zoom clips', () {
    final p = render(triangle, width: 201);
    expect(p.width, 201);
    expect(p.height, 101);
    expect(p.faces.length, 201 * 101);
    expect(p.light.length, p.faces.length);
    expect(face(p, 50, 95), -1);
    expect(face(p, 58, 95), 0);
    final shifted = render(triangle, panX: 30, panY: -25);
    expect(face(shifted, 80, 25), 0);
    expect(face(shifted, 50, 85), -1);
    expect(face(render(triangle, zoom: 3), 0, 100), 0);
    expect(render(triangle, panX: 1e20).faces.every((f) => f == -1), isTrue);
  });

  test(
    'degenerate triangles preserve the original labels and shared seams',
    () {
      final p = render([
        ...List<double>.filled(9, 0),
        -1,
        -1,
        0,
        1,
        -1,
        0,
        1,
        1,
        0,
        -1,
        -1,
        0,
        -1,
        1,
        0,
        1,
        1,
        0,
      ]);
      expect(face(p, 25, 25), 2);
      expect(face(p, 75, 75), 1);
      for (var i = 5; i <= 95; i++) {
        expect(face(p, i, 100 - i), 1);
      }
      expect(render([], width: 1, height: 1).faces.single, -1);
      expect(render(triangle, width: 1, height: 1).faces.single, 0);
    },
  );

  test('300,000 triangles stay addressable on a 1200 pixel canvas', () {
    const columns = 500, rows = 300;
    final points = Float32List(columns * rows * 18);
    var i = 0;
    void vertex(int x, int y) {
      points[i++] = x.toDouble();
      points[i++] = y.toDouble();
      points[i++] = 0;
    }

    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < columns; x++) {
        vertex(x, y);
        vertex(x + 1, y);
        vertex(x + 1, y + 1);
        vertex(x, y);
        vertex(x + 1, y + 1);
        vertex(x, y + 1);
      }
    }
    final p = projectLabMesh((
      vertices: points,
      width: 1200,
      height: 1200,
      yaw: 0,
      pitch: 0,
      zoom: 1,
      panX: 0,
      panY: 0,
    ));
    expect(face(p, 49, 930), 0);
    expect(face(p, 1150, 269), 299999);
    expect(face(p, 600, 600), isNonNegative);
  });

  test('rejects malformed and unbounded requests', () {
    expect(() => render([0]), throwsFormatException);
    expect(
      () => render([...triangle]..[0] = double.nan),
      throwsFormatException,
    );
    expect(() => render(triangle, zoom: 0), throwsFormatException);
    expect(() => render(triangle, width: 1201), throwsFormatException);
    expect(() => render(triangle, height: 0), throwsFormatException);
    expect(
      () => render(triangle, pitch: double.infinity),
      throwsFormatException,
    );
  });
}
