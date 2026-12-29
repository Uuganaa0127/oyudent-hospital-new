import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/widgets.dart';

import 'camera_document.dart';
import 'gesture.dart';

bool get cameraSupported =>
    Platform.isWindows || Platform.isMacOS || Platform.isLinux;
const embeddedCamera = false;

/// Native desktop uses the system browser's camera permission prompt. No
/// files are served and only zone percentages or lifecycle signals return.
class CueBridge {
  CueBridge._(this._server, this._onSample, this._mn) {
    final rng = Random.secure();
    final ticket = base64Url.encode(List.generate(24, (_) => rng.nextInt(256)));
    url = Uri.http('127.0.0.1:${_server.port}', '/$ticket');
    _server.listen(_serve);
  }

  static Future<CueBridge> start(ValueChanged<String> onSample, bool mn) async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    return CueBridge._(server, onSample, mn);
  }

  final HttpServer _server;
  final ValueChanged<String> _onSample;
  final bool _mn;
  late final Uri url;
  bool _closed = false;

  Future<void> openCamera() async {
    final app = Platform.isWindows
        ? 'rundll32.exe'
        : Platform.isMacOS
        ? 'open'
        : 'xdg-open';
    await Process.start(app, [
      if (Platform.isWindows) 'url.dll,FileProtocolHandler',
      url.toString(),
    ], mode: ProcessStartMode.detached);
  }

  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    await _server.close(force: true);
  }

  Future<void> _serve(HttpRequest request) async {
    final response = request.response;
    String? sample;
    try {
      response.headers
        ..set('Cache-Control', 'no-store')
        ..set('Referrer-Policy', 'same-origin')
        ..set('Permissions-Policy', 'camera=(self), microphone=()')
        ..set(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        ..set('X-Content-Type-Options', 'nosniff');
      if (request.headers.value(HttpHeaders.hostHeader) != url.authority ||
          request.uri.toString() != url.path ||
          _closed) {
        response.statusCode = HttpStatus.notFound;
      } else if (request.method == 'GET') {
        response.headers.contentType = ContentType.html;
        response.write(cameraDocument(mn: _mn, embedded: false));
      } else if (request.method != 'POST') {
        response.statusCode = HttpStatus.methodNotAllowed;
      } else if (request.headers.value('Origin') != url.origin ||
          request.headers.contentType?.mimeType != 'text/plain') {
        response.statusCode = HttpStatus.forbidden;
      } else if (request.contentLength < 1 || request.contentLength > 11) {
        response.statusCode = HttpStatus.requestEntityTooLarge;
      } else {
        final value = await utf8
            .decodeStream(request)
            .timeout(const Duration(seconds: 2));
        if (const {'wait', 'error', 'stop'}.contains(value) ||
            ZoneSample.parse(value) != null) {
          sample = value;
          response.statusCode = HttpStatus.noContent;
        } else {
          response.statusCode = HttpStatus.badRequest;
        }
      }
    } catch (_) {
      response.statusCode = HttpStatus.badRequest;
    }
    try {
      await response.close();
      if (!_closed && sample != null) _onSample(sample);
    } on IOException {
      // Stop or browser closure during a request.
    }
  }
}

class CueCamera extends StatefulWidget {
  const CueCamera({super.key, required this.mn, required this.onSample});
  final bool mn;
  final ValueChanged<String> onSample;
  @override
  State<CueCamera> createState() => _CueCameraState();
}

class _CueCameraState extends State<CueCamera> {
  CueBridge? _bridge;
  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      final bridge = await CueBridge.start(widget.onSample, widget.mn);
      if (!mounted) {
        await bridge.close();
        return;
      }
      _bridge = bridge;
      await bridge.openCamera();
    } catch (_) {
      if (mounted) widget.onSample('error');
    }
  }

  @override
  void dispose() {
    _bridge?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Text(
        widget.mn
            ? 'Камерын цонхыг програмын хажууд байрлуулаад камер ашиглахыг зөвшөөрнө үү.'
            : 'Allow camera access in your browser. Keep its window visible beside HandCue.',
        textAlign: TextAlign.center,
        style: const TextStyle(color: Color(0xffffffff)),
      ),
    ),
  );
}
