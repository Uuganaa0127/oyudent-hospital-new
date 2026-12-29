import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../design.dart';
import '../l10n/language.dart';
import 'smile_model.dart';

bool get canCapture =>
    Platform.isWindows || Platform.isMacOS || Platform.isLinux;

/// A temporary, single-use loopback bridge to the system browser. The camera
/// and MediaPipe runtime do not need a permanent listener or a Flutter plugin.
class SmileBridge {
  final String _secret = List.generate(
    24,
    (_) => _random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  static final _random = Random.secure();
  final _result = Completer<SmileInput?>();
  Future<SmileInput?> get result => _result.future;
  HttpServer? _server;
  Timer? _timer;
  bool _closed = false;
  bool _accepting = false;

  Future<Uri> start() async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    if (_closed) {
      await server.close(force: true);
      throw StateError('Closed');
    }
    _server = server;
    final base = Uri(
      scheme: 'http',
      host: server.address.address,
      port: server.port,
      path: '/$_secret/',
    );
    _timer = Timer(const Duration(minutes: 3), close);
    server.listen((req) => _serve(req, base), onError: (_) => close());
    return base.replace(queryParameters: {'lang': isMongolian ? 'mn' : 'en'});
  }

  Future<void> _serve(HttpRequest req, Uri base) async {
    final response = req.response;
    response.headers
      ..set(HttpHeaders.cacheControlHeader, 'no-store')
      ..set('Permissions-Policy', 'camera=(self), microphone=()')
      ..set('X-Frame-Options', 'DENY')
      ..set('X-Content-Type-Options', 'nosniff');
    bool finish = false;
    SmileInput? photo;
    try {
      final path = req.uri.path;
      if (_closed ||
          req.headers.value('host') != base.authority ||
          !path.startsWith(base.path)) {
        response.statusCode = 403;
        return;
      }
      final route = path.substring(base.path.length);
      if (req.method == 'GET') {
        if (route == 'ping') {
          response.statusCode = 204;
          return;
        }
        const types = {
          'model/vision_bundle.js': 'application/javascript',
          'model/vision_wasm_internal.js': 'application/javascript',
          'model/vision_wasm_internal.wasm': 'application/wasm',
          'model/face_landmarker.task': 'application/octet-stream',
        };
        if (route.isEmpty) {
          response.headers.contentType = ContentType.html;
          response.write(
            await rootBundle.loadString('lib/smile/smile_camera.html'),
          );
        } else if (types.containsKey(route)) {
          response.headers.contentType = ContentType.parse(types[route]!);
          final data = await rootBundle.load(
            'web/jaw/vendor/mediapipe/${route.substring(6)}',
          );
          response.add(Uint8List.sublistView(data));
        } else {
          response.statusCode = 404;
        }
        return;
      }
      if (req.method != 'POST' ||
          req.headers.value('origin') != base.origin ||
          _accepting) {
        response.statusCode = 403;
        return;
      }
      if (route == 'cancel') {
        finish = true;
      } else if (route == 'capture' &&
          req.headers.contentType?.mimeType == 'image/jpeg' &&
          req.contentLength > 0 &&
          req.contentLength <= smilePhotoLimit) {
        _accepting = true;
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in req.timeout(const Duration(seconds: 10))) {
          bytes.add(chunk);
        }
        if (bytes.length != req.contentLength) throw const FormatException();
        photo = SmileInput.capture(
          bytes.takeBytes(),
          req.headers.value('x-smile-fit') ?? '',
        );
        finish = true;
      } else {
        response.statusCode = 400;
      }
    } catch (_) {
      response.statusCode = 400;
      _accepting = false;
    } finally {
      try {
        await response.close();
      } catch (_) {}
      if (finish && !_closed) {
        _result.complete(photo);
        close();
      }
    }
  }

  void close() {
    if (_closed) return;
    _closed = true;
    _timer?.cancel();
    _server?.close(force: true);
    if (!_result.isCompleted) _result.complete(null);
  }
}

class SmileCapture extends StatefulWidget {
  final ValueChanged<SmileInput?> onResult;
  const SmileCapture({super.key, required this.onResult});
  @override
  State<SmileCapture> createState() => _SmileCaptureState();
}

class _SmileCaptureState extends State<SmileCapture> {
  final bridge = SmileBridge();
  bool failed = false;

  @override
  void initState() {
    super.initState();
    _open();
  }

  Future<void> _open() async {
    try {
      final url = (await bridge.start()).toString();
      if (!mounted) return;
      final process = await Process.start(
        Platform.isWindows
            ? 'rundll32.exe'
            : Platform.isMacOS
            ? 'open'
            : 'xdg-open',
        [if (Platform.isWindows) 'url.dll,FileProtocolHandler', url],
        mode: ProcessStartMode.detached,
      );
      if (process.pid <= 0) throw StateError('Browser unavailable');
      final photo = await bridge.result;
      if (mounted) widget.onResult(photo);
    } catch (_) {
      bridge.close();
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    bridge.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            failed ? Icons.error_outline : Icons.open_in_browser_rounded,
            size: 44,
            color: actionColor,
          ),
          const SizedBox(height: 18),
          Text(
            failed
                ? (isMongolian
                      ? 'Хөтөч нээгдсэнгүй'
                      : 'The browser could not open')
                : (isMongolian
                      ? 'Хөтчөөс зураг аваарай'
                      : 'Continue in the camera tab'),
            style: title(22),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 10),
          Text(
            isMongolian
                ? 'Камер нээгдэхгүй бол буцаж, файл сонгоно уу.'
                : 'The camera uses a temporary local browser tab. You can also go back and open a file.',
            style: caption,
            textAlign: TextAlign.center,
          ),
        ],
      ),
    ),
  );
}
