import 'package:flutter/material.dart';

import '../l10n/language.dart';
import 'case_file.dart';
import 'studio_frame.dart';
import 'studio_shell.dart';

bool get supportsScans => true;
bool get hasQuickViewer => false;
bool get supportsCaseMeshes => true;
Widget primaryViewer(List<CaseFile> files, {bool tracking = false}) =>
    ScanBody(files: files, tracking: tracking);

class ScanBody extends StatelessWidget {
  const ScanBody({super.key, this.files = const [], this.tracking = false});
  final List<CaseFile> files;
  final bool tracking;

  @override
  Widget build(BuildContext context) => StudioFrame(
    entry: studioEntry(Uri.base, mongolian: isMongolian, tracking: tracking),
    files: files,
    tracking: tracking,
    mongolian: isMongolian,
  );
}
