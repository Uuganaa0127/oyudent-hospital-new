part of 'app_home.dart';

class _Today extends StatelessWidget {
  const _Today({required this.visits, this.book, this.register, this.doctor});
  final List<Visit> visits;
  final VoidCallback? book, register;
  final String? doctor;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, b) {
      final narrow = b.maxWidth < 580;
      final showArt = b.maxWidth >= 720;
      final data = [
        (_t('Appointments', 'Цаг захиалга'), visits.length),
        (
          tr('Waiting'),
          visits
              .where((v) => v.stage == Stage.arrived && !v.inTreatment)
              .length,
        ),
        (tr('In treatment'), visits.where((v) => v.inTreatment).length),
        (
          tr('Completed'),
          visits.where((v) => v.stage == Stage.finished).length,
        ),
      ];
      return Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(20),
          gradient: const LinearGradient(
            colors: [Color(0xff102a52), Color(0xff154977), Color(0xff137783)],
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            if (showArt) Positioned.fill(child: CustomPaint(painter: _Molar())),
            Padding(
              padding: EdgeInsets.fromLTRB(
                narrow ? 16 : 26,
                20,
                showArt ? math.min(345, b.maxWidth * .32) : 16,
                20,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.calendar_today_rounded,
                        color: Color(0xff94e6e5),
                        size: 16,
                      ),
                      const SizedBox(width: 9),
                      Expanded(
                        child: Text(
                          doctor ??
                              _t('Today at the clinic', 'Өнөөдрийн үзлэг'),
                          style: title(16).copyWith(color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 15),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final (i, item) in data.indexed) ...[
                        if (i != 0)
                          Padding(
                            padding: EdgeInsets.only(
                              top: 5,
                              right: narrow ? 8 : 18,
                            ),
                            child: Container(
                              height: 43,
                              width: 1,
                              color: Colors.white24,
                            ),
                          ),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${item.$2}',
                                style: title(narrow ? 24 : 29).copyWith(
                                  color: Colors.white,
                                  fontFeatures: tabular,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                item.$1,
                                style: TextStyle(
                                  color: const Color(0xffd5e7fb),
                                  height: 1.3,
                                  fontSize: narrow ? 11 : 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                  if (book != null || register != null) ...[
                    const SizedBox(height: 18),
                    Wrap(
                      spacing: 10,
                      runSpacing: 8,
                      children: [
                        if (book != null)
                          FilledButton.icon(
                            onPressed: book,
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xff9df3db),
                              foregroundColor: const Color(0xff083949),
                            ),
                            icon: const Icon(Icons.add_rounded, size: 20),
                            label: Text(tr('Book appointment')),
                          ),
                        if (register != null)
                          OutlinedButton.icon(
                            onPressed: register,
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(44, 44),
                              visualDensity: VisualDensity.standard,
                              foregroundColor: Colors.white,
                              side: const BorderSide(color: Colors.white38),
                              overlayColor: Colors.white,
                            ),
                            icon: const Icon(
                              Icons.person_add_alt_outlined,
                              size: 18,
                            ),
                            label: Text(tr('Register patient')),
                          ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      );
    },
  );
}

// Closed Bezier silhouette and contours are painted locally at device resolution.
class _Molar extends CustomPainter {
  @override
  void paint(Canvas c, Size s) {
    final size = math.min(s.height / 200, s.width / 860);
    c.translate(s.width - math.min(173, s.width * .16), s.height * .51);
    c.scale(size);
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = .9
      ..color = const Color(0x4288e2f3);
    for (var i = 0; i < 5; i++) {
      c.save();
      c.rotate(-.37 + i * .095);
      c.drawOval(
        Rect.fromCenter(
          center: Offset.zero,
          width: 304 + i * 23,
          height: 108 + i * 13,
        ),
        pen,
      );
      c.restore();
    }
    c.rotate(.17);
    final shape = Path()
      ..moveTo(0, -70)
      ..cubicTo(33, -87, 67, -64, 56, -22)
      ..cubicTo(50, -3, 49, 8, 44, 30)
      ..cubicTo(31, 85, 16, 89, 14, 51)
      ..cubicTo(12, 11, -10, 8, -14, 49)
      ..cubicTo(-17, 87, -34, 86, -45, 26)
      ..cubicTo(-49, 6, -53, -8, -59, -24)
      ..cubicTo(-70, -61, -41, -91, 0, -70)
      ..close();
    c.drawPath(
      shape,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xffb0fff3), Color(0xff46b6be), Color(0xff086983)],
        ).createShader(const Rect.fromLTRB(-65, -75, 65, 80)),
    );
    c.save();
    c.clipPath(shape);
    pen.color = const Color(0x99e1fffd);
    for (int i = -9; i <= 9; i++) {
      final d = i * 8.0;
      c.drawPath(
        Path()
          ..moveTo(d, -90)
          ..cubicTo(d * 1.48, -25, d * .65, 30, d * .78, 80),
        pen,
      );
      c.drawPath(
        Path()
          ..moveTo(-80, d - 14)
          ..cubicTo(-55, d - 38, -5, d + 28, 74, d - 12),
        pen,
      );
    }
    c.restore();
    c.drawPath(
      shape,
      pen
        ..strokeWidth = 1.8
        ..color = const Color(0xffcbfff6),
    );
    for (final p in [
      const Offset(-121, 21),
      const Offset(107, -49),
      const Offset(83, 61),
    ]) {
      c.drawCircle(p, 7, Paint()..color = const Color(0x359dffee));
      c.drawCircle(p, 2.8, Paint()..color = const Color(0xffbafff5));
    }
  }

  @override
  bool shouldRepaint(covariant _Molar oldDelegate) => false;
}
