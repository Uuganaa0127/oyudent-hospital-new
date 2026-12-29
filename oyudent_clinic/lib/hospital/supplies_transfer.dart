import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';

import '../records.dart' show isPermanentTooth;
import 'lab_mesh.dart';
import 'supplies_model.dart';

export 'lab_mesh.dart' show maxStlSize;

/// Check the file envelope before accepting it. This is not a mesh quality check.
String stlDigest(Uint8List bytes) {
  if (bytes.isEmpty || bytes.length > maxStlSize) {
    throw const FormatException('Select an STL up to 100 MiB.');
  }
  if (bytes.length >= 84) {
    final count = ByteData.sublistView(bytes).getUint32(80, Endian.little);
    if (count > 0 && bytes.length == 84 + 50 * count) {
      return sha256.convert(bytes).toString();
    }
  }
  final start = ascii
      .decode(bytes.take(4096).toList(), allowInvalid: true)
      .trimLeft()
      .toLowerCase();
  final end = ascii
      .decode(
        bytes.sublist(bytes.length > 4096 ? bytes.length - 4096 : 0),
        allowInvalid: true,
      )
      .toLowerCase();
  if (!start.startsWith('solid') ||
      !start.contains('facet') ||
      !start.contains('vertex') ||
      !end.contains('endfacet') ||
      !end.contains('endsolid')) {
    throw const FormatException('Select a complete binary or ASCII STL file.');
  }
  return sha256.convert(bytes).toString();
}

typedef LabExport = ({
  SupplyRow order,
  String chart,
  String doctor,
  Uint8List? mesh,
});

/// Mirror the permanent tooth selector. No names, notes or filenames enter SVG.
String _toothChart(Set<int> selected) {
  final svg = StringBuffer('''
<svg xmlns="http://www.w3.org/2000/svg" width="950" height="264" viewBox="0 0 950 264"
     font-family="Arial, sans-serif" font-size="16" fill="#1b3735">
  <title>FDI tooth chart for lab prescription</title>
  <rect width="950" height="264" fill="white"/>
  <text x="28" y="40" font-size="23" font-weight="bold">Lab prescription · FDI tooth chart</text>
  <rect x="779" y="23" width="20" height="20" rx="4" fill="#006953"/>
  <text x="808" y="39">Selected (${selected.length})</text>
  <path d="M28 60H922 M516 76V211" stroke="#b7cdca"/>
  <g text-anchor="middle">
    <text x="308" y="89">Patient's right</text>
    <text x="724" y="89">Patient's left</text>
  </g>
  <text x="28" y="133">Upper</text>
  <text x="28" y="193">Lower</text>
  <g text-anchor="middle" font-size="18" font-weight="bold">
''');
  void arch(int right, int left, int y) {
    for (var i = 0; i < 16; i++) {
      final tooth = i < 8 ? right * 10 + 8 - i : left * 10 + i - 7;
      final x = 111 + i * 50 + (i < 8 ? 0 : 16);
      final active = selected.contains(tooth);
      svg.writeln('''
    <g id="tooth-$tooth" class="${active ? 'selected' : 'unselected'}" transform="translate($x $y)">
      <rect width="44" height="46" rx="7" fill="${active ? '#006953' : '#f4f8f7'}" stroke="${active ? '#003f32' : '#b7cdca'}"/>
      <text x="22" y="29" fill="${active ? 'white' : '#385451'}">$tooth</text>
    </g>''');
    }
  }

  arch(1, 2, 104);
  arch(4, 3, 164);
  svg.write('''
  </g>
  <text x="28" y="243" font-size="14">Prototype only. Verify the selected teeth against prescription.txt before use.</text>
</svg>''');
  return svg.toString();
}

Uint8List makeLabPackage(LabExport input) => _makePackage(input, null);

Uint8List makeSegmentedLabPackage(({LabExport input, Uint8List labels}) data) =>
    _makePackage(data.input, data.labels);

/// Count first, then write faces in source order into exactly sized buffers.
/// Keep the parsed mesh local so it can be released before ZIP encoding.
Map<int, ByteData> _segments(
  Uint8List? bytes,
  List<int> teeth,
  Uint8List labels,
) {
  const invalid = FormatException(
    'Check the tooth markings against the scan and prescription.',
  );
  if (bytes == null || !teeth.every(isPermanentTooth)) throw invalid;
  final mesh = parseLabMesh(bytes);
  if (labels.length != mesh.count) throw invalid;
  final counts = Uint32List(256);
  for (final id in labels) {
    counts[id]++;
  }
  if (counts[0] == labels.length) {
    throw const FormatException(
      'Mark at least one prescribed tooth on the scan.',
    );
  }
  for (var id = 1; id < counts.length; id++) {
    if (counts[id] > 0 && !teeth.contains(id)) throw invalid;
  }
  final files = <int, ByteData>{
    for (final id in teeth)
      if (counts[id] > 0)
        id: ByteData(84 + 50 * counts[id])
          ..setUint32(80, counts[id], Endian.little),
  };
  final offsets = Uint32List(256);
  for (var i = 0; i < labels.length; i++) {
    final id = labels[i];
    if (id != 0) mesh.writeFacet(i, files[id]!, 84 + 50 * offsets[id]++);
  }
  return files;
}

/// Fixed names prevent uploaded filenames from leaking paths or determining
/// archive destinations. The only variable path component is a validated FDI.
Uint8List _makePackage(LabExport input, Uint8List? labels) {
  final item = input.order;
  final mesh = input.mesh;
  final teeth = labTeeth(item);
  if ((item['blob'] != null) != (mesh != null) ||
      (mesh != null && stlDigest(mesh) != item['sha256'])) {
    throw const FormatException(
      'The attached scan is missing or has changed. Check the order.',
    );
  }
  final segments = labels == null
      ? <int, ByteData>{}
      : _segments(mesh, teeth, labels);
  final unmarked = teeth.where((id) => !segments.containsKey(id));
  final prescription = [
    'OYUDENT   /   LAB PRESCRIPTION',
    '${labNumber(item)}   ·   ${input.chart}',
    'Created   ${item['created']}',
    'Due   ${item['due']}',
    'Lab   ${item['lab']}',
    'Prescriber   ${input.doctor}',
    '${teeth.length == 1 ? 'Tooth' : 'Teeth'} (FDI)   ${teeth.join(', ')}',
    if (teeth.length > 1) 'Chart   teeth.svg',
    'Work   ${item['work']}',
    if (item['shade'] != '') 'Shade   ${item['shade']}',
    if (mesh != null) 'Scan   scan.stl   SHA-256 ${item['sha256']}',
    if (segments.isNotEmpty) ...[
      '',
      'Manual markings in segments/ are open surface patches for review only.',
      'Do not use these patches as manufacturing models.',
      'Marked (FDI)   ${segments.keys.join(', ')}',
      'Unmarked (FDI)   ${unmarked.isEmpty ? 'None' : unmarked.join(', ')}',
    ],
    '',
    item['instructions'],
    '',
    'Prototype for test cases only. Verify the prescription and scan before use.',
  ].join('\n');
  final bundle = Archive()
    ..addFile(ArchiveFile.string('prescription.txt', prescription));
  if (teeth.length > 1) {
    bundle.addFile(ArchiveFile.string('teeth.svg', _toothChart(teeth.toSet())));
  }
  if (mesh != null) {
    bundle.addFile(
      ArchiveFile.bytes('scan.stl', mesh)..compression = CompressionType.none,
    );
  }
  for (final entry in segments.entries) {
    bundle.addFile(
      ArchiveFile.bytes(
        'segments/tooth-${entry.key}.stl',
        Uint8List.sublistView(entry.value),
      )..compression = CompressionType.none,
    );
  }
  return ZipEncoder().encodeBytes(bundle);
}
