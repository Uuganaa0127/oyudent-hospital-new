import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';

typedef _File = Map<String, dynamic>;

String get _reopen =>
    tr('The record or access changed. Close and reopen this form.');

/// One patient's photos from one named case. No blob is fetched before checking
/// every supplied row against the current records, including its patient ID.
class _Album {
  _Album(this.store, this.patientId, List<_File> rows)
    : snapshot = store.clinic,
      user = store.session?.user,
      files = [
        for (final file in rows) Map<String, dynamic>.unmodifiable(file),
      ];

  final ClinicStore store;
  final Clinic snapshot;
  final int patientId;
  final String? user;
  final List<_File> files;

  bool get current =>
      identical(snapshot, store.clinic) &&
      store.can('records') &&
      store.portalPatient == null &&
      store.session?.user == user &&
      (store.session == null || store.session!.branch == snapshot.branchId);

  bool get valid {
    if (!current ||
        files.isEmpty ||
        !snapshot.patients.any((p) => p.id == patientId)) {
      return false;
    }
    final group = files.first['case'] ?? 'Baseline';
    if (group is! String || group.trim().isEmpty) return false;
    final known = {
      for (final r in snapshot.rows('files'))
        if (r['patient'] == patientId && r['kind'] == 'photo') r['id']: r,
    };
    var total = 0;
    for (final file in files) {
      final size = file['size'];
      final blob = file['blob'];
      if (file['id'] is! int ||
          file['patient'] != patientId ||
          (file['case'] ?? 'Baseline') != group ||
          file['kind'] != 'photo' ||
          file['name'] is! String ||
          blob is! String ||
          blob.isEmpty ||
          size is! int ||
          size <= 0 ||
          size > 128 * 1024 * 1024 ||
          !mapEquals(known.remove(file['id']), file)) {
        return false;
      }
      total += size;
    }
    return total <= 256 * 1024 * 1024;
  }
}

Future<void> openPatientPhotos(
  BuildContext context,
  ClinicStore store,
  int patientId,
  List<Map<String, dynamic>> photos, {
  int initialIndex = 0,
}) async {
  final album = _Album(store, patientId, photos);
  if (!album.valid || initialIndex < 0 || initialIndex >= photos.length) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(_reopen)));
    return;
  }
  await Navigator.of(context).push(
    MaterialPageRoute<void>(
      fullscreenDialog: true,
      builder: (_) => _PhotoViewer(album, initialIndex),
    ),
  );
}

class PatientPhotoThumbnail extends StatelessWidget {
  const PatientPhotoThumbnail({
    super.key,
    required this.store,
    required this.patientId,
    required this.file,
  });

  final ClinicStore store;
  final int patientId;
  final Map<String, dynamic> file;

  @override
  Widget build(BuildContext context) {
    final album = _Album(store, patientId, [file]);
    if (!album.valid) return const Icon(Icons.broken_image_outlined);
    return _Picture(
      key: ValueKey((
        store,
        album.snapshot,
        patientId,
        file['id'],
        file['blob'],
      )),
      album: album,
      index: 0,
      thumbnail: true,
    );
  }
}

/// Decode only the visible photograph. RawImage bypasses Flutter's shared
/// image cache, and the image handle is released on close or when switching.
class _Picture extends StatefulWidget {
  const _Picture({
    required super.key,
    required this.album,
    required this.index,
    this.thumbnail = false,
  });
  final _Album album;
  final int index;
  final bool thumbnail;

  @override
  State<_Picture> createState() => _PictureState();
}

class _PictureState extends State<_Picture> {
  ui.Image? image;
  bool failed = false;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final album = widget.album;
    final file = album.files[widget.index];
    final limit = widget.thumbnail ? 240 : 4096;
    try {
      if (!album.valid) throw const FormatException();
      final data = await album.store.readBlob(file['blob']);
      if (!mounted) return;
      if (!album.valid || data.length != file['size']) {
        throw const FormatException();
      }
      final buffer = await ui.ImmutableBuffer.fromUint8List(data);
      final codec = await ui.instantiateImageCodecWithSize(
        buffer,
        getTargetSize: (w, h) {
          if (w <= limit && h <= limit) return const ui.TargetImageSize();
          return w >= h
              ? ui.TargetImageSize(width: limit)
              : ui.TargetImageSize(height: limit);
        },
      );
      try {
        if (!mounted) return;
        if (!album.current) throw const FormatException();
        final frame = await codec.getNextFrame();
        if (!mounted || !album.valid) {
          frame.image.dispose();
          throw const FormatException();
        }
        setState(() => image = frame.image);
      } finally {
        codec.dispose();
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    image?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (failed || !widget.album.current) {
      return Center(
        child: widget.thumbnail
            ? const Icon(Icons.broken_image_outlined)
            : Text(
                tr('This photograph could not be displayed.'),
                style: const TextStyle(color: Colors.white),
              ),
      );
    }
    if (image == null) return const Center(child: CircularProgressIndicator());
    return Semantics(
      image: true,
      label: widget.album.files[widget.index]['name'],
      child: RawImage(
        image: image,
        fit: widget.thumbnail ? BoxFit.cover : BoxFit.contain,
      ),
    );
  }
}

class _PhotoViewer extends StatefulWidget {
  const _PhotoViewer(this.album, this.initialIndex);
  final _Album album;
  final int initialIndex;

  @override
  State<_PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<_PhotoViewer>
    with SingleTickerProviderStateMixin {
  static const maxZoom = 8.0;
  static const surface = Color(0xff132337);
  final transform = TransformationController();
  final viewport = GlobalKey();
  final motion = Matrix4Tween();
  late final AnimationController animation =
      AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 175),
      )..addListener(() {
        transform.value = motion.lerp(
          Curves.easeOutCubic.transform(animation.value),
        );
      });
  late int index = widget.initialIndex;
  _Album get album => widget.album;
  double get scale => transform.value.getMaxScaleOnAxis();
  Offset? tap;

  @override
  void dispose() {
    animation.dispose();
    transform.dispose();
    super.dispose();
  }

  void change(int to) {
    if (to < 0 || to >= album.files.length || !album.current) return;
    animation.stop();
    transform.value = Matrix4.identity();
    setState(() => index = to);
  }

  void zoom(double target, [Offset? focus]) {
    final size = viewport.currentContext?.size;
    if (size == null || !album.current) return;
    final s = target.clamp(1.0, maxZoom);
    final point = focus ?? size.center(Offset.zero);
    final offset = point - transform.toScene(point) * s;
    // Keep the point beneath the cursor fixed without panning outside the view.
    final end = Matrix4.identity()
      ..translateByDouble(
        offset.dx.clamp(size.width * (1 - s), 0.0),
        offset.dy.clamp(size.height * (1 - s), 0.0),
        0,
        1,
      )
      ..scaleByDouble(s, s, 1, 1);
    motion
      ..begin = transform.value
      ..end = end;
    animation.forward(from: 0);
  }

  Widget controls() {
    final count = album.files.length;
    return ColoredBox(
      color: surface,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        child: Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 18,
          children: [
            if (count > 1)
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: isMongolian ? 'Өмнөх зураг' : 'Previous photo',
                    icon: const Icon(Icons.chevron_left),
                    onPressed: index > 0 ? () => change(index - 1) : null,
                  ),
                  Text(
                    '${index + 1} / $count',
                    style: const TextStyle(
                      color: Colors.white,
                      fontFeatures: tabular,
                    ),
                  ),
                  IconButton(
                    tooltip: isMongolian ? 'Дараагийн зураг' : 'Next photo',
                    icon: const Icon(Icons.chevron_right),
                    onPressed: index + 1 < count
                        ? () => change(index + 1)
                        : null,
                  ),
                ],
              ),
            ListenableBuilder(
              listenable: transform,
              builder: (_, _) => Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: tr('Zoom out'),
                    icon: const Icon(Icons.remove),
                    onPressed: scale > 1.001 ? () => zoom(scale / 1.5) : null,
                  ),
                  SizedBox(
                    width: 62,
                    child: Text(
                      '${(scale * 100).round()}%',
                      textAlign: TextAlign.center,
                      style: title(
                        15,
                      ).copyWith(color: Colors.white, fontFeatures: tabular),
                    ),
                  ),
                  IconButton(
                    tooltip: tr('Zoom in'),
                    icon: const Icon(Icons.add),
                    onPressed: scale < maxZoom - .001
                        ? () => zoom(scale * 1.5)
                        : null,
                  ),
                  IconButton(
                    tooltip: isMongolian
                        ? 'Дэлгэцэд тааруулах'
                        : 'Fit to screen',
                    icon: const Icon(Icons.fit_screen_outlined),
                    onPressed: () => zoom(1),
                  ),
                ],
              ),
            ),
            if (MediaQuery.sizeOf(context).width >= 840)
              Text(
                isMongolian
                    ? 'Гүйлгэж томруулах · Чирж зөөх · Хоёр товшиж томруулах'
                    : 'Scroll to zoom  ·  Drag to pan  ·  Double-click to magnify',
                style: caption.copyWith(color: Colors.white70),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: album.store,
    builder: (context, _) {
      if (!album.valid) {
        return Scaffold(
          appBar: AppBar(leading: const CloseButton()),
          body: Center(child: Text(_reopen)),
        );
      }
      final file = album.files[index];
      final chart = album.snapshot.person(album.patientId).chart;
      final group = file['case'] ?? 'Baseline';
      return CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.arrowLeft): () =>
              change(index - 1),
          const SingleActivator(LogicalKeyboardKey.arrowRight): () =>
              change(index + 1),
          const SingleActivator(LogicalKeyboardKey.minus): () =>
              zoom(scale / 1.5),
          const SingleActivator(LogicalKeyboardKey.equal): () =>
              zoom(scale * 1.5),
          const SingleActivator(LogicalKeyboardKey.equal, shift: true): () =>
              zoom(scale * 1.5),
          const SingleActivator(LogicalKeyboardKey.digit0): () => zoom(1),
          const SingleActivator(LogicalKeyboardKey.escape): () =>
              Navigator.pop(context),
        },
        child: Focus(
          autofocus: true,
          child: Scaffold(
            backgroundColor: const Color(0xff070e17),
            appBar: AppBar(
              backgroundColor: surface,
              foregroundColor: Colors.white,
              surfaceTintColor: Colors.transparent,
              leading: const CloseButton(),
              titleSpacing: 4,
              title: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '$chart  ·  ${group == 'Baseline' ? tr('Baseline') : group}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: title(16).copyWith(color: Colors.white),
                  ),
                  Text(
                    file['name'],
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: caption.copyWith(color: Colors.white70),
                  ),
                ],
              ),
            ),
            body: SafeArea(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: GestureDetector(
                      key: viewport,
                      onDoubleTapDown: (details) => tap = details.localPosition,
                      onDoubleTap: () => zoom(scale > 1.001 ? 1 : 2.5, tap),
                      child: InteractiveViewer(
                        key: ValueKey(index),
                        transformationController: transform,
                        trackpadScrollCausesScale: true,
                        minScale: 1,
                        maxScale: maxZoom,
                        onInteractionStart: (_) => animation.stop(),
                        child: SizedBox.expand(
                          child: _Picture(
                            key: ValueKey(file['blob']),
                            album: album,
                            index: index,
                          ),
                        ),
                      ),
                    ),
                  ),
                  IconButtonTheme(
                    data: IconButtonThemeData(
                      style: IconButton.styleFrom(
                        foregroundColor: Colors.white,
                        disabledForegroundColor: Colors.white30,
                        overlayColor: Colors.white,
                      ),
                    ),
                    child: controls(),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}
