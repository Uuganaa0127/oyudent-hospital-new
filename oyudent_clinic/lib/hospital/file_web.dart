import 'dart:async';
import 'dart:js_interop';
import 'dart:typed_data';
import 'package:web/web.dart' as web;

const _error = FormatException(
  'Browser storage unavailable or full. Check available space.',
);
Future<web.IDBDatabase> _open() {
  final c = Completer<web.IDBDatabase>();
  final request = web.window.indexedDB.open('oyudent-case-files', 1);
  request.onupgradeneeded = ((web.Event _) {
    (request.result as web.IDBDatabase).createObjectStore('attachments');
  }).toJS;
  request.onsuccess = ((web.Event _) {
    c.complete(request.result as web.IDBDatabase);
  }).toJS;
  request.onerror = ((web.Event _) {
    c.completeError(_error);
  }).toJS;
  return c.future;
}

Future<JSAny?> _run(
  bool write,
  web.IDBRequest Function(web.IDBObjectStore) command,
) async {
  final db = await _open();
  try {
    final done = Completer<JSAny?>();
    final transaction = db.transaction(
      'attachments'.toJS,
      write ? 'readwrite' : 'readonly',
    );
    final request = command(transaction.objectStore('attachments'));
    transaction.oncomplete = ((web.Event _) {
      done.complete(request.result);
    }).toJS;
    transaction.onabort = ((web.Event _) {
      done.completeError(_error);
    }).toJS;
    return await done.future;
  } finally {
    db.close();
  }
}

Future<void> save(String key, Uint8List bytes) async {
  await _run(true, (s) => s.add(bytes.toJS, key.toJS));
}

Future<Uint8List> read(String key) async {
  final value = await _run(false, (s) => s.get(key.toJS));
  if (value == null) throw const FormatException('The attachment is missing.');
  return (value as JSUint8Array).toDart;
}

Future<void> remove(String key) async {
  await _run(true, (s) => s.delete(key.toJS));
}
