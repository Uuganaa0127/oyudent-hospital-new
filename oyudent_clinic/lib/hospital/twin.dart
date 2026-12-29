import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../arch_model.dart';
import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../forms.dart';
import '../records.dart';
import '../scan/scan_folders.dart';
import '../studios/studios.dart';
import '../team.dart';
import '../tooth_chart.dart';
import 'files.dart';
import 'patient_photo.dart';
import 'scan_link.dart';

part 'twin_files.dart';
part 'twin_history.dart';

typedef _Row = Map<String, dynamic>;

DateTime _when(_Row row) => DateTime.parse(row['date']).toLocal();
String _date(DateTime date) => isMongolian
    ? displayDate(date.toLocal())
    : DateFormat.yMMMd().format(date.toLocal());

String _caseTitle(String name) => name == 'Baseline' ? tr(name) : name;

Widget _block(List<Widget> children) => panel(
  Padding(
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
  ),
);

Widget _heading(String text, {Widget? ifAllowed}) => LayoutBuilder(
  builder: (context, box) {
    final heading = Text(tr(text), style: title(19));
    if (ifAllowed == null) return heading;
    if (box.maxWidth < (isMongolian ? 420 : 270) ||
        MediaQuery.textScalerOf(context).scale(14) > 18) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [heading, ifAllowed],
      );
    }
    return Row(
      children: [
        Expanded(child: heading),
        const SizedBox(width: 8),
        ifAllowed,
      ],
    );
  },
);

class PatientRecords extends StatelessWidget {
  const PatientRecords({
    super.key,
    required this.store,
    required this.patientId,
  });
  final ClinicStore store;
  final int patientId;
  @override
  Widget build(BuildContext context) => _Workspace(
    key: ValueKey((store, patientId)),
    store: store,
    patientId: patientId,
    twin: false,
  );
}

class DentalTwin extends StatelessWidget {
  const DentalTwin({super.key, required this.store, required this.patientId});
  final ClinicStore store;
  final int patientId;
  @override
  Widget build(BuildContext context) => _Workspace(
    key: ValueKey((store, patientId)),
    store: store,
    patientId: patientId,
    twin: true,
  );
}

class _Workspace extends StatefulWidget {
  const _Workspace({
    super.key,
    required this.store,
    required this.patientId,
    required this.twin,
  });
  final ClinicStore store;
  final int patientId;
  final bool twin;
  @override
  State<_Workspace> createState() => _WorkspaceState();
}

class _WorkspaceState extends State<_Workspace> {
  ClinicStore get store => widget.store;
  bool busy = false;
  String? activeCase;
  int? tooth;

  Future<void> _run(Future<void> Function() action) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await action();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(
                e is FormatException
                    ? e.message
                    : 'The file operation failed. Check access and try again.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _newCase(Set<String> cases) async {
    var name = '';
    String? error;
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (_, update) => AlertDialog(
          title: Text(tr('New case')),
          content: dialogBody([
            TextField(
              autofocus: true,
              decoration: InputDecoration(
                labelText: tr('Case name'),
                hintText: tr('e.g. June follow-up'),
              ),
              maxLength: 80,
              onChanged: (s) => name = s.trim(),
            ),
            Text(
              tr('The case is saved when you add the first file or note.'),
              style: caption,
            ),
            errorLine(error),
          ]),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(tr('Cancel')),
            ),
            FilledButton(
              onPressed: () {
                if (name.isEmpty ||
                    cases.any((s) => s.toLowerCase() == name.toLowerCase())) {
                  update(() => error = 'Enter a new case name.');
                } else {
                  Navigator.pop(ctx, name);
                }
              },
              child: Text(tr('Use case')),
            ),
          ],
        ),
      ),
    );
    if (mounted && result != null) setState(() => activeCase = result);
  }

  Future<void> _pick(
    AttachmentKind kind,
    String caseName, {
    bool saved = false,
  }) => _run(() async {
    final opening = store.clinic;
    bool mayAttach() =>
        store.can('records') &&
        opening.actor == store.clinic.actor &&
        opening.branchId == store.clinic.branchId;
    if (!mayAttach()) return;
    final files = saved
        ? await pickSavedScan(context, ScanSlot.values.byName(kind.name))
        : await openFiles(
            confirmButtonText: tr('Attach to case'),
            acceptedTypeGroups: [
              XTypeGroup(label: tr(kind.label), extensions: kind.extensions),
            ],
          );
    if (!mounted || files.isEmpty || !mayAttach()) return;
    final patient = store.clinic.person(widget.patientId);
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          isMongolian
              ? '${tr(kind.label)} хавсаргах'
              : 'Attach ${kind.actionLabel}',
        ),
        content: dialogBody([
          Text('${patient.chart} · ${patient.name}', style: title(18)),
          Text(_caseTitle(caseName)),
          gap,
          for (final file in files.take(3)) Text(file.name),
          if (files.length > 3)
            Text(
              isMongolian
                  ? 'Бас ${files.length - 3} файл'
                  : 'and ${files.length - 3} more files',
            ),
          gap,
          Text(
            kind == AttachmentKind.cbct
                ? tr(
                    'Check that this is one complete series for this patient. All slices must be attached together.',
                  )
                : tr('Check that these files belong to this patient and case.'),
          ),
        ]),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(tr('Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(tr('Attach')),
          ),
        ],
      ),
    );
    if (mounted && proceed == true && mayAttach()) {
      await savePatientFiles(store, patient.id, caseName, kind, files);
      if (mounted) setState(() => activeCase = caseName);
    }
  });

  void _select(int? id) => setState(() => tooth = id);

  void _chart(Patient p) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => ToothChart(store: store, patient: p),
    ),
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final clinic = store.clinic;
      final p = clinic.person(widget.patientId);
      final rows = [
        ...clinic.rows('files').where((row) => row['patient'] == p.id),
        ...clinic
            .rows('history')
            .where((row) => row['patient'] == p.id && row['case'] != null),
      ]..sort((a, b) => (b['date'] as String).compareTo(a['date'] as String));
      final cases = {for (final f in rows) _caseOf(f), ?activeCase};
      if (cases.isEmpty) cases.add('Baseline');
      final selected = activeCase ?? cases.first;
      final files = _files(clinic, p.id, selected);
      final scans = _scans(files);
      final edit = store.can('records');
      final availableScans = AttachmentKind.values.where(
        (kind) => kind.scan && !files.any((r) => r['kind'] == kind.name),
      );
      final attachments = _block([
        _heading(
          'Case files',
          ifAllowed: edit
              ? TextButton.icon(
                  onPressed: busy ? null : () => _newCase(cases),
                  icon: const Icon(Icons.add, size: 18),
                  label: Text(tr('New case')),
                )
              : null,
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          key: ValueKey(selected),
          isExpanded: true,
          initialValue: selected,
          decoration: InputDecoration(labelText: tr('Case'), isDense: true),
          items: [
            for (final s in cases)
              DropdownMenuItem(
                value: s,
                child: Text(_caseTitle(s), overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: busy ? null : (name) => setState(() => activeCase = name),
        ),
        if (edit) ...[
          gap,
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              if (availableScans.isNotEmpty)
                MenuAnchor(
                  menuChildren: [
                    for (final kind in availableScans)
                      MenuItemButton(
                        leadingIcon: Icon(kind.icon, size: 18),
                        onPressed: busy
                            ? null
                            : () => _pick(kind, selected, saved: true),
                        child: Text(tr(kind.label)),
                      ),
                  ],
                  builder: (_, controller, _) => OutlinedButton.icon(
                    onPressed: busy
                        ? null
                        : () => controller.isOpen
                              ? controller.close()
                              : controller.open(),
                    icon: const Icon(Icons.folder_open_outlined, size: 18),
                    label: Text(tr('From scan folders')),
                  ),
                ),
              for (final kind in AttachmentKind.values)
                if (!kind.scan || !files.any((r) => r['kind'] == kind.name))
                  OutlinedButton.icon(
                    onPressed: busy ? null : () => _pick(kind, selected),
                    icon: Icon(kind.icon, size: 18),
                    label: Text(
                      isMongolian
                          ? '${tr(kind.label)} нэмэх'
                          : 'Add ${kind.actionLabel}',
                    ),
                  ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            tr(
              'CBCT ZIP or DICOM · STL, PLY or OBJ · JPG, PNG or WebP · PDF\n128 MiB per file · 256 MiB per case',
            ),
            style: caption,
          ),
        ],
        if (busy) const LinearProgressIndicator(),
        if (scans.isNotEmpty) ...[
          gap,
          FilledButton.icon(
            icon: const Icon(Icons.layers_outlined),
            label: Text(tr('Open case scans')),
            onPressed: busy
                ? null
                : () => _run(() => openCaseScans(context, store, p.id, scans)),
          ),
          gap,
          CaseStudios(
            store: store,
            patient: p.id,
            scans: scans,
            run: _run,
            busy: busy,
          ),
        ],
        if (files.isEmpty) ...[
          gap,
          Text(tr('No files attached to this case.'), style: caption),
        ] else ...[
          const Divider(height: 20, color: line),
          _CaseFiles(
            store: store,
            patientId: p.id,
            files: files,
            onExport: (row) => _run(() async {
              final data = await store.readBlob(row['blob']);
              if (mounted) await exportFile(_basename(row['name']), data);
            }),
          ),
        ],
      ]);
      final overview = widget.twin
          ? _Arch(p, clinic, tooth, _select, edit ? () => _chart(p) : null)
          : _block([
              if (edit)
                PatientFacts(
                  patient: p,
                  edit: () => showDialog<Patient>(
                    context: context,
                    builder: (_) => PatientForm(store: store, patient: p),
                  ),
                ),
              if (!edit) ...[
                Text(
                  '${tr('Allergies')} · ${p.allergies.isEmpty ? tr('Not recorded') : p.allergies}',
                ),
                gap,
                Text(
                  '${tr('Medical notes')} · ${p.medicalNotes.isEmpty ? tr('Not recorded') : p.medicalNotes}',
                ),
              ],
              gap,
              if (edit)
                OutlinedButton.icon(
                  icon: const Icon(Icons.view_in_ar_outlined),
                  onPressed: () => _chart(p),
                  label: Text(tr('Open 3D tooth chart')),
                ),
            ]);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LayoutBuilder(
            builder: (_, box) {
              if (box.maxWidth < 720) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [overview, gap, attachments],
                );
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(flex: 6, child: overview),
                  const SizedBox(width: 14),
                  Expanded(flex: 5, child: attachments),
                ],
              );
            },
          ),
          gap,
          _Timeline(store, p, selected, tooth, _select),
        ],
      );
    },
  );
}

class _Arch extends StatefulWidget {
  const _Arch(
    this.patient,
    this.clinic,
    this.selected,
    this.onSelect,
    this.onChart,
  );
  final Patient patient;
  final Clinic clinic;
  final int? selected;
  final ValueChanged<int?> onSelect;
  final VoidCallback? onChart;
  @override
  State<_Arch> createState() => _ArchState();
}

class _ArchState extends State<_Arch> {
  bool upper = true;
  @override
  void didUpdateWidget(_Arch old) {
    super.didUpdateWidget(old);
    if (widget.selected != null) upper = widget.selected! < 30;
  }

  @override
  Widget build(BuildContext context) {
    final recorded = widget.clinic.entries
        .where((e) => e.patient == widget.patient.id)
        .map((e) => e.tooth)
        .toSet();
    final examined = widget.clinic.visits
        .where((v) => v.patient == widget.patient.id)
        .expand((v) => v.examined)
        .toSet()
        .difference(recorded);
    final active = widget.selected;
    return _block([
      _heading(
        'Tooth history',
        ifAllowed: widget.onChart == null
            ? null
            : TextButton(
                onPressed: widget.onChart,
                child: Text(tr('Open chart')),
              ),
      ),
      Text(
        '${widget.patient.chart} · ${tr('Schematic permanent dentition')}',
        style: caption,
      ),
      const SizedBox(height: 10),
      ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: ColoredBox(
          color: ink,
          child: Column(
            children: [
              SizedBox(
                height: 214,
                child: LayoutBuilder(
                  builder: (_, box) {
                    final view = ArchProjection(
                      size: box.biggest,
                      upper: upper,
                      yaw: 0,
                      tilt: .39,
                      zoom: 1,
                    );
                    return MouseRegion(
                      cursor: SystemMouseCursors.click,
                      child: GestureDetector(
                        key: const ValueKey('twin-arch'),
                        behavior: HitTestBehavior.opaque,
                        onTapUp: (e) =>
                            widget.onSelect(view.pick(e.localPosition)),
                        child: CustomPaint(
                          size: box.biggest,
                          painter: ArchPainter(
                            view,
                            active ?? 0,
                            recorded,
                            examined: examined,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Wrap(
                  spacing: 16,
                  runSpacing: 4,
                  children: [
                    Text(
                      tr('●  Treated'),
                      style: const TextStyle(color: Color(0xfff6c573)),
                    ),
                    Text(
                      tr('●  Examined'),
                      style: const TextStyle(color: Color(0xff9dbbf3)),
                    ),
                    Text(
                      tr('●  Selected'),
                      style: const TextStyle(color: Color(0xff5dd3c3)),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      gap,
      Wrap(
        spacing: 8,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SegmentedButton<bool>(
            showSelectedIcon: false,
            segments: [
              ButtonSegment(value: true, label: Text(tr('Upper'))),
              ButtonSegment(value: false, label: Text(tr('Lower'))),
            ],
            selected: {upper},
            onSelectionChanged: (s) {
              setState(() => upper = s.first);
              widget.onSelect(null);
            },
          ),
          DropdownButton<int>(
            value: active ?? 0,
            onChanged: (v) => widget.onSelect(v == 0 ? null : v),
            items: [
              DropdownMenuItem(value: 0, child: Text(tr('All teeth'))),
              for (final q in [1, 2, 3, 4])
                for (var n = 1; n <= 8; n++)
                  DropdownMenuItem(
                    value: q * 10 + n,
                    child: Text('FDI ${q * 10 + n}'),
                  ),
            ],
          ),
        ],
      ),
      const SizedBox(height: 6),
      Text(
        active == null
            ? tr('Select a tooth to filter the timeline.')
            : '${tr(quadrant(active))} · ${tr(toothName(active))}',
        style: caption,
      ),
    ]);
  }
}
