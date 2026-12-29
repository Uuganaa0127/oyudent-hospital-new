import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/hospital/lab_mesh.dart';
import 'package:oyudent_clinic/hospital/supplies_transfer.dart';

const _a = <double>[-1, 0, 0, 1, 0, 0, 0, 2, 0];
const _b = <double>[1, 0, 0, 1, 2, 0, 1, 0, 3];
const _c = <double>[0, 0, 3, 0, 1, 3, 2, 0, 3];
const _flat = <double>[0, 0, 0, 1, 1, 1, 2, 2, 2];

Uint8List _binary(List<List<double>> faces) {
  final bytes = Uint8List(84 + 50 * faces.length);
  // A binary STL header may start with "solid". Leave source normals zero.
  bytes.setAll(0, ascii.encode('solid synthetic'));
  final data = ByteData.sublistView(bytes);
  data.setUint32(80, faces.length, Endian.little);
  for (final (index, face) in faces.indexed) {
    for (final (i, value) in face.indexed) {
      data.setFloat32(96 + 50 * index + 4 * i, value, Endian.little);
    }
  }
  return bytes;
}

const _ascii = '''
solid synthetic
  facet normal 0 0 1
    outer loop
      vertex -1e0 0 0
      vertex 1 0 0
      vertex 0 2.0 0
    endloop
  endfacet
endsolid synthetic
''';

LabExport _input(Uint8List scan) => (
  chart: 'TEST',
  doctor: 'Test dentist',
  mesh: scan,
  order: {
    'id': 1,
    'tooth': 34,
    'teeth': [34, 35, 21],
    'created': '2026-12-20',
    'due': '2026-12-24',
    'lab': 'Example lab',
    'work': 'Bridge',
    'shade': 'A2',
    'instructions': 'Synthetic case',
    'blob': 'test-scan',
    'filename': '../patient.stl',
    'sha256': stlDigest(scan),
  },
);

Map<String, Uint8List> _export(LabExport input, List<int> labels) {
  final zip = makeSegmentedLabPackage((
    input: input,
    labels: Uint8List.fromList(labels),
  ));
  return {
    for (final file in ZipDecoder().decodeBytes(zip).files)
      file.name: file.content,
  };
}

void main() {
  test('Parsing preserves source triangle indices, including flat faces', () {
    final mesh = parseLabMesh(_binary([_b, _flat, _a]));
    expect(mesh.count, 3);
    expect(mesh.vertices, [..._b, ..._flat, ..._a]);
    final text = ascii.encode(_ascii.replaceAll('\n', '\r\n'));
    expect(parseLabMesh(text).vertices, _a);
    final files = _export(_input(text), [21]);
    expect(files['scan.stl'], text);
    expect(parseLabMesh(files['segments/tooth-21.stl']!).vertices, _a);
  });

  test('Rejects malformed, non-finite and entirely degenerate geometry', () {
    final oversized = Uint8List(84);
    ByteData.sublistView(oversized).setUint32(80, 2000001, Endian.little);
    for (final bytes in [
      Uint8List(0),
      oversized,
      _binary([_a]).sublist(0, 133),
      _binary([_flat]),
      _binary([
        _a,
        [double.nan, ..._b.skip(1)],
      ]),
      _binary([
        [double.infinity, ..._b.skip(1)],
      ]),
      ascii.encode(_ascii.replaceFirst('vertex 1 0 0', '')),
      ascii.encode(_ascii.replaceFirst('-1e0', 'NaN')),
      ascii.encode(_ascii.replaceFirst('-1e0', '1e99')),
      ascii.encode(_ascii.split('endfacet').first),
    ]) {
      expect(() => parseLabMesh(bytes), throwsFormatException);
    }
  });

  test(
    'Partial markings preserve the scan and yield ordered binary patches',
    () {
      final scan = _binary([_a, _b, _a, _c]);
      final original = Uint8List.fromList(scan);
      final files = _export(_input(scan), [35, 34, 0, 35]);
      expect(
        files.keys,
        unorderedEquals([
          'prescription.txt',
          'teeth.svg',
          'scan.stl',
          'segments/tooth-34.stl',
          'segments/tooth-35.stl',
        ]),
      );
      expect(files['scan.stl'], original);
      final text = utf8.decode(files['prescription.txt']!);
      expect(text, contains('Marked (FDI)   34, 35'));
      expect(text, contains('Unmarked (FDI)   21'));
      expect(text, contains('Synthetic case'));
      expect(text, contains('Shade   A2'));
      final single = files['segments/tooth-34.stl']!;
      final pair = files['segments/tooth-35.stl']!;
      expect(parseLabMesh(single).vertices, _b);
      expect(parseLabMesh(pair).vertices, [..._a, ..._c]);
      List<double> normal(Uint8List bytes, int index) => [
        for (var i = 0; i < 3; i++)
          ByteData.sublistView(
            bytes,
          ).getFloat32(84 + index * 50 + i * 4, Endian.little),
      ];
      expect(normal(single, 0), [1, 0, 0]);
      expect(normal(pair, 0), [0, 0, 1]);
      expect(normal(pair, 1), [0, 0, -1]);
    },
  );

  test('Rejects bad labels, flat marked faces and a changed scan', () {
    final scan = _binary([_a, _flat]);
    final input = _input(scan);
    for (final labels in <List<int>>[
      [],
      [34],
      [34, 0, 0],
      [0, 0],
      [11, 0],
      [255, 0],
      [34, 35],
    ]) {
      expect(() => _export(input, labels), throwsFormatException);
    }
    scan[0] ^= 1;
    expect(() => _export(input, [34, 0]), throwsFormatException);
  });

  test('A fully marked single-tooth scan stores uncompressed STL files', () {
    final scan = _binary([_a, _b]);
    final original = _input(scan);
    final input = (
      chart: original.chart,
      doctor: original.doctor,
      mesh: scan,
      order: {...original.order}..remove('teeth'),
    );
    final bytes = makeSegmentedLabPackage((
      input: input,
      labels: Uint8List.fromList([34, 34]),
    ));
    final files = ZipDecoder().decodeBytes(bytes).files;
    expect(files.map((f) => f.name), [
      'prescription.txt',
      'scan.stl',
      'segments/tooth-34.stl',
    ]);
    final text = utf8.decode(files.first.content);
    expect(text, contains('Unmarked (FDI)   None'));
    expect(text, contains('open surface patches'));
    expect(text, contains('Do not use these patches as manufacturing models.'));
    for (final file in files.skip(1)) {
      expect(file.compression, CompressionType.none);
    }
  });
}
