import 'dart:async';
import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

import 'case_file.dart';
import 'studio_shell.dart';

/// Web platform view shared by the clinic and the Windows loopback launcher.
/// Only post menu commands to the configured same-origin viewer. A linked
/// case is delivered once on load, independently of menu selection.
class StudioFrame extends StatefulWidget {
  const StudioFrame({
    super.key,
    required this.entry,
    this.files = const [],
    this.mongolian = false,
    this.tracking = false,
  });
  final String entry;
  final List<CaseFile> files;
  final bool mongolian;
  final bool tracking;
  @override
  State<StudioFrame> createState() => _StudioFrameState();
}

class _StudioFrameState extends State<StudioFrame> {
  final _origin = web.window.location.origin;
  late final StreamSubscription<web.MessageEvent> _messages;
  StreamSubscription<web.Event>? _loaded;
  web.HTMLIFrameElement? _frame;
  StudioTool _active = StudioTool.viewer;
  StudioTool? _pending;
  bool _ready = false;
  bool get _cameraOnly => widget.tracking && widget.files.isEmpty;

  @override
  void initState() {
    super.initState();
    _pending = widget.tracking
        ? StudioTool.tracking
        : StudioTool.restorationFrom(Uri.parse(widget.entry));
    _messages = web.window.onMessage.listen((event) {
      final target = _frame?.contentWindow;
      if (!mounted ||
          target == null ||
          event.origin != _origin ||
          event.source != target ||
          _origin == 'null') {
        return;
      }
      final data = event.data;
      if (data == null || !data.isA<JSObject>()) return;
      final message = data as JSObject;
      if (message['type'] != 'oyudent-studio-state'.toJS) return;
      final key = message['active'];
      // A camera-only session has no study behind it. Return to the chart
      // when the user closes the camera dialog inside the embedded viewer.
      if (_cameraOnly &&
          _active == StudioTool.tracking &&
          key == 'viewer'.toJS) {
        if (ModalRoute.of(context)?.isCurrent == true) Navigator.pop(context);
        return;
      }
      for (final item in StudioTool.values) {
        if (key == item.name.toJS && _active != item) {
          setState(() => _active = item);
        }
      }
    });
  }

  void _send(String action) {
    _frame?.contentWindow?.postMessage(
      {'type': 'oyudent-studio', 'action': action}.jsify(),
      _origin.toJS,
    );
  }

  void _configure(Object element) {
    final frame = element as web.HTMLIFrameElement;
    _frame = frame;
    _loaded = frame.onLoad.listen((_) {
      if (!mounted || _frame != frame || _origin == 'null') return;
      if (!_ready && widget.files.isNotEmpty) {
        frame.contentWindow?.postMessage(
          {
            'type': 'oyudent-case',
            'files': widget.files.map((f) => f.asMap()).toList(),
          }.jsify(),
          _origin.toJS,
        );
      }
      _ready = true;
      _send('attach');
      if (_pending != null) _send(_pending!.name);
      _pending = null;
    });
    frame
      ..title = 'CBCT Jaw Studio'
      ..referrerPolicy = 'no-referrer'
      ..allow = "camera 'self'; microphone 'none'; fullscreen 'self'"
      ..allowFullscreen = true
      ..style.border = '0'
      ..style.width = '100%'
      ..style.height = '100%'
      ..src = widget.files.isNotEmpty
          ? '${widget.entry}#case'
          : _cameraOnly
          ? '${widget.entry}#camera'
          : widget.entry;
  }

  @override
  void dispose() {
    _messages.cancel();
    _loaded?.cancel();
    _frame = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final viewer = HtmlElementView.fromTagName(
      tagName: 'iframe',
      onElementCreated: _configure,
    );
    if (_cameraOnly) return viewer;
    return StudioShell(
      mongolian: widget.mongolian,
      active: _active,
      onSelect: (item) {
        if (_ready) {
          _send(item.name);
        } else {
          _pending = item;
        }
      },
      viewer: viewer,
    );
  }
}
