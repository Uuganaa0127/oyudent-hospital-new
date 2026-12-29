import 'dart:async';
import 'dart:js_interop';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

import '../l10n/language.dart';
import 'smile_model.dart';

bool get canCapture => true;

extension type _CameraMessage(JSObject _) implements JSObject {
  external String? get smile;
  external String? get fit;
  external JSArrayBuffer? get photo;
  external bool? get cancel;
}

class SmileCapture extends StatefulWidget {
  final ValueChanged<SmileInput?> onResult;
  const SmileCapture({super.key, required this.onResult});

  @override
  State<SmileCapture> createState() => _SmileCaptureState();
}

class _SmileCaptureState extends State<SmileCapture> {
  late final StreamSubscription<web.MessageEvent> _listener;
  final _id = Random.secure().nextInt(1 << 30).toString();
  web.HTMLIFrameElement? frame;

  @override
  void initState() {
    super.initState();
    _listener = web.window.onMessage.listen((event) {
      if (!mounted ||
          event.origin != web.window.location.origin ||
          frame?.contentWindow == null ||
          event.source != frame?.contentWindow ||
          event.data == null) {
        return;
      }
      try {
        final message = _CameraMessage(event.data as JSObject);
        if (message.smile != _id) return;
        if (message.cancel == true) {
          widget.onResult(null);
        } else if (message.photo != null) {
          widget.onResult(
            SmileInput.capture(
              message.photo!.toDart.asUint8List(),
              message.fit ?? '',
            ),
          );
        }
      } catch (_) {
        widget.onResult(null);
      }
    });
  }

  @override
  void dispose() {
    _listener.cancel();
    frame?.src = 'about:blank';
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => HtmlElementView.fromTagName(
    tagName: 'iframe',
    onElementCreated: (element) {
      frame = element as web.HTMLIFrameElement;
      frame!
        ..title = 'Smile AI'
        ..allow = 'camera'
        ..style.border = 'none'
        ..src =
            'assets/lib/smile/smile_camera.html?session=$_id&lang=${isMongolian ? 'mn' : 'en'}';
    },
  );
}
