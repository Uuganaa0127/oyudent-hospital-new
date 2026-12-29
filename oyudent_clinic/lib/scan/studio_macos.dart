import '../l10n/language.dart';
import 'case_file.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'studio_server.dart';

/// Opens the bundled site within the Flutter window. Its loopback listener
/// exists only for the lifetime of this particular scan route.
class MacStudio extends StatefulWidget {
  const MacStudio({super.key, this.files = const [], this.tracking = false});
  final List<CaseFile> files;
  final bool tracking;

  // Keep the native URL free of identifiers. WebKit selects #case or #camera
  // from these explicit flags before the viewer's example loader runs.
  Object creationParams(Uri url) => files.isEmpty && !tracking
      ? url.toString()
      : {
          'url': url.toString(),
          'files': files.map((f) => f.asMap()).toList(),
          'tracking': tracking,
        };

  @override
  State<MacStudio> createState() => _MacStudioState();
}

class _MacStudioState extends State<MacStudio> {
  StudioServer? _server;
  MethodChannel? _camera;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      final studio = await StudioServer.start(mongolian: isMongolian);
      if (!mounted) {
        await studio.close();
        return;
      }
      setState(() => _server = studio);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  void dispose() {
    _camera?.setMethodCallHandler(null);
    unawaited(_server?.close());
    super.dispose();
  }

  void _onViewCreated(int id) {
    if (!mounted || !widget.tracking || widget.files.isNotEmpty) return;
    _camera?.setMethodCallHandler(null);
    _camera = MethodChannel('oyudent/jaw-studio/$id')
      ..setMethodCallHandler((call) async {
        if (call.method == 'cameraClosed' &&
            mounted &&
            ModalRoute.isCurrentOf(context) == true) {
          Navigator.of(context).pop();
        }
      });
  }

  @override
  Widget build(BuildContext context) {
    final studio = _server;
    if (_failed) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(tr('Jaw Studio could not start on this Mac.')),
            Text(tr('Use Quick viewer for a local scan or try again.')),
            TextButton(
              onPressed: () {
                setState(() => _failed = false);
                _start();
              },
              child: Text(tr('Retry')),
            ),
          ],
        ),
      );
    }
    if (studio == null) return const Center(child: CircularProgressIndicator());
    return AppKitView(
      viewType: 'oyudent/jaw-studio',
      onPlatformViewCreated: _onViewCreated,
      creationParams: widget.creationParams(studio.url),
      creationParamsCodec: const StandardMessageCodec(),
    );
  }
}
