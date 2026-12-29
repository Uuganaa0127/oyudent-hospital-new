import '../l10n/language.dart';
import 'case_file.dart';

import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'worker.dart';
import 'studio_macos.dart';
import 'native_learning.dart';

// Scope the studio palette to the viewer and its menus, never the image buffer.
const _space = Color(0xff080d19);
const _panel = Color(0xff10172a);
const _cyan = Color(0xff47ecff);
const _violet = Color(0xffac91ff);
const _white = Color(0xffeef5ff);
const _border = Color(0xff2d3d59);
const _caption = TextStyle(
  color: Color(0xffadbed9),
  fontSize: 13,
  height: 1.45,
);
final _viewerTheme = ThemeData(
  useMaterial3: true,
  fontFamily: 'Inter',
  colorScheme: const ColorScheme.dark(
    primary: _cyan,
    onPrimary: _space,
    secondary: _violet,
    secondaryContainer: Color(0xff153a4c),
    onSecondaryContainer: _cyan,
    surface: _panel,
    surfaceContainer: _panel,
    surfaceContainerHigh: Color(0xff19223a),
    surfaceTint: Colors.transparent,
    onSurface: _white,
    onSurfaceVariant: Color(0xffadbed9),
    outline: Color(0xff526786),
    outlineVariant: _border,
  ),
  sliderTheme: const SliderThemeData(
    activeTrackColor: _cyan,
    inactiveTrackColor: _border,
    thumbColor: _cyan,
    trackHeight: 3,
  ),
);

bool get supportsScans =>
    Platform.isWindows || Platform.isMacOS || Platform.isLinux;

// The desktop runner registers an embedded WKWebView on macOS. Keep the
// native Rust renderer available as a separate, lightweight viewer.
bool get hasQuickViewer => defaultTargetPlatform == TargetPlatform.macOS;
bool get supportsCaseMeshes => hasQuickViewer;
Widget primaryViewer(List<CaseFile> files, {bool tracking = false}) =>
    hasQuickViewer
    ? MacStudio(files: files, tracking: tracking)
    : ScanBody(files: files);

class ScanBody extends StatefulWidget {
  const ScanBody({super.key, this.files = const []});
  final List<CaseFile> files;
  @override
  State<ScanBody> createState() => _ScanBodyState();
}

class _ScanBodyState extends State<ScanBody> {
  final _learning = NativeLearning();
  ScanWorker? _worker;
  StudyInfo? _info;
  ui.Image? _image;
  bool _loading = false,
      _learningTab = false,
      _learningBusy = false,
      _rendering = false,
      _queued = false,
      _preview = false;
  int _view = 0, _triangles = 0, _generation = 0;
  double _yaw = -.4, _pitch = -.21, _zoom = 1, _threshold = 0, _contrast = 1;
  double? _builtThreshold;
  List<int> _slices = [0, 0, 0];
  String? _error;
  Timer? _settle;

  @override
  void initState() {
    super.initState();
    if (widget.files.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _open(false, stored: true);
      });
    }
  }

  @override
  void dispose() {
    _settle?.cancel();
    _worker?.dispose();
    _learning.disable();
    _image?.dispose();
    super.dispose();
  }

  void _message(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(tr(text))));
  }

  Future<void> _open(bool demo, {bool stored = false}) async {
    if (_loading || _learningBusy) return;
    setState(() => _loading = true);
    Directory? temporary;
    try {
      List<String> paths;
      if (stored) {
        temporary = await Directory.systemTemp.createTemp('oyudent-case-');
        paths = [];
        for (final (index, item) in widget.files.indexed) {
          if (!{'zip', 'dcm', 'dicom'}.contains(item.ext)) {
            throw const FormatException('Select DICOM files or ZIP.');
          }
          final file = File.fromUri(
            temporary.uri.resolve('$index.${item.ext}'),
          );
          await file.writeAsBytes(item.bytes);
          paths.add(file.path);
        }
      } else if (demo) {
        final data = await rootBundle.load('assets/scan/demo.zip');
        temporary = await Directory.systemTemp.createTemp('oyudent-sample-');
        final file = File.fromUri(temporary.uri.resolve('demo.zip'));
        await file.writeAsBytes(
          data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
        );
        paths = [file.path];
      } else {
        final files = await openFiles(confirmButtonText: tr('Open scan'));
        if (files.isEmpty) return;
        paths = files.map((f) => f.path).toList();
      }
      if (!mounted) return;
      final info = await (_worker ??= ScanWorker()).open(paths, demo: demo);
      if (!mounted) return;
      _learning.disable();
      _generation++;
      _settle?.cancel();
      _image?.dispose();
      _image = null;
      _view = 0;
      _learningTab = false;
      _info = info;
      _triangles = 0;
      _reset();
    } catch (e) {
      _message(
        e is FormatException
            ? e.message
            : 'Could not open the scan. Check file access and try again.',
      );
    } finally {
      if (mounted) setState(() => _loading = false);
      if (temporary != null) {
        try {
          await temporary.delete(recursive: true);
        } on FileSystemException {
          /* Synthetic fixture only. */
        }
      }
    }
  }

  void _reset() {
    final info = _info!;
    _yaw = -.4;
    _pitch = -.21;
    _zoom = 1;
    _contrast = 1;
    _threshold = info.threshold;
    _slices = info.demo
        ? [93, 79, 137]
        : info.dims.reversed.map((n) => n ~/ 2).toList();
    _draw();
  }

  // Keep only the latest interaction while a frame is in flight. Pixel buffers
  // are bounded independently of the monitor resolution and number of events.
  void _draw({bool preview = false}) {
    if (_info == null || !mounted) return;
    _preview = preview;
    _queued = true;
    _settle?.cancel();
    if (preview) _settle = Timer(const Duration(milliseconds: 140), _draw);
    if (!_rendering) unawaited(_pump());
  }

  Future<void> _pump() async {
    _rendering = true;
    while (mounted && _queued) {
      _queued = false;
      final epoch = _generation;
      final info = _info!;
      final fast = _preview && _view == 0;
      final w = fast ? 480 : 960, h = fast ? 360 : 720;
      final threshold = _threshold;
      final view = _view;
      final request = (
        width: w,
        height: h,
        view: view,
        index: view == 0 ? 0 : _slices[view - 1],
        center: info.center,
        window: info.window / _contrast,
        yaw: _yaw,
        pitch: _pitch,
        zoom: _zoom,
        preview: fast,
        threshold: threshold,
      );
      try {
        final result = await _worker!.frame(request);
        if (!mounted || epoch != _generation) continue;
        final decoded = Completer<ui.Image>();
        ui.decodeImageFromPixels(
          result.bytes.materialize().asUint8List(),
          w,
          h,
          ui.PixelFormat.rgba8888,
          decoded.complete,
        );
        final image = await decoded.future;
        if (!mounted || epoch != _generation) {
          image.dispose();
          continue;
        }
        setState(() {
          _error = null;
          _triangles = result.triangles;
          if (view == 0) _builtThreshold = threshold;
          _image?.dispose();
          _image = image;
        });
      } catch (e) {
        if (!mounted || epoch != _generation) continue;
        setState(() {
          _image?.dispose();
          _image = null;
          _builtThreshold = null;
          _error = e is FormatException
              ? e.message
              : 'Rendering failed. Try a smaller study.';
        });
      }
    }
    _rendering = false;
  }

  void _select(int view) {
    if (view == _view) return;
    setState(() {
      _generation++;
      _view = view;
      _learningTab = false;
      _error = null;
      _image?.dispose();
      _image = null;
    });
    _draw();
  }

  void _step(int delta) {
    final i = _view - 1;
    setState(
      () => _slices[i] = (_slices[i] + delta).clamp(0, _info!.dims[2 - i] - 1),
    );
    _draw();
  }

  Future<void> _learn(String action) async {
    if (_learningBusy) return;
    final worker = _worker;
    setState(() => _learningBusy = true);
    try {
      if (action == 'on') {
        final features = _info == null || _info!.demo
            ? null
            : await worker!.features();
        if (mounted) await _learning.enable(features);
      } else if (action == 'off') {
        _learning.disable();
      } else if (action == 'save') {
        await _learning.save(_threshold);
        _message('Reviewed threshold saved on this device.');
      } else if (action == 'clear') {
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (ctx) => Theme(
            data: _viewerTheme,
            child: AlertDialog(
              title: Text(tr('Clear local thresholds?')),
              content: Text(
                tr(
                  'Delete all saved CBCT learning examples for this app on this device. Clinic records will stay unchanged.',
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx, false),
                  child: Text(tr('Cancel')),
                ),
                FilledButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: Text(tr('Clear examples')),
                ),
              ],
            ),
          ),
        );
        if (confirmed == true && mounted) {
          await _learning.clear();
          _message('Local threshold examples cleared.');
        }
      }
    } catch (e) {
      _message(
        e is FormatException
            ? e.message
            : 'Local learning is unavailable. Viewing still works.',
      );
    } finally {
      if (mounted) setState(() => _learningBusy = false);
    }
  }

  Widget _slider(
    String label,
    String text,
    double value,
    double low,
    double high,
    ValueChanged<double> change, {
    int? steps,
    bool rebuild = false,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(label)),
            Text(
              text,
              style: const TextStyle(
                color: _cyan,
                fontWeight: FontWeight.bold,
                fontFeatures: [ui.FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        Slider(
          value: value.clamp(low, high),
          min: low,
          max: high,
          divisions: steps == 0 ? null : steps,
          onChanged: (v) {
            setState(() => change(v));
            if (!rebuild) _draw(preview: true);
          },
          onChangeEnd: (_) => _draw(),
        ),
      ],
    );
  }

  List<Widget> _viewControls(StudyInfo info) {
    final count = _view == 0 ? 0 : info.dims[3 - _view];
    return [
      if (_view == 0) ...[
        _slider(
          tr('Threshold'),
          _threshold.toStringAsFixed(1),
          _threshold,
          info.min,
          info.max,
          (v) => _threshold = v,
          rebuild: true,
        ),
        _slider(
          tr('Zoom'),
          '${(_zoom * 100).round()}%',
          _zoom,
          .4,
          3.5,
          (v) => _zoom = v,
        ),
        Text(
          _builtThreshold == _threshold
              ? isMongolian
                    ? '$_triangles гурвалжин'
                    : '${_triangles.toString()} triangles'
              : tr('Release to rebuild the surface'),
          style: _caption,
        ),
      ] else ...[
        _slider(
          tr('Slice'),
          '${_slices[_view - 1] + 1} / $count',
          _slices[_view - 1].toDouble(),
          0,
          (count - 1).toDouble(),
          (v) => _slices[_view - 1] = v.round(),
          steps: count - 1,
        ),
        _slider(
          tr('Contrast'),
          '${_contrast.toStringAsFixed(1)}×',
          _contrast,
          .25,
          4,
          (v) => _contrast = v,
        ),
        Text(
          tr(
            'Slices follow acquisition axes. Check orientation against the original study.',
          ),
          style: _caption,
        ),
      ],
    ];
  }

  List<Widget> _learningControls(StudyInfo info) {
    final a = _learning.advice;
    final suggest = a.suggestion;
    final canSave =
        _learning.canSave &&
        _view == 0 &&
        _builtThreshold == _threshold &&
        _triangles > 0 &&
        _error == null;
    return [
      SwitchListTile.adaptive(
        contentPadding: EdgeInsets.zero,
        title: Text(
          tr('Local ML suggestions'),
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        value: _learning.enabled,
        onChanged: _learningBusy ? null : (v) => _learn(v ? 'on' : 'off'),
      ),
      if (!_learning.enabled)
        Text(
          tr('Off by default. The CPU viewer works independently.'),
          style: _caption,
        )
      else ...[
        Text(
          info.demo
              ? tr('Demo studies stay out of learning.')
              : '${a.count} ${isMongolian ? 'хадгалсан' : 'saved'} · ${a.checked} ${isMongolian ? 'шалгасан' : 'checked'}\n${a.held
                    ? tr('Previous settings favored defaults.')
                    : suggest == null
                    ? tr('No similar examples yet.')
                    : a.saved
                    ? tr('Saved threshold for this study')
                    : isMongolian
                    ? 'Төстэй ${a.support} зургаас тооцоолов'
                    : 'Estimate from ${a.support} similar studies'}',
          style: _caption,
        ),
        if (suggest != null && _view == 0)
          TextButton(
            onPressed: () => setState(() {
              _threshold = suggest;
              _draw();
            }),
            child: Text(
              isMongolian
                  ? '${suggest.toStringAsFixed(1)} утгыг хэрэглэх'
                  : 'Apply ${suggest.toStringAsFixed(1)}',
            ),
          ),
        if (!info.demo) ...[
          const SizedBox(height: 8),
          Text(
            tr(
              'Save only after review. This stores numeric features, a study fingerprint and thresholds locally.',
            ),
            style: _caption,
          ),
          const SizedBox(height: 10),
          FilledButton.tonal(
            onPressed: !canSave || _learningBusy ? null : () => _learn('save'),
            child: Text(tr('Learn reviewed threshold')),
          ),
        ],
        TextButton(
          onPressed: _learningBusy ? null : () => _learn('clear'),
          child: Text(tr('Clear local examples')),
        ),
      ],
    ];
  }

  Widget _controls(StudyInfo info) {
    return Material(
      color: _panel,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 6),
            child: SegmentedButton<bool>(
              expandedInsets: EdgeInsets.zero,
              showSelectedIcon: false,
              segments: [
                ButtonSegment(
                  value: false,
                  label: Text(
                    tr('CBCT viewer'),
                    overflow: TextOverflow.ellipsis,
                  ),
                  tooltip: tr('CBCT viewer'),
                ),
                ButtonSegment(
                  value: true,
                  icon: Icon(
                    Icons.memory_rounded,
                    color: _learning.enabled ? _cyan : _violet,
                  ),
                  label: const Text('ML'),
                  tooltip: tr('Local ML suggestions'),
                ),
              ],
              selected: {_learningTab},
              onSelectionChanged: (value) =>
                  setState(() => _learningTab = value.single),
            ),
          ),
          Expanded(
            child: ListView(
              key: ValueKey(_learningTab),
              padding: const EdgeInsets.all(18),
              children: [
                ...(_learningTab
                    ? _learningControls(info)
                    : _viewControls(info)),
                const Divider(height: 32),
                Text(
                  info.demo ? tr('Synthetic demo') : tr('Local DICOM study'),
                  style: const TextStyle(
                    color: _white,
                    fontWeight: FontWeight.w600,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  isMongolian
                      ? '${info.dims.join(" × ")} воксел'
                      : '${info.dims.join(" × ")} voxels',
                  style: _caption,
                ),

                const Divider(height: 24),
                Text(
                  tr(
                    'For research and demonstration. Verify the scan against the chart. No scan is attached to the patient record.',
                  ),
                  style: _caption,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _canvas(StudyInfo info) {
    final model = _view == 0;
    return LayoutBuilder(
      builder: (context, box) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    info.demo
                        ? tr('SYNTHETIC DEMO')
                        : tr('LOCAL STUDY · CHECK PATIENT'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: info.demo ? _violet : _cyan,
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      letterSpacing: .8,
                    ),
                  ),
                ),
                if (box.maxWidth >= 460)
                  const Text('Rust CPU', style: _caption),
              ],
            ),
          ),
          Expanded(
            child: Listener(
              onPointerSignal: (signal) {
                if (signal is! PointerScrollEvent) return;
                if (!model) {
                  _step(signal.scrollDelta.dy.sign.toInt());
                  return;
                }
                setState(
                  () =>
                      _zoom = (_zoom * math.exp(-signal.scrollDelta.dy * .0018))
                          .clamp(.4, 3.5),
                );
                _draw(preview: true);
              },
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onPanUpdate: (event) {
                  if (!model) return;
                  _yaw += event.delta.dx * .009;
                  _pitch = (_pitch + event.delta.dy * .009).clamp(-1.55, 1.55);
                  _draw(preview: true);
                },
                onPanEnd: (_) => _draw(),
                child: _error != null
                    ? Center(
                        child: Text(
                          tr(_error!),
                          style: const TextStyle(color: _white),
                        ),
                      )
                    : _image == null
                    ? const Center(
                        child: CircularProgressIndicator(color: _cyan),
                      )
                    : model && _triangles == 0
                    ? Center(
                        child: Text(
                          tr('No visible surface. Lower the threshold.'),
                          style: const TextStyle(color: _white),
                        ),
                      )
                    : RawImage(
                        image: _image,
                        fit: BoxFit.contain,
                        filterQuality: FilterQuality.low,
                      ),
              ),
            ),
          ),
          if (box.maxHeight > 210)
            Padding(
              padding: const EdgeInsets.all(10),
              child: Text(
                model
                    ? tr('Drag to rotate   ·   Scroll to zoom')
                    : tr('Scroll to change slice'),
                textAlign: TextAlign.center,
                style: _caption,
              ),
            ),
        ],
      ),
    );
  }

  Widget _actions() => Wrap(
    spacing: 10,
    runSpacing: 6,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      FilledButton.icon(
        onPressed: _loading || _learningBusy ? null : () => _open(false),
        icon: const Icon(Icons.folder_open_outlined),
        label: Text(tr('Open DICOM or ZIP')),
      ),
      OutlinedButton(
        onPressed: _loading || _learningBusy ? null : () => _open(true),
        child: Text(tr('Try synthetic scan')),
      ),
    ],
  );

  Widget _toolbar(StudyInfo info, bool compact) {
    String label(int i) => i == 0 ? '3D' : tr(info.planes[i - 1]);
    return Material(
      color: _panel,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        child: Row(
          children: [
            PopupMenuButton<bool>(
              tooltip: tr('Open scan'),
              enabled: !_loading && !_learningBusy,
              position: PopupMenuPosition.under,
              onSelected: (demo) => _open(demo),
              itemBuilder: (_) => [
                PopupMenuItem(
                  value: false,
                  child: Text(tr('Open DICOM or ZIP')),
                ),
                PopupMenuItem(
                  value: true,
                  child: Text(tr('Try synthetic scan')),
                ),
              ],
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Row(
                  children: [
                    const Icon(Icons.folder_open_outlined, color: _cyan),
                    if (!compact) ...[
                      const SizedBox(width: 8),
                      Text(
                        tr('Open scan'),
                        style: const TextStyle(
                          color: _cyan,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const Icon(Icons.arrow_drop_down, color: _cyan),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            if (compact)
              Expanded(
                child: PopupMenuButton<int>(
                  tooltip: tr('CBCT viewer'),
                  position: PopupMenuPosition.under,
                  initialValue: _view,
                  onSelected: _select,
                  itemBuilder: (_) => [
                    for (int i = 0; i < 4; i++)
                      CheckedPopupMenuItem(
                        value: i,
                        checked: _view == i,
                        child: Text(label(i)),
                      ),
                  ],
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Flexible(
                          child: Text(
                            label(_view),
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: _cyan),
                          ),
                        ),
                        const Icon(Icons.arrow_drop_down, color: _cyan),
                      ],
                    ),
                  ),
                ),
              )
            else
              Expanded(
                child: Row(
                  children: [
                    for (int i = 0; i < 4; i++)
                      Flexible(
                        child: Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(
                              label(i),
                              overflow: TextOverflow.ellipsis,
                            ),
                            tooltip: label(i),
                            selected: _view == i,
                            onSelected: (_) => _select(i),
                            showCheckmark: false,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            IconButton(
              onPressed: () => setState(_reset),
              tooltip: tr('Reset view'),
              icon: const Icon(Icons.restart_alt, color: _cyan),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: _viewerTheme,
    child: Material(color: _space, child: _body()),
  );

  Widget _body() {
    final info = _info;
    if (_loading) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 14),
            Text(tr('Opening local study…')),
          ],
        ),
      );
    }
    if (info == null) {
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(22),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Container(
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: _border),
                gradient: const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xff172946), _panel, Color(0xff1c1938)],
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.view_in_ar_outlined, color: _cyan, size: 38),
                  const SizedBox(height: 18),
                  Text(
                    tr('Open a CBCT study'),
                    style: const TextStyle(
                      color: _white,
                      fontSize: 25,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    tr(
                      'Choose one complete series of uncompressed DICOM files or a ZIP containing them. Verify the chart before selecting a study.',
                    ),
                  ),
                  const SizedBox(height: 20),
                  _actions(),
                  const SizedBox(height: 20),
                  Text(
                    tr('Rust CPU renderer  ·  Machine learning off'),
                    style: const TextStyle(
                      color: _cyan,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    tr(
                      'Research prototype. Files stay on this device and are not attached to a patient record.',
                    ),
                    style: _caption,
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }
    return LayoutBuilder(
      builder: (context, box) {
        final compact =
            box.maxWidth < 760 && (box.maxHeight > 400 || box.maxWidth < 620);
        final menu =
            box.maxWidth < 900 ||
            MediaQuery.textScalerOf(context).scale(14) > 17;
        final studio = Column(
          children: [
            _toolbar(info, menu),
            const Divider(height: 1, color: _border),
            Expanded(
              child: compact
                  ? Column(
                      children: [
                        Expanded(flex: 3, child: _canvas(info)),
                        Expanded(flex: 2, child: _controls(info)),
                      ],
                    )
                  : Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(child: _canvas(info)),
                        const VerticalDivider(width: 1, color: _border),
                        SizedBox(width: 306, child: _controls(info)),
                      ],
                    ),
            ),
          ],
        );
        // In unusually short windows keep a usable height for both panes.
        if (box.maxHeight >= 360) return studio;
        return SingleChildScrollView(
          child: SizedBox(height: 360, child: studio),
        );
      },
    );
  }
}
