import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/material.dart';
import '../clinic.dart';
import '../l10n/language.dart';
import '../scan/case_file.dart';
import '../scan/scan.dart';

Future<void> openCaseScans(
  BuildContext context,
  ClinicStore store,
  int patientId,
  List<Map<String, dynamic>> files, {
  bool tracking = false,
  Future<void> Function(List<CaseFile> files)? openStudio,
  bool Function()? stillActive,
}) async {
  if (!supportsScans) {
    throw const FormatException('Open this case in the desktop or web app.');
  }
  final snapshot = store.clinic;
  final actor = store.session?.user;
  bool current() =>
      context.mounted &&
      identical(store.clinic, snapshot) &&
      store.can('records') &&
      store.portalPatient == null &&
      store.session?.user == actor &&
      (store.session == null || store.session!.branch == snapshot.branchId) &&
      (stillActive?.call() ?? true);
  if (!current() ||
      !snapshot.patients.any((p) => p.id == patientId) ||
      files.isEmpty ||
      files.map((r) => r['case'] ?? 'Baseline').toSet().length != 1) {
    throw const FormatException('Select the scans for one case.');
  }
  final patient = snapshot.person(patientId);
  final name = files.first['case'] ?? 'Baseline';
  if (name is! String || name.trim().isEmpty) {
    throw const FormatException('Check the patient and scan selection.');
  }
  final roster = {
    for (final r in snapshot.rows('files'))
      if (r['patient'] == patientId && (r['case'] ?? 'Baseline') == name)
        r['id']: r,
  };
  // Validate the whole series before downloading even its first slice.
  final selected = <Map<String, dynamic>>[];
  var total = 0;
  for (final row in files) {
    final record = roster.remove(row['id']);
    final size = row['size'];
    if (record == null ||
        !mapEquals(record, row) ||
        row['id'] is! int ||
        row['patient'] != patientId ||
        row['blob'] is! String ||
        (row['blob'] as String).isEmpty ||
        row['name'] is! String ||
        size is! int ||
        size <= 0 ||
        size > 128 * 1024 * 1024 ||
        !{'cbct', 'upper', 'lower'}.contains(row['kind'])) {
      throw const FormatException('Check the patient and scan selection.');
    }
    selected.add(Map.unmodifiable(record));
    total += size;
  }
  const changed = FormatException(
    'The case changed or exceeded the size limit. Reopen the record.',
  );
  // A splint uses only surfaces. Whenever a study is requested it must
  // still contain every CBCT slice on this patient and case.
  final surfacesOnly =
      openStudio != null &&
      selected.every((row) => row['kind'] == 'upper' || row['kind'] == 'lower');
  if (total > 256 * 1024 * 1024 ||
      (!surfacesOnly && roster.values.any((r) => r['kind'] == 'cbct'))) {
    throw changed;
  }
  if (openStudio == null &&
      !supportsCaseMeshes &&
      selected.any((f) => f['kind'] != 'cbct')) {
    throw const FormatException(
      'Use the Mac or web app to open cases with oral scans.',
    );
  }
  final batch = <CaseFile>[];
  // Limit simultaneous downloads while retaining the original slice order.
  for (var i = 0; i < selected.length; i += 4) {
    if (!current()) return;
    batch.addAll(
      await Future.wait(
        selected.skip(i).take(4).map((record) async {
          final ext = (record['name'] as String).split('.').last.toLowerCase();
          final bytes = await store.readBlob(record['blob']);
          if (bytes.length != record['size'] || !current()) throw changed;
          return CaseFile(record['kind'], ext, bytes);
        }),
      ),
    );
  }
  if (context.mounted && current()) {
    if (openStudio != null) {
      await openStudio(batch);
      return;
    }
    openScan(
      context,
      chart: patient.chart,
      files: batch,
      tracking: tracking,
      caseName: name == 'Baseline' ? tr('Baseline') : name,
    );
  }
}
