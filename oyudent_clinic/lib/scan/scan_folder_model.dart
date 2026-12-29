import 'package:file_selector/file_selector.dart';

const maxFolderItems = 40000;
const maxFolderDepth = 10;
const _mib = 1024 * 1024;
const scanCaseLimit = 256 * _mib;

enum ScanSlot {
  cbct('CBCT'),
  upper('Upper scan'),
  lower('Lower scan'),
  lab('STL');

  const ScanSlot(this.label);
  final String label;
  ScanKind get kind => this == cbct ? ScanKind.cbct : ScanKind.oral;
}

enum ScanKind {
  cbct,
  oral;

  bool accepts(String filename) {
    final dot = filename.lastIndexOf('.');
    if (dot < 1) return false;
    final ext = filename.substring(dot + 1).toLowerCase();
    return this == cbct
        ? const {'dcm', 'dicom', 'zip'}.contains(ext)
        : const {'stl', 'ply', 'obj'}.contains(ext);
  }
}

class ScanLocation {
  const ScanLocation(this.label, {this.temporary = false});
  final String label;
  final bool temporary;
}

class ScanEntry {
  const ScanEntry({
    required this.path,
    required this.size,
    required this.modified,
    required this.open,
  });
  final String path;
  final int size;
  final DateTime modified;
  final Future<XFile> Function() open;

  String get filename => path.split('/').last;
  String get extension => filename.split('.').last.toLowerCase();
}

abstract interface class ScanFolderStore {
  bool get supported;
  Future<ScanLocation?> saved(ScanKind kind);
  Future<ScanLocation?> choose(ScanKind kind);
  Future<void> forget(ScanKind kind);
  Future<List<ScanEntry>> files(ScanKind kind);
}

/// A selection is one mesh, one archive, or the loose DICOM files directly
/// inside a single directory. The viewer checks series identity and geometry.
class ScanBatch {
  ScanBatch(this.path, this.entries)
    : size = entries.fold<int>(0, (sum, e) => sum + e.size),
      modified = entries
          .map((e) => e.modified)
          .reduce((a, b) => a.isAfter(b) ? a : b);
  final String path;
  final List<ScanEntry> entries;
  final int size;
  final DateTime modified;

  bool matches(String query) =>
      query.isEmpty ||
      path.toLowerCase().contains(query) ||
      entries.any((e) => e.filename.toLowerCase().contains(query));

  void validate(ScanSlot slot) {
    if (slot == ScanSlot.lab && (size <= 0 || size > 100 * _mib)) {
      throw const FormatException('Select an STL up to 100 MiB.');
    }
    if (entries.any((e) => e.size <= 0 || e.size > 128 * _mib)) {
      throw const FormatException(
        'Each file must contain data and be at most 128 MiB.',
      );
    }
    if (size > scanCaseLimit || entries.length > 32768) {
      throw const FormatException('Choose up to 256 MiB and 32,768 files.');
    }
  }

  Future<List<XFile>> open(ScanSlot slot) async {
    validate(slot);
    final result = <XFile>[];
    for (final e in entries) {
      final file = await e.open();
      if (file.name != e.filename || await file.length() != e.size) {
        throw const FormatException(
          'This scan changed. Refresh the folder and try again.',
        );
      }
      result.add(file);
    }
    return result;
  }
}

List<ScanBatch> scanBatches(ScanSlot slot, Iterable<ScanEntry> files) {
  final results = <ScanBatch>[];
  final folders = <String, List<ScanEntry>>{};
  for (final file in files) {
    if (!slot.kind.accepts(file.filename)) continue;
    if (slot == ScanSlot.lab && file.extension != 'stl') continue;
    if (slot == ScanSlot.cbct && file.extension != 'zip') {
      final slash = file.path.lastIndexOf('/');
      final parent = slash < 0 ? '' : file.path.substring(0, slash);
      (folders[parent] ??= []).add(file);
    } else {
      results.add(ScanBatch(file.path, [file]));
    }
  }
  folders.forEach((path, files) {
    files.sort((a, b) => a.filename.compareTo(b.filename));
    results.add(ScanBatch(files.length == 1 ? files.first.path : path, files));
  });
  results.sort((a, b) {
    final order = b.modified.compareTo(a.modified);
    return order == 0 ? a.path.compareTo(b.path) : order;
  });
  return results;
}
