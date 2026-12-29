import 'dart:typed_data';

class CaseFile {
  const CaseFile(this.kind, this.ext, this.bytes);
  final String kind, ext;
  final Uint8List bytes;
  Map<String, Object> asMap() => {'kind': kind, 'ext': ext, 'bytes': bytes};
}
