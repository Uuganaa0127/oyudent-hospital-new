import 'dart:io';
import 'dart:typed_data';

File _file(String key) {
  final home = Platform.isWindows
      ? Platform.environment['LOCALAPPDATA']
      : Platform.environment['HOME'];
  if (home == null) {
    throw const FormatException('Application storage is unavailable.');
  }
  final base = Platform.isMacOS ? '$home/Library/Application Support' : home;
  return File('$base/.oyudent/attachments/$key');
}

Future<void> save(String key, Uint8List bytes) async {
  final f = _file(key);
  await f.parent.create(recursive: true);
  await f.create(exclusive: true);
  try {
    await f.writeAsBytes(bytes, flush: true);
  } catch (_) {
    await f.delete();
    rethrow;
  }
}

Future<Uint8List> read(String key) => _file(key).readAsBytes();
Future<void> remove(String key) async {
  final f = _file(key);
  if (await f.exists()) await f.delete();
}
