import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../arch_model.dart';
import '../design.dart';
import '../l10n/language.dart';
import 'camera_native.dart' if (dart.library.js_interop) 'camera_web.dart';
import 'gesture.dart';

String _t(String en, String mn) => isMongolian ? mn : en;

const _aqua = Color(0xff7aedd3);
const _navy = Color(0xff132b42);

/// Deliberately has no access to patient identifiers or write operations.
class HandCuePage extends StatefulWidget {
  const HandCuePage({super.key});
  @override
  State<HandCuePage> createState() => _HandCuePageState();
}

class _HandCuePageState extends State<HandCuePage> {
  final _review = ToothReview();
  final _cameraKey = GlobalKey();
  bool _camera = false, _failed = false;
  int _session = 0;
  final _detector = HoldDetector();
  final _clock = Stopwatch()..start();
  final _status = ValueNotifier<({String label, double fraction})>((
    label: '',
    fraction: 0,
  ));
  Timer? _timeout;

  @override
  void dispose() {
    _timeout?.cancel();
    _status.dispose();
    super.dispose();
  }

  void _stop({bool failed = false}) {
    _timeout?.cancel();
    _session++;
    _detector.reset();
    setState(() {
      _camera = false;
      _failed = failed;
    });
  }

  void _start() {
    _session++;
    _timeout = Timer(const Duration(seconds: 55), () => _stop(failed: true));
    _status.value = (
      label: _t('Allow camera access…', 'Камер ашиглахыг зөвшөөрнө үү…'),
      fraction: 0,
    );
    setState(() {
      _camera = true;
      _failed = false;
    });
  }

  String _label(HandCue cue) => switch (cue) {
    HandCue.previous => _t('Previous', 'Өмнөх'),
    HandCue.flag => _t('Flag tooth', 'Тэмдэглэх'),
    HandCue.next => _t('Next', 'Дараах'),
  };

  void _receive(String raw, int generation) {
    if (!mounted || !_camera || generation != _session) return;
    if (ModalRoute.of(context)?.isCurrent != true ||
        raw == 'stop' ||
        raw == 'error') {
      _stop(failed: raw == 'error');
      return;
    }
    _timeout?.cancel();
    _timeout = Timer(const Duration(seconds: 5), () => _stop(failed: true));
    if (raw == 'wait') {
      _detector.reset();
      _status.value = (
        label: _t('Keep zones clear…', 'Гараа холдуулна уу…'),
        fraction: 0,
      );
      return;
    }
    final sample = ZoneSample.parse(raw);
    if (sample == null) return;
    final cue = _detector.receive(sample, _clock.elapsedMilliseconds);
    if (cue != null) setState(() => _review.apply(cue));
    _status.value = (
      label: !_detector.armed
          ? _t('Withdraw your hand', 'Гараа холдуулна уу')
          : _detector.candidate == null
          ? _t('Ready for a gesture', 'Дохио хүлээж байна')
          : _label(_detector.candidate!),
      fraction: _detector.progress,
    );
  }

  void _manual(VoidCallback action) {
    _detector.reset();
    setState(action);
  }

  Future<void> _confirm() async {
    _stop();
    final checked = Set<int>.of(_review.flags);
    final result = await showDialog<List<int>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text(_t('Review flagged teeth', 'Тэмдэглэсэн шүдийг шалгах')),
          content: SingleChildScrollView(
            child: SizedBox(
              width: 390,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _t(
                      'Check the tooth numbers before copying. This does not update a patient chart.',
                      'Хуулахаасаа өмнө шүдний дугааруудыг шалгана уу. Үйлчлүүлэгчийн карт өөрчлөгдөхгүй.',
                    ),
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      for (final tooth in _review.flags)
                        FilterChip(
                          label: Text('FDI $tooth'),
                          selected: checked.contains(tooth),
                          onSelected: (yes) => update(() {
                            if (yes) {
                              checked.add(tooth);
                            } else {
                              checked.remove(tooth);
                            }
                          }),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(_t('Cancel', 'Болих')),
            ),
            FilledButton.icon(
              icon: const Icon(Icons.copy_rounded),
              label: Text(_t('Copy selected', 'Сонгосныг хуулах')),
              onPressed: checked.isEmpty
                  ? null
                  : () => Navigator.pop(context, checked.toList()),
            ),
          ],
        ),
      ),
    );
    if (!mounted || result == null) return;
    String notice;
    try {
      await Clipboard.setData(
        ClipboardData(text: 'FDI · ${result.join(', ')}'),
      );
      notice = _t('Tooth numbers copied', 'Шүдний дугааруудыг хууллаа');
    } catch (_) {
      notice = _t('Clipboard unavailable', 'Хуулах боломжгүй байна');
    }
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(notice)));
    }
  }

  Widget _archCard() {
    final selected = _review.selected;
    final upper = _review.upper;
    final flagged = _review.flags.contains(selected);
    return ClipRRect(
      borderRadius: panelRadius,
      child: DecoratedBox(
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            radius: .9,
            colors: [Color(0xff30546a), _navy],
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 16, 18, 2),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    'FDI  $selected',
                    style: title(
                      29,
                    ).copyWith(color: _aqua, fontFeatures: tabular),
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final side in [true, false])
                        TextButton(
                          style: TextButton.styleFrom(
                            foregroundColor: upper == side
                                ? _navy
                                : Colors.white,
                            backgroundColor: upper == side ? _aqua : null,
                          ),
                          onPressed: () => _manual(() {
                            if (upper != side) {
                              _review.selected =
                                  (5 - selected ~/ 10) * 10 + selected % 10;
                            }
                          }),
                          child: Text(
                            side ? _t('Upper', 'Дээд') : _t('Lower', 'Доод'),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            LayoutBuilder(
              builder: (context, box) {
                final size = Size(
                  box.maxWidth,
                  (box.maxWidth * .54).clamp(195, 330),
                );
                final projection = ArchProjection(
                  size: size,
                  upper: upper,
                  yaw: 0,
                  tilt: .28,
                  zoom: .98,
                );
                return GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTapUp: (tap) {
                    final id = projection.pick(tap.localPosition);
                    if (id != null) _manual(() => _review.selected = id);
                  },
                  child: RepaintBoundary(
                    child: CustomPaint(
                      size: size,
                      painter: ArchPainter(
                        projection,
                        selected,
                        Set.of(_review.flags),
                      ),
                    ),
                  ),
                );
              },
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 2, 16, 14),
              child: Text(
                flagged
                    ? _t('Flagged for review', 'Шалгах жагсаалтад нэмсэн')
                    : _t(
                        'Tap a tooth or use the controls below',
                        'Шүд дээр дарах эсвэл доорх товчийг ашиглана уу',
                      ),
                style: caption.copyWith(
                  color: flagged ? const Color(0xffffda98) : Colors.white70,
                ),
                textAlign: TextAlign.center,
              ),
            ),
            ColoredBox(
              color: const Color(0xff0d2236),
              child: Row(
                children: [
                  for (final cue in HandCue.values)
                    Expanded(
                      child: TextButton(
                        key: ValueKey('handcue-${cue.name}'),
                        style: TextButton.styleFrom(
                          foregroundColor: cue == HandCue.flag
                              ? _aqua
                              : Colors.white,
                          padding: const EdgeInsets.symmetric(
                            vertical: 14,
                            horizontal: 4,
                          ),
                        ),
                        onPressed: () => _manual(() => _review.apply(cue)),
                        child: Column(
                          children: [
                            Icon(switch (cue) {
                              HandCue.previous => Icons.arrow_back_rounded,
                              HandCue.flag =>
                                flagged
                                    ? Icons.flag_rounded
                                    : Icons.outlined_flag_rounded,
                              HandCue.next => Icons.arrow_forward_rounded,
                            }),
                            const SizedBox(height: 5),
                            Text(_label(cue), textAlign: TextAlign.center),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _cameraCard() {
    final generation = _session;
    return panel(
      Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.pan_tool_alt_outlined, color: actionColor),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _t('Touch-free controls', 'Гарын дохиогоор удирдах'),
                    style: title(17),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              _t(
                'Aim at a still, plain background. Hold your hand in one zone for 0.75 s, then withdraw it before the next gesture.',
                'Камерыг хөдөлгөөнгүй, нэг өнгийн дэвсгэр рүү чиглүүлнэ үү. Нэг хэсэгт гараа 0.75 секунд бариад дараагийн дохионы өмнө холдуулна уу.',
              ),
            ),
            const SizedBox(height: 14),
            if (_camera) ...[
              ClipRRect(
                borderRadius: corner,
                child: ColoredBox(
                  color: _navy,
                  child: LayoutBuilder(
                    builder: (context, box) => SizedBox(
                      height: embeddedCamera
                          ? box.maxWidth * 9 / 16 + 107
                          : 115,
                      child: CueCamera(
                        key: _cameraKey,
                        mn: isMongolian,
                        onSample: (raw) => _receive(raw, generation),
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              ValueListenableBuilder(
                valueListenable: _status,
                builder: (context, value, _) => Column(
                  children: [
                    Text(value.label, style: title(15)),
                    const SizedBox(height: 8),
                    LinearProgressIndicator(
                      value: value.fraction,
                      borderRadius: corner,
                      minHeight: 6,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: _stop,
                icon: const Icon(Icons.videocam_off_outlined),
                label: Text(_t('Stop camera', 'Камерыг зогсоох')),
              ),
            ] else ...[
              Row(
                children: [
                  for (final cue in HandCue.values)
                    Expanded(
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 2),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 3,
                          vertical: 12,
                        ),
                        decoration: const BoxDecoration(
                          borderRadius: corner,
                          color: actionTint,
                        ),
                        child: Column(
                          children: [
                            Icon(
                              [
                                Icons.west,
                                Icons.flag_outlined,
                                Icons.east,
                              ][cue.index],
                              color: actionColor,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _label(cue),
                              style: smallLabel.copyWith(color: actionColor),
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              if (_failed || !cameraSupported)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Text(
                    _t(
                      'Camera unavailable. Use the manual controls or check browser permissions.',
                      'Камер ашиглах боломжгүй. Товчийг ашиглах эсвэл камерын зөвшөөрлийг шалгана уу.',
                    ),
                    style: caption.copyWith(color: const Color(0xffa34815)),
                  ),
                ),
              Text(
                _t(
                  'Frame only your hand. The camera measures changes in each zone. No video or audio is saved.',
                  'Камерт зөвхөн гараа харуулна уу. Хэсэг тус бүрийн өөрчлөлтийг хэмжинэ. Дүрс, дуу хадгалахгүй.',
                ),
                style: caption,
              ),
              const SizedBox(height: 12),
              if (cameraSupported)
                FilledButton.icon(
                  onPressed: _start,
                  icon: const Icon(Icons.videocam_outlined),
                  label: Text(
                    embeddedCamera
                        ? _t('Start camera', 'Камер асаах')
                        : _t('Open camera in browser', 'Хөтөч дээр камер нээх'),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _reviewCard() => panel(
    Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            '${_t('Review list', 'Шалгах жагсаалт')}  ·  ${_review.flags.length}',
            style: title(17),
          ),
          const SizedBox(height: 8),
          Text(
            _t(
              'Temporary list only. Leaving this screen clears it. No patient chart is changed.',
              'Түр жагсаалт. Энэ дэлгэцээс гарахад арилна. Үйлчлүүлэгчийн карт өөрчлөгдөхгүй.',
            ),
            style: caption,
          ),
          if (_review.flags.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 7,
              runSpacing: 6,
              children: [
                for (final id in _review.flags)
                  InputChip(
                    label: Text('FDI $id'),
                    onPressed: () => _manual(() => _review.selected = id),
                    deleteButtonTooltipMessage: _t('Remove', 'Хасах'),
                    onDeleted: () => _manual(() => _review.flags.remove(id)),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _confirm,
              icon: const Icon(Icons.checklist),
              label: Text(_t('Review & copy', 'Шалгах, хуулах')),
            ),
          ],
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('HandCue')),
    body: SingleChildScrollView(
      padding: EdgeInsets.all(MediaQuery.sizeOf(context).width < 600 ? 12 : 24),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1190),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(_t('Tooth review', 'Шүдний тойм'), style: title(25)),
              const SizedBox(height: 5),
              Text(
                _t(
                  'Adult teeth · FDI numbering · Reference model',
                  'Байнгын шүд · FDI дугаарлалт · Жишиг загвар',
                ),
                style: caption,
              ),
              const SizedBox(height: 18),
              LayoutBuilder(
                builder: (context, box) {
                  if (box.maxWidth < 810) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _archCard(),
                        const SizedBox(height: 14),
                        _cameraCard(),
                        const SizedBox(height: 14),
                        _reviewCard(),
                      ],
                    );
                  }
                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 7,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _archCard(),
                            const SizedBox(height: 16),
                            _reviewCard(),
                          ],
                        ),
                      ),
                      const SizedBox(width: 18),
                      Expanded(flex: 4, child: _cameraCard()),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
