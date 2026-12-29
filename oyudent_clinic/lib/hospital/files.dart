import 'dart:math';
import 'dart:typed_data';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'file_io.dart' if (dart.library.js_interop) 'file_web.dart' as platform;

String _checked(String key) {
  if (!RegExp(r'^[0-9a-f]{48}$').hasMatch(key)) {
    throw const FormatException('Invalid attachment.');
  }
  return key;
}

Future<String> saveLocalFile(Uint8List bytes) async {
  final random = Random.secure();
  final key = List.generate(
    24,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  await platform.save(key, bytes);
  return key;
}

Future<Uint8List> readLocalFile(String key) => platform.read(_checked(key));
Future<void> removeLocalFile(String key) => platform.remove(_checked(key));

Future<void> exportFile(String filename, Uint8List bytes) async {
  final name = filename.replaceAll(RegExp(r'[/\\:\x00-\x1f]'), '_');
  final data = XFile.fromData(
    bytes,
    name: name,
    mimeType: 'application/octet-stream',
  );
  if (kIsWeb) {
    await data.saveTo(name);
    return;
  }
  final destination = await getSaveLocation(suggestedName: name);
  if (destination != null) await data.saveTo(destination.path);
}
