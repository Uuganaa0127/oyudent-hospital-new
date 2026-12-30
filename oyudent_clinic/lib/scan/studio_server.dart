import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';

/// A loopback origin gives WebKit access to local workers, WebAssembly and
/// on-demand camera controls. The server has no file-system or study endpoints.
final class StudioServer {
  StudioServer._(this._server, this._bundle, this._assets, this._mongolian)
    : url = Uri.http('127.0.0.1:${_server.port}', '/index.html');

  static const _root = 'web/jaw/';
  static const _types = {
    'html': 'text/html; charset=utf-8',
    'js': 'text/javascript; charset=utf-8',
    'css': 'text/css; charset=utf-8',
    'png': 'image/png',
    'wasm': 'application/wasm',
    'task': 'application/octet-stream',
    'stl': 'model/stl',
  };

  final HttpServer _server;
  final AssetBundle _bundle;
  final Set<String> _assets;
  final Uri url;
  final bool _mongolian;

  static Future<StudioServer> start({
    AssetBundle? bundle,
    bool mongolian = false,
  }) async {
    final source = bundle ?? rootBundle;
    final manifest = await AssetManifest.loadFromAssetBundle(source);
    final assets = manifest
        .listAssets()
        .where((key) => key.startsWith(_root))
        .toSet();
    if (!assets.contains('${_root}index.html')) {
      throw StateError('Jaw Studio assets are missing from this build.');
    }

    // Prefer the same origin for opt-in IndexedDB storage. Never connect to an
    // existing listener, even when it belongs to another clinic window.
    HttpServer server;
    try {
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 48776);
    } on SocketException {
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    }
    final studio = StudioServer._(server, source, assets, mongolian);
    server.listen(studio._serve);
    return studio;
  }

  Future<void> _serve(HttpRequest request) async {
    final response = request.response;
    try {
      response.headers
        ..set('X-Content-Type-Options', 'nosniff')
        ..set('Cache-Control', 'no-store')
        ..set('Cross-Origin-Resource-Policy', 'same-origin')
        ..set('Referrer-Policy', 'no-referrer');

      final uri = request.uri;
      final hosts = request.headers[HttpHeaders.hostHeader];
      final key = uri.path.startsWith('/')
          ? '$_root${uri.path.substring(1)}'
          : '';
      final mime = _types[key.split('.').last];
      if (hosts == null || hosts.length != 1 || hosts.single != url.authority) {
        response.statusCode = HttpStatus.forbidden;
      } else if (request.method != 'GET' && request.method != 'HEAD') {
        response.statusCode = HttpStatus.methodNotAllowed;
        response.headers.set('Allow', 'GET, HEAD');
      } else if (uri.hasAuthority ||
          uri.hasQuery ||
          uri.hasScheme ||
          uri.hasFragment ||
          mime == null ||
          !_assets.contains(key)) {
        response.statusCode = HttpStatus.notFound;
      } else {
        // The document never sends data. The separate tracking worker can
        // fetch its bundled face model and Wasm runtime on this origin.
        if (uri.path == '/index.html') {
          response.headers
            ..set(
              'Content-Security-Policy',
              "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
                  "style-src 'self' 'unsafe-inline'; worker-src 'self'; "
                  "media-src 'self' blob:; connect-src 'none'; base-uri 'none'; "
                  "object-src 'none'; form-action 'none'; frame-ancestors 'none'",
            )
            ..set(
              'Permissions-Policy',
              'camera=(self), microphone=(), geolocation=()',
            );
        } else if (uri.path.endsWith('-worker.js')) {
          response.headers.set('Content-Security-Policy', "connect-src 'self'");
        }
        final ByteData data;
        try {
          if (_mongolian && uri.path == '/index.html') {
            // Keep the exact URL required by the native case-transfer bridge.
            final html = await _bundle.loadString(key);
            data = ByteData.sublistView(
              utf8.encode(
                html.replaceFirst('<html lang="en">', '<html lang="mn">'),
              ),
            );
          } else {
            data = await _bundle.load(key);
          }
        } catch (_) {
          // Never expose local asset details to the client.
          response.statusCode = HttpStatus.internalServerError;
          return;
        }
        response.headers.set(HttpHeaders.contentTypeHeader, mime);
        response.contentLength = data.lengthInBytes;
        if (request.method == 'GET') {
          response.add(
            data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
          );
        }
      }
    } finally {
      try {
        await response.close();
      } on IOException {
        // The view may have closed while a large model was loading.
      }
    }
  }

  Future<void> close() async {
    await _server.close(force: true);
  }
}
