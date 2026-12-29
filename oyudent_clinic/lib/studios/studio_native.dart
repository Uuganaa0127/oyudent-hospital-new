import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../scan/case_file.dart';
import '../l10n/language.dart';

/// A single, time-limited source per window. The opaque endpoint serves
/// only the chosen bundle and unnamed scans. Never expose a directory.
class StudioServer {
  StudioServer(this.asset, this.files);
  final String asset;
  final List<CaseFile> files;
  HttpServer? _server;
  Timer? _timer;
  final _issued = <String>{};
  bool _closed = false;
  Future<Uri> start() async {
    final token = base64Url.encode(List.generate(24, (_) => _rng.nextInt(256)));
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
      path: '/$token/',
    );
    _timer = Timer(const Duration(minutes: 3), close);
    server.listen((req) => _serve(req, base), onError: (_) => close());
    return files.isEmpty ? base : base.replace(fragment: 'case');
  }

  static final _rng = Random.secure();
  Future<void> _serve(HttpRequest req, Uri base) async {
    final res = req.response;
    res.headers
      ..set('Cache-Control', 'no-store')
      ..set('Referrer-Policy', 'no-referrer')
      ..set('X-Frame-Options', 'DENY')
      ..set('X-Content-Type-Options', 'nosniff')
      ..set('Cross-Origin-Resource-Policy', 'same-origin')
      ..set('Permissions-Policy', 'camera=(self), microphone=()');
    try {
      final origin = req.headers.value('origin');
      final site = req.headers.value('sec-fetch-site');
      if (_closed ||
          req.method != 'GET' ||
          req.headers.value('host') != base.authority ||
          (origin != null && origin != base.origin) ||
          !req.uri.path.startsWith(base.path) ||
          req.uri.hasQuery) {
        res.statusCode = 403;
        return;
      }
      final path = req.uri.path.substring(base.path.length);
      if (path.isNotEmpty &&
          (site != 'same-origin' ||
              req.headers.value('sec-fetch-mode') == 'navigate')) {
        res.statusCode = 403;
        return;
      }
      if (!_issued.add(path)) {
        res.statusCode = 410;
        return;
      }
      if (path.isEmpty) {
        res.headers.contentType = ContentType.html;
        final raw = await rootBundle.load(asset);
        if (files.isEmpty) {
          res.add(Uint8List.sublistView(raw));
        } else {
          final html = utf8.decode(Uint8List.sublistView(raw));
          res.write(
            html
                .replaceFirst("connect-src 'none'", "connect-src 'self'")
                .replaceFirst("connect-src blob:", "connect-src 'self' blob:"),
          );
        }
      } else if (path == 'manifest' && files.isNotEmpty) {
        res.headers.contentType = ContentType.json;
        res.write(
          jsonEncode([
            for (final f in files) {'kind': f.kind, 'ext': f.ext},
          ]),
        );
      } else {
        final i = path.startsWith('file/')
            ? int.tryParse(path.substring(5))
            : null;
        if (i == null || i < 0 || i >= files.length || path != 'file/$i') {
          res.statusCode = 404;
          return;
        }
        res.headers.contentType = ContentType.binary;
        res.add(files[i].bytes);
      }
    } catch (_) {
      try {
        res.statusCode = 500;
      } on StateError {
        // A closed viewer may interrupt an already started response.
      }
    } finally {
      try {
        await res.close();
      } catch (_) {
        /* window closed */
      }
    }
  }

  Future<void> close() async {
    _closed = true;
    _timer?.cancel();
    await _server?.close(force: true);
  }
}

class StudioPage extends StatefulWidget {
  const StudioPage({
    super.key,
    required this.title,
    required this.studio,
    required this.files,
  });
  final String title, studio;
  final List<CaseFile> files;
  @override
  State<StudioPage> createState() => _StudioPageState();
}

class _StudioPageState extends State<StudioPage> {
  StudioServer? server;
  Process? viewer;
  bool failed = false, ready = false;
  @override
  void initState() {
    super.initState();
    _launch();
  }

  Future<void> _launch() async {
    final active = StudioServer(
      'assets/studios/${widget.studio}.html',
      widget.files,
    );
    server = active;
    try {
      final link = (await active.start()).toString();
      if (!mounted) return;
      final host = File.fromUri(
        File(
          Platform.resolvedExecutable,
        ).parent.uri.resolve('studios/StudioHost.exe'),
      );
      if (Platform.isWindows && host.existsSync()) {
        final p = await Process.start(host.path, [
          link,
          widget.studio,
        ], workingDirectory: host.parent.path);
        if (!mounted) {
          p.kill();
          return;
        }
        viewer = p;
        setState(() => ready = true);
        final exit = await p.exitCode;
        if (!mounted) return;
        viewer = null;
        if (exit == 0) {
          Navigator.pop(context);
          return;
        }
        throw StateError('Studio closed');
      }
      final result = await Process.run(
        Platform.isWindows
            ? 'rundll32.exe'
            : Platform.isMacOS
            ? '/usr/bin/open'
            : 'xdg-open',
        [if (Platform.isWindows) 'url.dll,FileProtocolHandler', link],
      );
      if (result.exitCode != 0) throw StateError('Launch failed');
      if (mounted) setState(() => ready = true);
    } catch (_) {
      await active.close();
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    viewer?.kill();
    server?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (!ready && !failed)
              const CircularProgressIndicator()
            else
              Icon(
                failed ? Icons.error_outline : Icons.view_in_ar_rounded,
                size: 56,
              ),
            const SizedBox(height: 20),
            Text(
              widget.title,
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 10),
            Text(
              failed
                  ? (isMongolian
                        ? 'Програм нээгдсэнгүй. Цонхыг хааж дахин оролдоно уу.'
                        : 'Could not open the studio. Close this screen and try again.')
                  : (isMongolian
                        ? 'Зөвхөн сургалтын зориулалттай. Хаахаасаа өмнө ажлаа хадгална уу.'
                        : 'Local teaching window. Save your work before closing the studio.'),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            OutlinedButton(
              onPressed: () => Navigator.pop(context),
              child: Text(
                isMongolian ? 'Эмнэлэг рүү буцах' : 'Return to hospital',
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
