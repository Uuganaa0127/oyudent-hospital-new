import '../l10n/language.dart';
import 'case_file.dart';
import 'scan_folders.dart';
import 'package:flutter/material.dart';

import 'screen_native.dart' if (dart.library.js_interop) 'screen_web.dart';

export 'screen_native.dart'
    if (dart.library.js_interop) 'screen_web.dart'
    show supportsScans, supportsCaseMeshes;

void openScanFolders(BuildContext context) {
  if (!supportsScans) return;
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (ctx) => ScanFoldersPage(
        meshes: supportsCaseMeshes,
        onOpen: (files) => openScan(ctx, files: files),
      ),
    ),
  );
}

void openScan(
  BuildContext context, {
  String? chart,
  List<CaseFile> files = const [],
  bool tracking = false,
  String? caseName,
}) {
  if (!supportsScans) return;
  Navigator.of(context).push(
    _scanRoute(chart, files: files, tracking: tracking, caseName: caseName),
  );
}

MaterialPageRoute<void> _scanRoute(
  String? chart, {
  bool quick = false,
  List<CaseFile> files = const [],
  bool tracking = false,
  String? caseName,
}) {
  final label = tr(
    quick
        ? 'Quick viewer'
        : tracking && files.isEmpty
        ? 'Camera'
        : 'CBCT viewer',
  );
  return MaterialPageRoute<void>(
    builder: (context) => Scaffold(
      backgroundColor: const Color(0xff080d19),
      appBar: AppBar(
        backgroundColor: const Color(0xff10172a),
        foregroundColor: const Color(0xffedf5ff),
        surfaceTintColor: Colors.transparent,
        iconTheme: const IconThemeData(color: Color(0xff47ecff)),
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: Color(0xff263956)),
        ),
        toolbarHeight: 48,
        title: Text(
          [label, ?chart, ?caseName].join('  ·  '),
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (files.isEmpty && chart == null && !quick)
            IconButton(
              tooltip: tr('Scan folders'),
              icon: const Icon(Icons.folder_open_outlined),
              onPressed: () => openScanFolders(context),
            ),
          if (hasQuickViewer && !quick && !tracking && files.isEmpty)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: Colors.white),
              icon: const Icon(Icons.view_in_ar_outlined, size: 18),
              label: Text(tr('Quick viewer')),
              onPressed: () =>
                  Navigator.of(context).push(_scanRoute(chart, quick: true)),
            ),
        ],
      ),
      body: SafeArea(
        child: quick
            ? const ScanBody()
            : primaryViewer(files, tracking: tracking),
      ),
    ),
  );
}
