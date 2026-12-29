import 'dart:async';
import 'dart:js_interop';

import 'package:flutter/widgets.dart';
import 'package:web/web.dart' as web;
import 'camera_document.dart';

const cameraSupported = true;
const embeddedCamera = true;

class CueCamera extends StatefulWidget {
  const CueCamera({super.key, required this.mn, required this.onSample});
  final bool mn;
  final ValueChanged<String> onSample;
  @override
  State<CueCamera> createState() => _CueCameraState();
}

class _CueCameraState extends State<CueCamera> {
  web.HTMLIFrameElement? _frame;
  late final StreamSubscription<web.MessageEvent> messages;

  @override
  void initState() {
    super.initState();
    messages = web.window.onMessage.listen((event) {
      final target = _frame?.contentWindow;
      if (!mounted ||
          target == null ||
          event.source != target ||
          event.origin == 'null' ||
          event.origin != web.window.location.origin) {
        return;
      }
      final payload = event.data;
      if (payload == null || !payload.isA<JSString>()) return;
      final text = (payload as JSString).toDart;
      if (text.startsWith('handcue:')) widget.onSample(text.substring(8));
    });
  }

  @override
  void dispose() {
    messages.cancel();
    _frame?.srcdoc = ''.toJS;
    _frame = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => HtmlElementView.fromTagName(
    tagName: 'iframe',
    onElementCreated: (element) {
      final frame = element as web.HTMLIFrameElement;
      _frame = frame;
      frame
        ..title = 'HandCue'
        ..referrerPolicy = 'no-referrer'
        ..allow = "camera 'self'; microphone 'none'"
        ..style.border = '0'
        ..style.width = '100%'
        ..style.height = '100%'
        ..srcdoc = cameraDocument(mn: widget.mn, embedded: true).toJS;
    },
  );
}
