part of 'twin.dart';

enum AttachmentKind {
  cbct('CBCT', Icons.document_scanner_outlined, ['zip', 'dcm', 'dicom']),
  upper('Upper scan', Icons.view_in_ar_outlined, ['stl', 'obj', 'ply']),
  lower('Lower scan', Icons.view_in_ar_outlined, ['stl', 'obj', 'ply']),
  photo('Photo', Icons.photo_outlined, ['jpg', 'jpeg', 'png', 'webp']),
  document('Document', Icons.picture_as_pdf_outlined, ['pdf']);

  const AttachmentKind(this.label, this.icon, this.extensions);
  final String label;
  String get actionLabel => this == cbct ? label : label.toLowerCase();
  final IconData icon;
  final List<String> extensions;
  bool get scan => this == cbct || this == upper || this == lower;
}

const _mib = 1024 * 1024;

String _size(int n) => n < _mib
    ? '${(n / 1024).ceil()} ${isMongolian ? 'КиБ' : 'KiB'}'
    : '${(n / _mib).toStringAsFixed(1)} ${isMongolian ? 'МиБ' : 'MiB'}';

String _caseOf(_Row row) => row['case'] as String? ?? 'Baseline';

List<_Row> _files(Clinic clinic, int patientId, String name) => clinic
    .rows('files')
    .where((r) => r['patient'] == patientId && _caseOf(r) == name)
    .toList();

List<_Row> _scans(List<_Row> files) =>
    files.where((r) => AttachmentKind.values.byName(r['kind']).scan).toList();

String _basename(String name) => name.split(RegExp(r'[/\\]')).last.trim();
String _ext(String name) => name.split('.').last.toLowerCase();

// A case has one series and one surface per arch. Validate the entire batch
// before writing bytes, then validate again against the current store on commit.
Future<void> savePatientFiles(
  ClinicStore store,
  int patientId,
  String caseName,
  AttachmentKind kind,
  List<XFile> files,
) async {
  if (files.isEmpty) return;
  final name = caseName.trim();
  if (name.isEmpty || name.length > 80) {
    throw const FormatException('Choose a case name of up to 80 characters.');
  }
  final actor = store.clinic.actor;
  final branch = store.clinic.branchId;
  final sizes = <int>[];
  final names = <String>[];
  for (final file in files) {
    final label = _basename(file.name);
    if (!label.contains('.') || !kind.extensions.contains(_ext(label))) {
      throw FormatException(
        isMongolian
            ? '${kind.extensions.join(', ').toUpperCase()} хэлбэрийн файл сонгоно уу.'
            : 'Choose ${kind.extensions.join(', ').toUpperCase()} files.',
      );
    }
    final n = await file.length();
    if (n <= 0 || n > 128 * _mib) {
      throw const FormatException(
        'Each file must contain data and be at most 128 MiB.',
      );
    }
    names.add(label);
    sizes.add(n);
  }
  if (kind.scan &&
      files.length > 1 &&
      (kind != AttachmentKind.cbct ||
          names.any((file) => _ext(file) == 'zip'))) {
    throw const FormatException(
      'Choose one mesh, one ZIP, or all DICOM slices of a single series together.',
    );
  }
  void checkAccess(Clinic clinic) {
    if (!store.can('records') ||
        actor != store.clinic.actor ||
        branch != clinic.branchId ||
        (store.session != null && store.session!.branch != branch) ||
        !clinic.patients.any((p) => p.id == patientId)) {
      throw const FormatException(
        'Reopen this patient with permission to attach files.',
      );
    }
  }

  void validate(Clinic clinic) {
    checkAccess(clinic);
    final existing = _files(clinic, patientId, name);
    if (kind.scan && existing.any((r) => r['kind'] == kind.name)) {
      throw FormatException(
        isMongolian
            ? '${tr(kind.label)} аль хэдийн хавсаргасан байна. Өөр зураг хавсаргах бол шинэ тохиолдол сонгоно уу.'
            : 'This case already has a ${kind.label.toLowerCase()}. Select a new case for another scan.',
      );
    }
    final used = existing.fold<int>(
      0,
      (n, row) => n + (row['size'] as int? ?? 0),
    );
    if (sizes.fold<int>(used, (sum, n) => sum + n) > 256 * _mib) {
      throw const FormatException(
        'A case can hold up to 256 MiB. Choose fewer files or a different case.',
      );
    }
  }

  validate(store.clinic);
  final keys = <String>[];
  final stamp = DateTime.now().toUtc().toIso8601String();
  try {
    for (final (i, file) in files.indexed) {
      final bytes = await file.readAsBytes();
      if (bytes.length != sizes[i]) {
        throw const FormatException(
          'A file changed while it was being attached. Choose it again.',
        );
      }
      checkAccess(store.clinic);
      keys.add(await store.saveBlob(bytes));
    }
    await store.update((clinic) {
      validate(clinic);
      // Commit a DICOM stack in one pass, including for series with hundreds of slices.
      final firstId = clinic.nextId('files');
      return clinic.copy(
        tables: {
          ...clinic.tables,
          'files': [
            ...clinic.rows('files'),
            for (final (i, key) in keys.indexed)
              {
                'id': firstId + i,
                'patient': patientId,
                'case': name,
                'author': actor,
                'date': stamp,
                'kind': kind.name,
                'name': names[i],
                'size': sizes[i],
                'blob': key,
              },
          ],
        },
      );
    });
  } catch (_) {
    for (final key in keys) {
      try {
        if (store.session != null && store.session!.branch != branch) break;
        await store.deleteBlob(key);
      } catch (_) {
        // Preserve the original failure and still clean up the remaining files.
      }
    }
    rethrow;
  }
}

class _CaseFiles extends StatelessWidget {
  const _CaseFiles({
    required this.store,
    required this.patientId,
    required this.files,
    required this.onExport,
  });
  final ClinicStore store;
  final int patientId;
  final List<_Row> files;
  final ValueChanged<_Row> onExport;

  @override
  Widget build(BuildContext context) {
    final photos = files
        .where((r) => r['kind'] == AttachmentKind.photo.name)
        .toList();
    void preview(int index) => openPatientPhotos(
      context,
      store,
      patientId,
      photos,
      initialIndex: index,
    );

    Widget entry(_Row row) {
      final kind = AttachmentKind.values.byName(row['kind']);
      return ListTile(
        dense: true,
        contentPadding: EdgeInsets.zero,
        leading: Icon(kind.icon, color: actionColor),
        title: Text(row['name'], maxLines: 2, overflow: TextOverflow.ellipsis),
        subtitle: Text(
          '${tr(kind.label)} · ${_size(row['size'] as int? ?? 0)} · ${_date(_when(row))}',
        ),
        onTap: kind == AttachmentKind.photo
            ? () => preview(photos.indexOf(row))
            : null,
        trailing: IconButton(
          icon: const Icon(Icons.download_outlined),
          tooltip: isMongolian
              ? '${row['name']} файлыг татах'
              : 'Export ${row['name']}',
          onPressed: () => onExport(row),
        ),
      );
    }

    final multiple = files.where((r) => r['kind'] == 'cbct').toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (photos.isNotEmpty)
          SizedBox(
            height: 94,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(vertical: 6),
              scrollDirection: Axis.horizontal,
              itemCount: photos.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) => SizedBox(
                width: 104,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: InkWell(
                    onTap: () => preview(i),
                    child: PatientPhotoThumbnail(
                      store: store,
                      patientId: patientId,
                      file: photos[i],
                    ),
                  ),
                ),
              ),
            ),
          ),
        if (multiple.length > 1)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            leading: const Icon(
              Icons.document_scanner_outlined,
              color: actionColor,
            ),
            title: Text(
              isMongolian
                  ? '${multiple.length} DICOM файл'
                  : '${multiple.length} DICOM files',
            ),
            initiallyExpanded: false,
            children: [
              SizedBox(
                height: 212,
                child: ListView.builder(
                  primary: false,
                  itemCount: multiple.length,
                  itemBuilder: (_, i) => entry(multiple[i]),
                ),
              ),
            ],
          ),
        for (final row in files)
          if (multiple.length <= 1 || row['kind'] != 'cbct') entry(row),
      ],
    );
  }
}
