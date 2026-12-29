import 'dart:js_interop';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';

import 'scan_folder_model.dart';

@JS('oyudentScanFolders')
external _Folders? get _bridge;

extension type _Folders(JSObject _) implements JSObject {
  external bool get supported;
  external JSPromise<_Result<JSString?>> saved(String kind);
  external JSPromise<_Result<JSString?>> choose(String kind);
  external JSPromise<_Result<JSAny?>> forget(String kind);
  external JSPromise<_Result<JSArray<_Entry>>> files(
    String kind,
    JSFunction accepts,
    int maxItems,
    int maxDepth,
  );
}

extension type _Entry(JSObject _) implements JSObject {
  external String get path;
  external int get size;
  external int get modified;
  external JSPromise<_Result<JSAny?>> check();
  external JSPromise<_Result<JSUint8Array>> read();
}

extension type _Result<T extends JSAny?>(JSObject _) implements JSObject {
  external String? get error;
  external T get value;
}

Future<T> _unwrap<T extends JSAny?>(JSPromise<_Result<T>> promise) async {
  final response = await promise.toDart;
  if (response.error != null) {
    throw FormatException(switch (response.error) {
      'overlap' => 'Choose separate folders that do not overlap.',
      'limit' => 'Choose a smaller folder or a single study.',
      'changed' => 'This scan changed. Refresh the folder and try again.',
      _ => 'Choose the scan folder again.',
    });
  }
  return response.value;
}

class DeviceFolders implements ScanFolderStore {
  @override
  bool get supported => _bridge?.supported ?? false;

  @override
  Future<ScanLocation?> saved(ScanKind kind) async {
    if (!supported) return null;
    final name = await _unwrap(_bridge!.saved(kind.name));
    return name == null ? null : ScanLocation(name.toDart);
  }

  @override
  Future<ScanLocation?> choose(ScanKind kind) async {
    if (!supported) return null;
    final name = await _unwrap(_bridge!.choose(kind.name));
    return name == null ? null : ScanLocation(name.toDart);
  }

  @override
  Future<void> forget(ScanKind kind) async {
    if (_bridge != null) await _unwrap(_bridge!.forget(kind.name));
  }

  @override
  Future<List<ScanEntry>> files(ScanKind kind) async {
    if (!supported) {
      throw const FormatException('Choose the scan folder again.');
    }
    final entries = await _unwrap(
      _bridge!.files(
        kind.name,
        kind.accepts.toJS,
        maxFolderItems,
        maxFolderDepth,
      ),
    );
    return [
      for (final entry in entries.toDart)
        ScanEntry(
          path: entry.path,
          size: entry.size,
          modified: DateTime.fromMillisecondsSinceEpoch(entry.modified),
          open: () async {
            await _unwrap(entry.check());
            return _ScanFile(entry);
          },
        ),
    ];
  }
}

// A relative path identifies the selection but is never requested over HTTP.
// Read from the directory handle only after the user confirms the selection.
class _ScanFile extends XFile {
  _ScanFile(this._entry)
    : super(
        _entry.path,
        name: _entry.path.split('/').last,
        length: _entry.size,
        lastModified: DateTime.fromMillisecondsSinceEpoch(_entry.modified),
      );
  final _Entry _entry;

  @override
  Future<Uint8List> readAsBytes() async =>
      (await _unwrap(_entry.read())).toDart;

  @override
  Stream<Uint8List> openRead([int? start, int? end]) async* {
    yield Uint8List.sublistView(await readAsBytes(), start ?? 0, end);
  }
}
