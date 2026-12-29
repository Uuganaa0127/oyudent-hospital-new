import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../design.dart';
import '../l10n/language.dart';
import 'case_file.dart';
import 'scan_folder_model.dart';
import 'scan_folders_io.dart'
    if (dart.library.js_interop) 'scan_folders_web.dart';

export 'scan_folder_model.dart' show ScanSlot;

part 'scan_folder_picker.dart';

final _device = DeviceFolders();
const _green = Color(0xff08765d);
const _unavailable =
    'Folder access is unavailable here. Use the file picker or open the app in Chrome or Edge on a computer.';
const _changed = 'This scan changed. Refresh the folder and try again.';

String _errorText(Object e) =>
    tr(e is FormatException ? e.message : 'Choose the scan folder again.');
String _label(ScanKind kind) =>
    tr(kind == ScanKind.cbct ? 'CBCT folder' : 'Oral scan folder');
String _types(ScanKind kind) =>
    kind == ScanKind.cbct ? 'DICOM · ZIP' : 'STL · OBJ · PLY';
String _name(ScanBatch batch) =>
    batch.path.isEmpty ? tr('DICOM in this folder') : batch.path;
String _detail(ScanBatch batch) {
  final count = batch.entries.length;
  final format = count > 1
      ? '$count DICOM'
      : batch.entries.first.extension.toUpperCase();
  final date = displayDate(batch.modified.toLocal(), 'd MMM y, HH:mm');
  final size = batch.size < 1048576
      ? '${(batch.size / 1024).ceil()} KiB'
      : '${(batch.size / 1048576).toStringAsFixed(1)} MiB';
  return '$format  ·  $size  ·  $date';
}

class ScanFoldersPage extends StatefulWidget {
  const ScanFoldersPage({
    super.key,
    this.store,
    required this.onOpen,
    required this.meshes,
  });
  final ScanFolderStore? store;
  final ValueChanged<List<CaseFile>> onOpen;
  final bool meshes;

  @override
  State<ScanFoldersPage> createState() => _ScanFoldersPageState();
}

class _ScanFoldersPageState extends State<ScanFoldersPage> {
  late final store = widget.store ?? _device;
  final locations = <ScanKind, ScanLocation>{};
  final selection = <ScanSlot, ScanBatch>{};
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    if (store.supported) {
      _run(() async {
        for (final kind in ScanKind.values) {
          final loc = await store.saved(kind);
          if (loc != null) locations[kind] = loc;
        }
      });
    }
  }

  Future<void> _run(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await work();
    } catch (e) {
      error = _errorText(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _configure(ScanKind kind, {bool forget = false}) => _run(() async {
    if (forget) {
      await store.forget(kind);
      locations.remove(kind);
    } else {
      final loc = await store.choose(kind);
      if (loc == null) return;
      locations[kind] = loc;
    }
    selection.removeWhere((slot, _) => slot.kind == kind);
  });

  Future<void> _browse(ScanSlot slot) async {
    final result = await showDialog<ScanBatch>(
      context: context,
      builder: (_) =>
          _ScanPicker(store: store, slot: slot, location: locations[slot.kind]),
    );
    if (!mounted || result == null) return;
    final duplicate = selection.entries.any(
      (s) =>
          s.key != slot &&
          s.key.kind == slot.kind &&
          s.value.path == result.path,
    );
    setState(() {
      error = duplicate ? tr('Choose a different scan for each arch.') : null;
      if (!duplicate) selection[slot] = result;
    });
  }

  void _open() => _run(() async {
    final size = selection.values.fold<int>(0, (n, b) => n + b.size);
    if (size > scanCaseLimit) {
      throw const FormatException(
        'A case can hold up to 256 MiB. Choose fewer files or a different case.',
      );
    }
    final files = <CaseFile>[];
    for (final slot in [ScanSlot.cbct, ScanSlot.upper, ScanSlot.lower]) {
      final batch = selection[slot];
      if (batch == null) continue;
      final opened = await batch.open(slot);
      for (final (i, file) in opened.indexed) {
        if (!mounted) return;
        final bytes = await file.readAsBytes();
        final entry = batch.entries[i];
        if (bytes.length != entry.size) throw const FormatException(_changed);
        files.add(CaseFile(slot.name, entry.extension, bytes));
      }
    }
    if (mounted) widget.onOpen(files);
  });

  Widget _slot(ScanSlot slot) {
    final scan = selection[slot];
    return Material(
      color: scan == null ? subtle : const Color(0xffebf7f2),
      borderRadius: corner,
      child: Row(
        children: [
          Expanded(
            child: InkWell(
              onTap: busy ? null : () => _browse(slot),
              borderRadius: corner,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Icon(
                      scan == null
                          ? Icons.add_circle_outline
                          : Icons.check_circle_outline,
                      size: 21,
                      color: scan == null ? actionColor : _green,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(tr(slot.label), style: title(15)),
                          if (scan != null) ...[
                            Text(
                              _name(scan),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                            Text(_detail(scan), style: caption),
                          ] else
                            Text(tr('Browse scans'), style: caption),
                        ],
                      ),
                    ),
                    if (scan == null)
                      const Icon(Icons.chevron_right, color: muted),
                  ],
                ),
              ),
            ),
          ),
          if (scan != null)
            IconButton(
              onPressed: busy
                  ? null
                  : () => setState(() {
                      selection.remove(slot);
                      error = null;
                    }),
              tooltip: tr('Remove selection'),
              icon: const Icon(Icons.close, size: 19),
            ),
        ],
      ),
    );
  }

  Widget _card(ScanKind kind) {
    final loc = locations[kind];
    final cbct = kind == ScanKind.cbct;
    return panel(
      Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: cbct ? actionTint : const Color(0xffe5f6ef),
                    borderRadius: corner,
                  ),
                  child: Icon(
                    cbct
                        ? Icons.document_scanner_outlined
                        : Icons.view_in_ar_outlined,
                    color: cbct ? actionColor : _green,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_label(kind), style: title(18)),
                      Text(_types(kind), style: caption),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Icon(
                  loc == null
                      ? Icons.folder_outlined
                      : Icons.folder_open_outlined,
                  size: 18,
                  color: loc == null ? muted : _green,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    loc?.label ?? tr('No folder selected'),
                    style: loc == null ? caption : null,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                OutlinedButton(
                  onPressed: busy ? null : () => _configure(kind),
                  child: Text(
                    tr(loc == null ? 'Choose folder' : 'Change folder'),
                  ),
                ),
                if (loc != null)
                  TextButton(
                    onPressed: busy
                        ? null
                        : () => _configure(kind, forget: true),
                    child: Text(tr('Forget folder')),
                  ),
              ],
            ),
            if (loc != null) ...[
              const Divider(height: 28),
              if (cbct)
                _slot(ScanSlot.cbct)
              else if (widget.meshes) ...[
                _slot(ScanSlot.upper),
                const SizedBox(height: 8),
                _slot(ScanSlot.lower),
              ] else
                Text(
                  tr(
                    'Use the oral scan folder in patient records or lab orders. Open the web app for 3D mesh preview.',
                  ),
                  style: caption,
                ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr('Scan folders'))),
    body: SafeArea(
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 980),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text(tr('Scanner settings'), style: title(24)),
              const SizedBox(height: 8),
              Text(
                tr(
                  'Choose two separate folders on this device. Access is read-only. Forgetting a folder leaves its files in place.',
                ),
                style: caption,
              ),
              const SizedBox(height: 18),
              if (!store.supported)
                Text(tr(_unavailable))
              else ...[
                LayoutBuilder(
                  builder: (_, box) => box.maxWidth < 700
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _card(ScanKind.cbct),
                            const SizedBox(height: 12),
                            _card(ScanKind.oral),
                          ],
                        )
                      : Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: _card(ScanKind.cbct)),
                            const SizedBox(width: 16),
                            Expanded(child: _card(ScanKind.oral)),
                          ],
                        ),
                ),
                const SizedBox(height: 20),
                if (busy) const LinearProgressIndicator(),
                if (error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
                Text(
                  tr(
                    'Check that all scans belong to the same patient. Previewing a scan does not attach it to a record.',
                  ),
                  style: caption,
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.icon(
                    onPressed: busy || selection.isEmpty ? null : _open,
                    icon: const Icon(Icons.open_in_new_outlined, size: 18),
                    label: Text(
                      tr(widget.meshes ? 'Open in Jaw Studio' : 'Open CBCT'),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    ),
  );
}
