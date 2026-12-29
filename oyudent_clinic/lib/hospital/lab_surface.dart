part of 'lab_segmentation.dart';

// Keep a face ID for each visible pixel. Recoloring a stroke reuses this map
// and never rotates, smooths, or changes the vertices in the source scan.
class _LabSurface extends StatefulWidget {
  const _LabSurface({
    required this.mesh,
    required this.brush,
    required this.tooth,
    required this.colors,
    required this.tool,
    required this.radius,
    required this.revision,
    required this.onChanged,
  });
  final LabMesh mesh;
  final LabBrush brush;
  final int tooth;
  final Map<int, Color> colors;
  final _Tool tool;
  final double radius;
  final int revision;
  final VoidCallback onChanged;

  @override
  State<_LabSurface> createState() => _LabSurfaceState();
}

class _LabSurfaceState extends State<_LabSurface> {
  double yaw = 0, pitch = 0, zoom = 1;
  Offset pan = Offset.zero;
  Size size = Size.zero;
  int? pointer;
  final cursor = ValueNotifier<Offset?>(null);
  LabProjection? projection;
  ui.Image? image;
  bool pending = false, dirty = false, geometry = false, invalid = false;

  @override
  void didUpdateWidget(_LabSurface old) {
    super.didUpdateWidget(old);
    if (old.revision != widget.revision) _request();
    if (old.tool != widget.tool || old.tooth != widget.tooth) _end();
  }

  @override
  void dispose() {
    cursor.dispose();
    image?.dispose();
    super.dispose();
  }

  void _request({bool camera = false}) {
    dirty = true;
    if (camera) {
      geometry = true;
      projection = null;
    }
    if (pending) return;
    pending = true;
    WidgetsBinding.instance.scheduleFrameCallback((_) => _render());
  }

  Future<void> _render() async {
    if (!mounted || size.isEmpty) {
      pending = false;
      return;
    }
    dirty = false;
    try {
      LabProjection? nextProjection = projection;
      if (geometry || projection == null) {
        geometry = false;
        final scale = math.min(1.5, 960 / size.longestSide);
        final frame = await compute(projectLabMesh, (
          vertices: widget.mesh.vertices,
          yaw: yaw,
          pitch: pitch,
          panX: pan.dx * scale,
          panY: pan.dy * scale,
          zoom: zoom,
          width: math.max(1, (size.width * scale).round()),
          height: math.max(1, (size.height * scale).round()),
        ));
        if (!mounted || geometry) return;
        nextProjection = frame;
      }
      final frame = nextProjection!;
      final next = await _colorImage(frame);
      if (!mounted || geometry) {
        next.dispose();
        return;
      }
      final old = image;
      setState(() {
        image = next;
        projection = frame;
        invalid = false;
      });
      old?.dispose();
    } catch (_) {
      if (mounted) {
        setState(() {
          invalid = true;
          projection = null;
        });
      }
    } finally {
      pending = false;
      if (mounted && dirty) _request();
    }
  }

  Future<ui.Image> _colorImage(LabProjection frame) {
    final bytes = Uint8List(frame.faces.length * 4);
    final colors = Int32List(49);
    colors[0] = 0xedeae0;
    widget.colors.forEach(
      (id, color) => colors[id] = color.toARGB32() & 0xffffff,
    );
    final labels = widget.brush.labels;
    for (var i = 0; i < frame.faces.length; i++) {
      final face = frame.faces[i];
      if (face < 0) continue;
      final label = labels[face];
      final rgb = colors[label];
      final shade = label == 0
          ? frame.light[i]
          : 92 + (frame.light[i] * 163 ~/ 255);
      final p = i * 4;
      bytes[p] = ((rgb >> 16) & 255) * shade ~/ 255;
      bytes[p + 1] = ((rgb >> 8) & 255) * shade ~/ 255;
      bytes[p + 2] = (rgb & 255) * shade ~/ 255;
      bytes[p + 3] = 255;
    }
    final completer = Completer<ui.Image>();
    ui.decodeImageFromPixels(
      bytes,
      frame.width,
      frame.height,
      ui.PixelFormat.rgba8888,
      completer.complete,
    );
    return completer.future;
  }

  bool get marking => widget.tool == _Tool.paint || widget.tool == _Tool.erase;
  void _down(PointerDownEvent event) {
    if (pointer != null ||
        (marking && (projection == null || image == null || geometry))) {
      return;
    }
    pointer = event.pointer;
    if (marking) {
      widget.brush.begin();
      _mark(event.localPosition);
    }
  }

  void _mark(Offset point) {
    final frame = projection;
    if (frame == null) return;
    cursor.value = point;
    final sx = frame.width / size.width, sy = frame.height / size.height;
    if (widget.brush.paint(
      frame.faces,
      frame.width,
      frame.height,
      point.dx * sx - .5,
      point.dy * sy - .5,
      widget.radius * sx,
      widget.tool == _Tool.erase ? 0 : widget.tooth,
    )) {
      widget.onChanged();
    }
  }

  void _move(PointerMoveEvent event) {
    if (pointer != event.pointer) return;
    if (marking) {
      _mark(event.localPosition);
      return;
    }
    if (widget.tool == _Tool.pan) {
      pan += event.localDelta;
    } else {
      yaw += event.localDelta.dx * .012;
      pitch += event.localDelta.dy * .012;
    }
    _request(camera: true);
  }

  void _end([PointerEvent? event]) {
    if (pointer == null || (event != null && pointer != event.pointer)) return;
    pointer = null;
    widget.brush.end();
  }

  void _reset() {
    yaw = 0;
    pitch = 0;
    zoom = 1;
    pan = Offset.zero;
    _request(camera: true);
  }

  Widget _button(String label, IconData icon, VoidCallback callback) =>
      IconButton(
        tooltip: tr(label),
        icon: Icon(icon, size: 21),
        onPressed: callback,
        color: Colors.white,
      );

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: _stage,
    child: Column(
      children: [
        Expanded(
          child: LayoutBuilder(
            builder: (_, box) {
              if (size != box.biggest) {
                _end();
                size = box.biggest;
                _request(camera: true);
              }
              return MouseRegion(
                cursor: marking
                    ? SystemMouseCursors.precise
                    : SystemMouseCursors.grab,
                onHover: (e) => cursor.value = e.localPosition,
                onExit: (_) => cursor.value = null,
                child: Listener(
                  key: const ValueKey('lab-surface'),
                  behavior: HitTestBehavior.opaque,
                  onPointerDown: _down,
                  onPointerMove: _move,
                  onPointerUp: _end,
                  onPointerCancel: _end,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      if (invalid)
                        Center(
                          child: Text(
                            tr('Cannot display this scan.'),
                            style: const TextStyle(color: Colors.white),
                          ),
                        )
                      else if (image != null)
                        RawImage(
                          image: image,
                          fit: BoxFit.fill,
                          filterQuality: FilterQuality.low,
                        )
                      else
                        const Center(
                          child: CircularProgressIndicator(color: Colors.white),
                        ),
                      if (marking)
                        ValueListenableBuilder<Offset?>(
                          valueListenable: cursor,
                          builder: (_, point, _) => IgnorePointer(
                            child: CustomPaint(
                              painter: _BrushCursor(
                                point,
                                widget.radius,
                                widget.tool == _Tool.erase
                                    ? Colors.white
                                    : widget.colors[widget.tooth]!,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        ColoredBox(
          color: const Color(0xff203734),
          child: Row(
            children: [
              const SizedBox(width: 10),
              if (size.width > 245)
                Expanded(
                  child: Text(
                    '${tr(widget.tool.label)}  ·  ${widget.tooth}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                )
              else
                const Spacer(),
              _button('Zoom out', Icons.remove, () {
                zoom = math.max(.4, zoom / 1.3);
                _request(camera: true);
              }),
              _button('Zoom in', Icons.add, () {
                zoom = math.min(8, zoom * 1.3);
                _request(camera: true);
              }),
              _button('Reset view', Icons.center_focus_strong_outlined, _reset),
            ],
          ),
        ),
      ],
    ),
  );
}

class _BrushCursor extends CustomPainter {
  const _BrushCursor(this.point, this.radius, this.color);
  final Offset? point;
  final double radius;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    if (point == null) return;
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..color = Colors.black54;
    canvas.drawCircle(point!, radius, pen);
    canvas.drawCircle(
      point!,
      radius,
      pen
        ..strokeWidth = 1.5
        ..color = color,
    );
  }

  @override
  bool shouldRepaint(_BrushCursor old) =>
      point != old.point || radius != old.radius || color != old.color;
}
