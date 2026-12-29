// Synthetic inputs only.
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:oyudent_clinic/scan/dicom_import.dart';
import 'package:flutter_test/flutter_test.dart' show test;

List<int> u16(int v) => [v & 255, v >> 8 & 255];
List<int> u32(int v) => [...u16(v), ...u16(v >> 16)];
List<int> tagId(int t) => [...u16(t >> 16), ...u16(t)];

Uint8List fixture({
  bool explicit = true,
  bool enhanced = false,
  bool delimit = false,
  bool temporal = false,
  bool spacing = true,
  bool unsigned8 = false,
  String? syntax,
  String series = '1.2.3.1',
  String frame = '1.2.4',
  String slope = '2',
  List<double> positions = const [30, 31.5, 33],
  int width = 2,
  int height = 2,
  int? declaredFrames,
  bool dropPosition = false,
}) {
  List<int> tag(int key, String vr, Object value) {
    final bytes = value is String
        ? [...value.codeUnits, if (value.length.isOdd) vr == 'UI' ? 0 : 32]
        : value as List<int>;
    final undefined = vr == 'SQ' && delimit;
    final length = u32(undefined ? 0xffffffff : bytes.length);
    final wide = ['OW', 'OB', 'SQ'].contains(vr);
    return [
      ...tagId(key),
      if (explicit || key >> 16 == 2) ...[
        ...vr.codeUnits,
        if (wide) ...[0, 0, ...length] else ...u16(bytes.length),
      ] else
        ...length,
      ...bytes,
      if (undefined) ...[...tagId(0xfffee0dd), ...u32(0)],
    ];
  }

  List<int> sequence(int key, List<List<int>> items) => tag(key, 'SQ', [
    for (final item in items) ...[
      ...tagId(0xfffee000),
      ...u32(delimit ? 0xffffffff : item.length),
      ...item,
      if (delimit) ...[...tagId(0xfffee00d), ...u32(0)],
    ],
  ]);
  List<int> position(double z) => tag(0x00200032, 'DS', '10\\20\\$z');
  final orient = tag(0x00200037, 'DS', r'0\1\0\-1\0\0');
  final ps = tag(0x00280030, 'DS', r'2\3');
  final transform = [
    ...tag(0x00281052, 'DS', '-2'),
    ...tag(0x00281053, 'DS', slope),
  ];
  final transfer = tag(
    0x00020010,
    'UI',
    syntax ?? (explicit ? '1.2.840.10008.1.2.1' : '1.2.840.10008.1.2'),
  );
  final pixels = <int>[
    for (final z in positions)
      for (int i = 0; i < width * height; i++)
        if (unsigned8)
          i & 255
        else
          ...u16([4095, 1, 2, (2 * z).round()][i % 4]),
  ];
  if (pixels.length.isOdd) pixels.add(0);
  return Uint8List.fromList([
    ...Uint8List(128),
    ...'DICM'.codeUnits,
    ...tag(0x00020000, 'UL', u32(transfer.length)),
    ...transfer,
    ...tag(0x00080060, 'CS', 'CT'),
    ...tag(0x0020000d, 'UI', '1.2.3'),
    ...tag(0x0020000e, 'UI', series),
    ...tag(0x00200052, 'UI', frame),
    ...tag(0x00280002, 'US', u16(1)),
    ...tag(0x00280004, 'CS', unsigned8 ? 'MONOCHROME1' : 'MONOCHROME2'),
    ...tag(0x00280008, 'IS', (declaredFrames ?? positions.length).toString()),
    ...tag(0x00280010, 'US', u16(height)),
    ...tag(0x00280011, 'US', u16(width)),
    ...tag(0x00280100, 'US', u16(unsigned8 ? 8 : 16)),
    ...tag(0x00280101, 'US', u16(unsigned8 ? 8 : 12)),
    ...tag(0x00280102, 'US', u16(unsigned8 ? 7 : 11)),
    ...tag(0x00280103, 'US', u16(unsigned8 ? 0 : 1)),
    if (enhanced) ...[
      ...sequence(0x52009229, [
        [
          ...sequence(0x00209116, [orient]),
          ...sequence(0x00289110, [ps]),
        ],
      ]),
      ...sequence(0x52009230, [
        for (final z in positions)
          [
            if (!dropPosition || z != positions.last)
              ...sequence(0x00209113, [position(z)]),
            ...sequence(0x00289145, [transform]),
          ],
      ]),
    ] else ...[
      ...orient,
      ...position(positions.first),
      ...ps,
      ...transform,
      if (spacing) ...tag(0x00180088, 'DS', '1.5'),
      if (temporal) ...tag(0x00280009, 'AT', tagId(0x00181063)),
    ],
    ...tag(0x7fe00010, unsigned8 ? 'OB' : 'OW', pixels),
  ]);
}

Uint8List zip(List<Uint8List> files, {bool store = false}) {
  final archive = Archive()..add(ArchiveFile.bytes('info.txt', [1, 2]));
  for (var i = 0; i < files.length; i++) {
    archive.add(
      ArchiveFile.bytes('series/$i.dcm', files[i])
        ..compression = store ? CompressionType.none : CompressionType.deflate,
    );
  }
  return ZipEncoder().encodeBytes(archive);
}

void check(bool value, String description) {
  if (!value) throw StateError(description);
}

void runChecks() {
  final dir = Directory.systemTemp.createTempSync('generated-dicom-');
  List<String> paths(List<Uint8List> inputs) => [
    for (var i = 0; i < inputs.length; i++)
      (File('${dir.path}/$i')..writeAsBytesSync(inputs[i])).path,
  ];
  void rejected(List<Uint8List> inputs, String reason) {
    try {
      readDicom(paths(inputs));
      throw StateError('Expected failure for $reason');
    } on FormatException catch (error) {
      check(
        error.message.toLowerCase().contains(reason),
        'Unexpected failure $error for $reason',
      );
    }
  }

  void verify(List<Uint8List> inputs) {
    final buffer = Float32List(12);
    final v = readDicom(
      paths(inputs),
      allocate: (w, h, d) {
        check(w == 2 && h == 2 && d == 3, 'Native dimensions');
        return buffer;
      },
    );
    check(identical(buffer, v.data), 'Buffer was copied');
    check(
      v.data.join(',') ==
          '-4.0,0.0,2.0,118.0,-4.0,0.0,2.0,124.0,-4.0,0.0,2.0,130.0',
      'Rescaled pixels',
    );
    check(v.origin.join(',') == '10.0,20.0,30.0', 'Wrong origin');
    check(
      v.basis[0][1] == 3 && v.basis[1][0] == -2 && v.basis[2][2] == 1.5,
      'Rotated geometry',
    );
    check(
      v.min == -4 &&
          v.max == 130 &&
          v.windowLow == -4 &&
          v.windowHigh == 130 &&
          (v.threshold - 72.38).abs() < 1e-8,
      'Threshold and display window',
    );
  }

  try {
    final loose = [
      for (final z in <double>[33, 30, 31.5]) fixture(positions: [z]),
    ];
    verify(loose);
    for (final explicit in [true, false]) {
      verify([fixture(explicit: explicit)]);
      for (final delimit in [true, false]) {
        final enhanced = fixture(
          enhanced: true,
          explicit: explicit,
          delimit: delimit,
          positions: [33, 30, 31.5],
        );
        verify([enhanced]);
        verify([
          zip([enhanced]),
        ]);
      }
    }
    for (final store in [true, false]) {
      verify([zip(loose, store: store)]);
      final bytes = fixture(width: 301, height: 257, unsigned8: true);
      final v = readDicom(
        paths([
          zip([bytes], store: store),
        ]),
      );
      check(
        v.photo == 'MONOCHROME1' &&
            v.data.length == 301 * 257 * 3 &&
            v.data[255] == 508 &&
            v.data[301 * 257] == -2,
        'Large unsigned padded ZIP',
      );
    }
    rejected([loose.first], 'only one');
    rejected([fixture(), fixture(series: '1.2.3.9')], 'consistent');
    rejected([fixture(), fixture(frame: '1.2.5')], 'consistent');
    rejected([fixture(syntax: '1.2.840.10008.1.2.4.90')], 'unsupported');
    rejected([fixture(spacing: false)], 'spatial');
    rejected([fixture(temporal: true)], 'spatial');
    rejected([fixture(declaredFrames: 32769)], '32,768');
    rejected([fixture(slope: '0')], 'scaling');
    rejected([fixture(enhanced: true, dropPosition: true)], 'position');
    rejected([
      fixture(enhanced: true, positions: [30, 30, 33]),
    ], 'duplicate');
    rejected([
      fixture(enhanced: true, positions: [30, 31.5, 34]),
    ], 'irregular');
    final truncated = fixture();
    rejected([
      Uint8List.sublistView(truncated, 0, truncated.length - 2),
    ], 'truncated');
    final damaged = zip([fixture()], store: true);
    final pixel = damaged.indexOf(255, damaged.indexOf(68, 150) + 100);
    check(pixel >= 0, 'No fixture pixel');
    damaged[pixel] ^= 1;
    rejected([damaged], 'checksum');
  } finally {
    dir.deleteSync(recursive: true);
  }
}

void main() => test('DICOM and ZIP parsing and failure cases', runChecks);
