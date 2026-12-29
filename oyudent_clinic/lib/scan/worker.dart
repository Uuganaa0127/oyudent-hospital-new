import 'dart:async';
import 'dart:io';
import 'dart:isolate';

import 'native.dart';
import 'native_learning.dart';

typedef StudyInfo = ({
  List<int> dims,
  List<String> planes,
  double min,
  double max,
  double threshold,
  double center,
  double window,
  bool demo,
});
typedef ViewRequest = ({
  int width,
  int height,
  int view,
  int index,
  double center,
  double window,
  double yaw,
  double pitch,
  double zoom,
  bool preview,
  double threshold,
});
typedef Frame = ({int triangles, TransferableTypedData bytes});

// Each open route has one worker. The worker owns the native handle and reads
// commands in order. In particular, close is queued behind any in-flight render.
class ScanWorker {
  final _inbox = ReceivePort();
  final _ready = Completer<SendPort>();
  final _pending = <int, Completer<Object?>>{};
  int _sequence = 0;
  bool _closed = false;
  ScanWorker() {
    _inbox.listen((message) {
      if (message is SendPort) {
        _ready.complete(message);
        if (_closed) message.send(null);
      } else if (message is (int, Object?, String?)) {
        final (id, value, error) = message;
        final task = _pending.remove(id);
        if (error == null) {
          task?.complete(value);
        } else {
          task?.completeError(FormatException(error));
        }
      } else {
        _end();
      }
    });
    Isolate.spawn(
      _serve,
      _inbox.sendPort,
      onExit: _inbox.sendPort,
      onError: _inbox.sendPort,
      debugName: 'Oyudent scan CPU',
    ).then<void>((_) {}, onError: (Object _) => _end());
  }
  void _end() {
    _closed = true;
    const error = FormatException(
      'The scan engine stopped. Reopen the viewer.',
    );
    if (!_ready.isCompleted) _ready.completeError(error);
    for (final task in _pending.values) {
      task.completeError(error);
    }
    _pending.clear();
    _inbox.close();
  }

  Future<T> _send<T>(String kind, Object? payload) async {
    final port = await _ready.future;
    if (_closed) throw const FormatException('This scan session is closed.');
    final id = ++_sequence;
    final task = _pending[id] = Completer<Object?>();
    port.send((id, kind, payload));
    return (await task.future) as T;
  }

  Future<StudyInfo> open(List<String> paths, {bool demo = false}) =>
      _send('open', (paths, demo));
  Future<ThresholdFeatures> features() => _send('features', null);
  Future<Frame> frame(ViewRequest request) => _send('render', request);
  void dispose() {
    if (_closed) return;
    _closed = true;
    if (_ready.isCompleted) _ready.future.then((port) => port.send(null));
  }
}

Future<void> _serve(SendPort client) async {
  final commands = ReceivePort();
  CpuStudy? study;
  double? built;
  int triangles = 0;
  client.send(commands.sendPort);
  try {
    await for (final message in commands) {
      if (message == null) break;
      final (id, kind, payload) = message as (int, String, Object?);
      try {
        Object result;
        switch (kind) {
          case 'open':
            final (paths, demo) = payload as (List<String>, bool);
            // Commit only after a complete, validated import. A bad file
            // must leave the current study and its controls intact.
            final next = CpuStudy.open(paths);
            study?.dispose();
            study = next;
            built = null;
            final v = next.volume;
            const names = ['Axial', 'Coronal', 'Sagittal'];
            final planes = List.generate(3, (i) {
              final axis = v.basis[2 - i].map((d) => d.abs()).toList();
              final length = axis.reduce((a, b) => a + b);
              final dominant = axis.reduce((a, b) => a > b ? a : b);
              final name = names[2 - axis.indexOf(dominant)];
              return dominant < length * .999 ? '$name · oblique' : name;
            });
            result = (
              dims: v.dims,
              planes: planes,
              min: v.min,
              max: v.max,
              threshold: demo ? 555.0 : v.threshold,
              center: demo ? 525.0 : (v.windowHigh + v.windowLow) / 2,
              window: demo ? 3072.0 : v.windowHigh - v.windowLow,
              demo: demo,
            );
          case 'features':
            result = thresholdFeatures(study!.volume);
          case 'render':
            final r = payload as ViewRequest;
            if (r.view == 0 && built != r.threshold) {
              built = null;
              triangles = study!.rebuild(r.threshold);
              built = r.threshold;
            }
            final pixels = study!.pixels(
              width: r.width,
              height: r.height,
              view: r.view,
              index: r.index,
              center: r.center,
              window: r.window,
              yaw: r.yaw,
              pitch: r.pitch,
              zoom: r.zoom,
              preview: r.preview,
            );
            result = (
              triangles: triangles,
              bytes: TransferableTypedData.fromList([pixels]),
            );
          default:
            throw const FormatException('Unsupported viewer request.');
        }
        client.send((id, result, null));
      } on FormatException catch (e) {
        client.send((id, null, e.message));
      } on FileSystemException {
        client.send((
          id,
          null,
          'Unable to read the selected files. Check file access.',
        ));
      } catch (_) {
        client.send((
          id,
          null,
          'Unable to process this scan. Check the file format and engine installation.',
        ));
      }
    }
  } finally {
    study?.dispose();
    commands.close();
  }
}
