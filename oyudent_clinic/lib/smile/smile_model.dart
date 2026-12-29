import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

const smilePhotoLimit = 24 * 1024 * 1024;

class SmileInput {
  final Uint8List bytes;
  final SmileFit? landmarks;
  final String? chart;
  final Map<String, dynamic>? chartFile;
  const SmileInput(this.bytes, {this.landmarks, this.chart, this.chartFile});

  /// A short-lived camera bridge passes normalized inner-lip coordinates.
  factory SmileInput.capture(Uint8List bytes, String geometry) {
    if (bytes.length < 4 ||
        bytes.length > smilePhotoLimit ||
        bytes[0] != 0xff ||
        bytes[1] != 0xd8) {
      throw const FormatException('Invalid camera photo');
    }
    if (geometry.isEmpty) return SmileInput(bytes);
    final v = (jsonDecode(geometry) as List).cast<num>();
    if (v.length != 5 ||
        !v.every((n) => n.isFinite) ||
        v[0] <= 0 ||
        v[0] >= 1 ||
        v[1] <= 0 ||
        v[1] >= 1 ||
        v[2] < .03 ||
        v[2] > 1 ||
        v[3] < .005 ||
        v[3] > 1 ||
        v[4].abs() > .6) {
      throw const FormatException('Invalid smile coordinates');
    }
    return SmileInput(
      bytes,
      landmarks: SmileFit(
        Offset(v[0].toDouble(), v[1].toDouble()),
        v[2].toDouble(),
        v[3].toDouble(),
        v[4].toDouble(),
      ).bounded(),
    );
  }
}

enum SmileShape { natural, oval, square }

/// Fractions of image width and height. Angle is in radians.
class SmileFit {
  final Offset center;
  final double width, height, angle;
  const SmileFit(this.center, this.width, this.height, [this.angle = 0]);

  SmileFit bounded({
    Offset? center,
    double? width,
    double? height,
    double? angle,
  }) {
    final w = (width ?? this.width).clamp(.04, .98);
    final h = (height ?? this.height).clamp(.01, .66);
    final c = center ?? this.center;
    return SmileFit(
      Offset(c.dx.clamp(w / 2, 1 - w / 2), c.dy.clamp(h / 2, 1 - h / 2)),
      w,
      h,
      (angle ?? this.angle).clamp(-.55, .55),
    );
  }

  static SmileFit startingPoint(int width, int height) =>
      SmileFit(const Offset(.5, .58), .4, .09 * width / height).bounded();
}

/// Look for a light, low-chroma horizontal run between darker or redder tissue.
/// This is a positioning aid for close-ups without a complete face.
SmileFit? proposeSmile(Uint8List rgba, int width, int height) {
  if (width < 32 || height < 16 || rgba.length != width * height * 4) {
    return null;
  }
  final step = math.max(1, math.max(width, height) ~/ 360);
  final w = width ~/ step, h = height ~/ step;
  if (w < 32 || h < 16) return null;
  final enamel = Uint8List(w * h);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      final p = (y * width + x) * step * 4;
      final r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
      if (rgba[p + 3] > 210 &&
          g > 125 &&
          r > 110 &&
          b > 88 &&
          (r - g).abs() < 32 &&
          (g - b).abs() < 54 &&
          (r - b).abs() < 75) {
        enamel[y * w + x] = 1;
      }
    }
  }
  double best = 0;
  SmileFit? result;
  for (int y = h ~/ 6; y < h * 0.92; y++) {
    int x = 0;
    while (x < w) {
      if (enamel[y * w + x] == 0) {
        x++;
        continue;
      }
      final left = x;
      int last = x;
      int bright = 0;
      for (; x < w && x - last <= math.max(2, w ~/ 50); x++) {
        if (enamel[y * w + x] == 1) {
          last = x;
          bright++;
        }
      }
      final span = last - left + 1;
      final cx = (left + last) * .5;
      if (span < math.max(9, w * .09) ||
          span > w * .94 ||
          bright < span * .60 ||
          cx < w * .20 ||
          cx > w * .80) {
        continue;
      }
      bool solid(int row) {
        int count = 0;
        for (int col = left; col <= last; col++) {
          count += enamel[row * w + col];
        }
        return count >= span * .42;
      }

      int top = y, bottom = y;
      while (top > 0 && solid(top - 1)) {
        top--;
      }
      while (bottom < h - 1 && solid(bottom + 1)) {
        bottom++;
      }
      final thick = bottom - top + 1;
      if (top == 0 ||
          bottom == h - 1 ||
          thick < 2 ||
          thick < span * .055 ||
          thick > span * .54) {
        continue;
      }
      final cy = (top + bottom) * .5;
      final weight =
          bright * (1.0 - (cx / w - .5).abs()) * (1.0 - (cy / h - .60).abs());
      if (weight <= best) continue;
      best = weight;
      result = SmileFit(Offset(cx / w, cy / h), span / w, thick / h).bounded();
    }
  }
  return result;
}
