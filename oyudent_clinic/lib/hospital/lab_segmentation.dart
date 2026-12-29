import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../design.dart';
import '../l10n/language.dart';
import 'lab_brush.dart';
import 'lab_mesh.dart';
import 'lab_projection.dart';
import 'supplies_model.dart';
import 'supplies_transfer.dart';

part 'lab_surface.dart';

const _accent = Color(0xff08725c);
const _stage = Color(0xff142725);

LabMesh _readScan(({Uint8List bytes, String digest}) scan) {
  if (stlDigest(scan.bytes) != scan.digest) {
    throw const FormatException(
      'The attached scan is missing or has changed. Check the order.',
    );
  }
  return parseLabMesh(scan.bytes);
}

enum _Tool {
  paint('Mark', Icons.brush_outlined),
  erase('Erase', Icons.auto_fix_normal_outlined),
  rotate('Rotate', Icons.threesixty),
  pan('Pan', Icons.pan_tool_outlined);

  const _Tool(this.label, this.icon);
  final String label;
  final IconData icon;
}

class LabSegmentationPage extends StatefulWidget {
  const LabSegmentationPage({
    super.key,
    required this.input,
    required this.onExport,
  });
  final LabExport input;
  final Future<void> Function(Uint8List bytes) onExport;

  @override
  State<LabSegmentationPage> createState() => _LabSegmentationPageState();
}

class _LabSegmentationPageState extends State<LabSegmentationPage> {
  late final teeth = labTeeth(widget.input.order);
  late int tooth = teeth.first;
  late final colors = <int, Color>{
    for (final (i, id) in teeth.indexed)
      id: HSVColor.fromAHSV(1, (162 + i * 137.508) % 360, .68, .97).toColor(),
  };
  LabMesh? mesh;
  late final LabBrush brush;
  _Tool tool = _Tool.paint;
  double radius = 14;
  String? error;
  bool exporting = false;
  int revision = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final model = await compute(_readScan, (
        bytes: widget.input.mesh!,
        digest: widget.input.order['sha256'] as String,
      ));
      if (!mounted) return;
      setState(() {
        mesh = model;
        brush = LabBrush(model.count);
      });
    } catch (e) {
      if (mounted) {
        setState(
          () => error = tr(
            e is FormatException ? e.message : 'Cannot display this scan.',
          ),
        );
      }
    }
  }

  void _changed() => setState(() {
    revision++;
    error = null;
  });

  Future<void> _export() async {
    if (exporting || !brush.hasMarks) return;
    setState(() {
      exporting = true;
      error = null;
    });
    try {
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
      final package = await compute(makeSegmentedLabPackage, (
        input: widget.input,
        labels: Uint8List.fromList(brush.labels),
      ));
      if (mounted) await widget.onExport(package);
    } catch (e) {
      if (mounted) {
        setState(
          () => error = tr(
            e is FormatException
                ? e.message
                : 'Could not finish this action. Check file access and try again.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => exporting = false);
    }
  }

  Future<void> _close() async {
    if (exporting) return;
    final leave = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(tr('Close tooth segmentation?')),
        content: Text(
          tr(
            'Markings are included only in the exported ZIP. Closing clears this session.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(tr('Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(tr('Close')),
          ),
        ],
      ),
    );
    if (mounted && leave == true) Navigator.pop(context);
  }

  Widget _controls() {
    final marked = teeth.where((id) => brush.count(id) > 0).length;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          '${labNumber(widget.input.order)}  ·  ${widget.input.chart}',
          style: caption,
        ),
        Text(widget.input.order['lab'] as String, style: title(19)),
        Text(widget.input.order['filename'] as String, style: caption),
        const Divider(height: 22),
        Text(
          '${tr("Marked teeth")}  $marked / ${teeth.length}',
          style: title(16),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final id in teeth)
              ChoiceChip(
                label: Text(brush.count(id) > 0 ? '$id ✓' : '$id'),
                selected: id == tooth,
                showCheckmark: false,
                avatar: CircleAvatar(backgroundColor: colors[id]),
                onSelected: (_) => setState(() {
                  tooth = id;
                  tool = _Tool.paint;
                }),
              ),
          ],
        ),
        const SizedBox(height: 14),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final mode in _Tool.values)
              ChoiceChip(
                label: Text(tr(mode.label)),
                showCheckmark: false,
                avatar: Icon(mode.icon, size: 17),
                selected: tool == mode,
                onSelected: (_) => setState(() => tool = mode),
              ),
          ],
        ),
        if (tool == _Tool.paint || tool == _Tool.erase) ...[
          const SizedBox(height: 10),
          Text(
            '${tr("Brush size")}  ·  ${(radius * 2).round()} px',
            style: caption,
          ),
          Slider(
            min: 2,
            max: 45,
            value: radius,
            activeColor: _accent,
            onChanged: (r) => setState(() => radius = r),
          ),
        ],
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            IconButton(
              tooltip: tr('Undo'),
              icon: const Icon(Icons.undo),
              onPressed: brush.canUndo
                  ? () {
                      brush.undo();
                      _changed();
                    }
                  : null,
            ),
            IconButton(
              tooltip: tr('Redo'),
              icon: const Icon(Icons.redo),
              onPressed: brush.canRedo
                  ? () {
                      brush.redo();
                      _changed();
                    }
                  : null,
            ),
            TextButton(
              onPressed: brush.count(tooth) == 0
                  ? null
                  : () {
                      brush.clear(tooth);
                      _changed();
                    },
              child: Text('${tr("Clear tooth")} $tooth'),
            ),
          ],
        ),
        const Divider(height: 20),
        Text(
          tr(
            'Select a tooth and mark its visible surface. Rotate to reach the other side. Marking a face again replaces its previous tooth number.',
          ),
          style: caption,
        ),
        const SizedBox(height: 12),
        Text(
          tr(
            'The ZIP includes the original scan and one open surface per marked tooth. For review only. Markings are cleared on exit.',
          ),
          style: caption,
        ),
        if (error != null)
          Text(
            error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        const SizedBox(height: 12),
        FilledButton.icon(
          icon: const Icon(Icons.file_download_outlined, size: 18),
          onPressed: !brush.hasMarks || exporting ? null : _export,
          style: FilledButton.styleFrom(backgroundColor: _accent),
          label: Text(tr('Export marked ZIP')),
        ),
      ],
    );
  }

  Widget _workspace() => LayoutBuilder(
    builder: (_, box) {
      final viewer = _LabSurface(
        mesh: mesh!,
        brush: brush,
        tooth: tooth,
        colors: colors,
        tool: tool,
        radius: radius,
        revision: revision,
        onChanged: _changed,
      );
      if (box.maxWidth < 760 && box.maxHeight > 490) {
        return Column(
          children: [
            Expanded(flex: 5, child: viewer),
            Expanded(flex: 6, child: _controls()),
          ],
        );
      }
      return Row(
        children: [
          Expanded(child: viewer),
          SizedBox(
            width: math.min(345.0, box.maxWidth * .43),
            child: _controls(),
          ),
        ],
      );
    },
  );

  @override
  Widget build(BuildContext context) => PopScope<void>(
    canPop: mesh == null || (!brush.hasMarks && !exporting),
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop && !exporting) _close();
    },
    child: Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(tr('Segment teeth')),
        bottom: exporting
            ? const PreferredSize(
                preferredSize: Size.fromHeight(3),
                child: LinearProgressIndicator(),
              )
            : null,
      ),
      body: SafeArea(
        child: mesh == null
            ? Center(
                child: error == null
                    ? const CircularProgressIndicator()
                    : Padding(
                        padding: const EdgeInsets.all(20),
                        child: Text(error!),
                      ),
              )
            : AbsorbPointer(absorbing: exporting, child: _workspace()),
      ),
    ),
  );
}
