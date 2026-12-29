import 'package:flutter/material.dart';

import 'studio_frame.dart';
import 'studio_shell.dart';

/// Standalone launcher. The clinic route uses its own app theme and locale.
void main() {
  final link = Uri.base;
  final mongolian = link.queryParameters['lang'] == 'mn';
  runApp(
    MaterialApp(
      title: 'CBCT Jaw Studio',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xff080d19),
        colorSchemeSeed: const Color(0xff47ecff),
        fontFamily: 'Inter',
      ),
      home: Scaffold(
        body: StudioFrame(
          entry: studioEntry(link, mongolian: mongolian, standalone: true),
          mongolian: mongolian,
        ),
      ),
    ),
  );
}
