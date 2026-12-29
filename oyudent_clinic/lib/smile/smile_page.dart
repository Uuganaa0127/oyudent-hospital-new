import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../hospital/session.dart' show HospitalSession;
import '../hospital/twin.dart' show AttachmentKind, savePatientFiles;
import '../l10n/language.dart';
import 'capture_io.dart' if (dart.library.js_interop) 'capture_web.dart';
import 'smile_model.dart';
import 'smile_preview.dart';

part 'smile_chart.dart';
part 'smile_phone.dart';

String _s(String en, String mn) => isMongolian ? mn : en;

class SmilePage extends StatefulWidget {
  const SmilePage({super.key, required this.store});
  final ClinicStore store;

  @override
  State<SmilePage> createState() => _SmilePageState();
}

enum _Mode { position, compare, result }

enum _Source { face, pixels, manual, example }

class _SmilePageState extends State<SmilePage> {
  late final _store = widget.store;
  late final _branch = _store.clinic.branchId;
  late final _user = _store.session?.user;
  late final _actor = _store.clinic.actor;
  bool _consent = false, _busy = false, _camera = false, _revoked = false;
  bool _phone = false;
  ui.Image? _photo;
  String? _chart;
  Map<String, dynamic>? _sourceFile;
  int? _patientId;
  String? _caseName;
  SmileDesign? _saved;
  SmileDesign? _design, _initial;
  _Source _source = _Source.manual;
  _Mode _mode = _Mode.position;
  double _split = .5;

  bool get _valid =>
      !_revoked &&
      identical(_store, widget.store) &&
      _store.can('records') &&
      _store.portalPatient == null &&
      _branch == _store.clinic.branchId &&
      _user == _store.session?.user &&
      _actor == _store.clinic.actor &&
      (_sourceFile == null ||
          _store.clinic.rows('files').any((r) => mapEquals(r, _sourceFile))) &&
      (_patientId == null ||
          _store.clinic.patients.any(
            (p) => p.id == _patientId && p.chart == _chart,
          )) &&
      (_store.session == null || _store.session!.branch == _branch);

  @override
  void initState() {
    super.initState();
    _store.addListener(_checkAccess);
    _revoked = !_valid;
  }

  void _checkAccess() {
    if (!mounted || _valid || _revoked) return;
    setState(() {
      _revoked = true;
      _clear();
    });
  }

  void _clear() {
    _photo?.dispose();
    _photo = null;
    _design = null;
    _initial = null;
    _chart = null;
    _patientId = null;
    _sourceFile = null;
    _caseName = null;
    _saved = null;
    _consent = false;
    _camera = false;
    _phone = false;
    _mode = _Mode.position;
    _split = .5;
  }

  @override
  void dispose() {
    _store.removeListener(_checkAccess);
    _clear();
    super.dispose();
  }

  Future<void> _work(Future<void> Function() job, String error) async {
    if (_busy || !_valid) return;
    setState(() => _busy = true);
    try {
      await job();
    } catch (_) {
      if (mounted && _valid) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(error)));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<SmileInput?> _openFile() async {
    const type = XTypeGroup(
      label: 'Photo',
      extensions: ['jpg', 'jpeg', 'png', 'webp'],
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      uniformTypeIdentifiers: [
        'public.jpeg',
        'public.png',
        'org.webmproject.webp',
      ],
    );
    final file = await openFile(acceptedTypeGroups: [type]);
    if (file == null || !mounted || !_valid) return null;
    if (await file.length() > smilePhotoLimit) throw const FormatException();
    return SmileInput(await file.readAsBytes());
  }

  bool _hasChartPhoto(Map<String, dynamic> row) =>
      row['kind'] == 'photo' &&
      row['patient'] is int &&
      _store.clinic.patients.any((p) => p.id == row['patient']) &&
      row['name'] is String &&
      row['blob'] is String &&
      (row['blob'] as String).isNotEmpty &&
      row['size'] is int &&
      row['size'] > 0 &&
      row['size'] <= smilePhotoLimit;

  Future<SmileInput?> _fromChart() async {
    final snapshot = _store.clinic;
    final options = snapshot
        .rows('files')
        .where(_hasChartPhoto)
        .map((r) => Map<String, dynamic>.unmodifiable(r))
        .toList();
    final selected = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) => ListenableBuilder(
        listenable: _store,
        builder: (context, _) => AlertDialog(
          title: Text(_s('Choose a chart photo', 'Картын зураг сонгох')),
          content: SizedBox(
            width: 460,
            height: 320,
            child: !_valid || !identical(snapshot, _store.clinic)
                ? Text(
                    tr(
                      'The record or access changed. Close and reopen this form.',
                    ),
                  )
                : ListView.builder(
                    itemCount: options.length,
                    itemBuilder: (context, i) {
                      final row = options[i],
                          p = snapshot.person(row['patient']);
                      return ListTile(
                        leading: const Icon(Icons.photo_outlined),
                        title: Text('${p.chart}  ·  ${p.name}'),
                        subtitle: Text(
                          '${row["case"] ?? tr("Baseline")}  /  ${row["name"]}',
                        ),
                        onTap: () => Navigator.pop(context, row),
                      );
                    },
                  ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(tr('Cancel')),
            ),
          ],
        ),
      ),
    );
    if (selected == null || !mounted) return null;
    bool current() =>
        mounted &&
        _valid &&
        identical(snapshot, _store.clinic) &&
        snapshot.rows('files').any((r) => mapEquals(r, selected));
    if (!current()) throw const FormatException();
    final data = await _store.readBlob(selected['blob']);
    if (!current() || data.length != selected['size']) {
      throw const FormatException();
    }
    return SmileInput(
      data,
      chart: snapshot.person(selected['patient']).chart,
      chartFile: selected,
    );
  }

  void _load(Future<SmileInput?> Function() read) {
    if (!_consent) return;
    _work(
      () async {
        final input = await read();
        if (input == null || !mounted || !_valid) return;
        if (input.bytes.isEmpty || input.bytes.length > smilePhotoLimit) {
          throw const FormatException();
        }
        final buffer = await ui.ImmutableBuffer.fromUint8List(input.bytes);
        final codec = await ui.instantiateImageCodecWithSize(
          buffer,
          getTargetSize: (w, h) {
            if (w <= 1800 && h <= 1800) return const ui.TargetImageSize();
            return w >= h
                ? const ui.TargetImageSize(width: 1800)
                : const ui.TargetImageSize(height: 1800);
          },
        );
        try {
          final image = (await codec.getNextFrame()).image;
          try {
            if (!mounted || !_valid) return;
            SmileFit? fit = input.landmarks;
            if (fit == null) {
              final raw = await image.toByteData(
                format: ui.ImageByteFormat.rawRgba,
              );
              if (raw != null) {
                fit = proposeSmile(
                  Uint8List.sublistView(raw),
                  image.width,
                  image.height,
                );
              }
            }
            if (!mounted || !_valid) return;
            if (input.chartFile != null &&
                !_store.clinic
                    .rows('files')
                    .any((r) => mapEquals(r, input.chartFile))) {
              throw const FormatException();
            }
            setState(() {
              _photo = image;
              _chart = input.chart;
              _sourceFile = input.chartFile;
              _patientId = input.chartFile?['patient'] as int?;
              _caseName = input.chartFile == null
                  ? null
                  : input.chartFile!['case'] as String? ?? 'Baseline';
              _source = input.landmarks != null
                  ? _Source.face
                  : fit != null
                  ? _Source.pixels
                  : _Source.manual;
              _initial = _design = SmileDesign(
                fit ?? SmileFit.startingPoint(image.width, image.height),
              );
            });
          } finally {
            if (!identical(image, _photo)) image.dispose();
          }
        } finally {
          codec.dispose();
        }
      },
      _s(
        'Choose a readable JPEG, PNG or WebP up to 24 MB.',
        '24 МБ хүртэл хэмжээтэй JPEG, PNG эсвэл WebP зураг сонгоно уу.',
      ),
    );
  }

  void _example() => _work(() async {
    final recorder = ui.PictureRecorder();
    _SmileSketch().paint(Canvas(recorder), const Size(1080, 640));
    final picture = recorder.endRecording();
    try {
      final example = await picture.toImage(1080, 640);
      if (!mounted || !_valid) {
        example.dispose();
        return;
      }
      setState(() {
        _photo = example;
        _source = _Source.example;
        _mode = _Mode.compare;
        _initial = _design = const SmileDesign(
          SmileFit(Offset(.5, .495), .676, .227),
        );
      });
    } finally {
      picture.dispose();
    }
  }, _s('Could not load the illustration.', 'Жишээг нээж чадсангүй.'));

  void _saveToChart() => _work(
    () async {
      if (!_consent ||
          _source == _Source.example ||
          _photo == null ||
          _design == null ||
          identical(_saved, _design)) {
        return;
      }
      final snapshot = _store.clinic;
      final design = _design!;
      bool current() =>
          mounted &&
          _valid &&
          _consent &&
          identical(snapshot, _store.clinic) &&
          identical(design, _design);
      final bytes = await smileComparison(
        _photo!,
        design,
        mongolian: isMongolian,
      );
      if (!current()) throw const FormatException();
      final codec = await ui.instantiateImageCodec(bytes, targetWidth: 1054);
      try {
        final proof = (await codec.getNextFrame()).image;
        try {
          if (!mounted || !current()) throw const FormatException();
          final decision = await showDialog<_ChartDestination>(
            context: context,
            builder: (context) => _ChartReview(
              store: _store,
              snapshot: snapshot,
              photo: proof,
              patientId: _patientId,
              initialCase: _caseName,
              current: current,
            ),
          );
          if (decision == null) return;
          if (!current() ||
              (_patientId != null && decision.patient.id != _patientId) ||
              !snapshot.patients.contains(decision.patient)) {
            throw const FormatException();
          }
          final name =
              'Smile-AI-simulation-${DateTime.now().millisecondsSinceEpoch}.png';
          await savePatientFiles(
            _store,
            decision.patient.id,
            decision.caseName,
            AttachmentKind.photo,
            [
              XFile.fromData(
                bytes,
                name: name,
                path: kIsWeb ? null : name,
                mimeType: 'image/png',
                length: bytes.length,
              ),
            ],
          );
          if (!mounted || !_valid) return;
          setState(() {
            _patientId = decision.patient.id;
            _caseName = decision.caseName;
            _chart = decision.patient.chart;
            _saved = design;
          });
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                '${_s("Saved to chart", "Картад хадгалсан")} · $_chart / $_caseName',
              ),
            ),
          );
        } finally {
          proof.dispose();
        }
      } finally {
        codec.dispose();
      }
    },
    _s(
      'Could not save. Refresh the chart and review access before retrying.',
      'Хадгалагдсангүй. Картаа шинэчилж эрхээ шалгана уу.',
    ),
  );

  void _export() => _work(
    () async {
      final approved = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(
            _s('Save comparison?', 'Харьцуулсан зургийг хадгалах уу?'),
          ),
          content: Text(
            _s(
              'The PNG includes both images. Confirm permission and choose a private location.',
              'PNG файлд хоёр зураг багтана. Зөвшөөрлийг шалгаад хамгаалалттай хавтсанд хадгална уу.',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(tr('Cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(_s('Export PNG', 'PNG хадгалах')),
            ),
          ],
        ),
      );
      if (!mounted || !_valid || approved != true) return;
      final bytes = await smileComparison(
        _photo!,
        _design!,
        mongolian: isMongolian,
      );
      if (!mounted || !_valid) return;
      final name =
          'smile-comparison-${DateTime.now().millisecondsSinceEpoch}.png';
      final path = kIsWeb
          ? name
          : (await getSaveLocation(suggestedName: name))?.path;
      if (path == null || !mounted || !_valid) return;
      await XFile.fromData(
        bytes,
        name: name,
        mimeType: 'image/png',
      ).saveTo(path);
      if (mounted && _valid) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _s('Comparison exported.', 'Харьцуулсан зургийг хадгаллаа.'),
            ),
          ),
        );
      }
    },
    _s(
      'Could not export the comparison on this device.',
      'Энэ төхөөрөмж дээр хадгалж чадсангүй.',
    ),
  );

  @override
  Widget build(BuildContext context) {
    final active = _photo != null && _valid;
    return Scaffold(
      appBar: AppBar(
        title: Text('Smile AI', style: title(19)),
        titleSpacing: 6,
        actions: [
          if (active && _source != _Source.example && _consent)
            if (MediaQuery.sizeOf(context).width >= 630)
              OutlinedButton.icon(
                onPressed: _busy || identical(_saved, _design)
                    ? null
                    : _saveToChart,
                icon: const Icon(Icons.folder_shared_outlined, size: 18),
                label: Text(
                  identical(_saved, _design)
                      ? _s('Saved to chart', 'Картад хадгалсан')
                      : _s('Save to chart', 'Картад хадгалах'),
                ),
              )
            else
              IconButton(
                tooltip: _s('Save to chart', 'Картад хадгалах'),
                onPressed: _busy || identical(_saved, _design)
                    ? null
                    : _saveToChart,
                icon: const Icon(Icons.folder_shared_outlined),
              ),
          if (active)
            IconButton(
              tooltip: _s('Clear photo', 'Зураг арилгах'),
              onPressed: _busy ? null : () => setState(_clear),
              icon: const Icon(Icons.delete_outline_rounded),
            ),
          if (active && MediaQuery.sizeOf(context).width < 480)
            IconButton(
              tooltip: _s('Export PNG', 'PNG хадгалах'),
              onPressed: _busy ? null : _export,
              icon: const Icon(Icons.file_download_outlined),
            )
          else if (active)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: FilledButton.icon(
                onPressed: _busy ? null : _export,
                icon: const Icon(Icons.file_download_outlined, size: 18),
                label: Text(_s('Export PNG', 'PNG хадгалах')),
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: !_valid
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    _s(
                      'Patient records access required. Close and reopen this tool.',
                      'Өвчтөний бүртгэлд хандах эрх шаардлагатай. Хааж дахин нээнэ үү.',
                    ),
                  ),
                ),
              )
            : _phone
            ? _PhoneCapture(
                session: _store.session!,
                allowed: () => mounted && _valid && _consent && _phone,
                onResult: (input) {
                  if (!mounted || !_valid || !_phone) return;
                  setState(() => _phone = false);
                  if (input != null) _load(() async => input);
                },
              )
            : _camera
            ? Column(
                children: [
                  Expanded(
                    child: SmileCapture(
                      onResult: (input) {
                        if (!mounted || !_valid || !_camera) return;
                        setState(() => _camera = false);
                        if (input != null) _load(() async => input);
                      },
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(10),
                    child: OutlinedButton(
                      onPressed: () => setState(() => _camera = false),
                      child: Text(_s('Close camera', 'Камер хаах')),
                    ),
                  ),
                ],
              )
            : Stack(
                children: [
                  Positioned.fill(
                    child: IgnorePointer(
                      ignoring: _busy,
                      child: active ? _studio() : _welcome(),
                    ),
                  ),
                  if (_busy) const LinearProgressIndicator(),
                ],
              ),
      ),
    );
  }

  Widget _welcome() => LayoutBuilder(
    builder: (context, box) {
      final wide = box.maxWidth >= 860;
      final example = ClipRRect(
        borderRadius: BorderRadius.circular(19),
        child: AspectRatio(
          aspectRatio: wide ? 1.05 : 2.1,
          child: ColoredBox(
            color: const Color(0xff152b43),
            child: Stack(
              alignment: Alignment.center,
              children: [
                FractionallySizedBox(
                  widthFactor: 1,
                  child: AspectRatio(
                    aspectRatio: 1.6875,
                    child: CustomPaint(painter: _SmileSketch()),
                  ),
                ),
                Positioned(
                  left: 22,
                  top: 18,
                  child: Text(
                    _s('Illustration', 'Жишээ зураг'),
                    style: caption.copyWith(
                      color: Colors.white70,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Positioned(
                  bottom: 16,
                  child: FilledButton.tonalIcon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: ink,
                    ),
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: Text(_s('Try the example', 'Жишээг турших')),
                    onPressed: _example,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      final form = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            _s('Smile consultation', 'Инээмсэглэлийн загвар'),
            style: title(wide ? 29 : 24),
          ),
          const SizedBox(height: 12),
          Text(
            _s(
              'Compare tooth shapes and shades on a front-facing smile. Save a copy to the chart or export it after review.',
              'Эгц урдаас авсан зураг дээр шүдний хэлбэр, өнгийг харьцуулна. Шалгасны дараа картанд хадгалах эсвэл экспортлох боломжтой.',
            ),
            style: const TextStyle(color: muted, height: 1.5),
          ),
          const SizedBox(height: 20),
          CheckboxListTile(
            shape: RoundedRectangleBorder(
              borderRadius: corner,
              side: const BorderSide(color: line),
            ),
            tileColor: subtle,
            value: _consent,
            controlAffinity: ListTileControlAffinity.leading,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 4,
              vertical: 5,
            ),
            onChanged: (v) => setState(() => _consent = v ?? false),
            title: Text(
              _s(
                'The client agreed to photo capture and local smile simulation.',
                'Үйлчлүүлэгч зураг авах, загвар гаргахыг зөвшөөрсөн.',
              ),
              style: const TextStyle(fontSize: 14, height: 1.4),
            ),
          ),
          const SizedBox(height: 17),
          if (canCapture) ...[
            FilledButton.icon(
              onPressed: _consent ? () => setState(() => _camera = true) : null,
              icon: const Icon(Icons.photo_camera_outlined, size: 19),
              label: Text(_s('AI camera & photos', 'AI камер ба зураг')),
            ),
            const SizedBox(height: 10),
          ],
          if (_store.session != null) ...[
            OutlinedButton.icon(
              onPressed: _consent ? () => setState(() => _phone = true) : null,
              icon: const Icon(Icons.phonelink_ring_outlined, size: 19),
              label: Text(_s('Receive from phone', 'Утаснаас зураг авах')),
            ),
            const SizedBox(height: 10),
          ],
          OutlinedButton.icon(
            onPressed: _consent ? () => _load(_openFile) : null,
            icon: const Icon(Icons.image_outlined, size: 19),
            label: Text(_s('Open local photo', 'Зураг нээх')),
          ),
          if (_store.clinic.rows('files').any(_hasChartPhoto)) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _consent ? () => _load(_fromChart) : null,
              icon: const Icon(Icons.folder_shared_outlined, size: 19),
              label: Text(_s('Use chart photo', 'Картаас зураг сонгох')),
            ),
          ],
          const SizedBox(height: 13),
          Text(
            _s(
              'JPEG, PNG or WebP up to 24 MB. Cosmetic preview only. Treatment results may differ.',
              'JPEG, PNG, WebP · 24 МБ хүртэл. Зөвхөн танилцуулга. Эмчилгээний үр дүн өөр байж болно.',
            ),
            style: caption,
          ),
        ],
      );
      return Center(
        child: SingleChildScrollView(
          padding: EdgeInsets.all(wide ? 40 : 18),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: wide ? 1010 : 480),
            child: wide
                ? Row(
                    children: [
                      Expanded(child: example),
                      const SizedBox(width: 48),
                      Expanded(child: form),
                    ],
                  )
                : Column(children: [example, const SizedBox(height: 22), form]),
          ),
        ),
      );
    },
  );

  Widget _studio() => LayoutBuilder(
    builder: (context, box) {
      final wide = box.maxWidth >= 860;
      final stage = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: ColoredBox(
                color: const Color(0xff101c30),
                child: LayoutBuilder(
                  builder: (context, c) {
                    final area = fittedPhoto(_photo!, c.biggest);
                    void adjust(Offset local) {
                      final x = ((local.dx - area.left) / area.width).clamp(
                        0.0,
                        1.0,
                      );
                      final y = ((local.dy - area.top) / area.height).clamp(
                        0.0,
                        1.0,
                      );
                      if (_mode == _Mode.compare) {
                        setState(() => _split = x);
                      }
                      if (_mode == _Mode.position) {
                        _fit(_design!.fit.bounded(center: Offset(x, y)));
                      }
                    }

                    return MouseRegion(
                      cursor: _mode == _Mode.compare
                          ? SystemMouseCursors.resizeColumn
                          : _mode == _Mode.position
                          ? SystemMouseCursors.precise
                          : SystemMouseCursors.basic,
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onPanUpdate: (d) => adjust(d.localPosition),
                        onTapUp: (d) => adjust(d.localPosition),
                        child: Stack(
                          children: [
                            Positioned.fill(
                              child: CustomPaint(
                                painter: SmilePreview(
                                  _photo!,
                                  _design!,
                                  _mode == _Mode.compare ? _split : 0,
                                  _mode == _Mode.position,
                                ),
                              ),
                            ),
                            if (_mode == _Mode.compare) ...[
                              Positioned(
                                top: 12,
                                left: 12,
                                child: _label(_s('Before', 'Өмнө')),
                              ),
                              Positioned(
                                top: 12,
                                right: 12,
                                child: _label(_s('Simulation', 'Загвар')),
                              ),
                            ],
                            Positioned(
                              left: 12,
                              bottom: 12,
                              child: _label(
                                _source == _Source.example
                                    ? _s('Illustration', 'Жишээ зураг')
                                    : _chart ?? _s('Local photo', 'Зураг'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 5,
            alignment: WrapAlignment.center,
            children: [
              for (final item in _Mode.values)
                ChoiceChip(
                  showCheckmark: false,
                  label: Text(switch (item) {
                    _Mode.position => _s('Align', 'Тааруулах'),
                    _Mode.compare => _s('Compare', 'Харьцуулах'),
                    _Mode.result => _s('Preview', 'Загвар'),
                  }),
                  selected: _mode == item,
                  onSelected: (_) => setState(() {
                    if (item == _Mode.compare && (_split == 0 || _split == 1)) {
                      _split = .5;
                    }
                    _mode = item;
                  }),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            switch (_mode) {
              _Mode.position => _s(
                'Tap or drag to position the center over the upper teeth.',
                'Дээд шүдний голд дарж эсвэл чирж байрлуулна.',
              ),
              _Mode.compare => _s(
                'Drag across the photo to compare.',
                'Зураг дээгүүр чирж харьцуулна.',
              ),
              _Mode.result => _s(
                'Cosmetic illustration only.',
                'Зөвхөн танилцуулга.',
              ),
            },
            style: caption,
            textAlign: TextAlign.center,
          ),
        ],
      );
      final controls = DecoratedBox(
        decoration: BoxDecoration(
          color: Colors.white,
          border: Border.all(color: line),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Padding(padding: const EdgeInsets.all(18), child: _controls()),
      );
      if (wide) {
        return Padding(
          padding: const EdgeInsets.all(20),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: stage),
              const SizedBox(width: 18),
              SizedBox(
                width: 342,
                child: SingleChildScrollView(child: controls),
              ),
            ],
          ),
        );
      }
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          SizedBox(height: math.max(360, box.maxHeight * .58), child: stage),
          const SizedBox(height: 14),
          controls,
        ],
      );
    },
  );

  Widget _label(String text) => IgnorePointer(
    child: DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: corner,
        color: const Color(0xaa0b182a),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        child: Text(text, style: caption.copyWith(color: Colors.white)),
      ),
    ),
  );

  void _fit(SmileFit value) =>
      setState(() => _design = _design!.edit(fit: value));

  Widget _controls() {
    final design = _design!, fit = design.fit;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(_s('Tooth shape', 'Шүдний хэлбэр'), style: title(17)),
            ),
            TextButton(
              onPressed: () => setState(() {
                _design = _initial;
                _split = .5;
              }),
              child: Text(_s('Reset', 'Сэргээх')),
            ),
          ],
        ),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final shape in SmileShape.values)
              ChoiceChip(
                label: Text(switch (shape) {
                  SmileShape.natural => _s('Natural', 'Энгийн'),
                  SmileShape.square => _s('Square', 'Дөрвөлжин'),
                  SmileShape.oval => _s('Oval', 'Зууван'),
                }),
                showCheckmark: false,
                selected: shape == design.shape,
                onSelected: (_) =>
                    setState(() => _design = design.edit(shape: shape)),
              ),
          ],
        ),
        const SizedBox(height: 10),
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            Text(_s('Teeth', 'Шүдний тоо'), style: caption),
            for (final count in const [6, 8, 10])
              ChoiceChip(
                label: Text('$count'),
                showCheckmark: false,
                selected: count == design.teeth,
                onSelected: (_) =>
                    setState(() => _design = design.edit(teeth: count)),
              ),
          ],
        ),
        const SizedBox(height: 12),
        _slider(
          _s('Brightness', 'Цайралт'),
          design.shade,
          0,
          1,
          (v) => setState(() => _design = design.edit(shade: v)),
        ),
        const Divider(height: 24),
        Text(_s('Placement', 'Байрлал'), style: title(16)),
        const SizedBox(height: 8),
        Text(switch (_source) {
          _Source.face => _s(
            'AI found the inner lips. Check the fit.',
            'AI уруулын дотор хүрээг оллоо. Байрлалыг шалгана уу.',
          ),
          _Source.pixels => _s(
            'Light areas suggest this position. Check the fit.',
            'Цайвар хэсгээр баримжаалав. Байрлалыг шалгана уу.',
          ),
          _Source.manual => _s(
            'No reliable match. Align the guide manually.',
            'Тодорхойлж чадсангүй. Гараар тааруулна уу.',
          ),
          _Source.example => _s(
            'Adjust this illustration to try the controls.',
            'Энэ жишээ зургийг өөрчилж туршаарай.',
          ),
        }, style: caption),
        const SizedBox(height: 14),
        _slider(
          _s('Width', 'Өргөн'),
          fit.width,
          .04,
          .98,
          (v) => _fit(fit.bounded(width: v)),
        ),
        _slider(
          _s('Height', 'Өндөр'),
          fit.height,
          .01,
          .66,
          (v) => _fit(fit.bounded(height: v)),
        ),
        _slider(
          _s('Tilt', 'Налуу'),
          fit.angle,
          -.55,
          .55,
          (v) => _fit(fit.bounded(angle: v)),
          angle: true,
        ),
        Text(
          _s(
            'For discussion only. Treatment results may differ.',
            'Зөвхөн танилцуулга. Эмчилгээний үр дүн өөр байж болно.',
          ),
          style: caption,
        ),
      ],
    );
  }

  Widget _slider(
    String name,
    double value,
    double min,
    double max,
    ValueChanged<double> update, {
    bool angle = false,
  }) => Column(
    children: [
      Row(
        children: [
          Expanded(child: Text(name)),
          Text(
            angle
                ? '${(value * 180 / math.pi).round()}°'
                : '${(value * 100).toStringAsFixed(1)}%',
            style: caption,
          ),
        ],
      ),
      Slider(value: value, min: min, max: max, onChanged: update),
    ],
  );
}

/// A vector illustration for learning the controls without patient data.
class _SmileSketch extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 1080, size.height / 640);
    canvas.drawRect(
      const Rect.fromLTWH(0, 0, 1080, 640),
      Paint()
        ..shader = const RadialGradient(
          radius: .7,
          colors: [Color(0xff254d65), Color(0xff152b43)],
        ).createShader(const Rect.fromLTWH(0, 0, 1080, 640)),
    );
    final guide = Paint()
      ..color = const Color(0x4199efe3)
      ..strokeWidth = 1.6
      ..style = PaintingStyle.stroke;
    for (int i = 0; i < 4; i++) {
      canvas.drawOval(
        Rect.fromCenter(
          center: const Offset(540, 320),
          width: 916 + i * 72,
          height: 408 + i * 52,
        ),
        guide,
      );
    }
    final lips = Path()
      ..moveTo(112, 290)
      ..cubicTo(315, 254, 379, 147, 540, 206)
      ..cubicTo(697, 147, 765, 254, 968, 290)
      ..cubicTo(775, 563, 305, 563, 112, 290)
      ..close();
    canvas.drawPath(
      lips,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xffbc6168), Color(0xffa14456), Color(0xffff9c8f)],
        ).createShader(lips.getBounds()),
    );
    canvas.drawPath(
      Path()
        ..moveTo(127, 291)
        ..cubicTo(330, 290, 428, 219, 540, 253)
        ..cubicTo(652, 219, 750, 290, 953, 291)
        ..cubicTo(755, 473, 325, 473, 127, 291)
        ..close(),
      Paint()..color = const Color(0xff4a2438),
    );
    const SmileDesign(
      SmileFit(Offset(.5, .483), .68, .202),
      shape: SmileShape.oval,
      teeth: 8,
      shade: .14,
    ).draw(canvas, const Size(1080, 640));
    canvas.drawLine(const Offset(540, 106), const Offset(540, 535), guide);
    canvas.drawLine(const Offset(68, 294), const Offset(1012, 294), guide);
    for (final point in [
      const Offset(127, 291),
      const Offset(953, 291),
      const Offset(540, 253),
      const Offset(540, 396),
    ]) {
      canvas.drawCircle(point, 6, Paint()..color = const Color(0xff95fff1));
      canvas.drawCircle(point, 15, guide);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_SmileSketch oldDelegate) => false;
}
