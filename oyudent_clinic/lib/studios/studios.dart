import 'package:flutter/material.dart';
import '../clinic.dart';
import '../hospital/scan_link.dart';
import '../scan/case_file.dart';
import '../l10n/language.dart';
import 'studio_native.dart' if (dart.library.js_interop) 'studio_web.dart';

enum Studio {
  ortho('Oyudent Ortho', 'ortho', Icons.view_in_ar_outlined),
  splint('Auto Splint', 'splint', Icons.shield_outlined);

  const Studio(this.label, this.key, this.icon);
  final String label, key;
  final IconData icon;
}

bool clinicalAccess(ClinicStore s) =>
    s.portalPatient == null &&
    s.can('records') &&
    (s.session == null || s.session!.admin || s.signedInDoctor != null);

Future<void> openStudio(
  BuildContext context,
  ClinicStore store,
  Studio app, {
  List<CaseFile> files = const [],
}) async {
  if (!clinicalAccess(store)) return;
  await Navigator.push(
    context,
    MaterialPageRoute<void>(
      builder: (_) =>
          StudioPage(title: app.label, studio: app.key, files: files),
    ),
  );
}

typedef ScanRow = Map<String, dynamic>;
List<ScanRow> studioScans(
  Studio app,
  List<ScanRow> scans, {
  String working = 'upper',
}) {
  if (app == Studio.ortho) {
    return scans
        .where(
          (s) =>
              s['kind'] == 'cbct' ||
              (const {'upper', 'lower'}.contains(s['kind']) &&
                  s['name'].toString().toLowerCase().endsWith('.stl')),
        )
        .toList();
  }
  final arches = scans
      .where((s) => const {'upper', 'lower'}.contains(s['kind']))
      .toList();
  return [
    ...arches.where((s) => s['kind'] == working),
    ...arches.where((s) => s['kind'] != working),
  ];
}

class CaseStudios extends StatelessWidget {
  const CaseStudios({
    super.key,
    required this.store,
    required this.patient,
    required this.scans,
    required this.run,
    required this.busy,
  });
  final ClinicStore store;
  final int patient;
  final List<ScanRow> scans;
  final bool busy;
  final void Function(Future<void> Function()) run;

  Future<void> _open(BuildContext context, Studio app) async {
    final c = store.clinic;
    final supported = studioScans(app, scans);
    final choose = app == Studio.splint && supported.length == 2;
    final chart = c.person(patient).chart;
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${app.label}  ·  $chart'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                isMongolian
                    ? 'Сонгосон тохиолдлыг шалгана уу. Зөвхөн сургалтын зориулалттай.'
                    : 'Check the selected case. Use de-identified teaching scans only.',
              ),
              const SizedBox(height: 12),
              Text(
                '${supported.first["case"] ?? tr("Baseline")} • ${supported.length} ${isMongolian ? "файл" : "files"}',
              ),
              for (final f in supported.take(3))
                Text(
                  f['name'].toString(),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              if (app == Studio.ortho && supported.length != scans.length)
                Text(
                  isMongolian
                      ? 'Зөвхөн CBCT болон STL файлыг нээнэ.'
                      : 'Only CBCT and STL files will open.',
                ),
              if (choose)
                Text(
                  isMongolian
                      ? 'Чиг хийх эрүүг сонгоно уу.'
                      : 'Choose the working arch. The other scan will be the opposing arch.',
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(tr('Cancel')),
          ),
          if (choose)
            for (final arch in ['upper', 'lower'])
              FilledButton(
                onPressed: () => Navigator.pop(ctx, arch),
                child: Text(
                  arch == 'upper'
                      ? (isMongolian ? 'Дээд' : 'Upper')
                      : (isMongolian ? 'Доод' : 'Lower'),
                ),
              )
          else
            FilledButton(
              onPressed: () => Navigator.pop(ctx, 'upper'),
              child: Text(isMongolian ? 'Нээх' : 'Open'),
            ),
        ],
      ),
    );
    if (!context.mounted ||
        choice == null ||
        !identical(store.clinic, c) ||
        !clinicalAccess(store)) {
      return;
    }
    await openCaseScans(
      context,
      store,
      patient,
      studioScans(app, scans, working: choice),
      openStudio: (files) => openStudio(context, store, app, files: files),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!clinicalAccess(store)) return const SizedBox.shrink();
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final app in Studio.values)
          if (studioScans(app, scans).isNotEmpty)
            OutlinedButton.icon(
              onPressed: busy ? null : () => run(() => _open(context, app)),
              icon: Icon(app.icon, size: 18),
              label: Text(app.label),
            ),
      ],
    );
  }
}
