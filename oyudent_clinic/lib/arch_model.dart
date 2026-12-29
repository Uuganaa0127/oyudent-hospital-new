import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';

/// Coordinates use the arch plane (x,y) and crown height (z).
class _Point {
  const _Point(this.x, this.y, this.z);
  final double x, y, z;
  _Point operator -(_Point b) => _Point(x - b.x, y - b.y, z - b.z);
  _Point cross(_Point b) =>
      _Point(y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x);
  double get length => math.sqrt(x * x + y * y + z * z);
}

class _Face {
  const _Face(this.a, this.b, this.c, this.tooth);
  final int a, b, c, tooth;
}

class _ArchMesh {
  final vertices = <_Point>[];
  final tips = <int, int>{};
  late final List<double> lighting;
  final faces = <_Face>[];
  static final upper = _ArchMesh(true), lower = _ArchMesh(false);
  _ArchMesh(bool isUpper) {
    // Crown centers follow the contact line, from central incisor to third molar.
    const x = [4.2, 11.6, 17.8, 22.1, 25.0, 27.2, 28.9, 29.7];
    const y = [-26.0, -24.7, -20.8, -14.6, -7.6, 0.6, 10.1, 19.4];
    final flip = isUpper ? 1.0 : -1.0;
    final breadth = isUpper ? 1.0 : .94;
    final centers = <Offset>[];
    for (final side in [-1, 1]) {
      for (var k = 0; k < 8; k++) {
        final i = side == -1 ? 7 - k : k;
        centers.add(Offset(side * x[i] * breadth, y[i] * flip));
      }
    }
    _gum(centers);
    const along = [4.05, 3.55, 3.65, 3.55, 3.55, 4.65, 4.55, 4.2];
    const across = [2.9, 3.1, 3.55, 4.05, 4.1, 4.75, 4.65, 4.3];
    for (var k = 0; k < 16; k++) {
      final i = k < 8 ? 7 - k : k - 8;
      final delta =
          centers[(k + 1).clamp(0, 15)] - centers[(k - 1).clamp(0, 15)];
      final tangent = delta / delta.distance;
      final normal = Offset(-tangent.dy, tangent.dx);
      final quadrant = k < 8 ? (isUpper ? 1 : 4) : (isUpper ? 2 : 3);
      _crown(
        centers[k],
        tangent,
        normal,
        along[i] * breadth,
        across[i],
        quadrant * 10 + i + 1,
        i + 1,
      );
    }
    final normals = List.filled(vertices.length, const _Point(0, 0, 0));
    for (final f in faces) {
      final n = (vertices[f.b] - vertices[f.a]).cross(
        vertices[f.c] - vertices[f.a],
      );
      for (final i in [f.a, f.b, f.c]) {
        final v = normals[i];
        normals[i] = _Point(v.x + n.x, v.y + n.y, v.z + n.z);
      }
    }
    lighting = [for (final n in normals) _shade(n)];
  }
  double _shade(_Point n) {
    final length = n.length;
    if (length == 0) return .7;
    final diffuse = (-n.x * .42 - n.y * .45 + n.z * .79) / length;
    return (.68 + .32 * diffuse).clamp(.42, 1.0);
  }

  void _face(int a, int b, int c, int tooth) =>
      faces.add(_Face(a, b, c, tooth));
  void _stitch(int last, int next, int count, int tooth) {
    for (var i = 0; i < count; i++) {
      final j = (i + 1) % count;
      _face(last + i, last + j, next + i, tooth);
      _face(last + j, next + j, next + i, tooth);
    }
  }

  void _gum(List<Offset> c) {
    const count = 16;
    final knots = [
      c.first + (c.first - c[1]) * .55,
      ...c,
      c.last + (c.last - c[c.length - 2]) * .55,
    ];
    int? last;
    for (var step = 0; step <= (knots.length - 1) * 5; step++) {
      final f = step / 5, i = f.floor().clamp(0, knots.length - 2), t = f - i;
      final a = knots[(i - 1).clamp(0, knots.length - 1)],
          b = knots[i],
          d = knots[i + 1],
          e = knots[(i + 2).clamp(0, knots.length - 1)];
      final p =
          (b * 2 +
              (d - a) * t +
              (a * 2 - b * 5 + d * 4 - e) * (t * t) +
              (b * 3 - a - d * 3 + e) * (t * t * t)) *
          .5;
      final dir =
          (d - a) +
          (a * 2 - b * 5 + d * 4 - e) * (2 * t) +
          (b * 3 - a - d * 3 + e) * (3 * t * t);
      final n = Offset(-dir.dy, dir.dx) / dir.distance;
      final ring = vertices.length;
      final cap = math.min(
        1.0,
        math.min(step + 0.15, (knots.length - 1) * 5 - step + .15) / 3,
      );
      for (var j = 0; j < count; j++) {
        final angle = j * 2 * math.pi / count;
        final o = p + n * (5.7 * math.cos(angle) * cap);
        vertices.add(_Point(o.dx, o.dy, -1.5 + 3.0 * math.sin(angle) * cap));
      }
      if (last != null) _stitch(last, ring, count, 0);
      last = ring;
    }
  }

  void _crown(
    Offset center,
    Offset tangent,
    Offset normal,
    double width,
    double depth,
    int tooth,
    int kind,
  ) {
    const segments = 32;
    final exponent = kind >= 4 ? 0.68 : 0.82;
    double shape(double v) => v.sign * math.pow(v.abs(), exponent).toDouble();
    double cusp(double u, double v, double x, double y, double spread) =>
        math.exp(-((u - x) * (u - x) + (v - y) * (v - y)) / spread);
    double relief(double u, double v) {
      if (kind <= 2) return 1.6 * math.exp(-v * v / .19) * (1 - .30 * u * u);
      if (kind == 3) {
        return 2.6 * cusp(u, v, 0, -.16, .29) + .55 * cusp(u, v, 0, .55, .16);
      }
      if (kind <= 5) {
        return 2.6 * cusp(u, v, 0, -.48, .22) + 1.9 * cusp(u, v, .02, .48, .20);
      }
      return 2.3 * cusp(u, v, -.46, -.44, .18) +
          2.05 * cusp(u, v, .43, -.45, .18) +
          1.9 * cusp(u, v, -.44, .43, .18) +
          2.3 * cusp(u, v, .43, .43, .18);
    }

    int? last;
    const rings = [
      (.62, -.6),
      (.75, 1.1),
      (.93, 2.7),
      (1.0, 3.8),
      (.96, 4.6),
      (.86, 4.95),
      (.70, 5.0),
      (.53, 5.0),
      (.36, 5.0),
      (.18, 5.0),
      (.02, 5.0),
    ];
    for (final (r, z) in rings) {
      final ring = vertices.length;
      for (var i = 0; i < segments; i++) {
        final angle = i * 2 * math.pi / segments;
        final u = r * shape(math.cos(angle)), v = r * shape(math.sin(angle));
        final p = center + tangent * (u * width) + normal * (v * depth);
        final height = z + relief(u, v) * ((z - 3) / 2).clamp(0.0, 1.0);
        vertices.add(_Point(p.dx, p.dy, height));
      }
      if (last != null) _stitch(last, ring, segments, tooth);
      last = ring;
    }
    final tip = vertices.length;
    tips[tooth] = tip;
    vertices.add(_Point(center.dx, center.dy, 5 + relief(0, 0)));
    for (var i = 0; i < segments; i++) {
      _face(last! + i, last + (i + 1) % segments, tip, tooth);
    }
  }
}

class _ScreenFace {
  const _ScreenFace(this.face, this.depth);
  final _Face face;
  final double depth;
}

/// The render and picking paths share projected triangles and the same depth order.
class ArchProjection {
  ArchProjection({
    required this.size,
    required bool upper,
    required double yaw,
    required double tilt,
    required double zoom,
  }) {
    final mesh = upper ? _ArchMesh.upper : _ArchMesh.lower;
    lighting = mesh.lighting;
    final sy = math.sin(yaw),
        cy = math.cos(yaw),
        st = math.sin(tilt),
        ct = math.cos(tilt);
    final scale = math.min(size.width / 82, size.height / 64) * zoom;
    final depths = <double>[];
    for (final p in mesh.vertices) {
      final x = p.x * cy - p.y * sy, y = p.x * sy + p.y * cy;
      points.add(
        Offset(
          size.width * .5 + x * scale,
          size.height * .52 + (y * ct - p.z * st) * scale,
        ),
      );
      depths.add(y * st + p.z * ct);
    }
    for (final entry in mesh.tips.entries) {
      toothCenters[entry.key] = points[entry.value];
    }
    for (final f in mesh.faces) {
      faces.add(_ScreenFace(f, (depths[f.a] + depths[f.b] + depths[f.c]) / 3));
    }
    faces.sort((a, b) => a.depth.compareTo(b.depth));
  }
  final Size size;
  final points = <Offset>[];
  final toothCenters = <int, Offset>{};
  late final List<double> lighting;
  final faces = <_ScreenFace>[];
  int? pick(Offset p) {
    double side(Offset a, Offset b) =>
        (b.dx - a.dx) * (p.dy - a.dy) - (b.dy - a.dy) * (p.dx - a.dx);
    for (final entry in faces.reversed) {
      final f = entry.face, a = points[f.a], b = points[f.b], c = points[f.c];
      final s = side(a, b), t = side(b, c), u = side(c, a);
      if ((s >= 0 && t >= 0 && u >= 0) || (s <= 0 && t <= 0 && u <= 0)) {
        return f.tooth == 0 ? null : f.tooth;
      }
    }
    return null;
  }
}

class ArchPainter extends CustomPainter {
  ArchPainter(
    this.view,
    this.selected,
    this.recorded, {
    this.examined = const {},
  });
  final Set<int> examined;
  final ArchProjection view;
  final int selected;
  final Set<int> recorded;
  @override
  void paint(Canvas canvas, Size size) {
    final positions = Float32List(view.faces.length * 6);
    final colors = Int32List(view.faces.length * 3);
    int pi = 0, ci = 0;
    for (final item in view.faces) {
      final f = item.face;
      final (r, g, b) = f.tooth == 0
          ? (209, 133, 138)
          : f.tooth == selected
          ? (93, 211, 195)
          : examined.contains(f.tooth)
          ? (157, 187, 243)
          : recorded.contains(f.tooth)
          ? (246, 197, 115)
          : (255, 248, 223);
      for (final index in [f.a, f.b, f.c]) {
        final shade = view.lighting[index];
        final value = Color.fromARGB(
          255,
          (r * shade).round(),
          (g * shade).round(),
          (b * shade).round(),
        ).toARGB32();
        positions[pi++] = view.points[index].dx;
        positions[pi++] = view.points[index].dy;
        colors[ci++] = value;
      }
    }
    final mesh = ui.Vertices.raw(
      ui.VertexMode.triangles,
      positions,
      colors: colors,
    );
    canvas.drawVertices(mesh, BlendMode.src, Paint()..color = Colors.white);
    mesh.dispose();
    final selectedPoint = view.toothCenters[selected];
    if (selectedPoint != null) {
      final dir = selectedPoint.dx < size.width / 2 ? 1.0 : -1.0;
      final anchor =
          selectedPoint +
          Offset(dir * 38, selectedPoint.dy < size.height / 2 ? 22 : -22);
      final stroke = Paint()
        ..color = const Color(0xffb7fae6)
        ..strokeWidth = 1.2;
      canvas.drawLine(selectedPoint, anchor, stroke);
      canvas.drawCircle(selectedPoint, 2.5, stroke);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(center: anchor, width: 29, height: 20),
          const Radius.circular(7),
        ),
        Paint()..color = const Color(0xffc8f3e9),
      );
      final label = TextPainter(
        text: TextSpan(
          text: '$selected',
          style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.bold,
            color: Color(0xff193d44),
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      label.paint(canvas, anchor - Offset(label.width / 2, label.height / 2));
      label.dispose();
    }
  }

  @override
  bool shouldRepaint(ArchPainter old) =>
      old.view != view ||
      old.selected != selected ||
      old.recorded != recorded ||
      old.examined != examined;
}
