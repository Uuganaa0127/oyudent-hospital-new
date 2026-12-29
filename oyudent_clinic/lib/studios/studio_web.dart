import 'dart:async';
import 'dart:js_interop';
import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;
import '../scan/case_file.dart';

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
  StreamSubscription<web.Event>? loaded;
  bool ready = false;
  void create(Object element) {
    final frame = element as web.HTMLIFrameElement;
    final origin = web.window.location.origin;
    loaded = frame.onLoad.first.asStream().listen((_) {
      if (!mounted || origin == 'null') return;
      if (widget.files.isNotEmpty) {
        frame.contentWindow?.postMessage(
          {
            'type': 'oyudent-case',
            'files': widget.files.map((f) => f.asMap()).toList(),
          }.jsify(),
          origin.toJS,
        );
      }
      setState(() => ready = true);
    });
    frame
      ..title = widget.title
      ..allow = "camera 'self'; microphone 'none'; fullscreen 'self'"
      ..referrerPolicy = 'no-referrer'
      ..style.border = '0'
      ..style.width = '100%'
      ..style.height = '100%'
      ..src =
          'assets/assets/studios/${widget.studio}.html${widget.files.isEmpty ? "" : "#case"}';
  }

  @override
  void dispose() {
    loaded?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title), toolbarHeight: 48),
    body: Stack(
      fit: StackFit.expand,
      children: [
        HtmlElementView.fromTagName(
          tagName: 'iframe',
          onElementCreated: create,
        ),
        if (!ready) const Center(child: CircularProgressIndicator()),
      ],
    ),
  );
}
