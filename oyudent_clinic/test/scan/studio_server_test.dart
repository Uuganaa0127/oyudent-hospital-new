import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/studio_server.dart';

// The widget binding normally replaces all HTTP calls with 400s. Use a real
// client for these loopback tests without changing the global override.
class _Loopback extends HttpOverrides {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late StudioServer studio;
  late HttpClient client;

  setUp(() async {
    studio = await StudioServer.start();
    addTearDown(studio.close);
    client = _Loopback().createHttpClient(null)..findProxy = (_) => 'DIRECT';
    addTearDown(() => client.close(force: true));
  });

  Future<HttpClientResponse> request(
    String path, {
    String method = 'GET',
    String? host,
  }) async {
    final req = await client.openUrl(method, studio.url.resolve(path));
    if (host != null) req.headers.set('Host', host);
    return req.close();
  }

  test(
    'Jaw Studio serves the real workspace, all scripts and local worker assets',
    () async {
      expect(studio.url.host, '127.0.0.1');
      final response = await request('index.html');
      expect(response.statusCode, HttpStatus.ok);
      expect(response.headers.contentType?.mimeType, 'text/html');
      expect(
        response.headers.value('Content-Security-Policy'),
        contains("connect-src 'none'"),
      );
      final page = await utf8.decodeStream(response);
      for (final id in [
        'studioOpen',
        'standard',
        'scans',
        'upperFile',
        'lowerFile',
        'slice0',
        'slice1',
        'slice2',
        'scene',
      ]) {
        expect(page, contains('id="$id"'));
      }
      final scripts = RegExp(
        r'<script[^>]+src="([^"]+)"',
      ).allMatches(page).map((m) => m[1]!);
      expect(
        scripts,
        containsAll([
          'studio.js',
          'oral.js',
          'engine-wasm.js',
          'jaw-tracking.js',
          'jaw-replay.js',
          'case-import.js',
          'studio-navigation.js',
          'rim-launch.js',
        ]),
      );
      final styles = RegExp(
        r'<link[^>]+href="([^"]+\.css)"',
      ).allMatches(page).map((m) => m[1]!);
      expect(styles, contains('style.css'));
      final resources = {
        for (final name in scripts) name: 'text/javascript',
        for (final name in styles) name: 'text/css',
        'rim.html': 'text/html',
        'rim.css': 'text/css',
        'rim-geometry.js': 'text/javascript',
        'rim.js': 'text/javascript',
        'rim-front.png': 'image/png',
        'rim-profile.png': 'image/png',
        'bite-worker.js': 'text/javascript',
        'jaw-tracking-worker.js': 'text/javascript',
        'jaw-motion.js': 'text/javascript',
        'vendor/mediapipe/vision_bundle.js': 'text/javascript',
        'vendor/mediapipe/vision_wasm_internal.js': 'text/javascript',
        'vendor/mediapipe/vision_wasm_internal.wasm': 'application/wasm',
        'vendor/mediapipe/face_landmarker.task': 'application/octet-stream',
        'examples/upper.stl': 'model/stl',
        'examples/lower.stl': 'model/stl',
      };
      for (final entry in resources.entries) {
        final result = await request(entry.key, method: 'HEAD');
        expect(result.statusCode, HttpStatus.ok, reason: entry.key);
        expect(
          result.headers.contentType?.mimeType,
          entry.value,
          reason: entry.key,
        );
        expect(result.contentLength, greaterThan(0), reason: entry.key);
        expect(await result.isEmpty, isTrue);
      }
    },
  );

  test(
    'Jaw Studio takes the clinic language without changing the case URL',
    () async {
      final mn = await StudioServer.start(mongolian: true);
      addTearDown(mn.close);
      final url = mn.url.resolve('index.html#case');
      expect(url.query, isEmpty);
      final response = await (await client.getUrl(url)).close();
      final page = await utf8.decodeStream(response);
      expect(page, contains('<html lang="mn">'));
      expect(page, contains('src="mn.js"'));
      final english = await utf8.decodeStream(await request('index.html'));
      expect(english, contains('<html lang="en">'));
    },
  );

  test('Only shipped assets can be read through the local origin', () async {
    for (final path in [
      '../assets/scan/demo.zip',
      'vendor/%2e%2e/%2e%2e/AssetManifest.bin',
      'vendor/..%2F..%2Fprivate.js',
      'unknown.js',
      'index.html?chart=1',
      '/segment',
    ]) {
      final result = await request(path);
      expect(result.statusCode, HttpStatus.notFound, reason: path);
      expect(await result.isEmpty, isTrue);
    }
    final wrongHost = await request('index.html', host: 'other.test');
    expect(wrongHost.statusCode, HttpStatus.forbidden);
    await wrongHost.drain<void>();
    final upload = await request('index.html', method: 'POST');
    expect(upload.statusCode, HttpStatus.methodNotAllowed);
    await upload.drain<void>();
  });

  test(
    'Concurrent workspaces bind distinct ports and close independently',
    () async {
      final second = await StudioServer.start();
      expect(second.url.port, isNot(studio.url.port));
      await second.close();
      final first = await request('index.html');
      expect(first.statusCode, HttpStatus.ok);
      await first.drain<void>();
    },
  );
}
