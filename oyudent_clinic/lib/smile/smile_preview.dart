import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'smile_model.dart';

class SmileDesign {
  final SmileFit fit;
  final SmileShape shape;
  final double shade;
  final int teeth;
  const SmileDesign(
    this.fit, {
    this.shape = SmileShape.natural,
    this.shade = .35,
    this.teeth = 8,
  });

  SmileDesign edit({
    SmileFit? fit,
    SmileShape? shape,
    double? shade,
    int? teeth,
  }) => SmileDesign(
    fit ?? this.fit,
    shape: shape ?? this.shape,
    shade: shade ?? this.shade,
    teeth: teeth ?? this.teeth,
  );

  /// Draw a reversible approximation, preserving the original image and some
  /// underlying texture. This is not fitted to a scan or measured in mm.
  void draw(Canvas canvas, Size size, {bool guide = false}) {
    final w = fit.width * size.width, h = fit.height * size.height;
    canvas.save();
    canvas.translate(fit.center.dx * size.width, fit.center.dy * size.height);
    canvas.rotate(fit.angle);
    final lip = Path()
      ..moveTo(-w * .5, -h * .06)
      ..cubicTo(-w * .38, -h * .59, -w * .15, -h * .58, 0, -h * .45)
      ..cubicTo(w * .15, -h * .58, w * .38, -h * .59, w * .5, -h * .06)
      ..cubicTo(w * .29, h * .73, -w * .29, h * .73, -w * .5, -h * .06)
      ..close();
    canvas.save();
    canvas.clipPath(lip);
    final widths = [1.18, .91, .81, .68, .57];
    final total = widths.take(teeth ~/ 2).reduce((a, b) => a + b);
    final neutral = Color.lerp(
      const Color(0xffdbcbb6),
      const Color(0xfff8fafc),
      shade,
    )!;
    final roundness = switch (shape) {
      SmileShape.natural => .185,
      SmileShape.oval => .39,
      SmileShape.square => .065,
    };
    for (final side in [-1.0, 1.0]) {
      double edge = 0;
      canvas.save();
      canvas.scale(side, 1);
      for (int i = 0; i < teeth ~/ 2; i++) {
        final pitch = widths[i] * w / (2 * total);
        final tw = pitch * .976;
        final x = edge + pitch * .5;
        final y =
            h * (.49 - .34 * (x * 2 / w) * (x * 2 / w) - (i == 1 ? .067 : 0));
        final length = y + h * .6;
        final r = math.min(tw, length) * roundness;
        final taper = switch (shape) {
          SmileShape.natural => .07,
          SmileShape.oval => .15,
          SmileShape.square => .022,
        };
        final outer = tw * .5;
        final innerWidth = outer - tw * taper;
        canvas.save();
        canvas.translate(x, y);
        canvas.rotate(-.035 * i);
        final path = Path()
          ..moveTo(-innerWidth, -length)
          ..quadraticBezierTo(-outer * 1.02, -length * .54, -outer, -r)
          ..quadraticBezierTo(-outer, 0, -outer + r, 0)
          ..lineTo(outer - r, 0)
          ..quadraticBezierTo(outer, 0, outer, -r)
          ..quadraticBezierTo(outer * 1.02, -length * .54, innerWidth, -length)
          ..close();
        final base = Color.lerp(neutral, const Color(0xff675955), .065 * i)!;
        final darkness = Color.lerp(base, const Color(0xff68554a), .27)!;
        final bounds = Rect.fromLTRB(-outer, -length, outer, 0);
        canvas.drawPath(
          path,
          Paint()
            ..shader = LinearGradient(
              colors: [
                darkness.withValues(alpha: .80),
                base.withValues(alpha: .78),
                Color.lerp(base, Colors.white, .28)!.withValues(alpha: .78),
                base.withValues(alpha: .78),
                darkness.withValues(alpha: .84),
              ],
              stops: const [0, .12, .38, .76, 1],
            ).createShader(bounds),
        );
        canvas.drawPath(
          path,
          Paint()
            ..shader = const LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Color(0x887b5546),
                Color(0x00dfc7b3),
                Color(0x23ffffff),
                Color(0x42a3bed0),
              ],
              stops: [0, .39, .88, 1],
            ).createShader(bounds),
        );
        canvas.restore();
        edge += pitch;
      }
      canvas.restore();
    }
    canvas.restore();
    if (guide) {
      final pen = Paint()
        ..color = const Color(0xff6ff3e0)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.4;
      canvas.drawPath(lip, pen);
      canvas.drawLine(Offset(0, -h * .66), Offset(0, h * .66), pen);
      for (final sign in [-1, 1]) {
        canvas.drawCircle(
          Offset(sign * w * .5, -h * .06),
          3.8,
          Paint()..color = Colors.white,
        );
      }
    }
    canvas.restore();
  }
}

Rect fittedPhoto(ui.Image image, Size size) {
  final source = Size(image.width.toDouble(), image.height.toDouble());
  final fitted = applyBoxFit(BoxFit.contain, source, size);
  return Alignment.center.inscribe(fitted.destination, Offset.zero & size);
}

class SmilePreview extends CustomPainter {
  final ui.Image image;
  final SmileDesign design;
  final double split;
  final bool guide;
  const SmilePreview(this.image, this.design, this.split, this.guide);

  @override
  void paint(Canvas canvas, Size size) {
    final area = fittedPhoto(image, size);
    final source = Rect.fromLTWH(
      0,
      0,
      image.width.toDouble(),
      image.height.toDouble(),
    );
    canvas.drawImageRect(
      image,
      source,
      area,
      Paint()..filterQuality = FilterQuality.medium,
    );
    canvas.save();
    canvas.translate(area.left, area.top);
    final x = area.width * split;
    canvas.clipRect(Rect.fromLTRB(x, 0, area.width, area.height));
    design.draw(canvas, area.size, guide: guide);
    canvas.restore();
    if (split > 0 && split < 1) {
      final y = area.top + area.height * .8;
      final x2 = area.left + x;
      canvas.drawLine(
        Offset(x2, area.top),
        Offset(x2, area.bottom),
        Paint()
          ..color = Colors.white
          ..strokeWidth = 1.6,
      );
      canvas.drawCircle(Offset(x2, y), 14, Paint()..color = Colors.white);
      for (final sign in [-1, 1]) {
        canvas.drawPath(
          Path()
            ..moveTo(x2 + sign * 3, y - 4)
            ..lineTo(x2 + sign * 7, y)
            ..lineTo(x2 + sign * 3, y + 4),
          Paint()
            ..color = const Color(0xff182943)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.7,
        );
      }
    }
  }

  @override
  bool shouldRepaint(SmilePreview oldDelegate) =>
      image != oldDelegate.image ||
      design != oldDelegate.design ||
      split != oldDelegate.split ||
      guide != oldDelegate.guide;
}

Future<Uint8List> smileComparison(
  ui.Image photo,
  SmileDesign design, {
  required bool mongolian,
}) async {
  final output = ui.PictureRecorder();
  final canvas = Canvas(output);
  const width = 1050.0;
  final height = (width * photo.height / photo.width).clamp(320.0, 1580.0);
  final size = Size(width, height);
  canvas.drawColor(const Color(0xff101c31), BlendMode.src);
  void label(String text, double x, double y, double fontSize, Color color) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w600,
          fontSize: fontSize,
          fontFamily: 'Inter',
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: width * 2 - 56);
    painter.paint(canvas, Offset(x, y));
    painter.dispose();
  }

  label(mongolian ? 'Өмнө' : 'Before', 24, 18, 29, Colors.white);
  label(
    mongolian ? 'Загвар' : 'Simulation',
    width + 32,
    18,
    29,
    const Color(0xff87eadc),
  );
  canvas.translate(0, 70);
  SmilePreview(photo, design, 1, false).paint(canvas, size);
  canvas.translate(width + 8, 0);
  SmilePreview(photo, design, 0, false).paint(canvas, size);
  canvas.translate(-width - 8, height);
  label(
    mongolian
        ? 'Oyudent  /  Smile AI     •     Зөвхөн танилцуулга. Эмчилгээний үр дүнгийн таамаг биш.'
        : 'Oyudent  /  Smile AI     •     Cosmetic simulation only. Treatment results may differ.',
    24,
    23,
    27,
    Colors.white,
  );
  final picture = output.endRecording();
  try {
    final image = await picture.toImage(
      (width * 2 + 8).toInt(),
      height.ceil() + 158,
    );
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      if (bytes == null) throw const FormatException();
      return Uint8List.sublistView(bytes);
    } finally {
      image.dispose();
    }
  } finally {
    picture.dispose();
  }
}
