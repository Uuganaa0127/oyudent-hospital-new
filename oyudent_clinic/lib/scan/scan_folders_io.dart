import 'dart:io';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'scan_folder_model.dart';

const _unavailable = FormatException('Choose the scan folder again.');
const _changed = FormatException(
  'This scan changed. Refresh the folder and try again.',
);
const _tooLarge = FormatException('Choose a smaller folder or a single study.');

String _comparePath(String path) =>
    Platform.isWindows || Platform.isMacOS ? path.toLowerCase() : path;

String _prefix(String path) => path.endsWith(Platform.pathSeparator)
    ? path
    : path + Platform.pathSeparator;

/// Preferences hold only the two selected paths. The file index stays in memory.
class DeviceFolders implements ScanFolderStore {
  DeviceFolders({Future<String?> Function()? pick})
    : _pick = pick ?? (() => getDirectoryPath(canCreateDirectories: false));

  final Future<String?> Function() _pick;
  late final _prefs = SharedPreferencesAsync();

  @override
  bool get supported =>
      Platform.isWindows || Platform.isMacOS || Platform.isLinux;

  String _key(ScanKind kind) => 'oyudent.scanFolder.${kind.name}';

  @override
  Future<ScanLocation?> saved(ScanKind kind) async {
    final path = await _prefs.getString(_key(kind));
    return path == null ? null : ScanLocation(path);
  }

  @override
  Future<ScanLocation?> choose(ScanKind kind) async {
    final selected = await _pick();
    if (selected == null) return null;
    final String root;
    try {
      if (await FileSystemEntity.type(selected, followLinks: false) !=
          FileSystemEntityType.directory) {
        throw _unavailable;
      }
      root = await Directory(selected).resolveSymbolicLinks();
    } on FileSystemException {
      throw _unavailable;
    }
    final other = await saved(
      kind == ScanKind.cbct ? ScanKind.oral : ScanKind.cbct,
    );
    if (other != null) {
      final a = _prefix(_comparePath(root));
      final b = _prefix(_comparePath(other.label));
      if (a.startsWith(b) || b.startsWith(a)) {
        throw const FormatException(
          'Choose separate folders that do not overlap.',
        );
      }
    }
    await _prefs.setString(_key(kind), root);
    return ScanLocation(root);
  }

  @override
  Future<void> forget(ScanKind kind) => _prefs.remove(_key(kind));

  @override
  Future<List<ScanEntry>> files(ScanKind kind) async {
    final root = (await saved(kind))?.label;
    if (root == null) throw _unavailable;
    final entries = <ScanEntry>[];
    var visited = 0;

    Future<void> visit(Directory folder, String prefix, int depth) async {
      if (depth > maxFolderDepth) throw _tooLarge;
      if (_comparePath(await folder.resolveSymbolicLinks()) !=
          _comparePath(folder.path)) {
        throw _unavailable;
      }
      await for (final item in folder.list(followLinks: false)) {
        if (++visited > maxFolderItems) throw _tooLarge;
        final name = item.path.split(Platform.pathSeparator).last;
        if (item is Directory) {
          await visit(item, '$prefix$name/', depth + 1);
        } else if (item is File && kind.accepts(name)) {
          final stat = await item.stat();
          if (stat.type != FileSystemEntityType.file) continue;
          Future<FileStat> verify() async {
            if ((await saved(kind))?.label != root) throw _unavailable;
            try {
              final now = await item.stat();
              if (now.type != FileSystemEntityType.file ||
                  now.modified != stat.modified ||
                  now.size != stat.size ||
                  _comparePath(await item.resolveSymbolicLinks()) !=
                      _comparePath(item.path)) {
                throw _changed;
              }
              return now;
            } on FileSystemException {
              throw _changed;
            }
          }

          entries.add(
            ScanEntry(
              path: '$prefix$name',
              size: stat.size,
              modified: stat.modified,
              open: () async {
                await verify();
                return _ScanFile(item.path, verify);
              },
            ),
          );
        }
      }
    }

    try {
      await visit(Directory(root), '', 0);
    } on FileSystemException {
      throw _unavailable;
    }
    if ((await saved(kind))?.label != root) throw _unavailable;
    return entries;
  }
}

// A patient confirmation dialog can stay open while the scanner is writing.
// Verify the chosen version again immediately before and after reading it.
class _ScanFile extends XFile {
  _ScanFile(super.path, this._verify);
  final Future<FileStat> Function() _verify;

  @override
  Future<int> length() async => (await _verify()).size;

  @override
  Future<Uint8List> readAsBytes() async {
    await _verify();
    try {
      final bytes = await super.readAsBytes();
      await _verify();
      return bytes;
    } on FileSystemException {
      throw _changed;
    }
  }
}
