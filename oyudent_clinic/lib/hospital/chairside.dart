import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../scan/scan.dart';
import 'hub.dart' show Module, openModule;
import 'patient_photo.dart';
import 'scan_link.dart';
import 'session.dart' show RowData;

enum _Tool {
  scan('CBCT', Icons.document_scanner_outlined),
  photos('Photos', Icons.photo_library_outlined),
  camera('Camera', Icons.videocam_outlined);

  const _Tool(this.label, this.icon);
  final String label;
  final IconData icon;
}

const _changed = 'The record or access changed. Close and reopen this form.';

/// Clinical chart actions. Directory and profile rows use the compact CBCT
/// shortcut. No patient identifiers are sent in a URL or inferred from filenames.
class ChairsideTools extends StatefulWidget {
  const ChairsideTools({
    super.key,
    required this.store,
    required this.patientId,
    this.visitId,
    this.full = false,
  });
  final ClinicStore store;
  final int patientId;
  final int? visitId;
  final bool full;

  @override
  State<ChairsideTools> createState() => _ChairsideToolsState();
}

class _ChairsideToolsState extends State<ChairsideTools> {
  _Tool? busy;
  ClinicStore get store => widget.store;
  int get id => widget.patientId;

  bool _matches(Clinic clinic) {
    if (!clinic.patients.any((p) => p.id == id)) return false;
    return widget.visitId == null ||
        clinic.visits.any(
          (v) =>
              v.id == widget.visitId &&
              v.patient == id &&
              (!store.isDoctor || v.dentist == store.signedInDoctor?.id),
        );
  }

  bool get _allowed =>
      store.portalPatient == null &&
      store.can('records') &&
      (store.session == null ||
          store.session!.branch == store.clinic.branchId) &&
      _matches(store.clinic);

  Future<void> _open(_Tool tool) async {
    if (busy != null || !_allowed) return;
    final source = store;
    final patientId = id, visit = widget.visitId;
    final initial = source.clinic;
    final actor = source.session?.user, doctor = source.signedInDoctor?.id;
    bool current() =>
        mounted &&
        widget.store == source &&
        patientId == id &&
        visit == widget.visitId &&
        source.session?.user == actor &&
        initial.branchId == source.clinic.branchId &&
        source.signedInDoctor?.id == doctor &&
        _allowed &&
        ModalRoute.of(context)?.isCurrent == true;
    setState(() => busy = tool);
    try {
      // Check for attachments saved at another station even when the doctor
      // has disabled periodic updates. Never apply a reassigned visit here.
      await source.pollChanges(
        canApply: current,
        acceptForChair: (next, info) =>
            _matches(next) && (!source.isDoctor || info['doctorId'] == doctor),
      );
      if (!mounted || !current()) return;
      final snapshot = source.clinic;
      final patient = snapshot.person(patientId);
      final photos = tool == _Tool.photos, camera = tool == _Tool.camera;
      final rows = snapshot
          .rows('files')
          .where((r) => r['patient'] == patientId);
      final groups = <String, List<RowData>>{};
      final kind = photos ? 'photo' : 'cbct';
      for (final row in rows) {
        if (row['kind'] != kind) continue;
        final name = row['case'] as String? ?? 'Baseline';
        (groups[name] ??= []).add(row);
      }
      if (groups.isEmpty && !camera) {
        // The native quick viewer can start empty for a manual local import.
        // Web/Mac studio normally starts with a teaching example, so never
        // open it empty from a patient chart.
        if (visit == null &&
            source.session == null &&
            !photos &&
            !supportsCaseMeshes) {
          openScan(context, chart: patient.chart);
          return;
        }
        final attach = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(tr(photos ? 'No photos attached' : 'No CBCT attached')),
            content: Text(
              '${patient.name}  ·  ${patient.chart}\n\n${tr('Attach files to this chart in Patient records.')}',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: Text(tr('Cancel')),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: Text(tr('Patient records')),
              ),
            ],
          ),
        );
        if (attach == true && current() && mounted) {
          await openModule(
            context,
            source,
            Module.records,
            patientId: patientId,
          );
        }
        return;
      }

      String? selected = groups.keys.firstOrNull;
      if (groups.length > 1 || camera && groups.isNotEmpty) {
        final choice = await _choose(patient, groups, tool);
        if (choice == null || !current()) return;
        selected = choice.isEmpty ? null : choice;
      }
      if (!mounted || !current()) return;
      if (source.clinic != snapshot) throw const FormatException(_changed);
      if (camera && selected == null) {
        openScan(context, chart: patient.chart, tracking: true);
      } else if (photos) {
        await openPatientPhotos(context, source, patientId, groups[selected]!);
      } else {
        final scans = [
          ...groups[selected]!,
          if (supportsCaseMeshes)
            for (final row in rows)
              if ((row['case'] ?? 'Baseline') == selected &&
                  (row['kind'] == 'upper' || row['kind'] == 'lower'))
                row,
        ];
        await openCaseScans(
          context,
          source,
          patientId,
          scans,
          tracking: camera,
          stillActive: current,
        );
      }
    } catch (error) {
      if (mounted && current()) {
        final message = error is FormatException
            ? error.message
            : 'Could not open the patient files. Reopen the chart and try again.';
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(tr(message))));
      }
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<String?> _choose(
    Patient patient,
    Map<String, List<RowData>> groups,
    _Tool tool,
  ) {
    final dates = {
      for (final group in groups.entries)
        group.key: group.value
            .map((r) => r['date'] as String? ?? '')
            .reduce((a, b) => a.compareTo(b) >= 0 ? a : b),
    };
    final names = groups.keys.toList()
      ..sort((a, b) => dates[b]!.compareTo(dates[a]!));
    final camera = tool == _Tool.camera;
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        scrollable: true,
        title: Text(tr(camera ? 'Camera view' : 'Choose a case')),
        content: SizedBox(
          width: 420,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('${patient.name}  ·  ${patient.chart}', style: caption),
              const SizedBox(height: 12),
              if (camera)
                ListTile(
                  leading: const Icon(Icons.videocam_outlined),
                  title: Text(tr('Camera only')),
                  onTap: () => Navigator.pop(ctx, ''),
                ),
              for (final name in names)
                ListTile(
                  leading: Icon(
                    tool == _Tool.photos ? _Tool.photos.icon : _Tool.scan.icon,
                  ),
                  title: Text(name == 'Baseline' ? tr(name) : name),
                  subtitle: Text(
                    [
                      if (camera) tr('Camera with CBCT') else tr(tool.label),
                      if (DateTime.tryParse(dates[name]!) case final date?)
                        displayDate(date.toLocal()),
                    ].join('  ·  '),
                  ),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => Navigator.pop(ctx, name),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(tr('Cancel')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      if (!_allowed) return const SizedBox.shrink();
      final compact = widget.full && MediaQuery.sizeOf(context).width < 700;
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final tool in [
            if (supportsScans) _Tool.scan,
            if (widget.full) _Tool.photos,
            if (widget.full &&
                (kIsWeb || defaultTargetPlatform == TargetPlatform.macOS))
              _Tool.camera,
          ])
            _button(tool, compact),
        ],
      );
    },
  );

  Widget _button(_Tool tool, bool compact) {
    final label = tr(tool.label);
    final icon = busy == tool && ModalRoute.isCurrentOf(context) == true
        ? const SizedBox.square(
            dimension: 17,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : Icon(tool.icon, size: 20);
    final action = busy == null ? () => _open(tool) : null;
    if (compact) {
      return IconButton(tooltip: label, icon: icon, onPressed: action);
    }
    return TextButton.icon(icon: icon, label: Text(label), onPressed: action);
  }
}
