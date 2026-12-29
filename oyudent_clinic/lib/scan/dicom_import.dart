import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:archive/archive.dart';

const _byteLimit = 512000000;
const _voxelLimit = 160000000;
const _frameLimit = 32768;
const _sizeError = 'Select at most 512 MB of input and 512 MB unpacked.';
const _seriesError =
    'Select one DICOM series with consistent geometry and frame of reference.';
const _lengthError = 'Truncated or malformed DICOM data.';
const _volumeError = 'Series exceeds 160 million voxels or 32,768 frames.';
const _changed =
    'The selected files changed during import. Please select them again.';
const _syntaxError =
    'Unsupported transfer syntax. Export uncompressed little-endian DICOM.';
const _zipError =
    'Invalid ZIP. Select an unencrypted stored or deflated archive.';
const _spatialError =
    'Multi-frame images need per-frame spatial positions or regular CT slice spacing.';

void _require(bool ok, String message) {
  if (!ok) throw FormatException(message);
}

class DicomVolume {
  final List<int> dims;
  final List<double> origin;
  final List<List<double>> basis;
  final Float32List data;
  final String photo;
  final double min, max, windowLow, windowHigh, threshold;

  const DicomVolume._(
    this.dims,
    this.origin,
    this.basis,
    this.data,
    this.photo,
    this.min,
    this.max,
    this.windowLow,
    this.windowHigh,
    this.threshold,
  );
}

/// Read one Part 10 series on the worker isolate. Pass a native-backed allocator
/// to decode directly into its x-fastest buffer. The caller owns that allocation
/// and must discard it if a later read or checksum check fails.
DicomVolume readDicom(
  List<String> paths, {
  Float32List Function(int width, int height, int depth)? allocate,
}) {
  _require(paths.isNotEmpty, 'Choose a complete DICOM series or ZIP.');
  final images = <_Image?>[];
  final frames = <_Frame>[];
  _Image? reference;
  _visit(paths, (reader) {
    final image = _parse(reader);
    images.add(image);
    if (image == null) return;
    reference ??= image;
    final first = reference!;
    _require(first.identity == image.identity, _seriesError);
    final depth = frames.length + image.frames.length;
    _require(
      depth <= _frameLimit && image.width * image.height * depth <= _voxelLimit,
      _volumeError,
    );
    frames.addAll(image.frames);
  });
  if (frames.isEmpty) {
    throw const FormatException('No Part 10 DICOM images found.');
  }
  _require(
    frames.length >= 2,
    'Only one slice found. Choose the complete spatial series.',
  );
  final first = reference!;
  final (origin, basis) = _geometry(frames);
  final dims = [first.width, first.height, frames.length];
  final length = first.width * first.height * frames.length;
  final data =
      allocate?.call(first.width, first.height, frames.length) ??
      Float32List(length);
  if (data.length != length) {
    throw StateError('Incorrect volume buffer length.');
  }

  // Sequential reads, even for a ZIP containing an out-of-order multi-frame
  // object. Each frame stores its destination in the sorted output.
  var index = 0;
  _visit(paths, (reader) {
    _require(index < images.length, _changed);
    final image = images[index++];
    if (image != null) image.copy(reader, data);
  });
  _require(index == images.length, _changed);

  var low = double.infinity, high = double.negativeInfinity;
  final sample = <double>[];
  final step = math.max(1, length ~/ 100000);
  for (var i = 0; i < data.length; i++) {
    final value = data[i];
    if (!value.isFinite) throw const FormatException('Invalid scan intensity.');
    if (value < low) low = value;
    if (value > high) high = value;
    if (i % step == 0) sample.add(value);
  }
  if (low == high) high = low + 1;
  sample.sort();
  var start = sample[(sample.length * .01).floor()];
  var end = sample[(sample.length * .998).floor()];
  if (start == end) {
    start = low;
    end = high;
  }
  return DicomVolume._(
    dims,
    origin,
    basis,
    data,
    first.photo,
    low,
    high,
    start,
    end,
    start + (end - start) * .57,
  );
}

void _visit(List<String> paths, void Function(_Reader) visit) {
  int total = 0, expanded = 0, entries = 0;
  final buffer = Uint8List(65536);
  void inspect(InputStream source, int size, int? crc) {
    _require(++entries <= 65536, 'Too many selected files or ZIP entries.');
    _require(size >= 0 && size <= _byteLimit - expanded, _sizeError);
    expanded += size;
    visit(_Reader(source, size, crc, buffer));
  }

  for (final path in paths) {
    final file = File(path);
    final size = file.lengthSync();
    total += size;
    _require(total <= _byteLimit, _sizeError);
    final stream = InputFileStream(path);
    try {
      final signature = size >= 4 ? stream.readUint32() : 0;
      stream.reset();
      if (signature != 0x04034b50 && signature != 0x06054b50) {
        inspect(stream, size, null);
        continue;
      }
      final seen = <String>{};
      final directory = ZipDirectory();
      for (final header in directory.headers(stream, verify: true)) {
        final name = header.filename;
        if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
        _require(
          name.length <= 4096 && seen.add(name),
          'Invalid or repeated ZIP entry.',
        );
        final file = header.file!;
        final method = header.compressionMethod;
        _require(
          (header.generalPurposeBitFlag | file.flags) & 1 == 0 &&
              header.diskNumberStart == 0 &&
              file.unsupportedMethod == null &&
              header.uncompressedSize == file.uncompressedSize &&
              header.compressedSize == file.compressedSize &&
              header.crc32 == file.crc32 &&
              ((method == 0 &&
                      file.compressionMethod == CompressionType.none &&
                      file.compressedSize == file.uncompressedSize) ||
                  (method == 8 &&
                      file.compressionMethod == CompressionType.deflate)),
          _zipError,
        );
        final compressed = file.getStream(decompress: false);
        final source = method == 8
            ? ZLibDecoder().decodeLazy(compressed, raw: true, verify: true)
            : compressed;
        try {
          inspect(source, file.uncompressedSize, header.crc32);
        } finally {
          if (method == 8) source.closeSync();
        }
      }
      _require(
        directory.filePosition >= 0 &&
            directory.numberOfThisDisk == 0 &&
            directory.diskWithTheStartOfTheCentralDirectory == 0,
        _zipError,
      );
    } on ArchiveException {
      throw const FormatException(_zipError);
    } finally {
      stream.closeSync();
    }
  }
}

// Forward-only reads keep a fixed memory bound for compressed multi-frame scans.
// Never ask a lazy deflate stream for its length, which would inflate it all.
class _Reader {
  final InputStream stream;
  final int size;
  final int? expectedCrc;
  final Uint8List buffer;
  bool header = true;
  int _at = 0, _end = 0, position = 0, _crc = 0;
  _Reader(this.stream, this.size, this.expectedCrc, this.buffer);

  void _refill() {
    final count = math.min(buffer.length, size - position);
    _require(
      count > 0 && stream.readInto(buffer, 0, count) == count,
      _lengthError,
    );
    _at = 0;
    _end = count;
    if (header || expectedCrc != null) {
      _crc = getCrc32(Uint8List.sublistView(buffer, 0, count), _crc);
    }
  }

  int byte() {
    if (_at == _end) _refill();
    position++;
    return buffer[_at++];
  }

  int u16() => byte() | (byte() << 8);
  int u32() => u16() | (u16() << 16);
  int tag() => (u16() << 16) | u16();

  void skip(int n) {
    _require(n >= 0 && n <= size - position, _lengthError);
    while (n > 0) {
      if (_at == _end) _refill();
      final available = math.min(n, _end - _at);
      _at += available;
      position += available;
      n -= available;
    }
  }

  String text(int n) {
    _require(n <= 256, _lengthError);
    final bytes = List<int>.generate(n, (_) => byte());
    if (bytes.isNotEmpty && bytes.last == 0) bytes.removeLast();
    return String.fromCharCodes(bytes).trim();
  }

  void finish() {
    if (expectedCrc == null) return;
    skip(size - position);
    _require(
      stream.isEOS && _crc == expectedCrc,
      'Invalid ZIP entry size or checksum.',
    );
  }
}

const _pixelData = 0x7fe00010;
const _shared = 0x52009229, _individual = 0x52009230;
const _position = 0x00209113, _orientation = 0x00209116;
const _measures = 0x00289110, _transform = 0x00289145;
const _groups = {
  _shared,
  _individual,
  _position,
  _orientation,
  _measures,
  _transform,
};
const _shortTags = {
  0x00280002,
  0x00280010,
  0x00280011,
  0x00280100,
  0x00280101,
  0x00280102,
  0x00280103,
};
const _textTags = {
  0x00020010,
  0x00080060,
  0x00180088,
  0x0020000d,
  0x0020000e,
  0x00200052,
  0x00200032,
  0x00200037,
  0x00280004,
  0x00280008,
  0x00280030,
  0x00281052,
  0x00281053,
};
const _wideVr = {
  'OB',
  'OD',
  'OF',
  'OL',
  'OV',
  'OW',
  'SQ',
  'SV',
  'UC',
  'UN',
  'UR',
  'UT',
  'UV',
};
const _undefined = 0xffffffff;
const _item = 0xfffee000, _itemEnd = 0xfffee00d, _sequenceEnd = 0xfffee0dd;

class _Tags {
  final values = <int, String>{};
  final sequences = <int, List<_Tags>>{};
  int? pixelOffset, pixelSize;
  int number(int tag) => int.tryParse(values[tag] ?? '', radix: 10) ?? -1;
  String? group(int sequence, int key) =>
      sequences[sequence]?.single.values[key];
}

class _Parser {
  final _Reader input;
  bool explicit = true;
  int elements = 0;
  _Parser(this.input);

  // Group 0002 is always explicit, independent of the dataset transfer syntax.
  _Tags dataset(
    int end, {
    int depth = 0,
    bool delimited = false,
    bool keep = true,
  }) {
    _require(depth <= 16, 'DICOM sequences are too deeply nested.');
    final tags = _Tags();
    var meta = depth == 0;
    while (input.position < end) {
      _require(
        ++elements <= 2000000 && end - input.position >= 8,
        _lengthError,
      );
      final tag = input.tag();
      if (tag == _itemEnd) {
        _require(delimited && input.u32() == 0, _lengthError);
        return tags;
      }
      _require(tag >>> 16 != 0xfffe, _lengthError);
      if (meta && tag >>> 16 != 2) {
        final syntax = tags.values[0x00020010];
        _require(
          syntax == '1.2.840.10008.1.2' || syntax == '1.2.840.10008.1.2.1',
          _syntaxError,
        );
        explicit = syntax == '1.2.840.10008.1.2.1';
        meta = false;
      }
      final vr = explicit ? input.text(2) : '';
      final wide = _wideVr.contains(vr);
      if (wide) _require(input.u16() == 0, _lengthError);
      final size = !explicit || wide ? input.u32() : input.u16();
      _require(
        size == _undefined || size <= end - input.position,
        _lengthError,
      );
      if (tag == _pixelData && depth == 0) {
        _require(
          size != _undefined && (!explicit || vr == 'OB' || vr == 'OW'),
          _syntaxError,
        );
        tags.pixelOffset = input.position;
        tags.pixelSize = size;
        return tags;
      }
      final group = keep && _groups.contains(tag);
      if (group || size == _undefined) {
        _require(!group || !explicit || vr == 'SQ', _lengthError);
        final items = sequence(tag, size, end, depth, group);
        if (group) {
          _require(!tags.sequences.containsKey(tag), _lengthError);
          tags.sequences[tag] = items;
        }
      } else if (keep &&
          (_shortTags.contains(tag) ||
              _textTags.contains(tag) ||
              tag == 0x00280009 ||
              tag == 0x00181063 ||
              tag == 0x00181065 ||
              tag == 0x3004000c)) {
        _require(!tags.values.containsKey(tag), 'Duplicate DICOM attribute.');
        if (_shortTags.contains(tag)) {
          _require(size == 2 && (!explicit || vr == 'US'), _lengthError);
          tags.values[tag] = input.u16().toString();
        } else if (tag == 0x00280009) {
          _require(size == 4 && (!explicit || vr == 'AT'), _spatialError);
          tags.values[tag] = input.tag().toString();
        } else if (_textTags.contains(tag)) {
          tags.values[tag] = input.text(size);
        } else {
          tags.values[tag] = '';
          input.skip(size);
        }
      } else {
        input.skip(size);
      }
    }
    _require(!delimited, _lengthError);
    return tags;
  }

  List<_Tags> sequence(int tag, int size, int parentEnd, int depth, bool keep) {
    final end = size == _undefined ? parentEnd : input.position + size;
    final items = <_Tags>[];
    bool terminated = size != _undefined;
    while (input.position < end) {
      _require(end - input.position >= 8, _lengthError);
      final marker = input.tag(), length = input.u32();
      if (marker == _sequenceEnd) {
        _require(size == _undefined && length == 0, _lengthError);
        terminated = true;
        break;
      }
      _require(
        marker == _item &&
            (length == _undefined || length <= end - input.position),
        _lengthError,
      );
      if (!keep && length != _undefined) {
        input.skip(length);
        continue;
      }
      _require(
        ++elements <= 2000000 &&
            items.length < (tag == _individual ? _frameLimit : 1),
        _lengthError,
      );
      final item = dataset(
        length == _undefined ? end : input.position + length,
        depth: depth + 1,
        delimited: length == _undefined,
        keep: keep,
      );
      if (keep) items.add(item);
    }
    _require(terminated, _lengthError);
    _require(!keep || items.isNotEmpty, 'Missing DICOM functional group.');
    return items;
  }
}

class _Frame {
  final List<double> origin, orientation, spacing;
  final double slope, intercept;
  late final int order;
  _Frame(
    this.origin,
    this.orientation,
    this.spacing,
    this.slope,
    this.intercept,
  );
}

class _Image {
  final int width, height, bits, stored, offset, size, headerCheck;
  final bool signed;
  final String photo, study, series, reference;
  final List<_Frame> frames;
  _Image(
    this.width,
    this.height,
    this.bits,
    this.stored,
    this.signed,
    this.photo,
    this.study,
    this.series,
    this.reference,
    this.frames,
    this.offset,
    this.size,
    this.headerCheck,
  );

  Object get identity =>
      (study, series, reference, width, height, photo, bits, stored, signed);

  void copy(_Reader reader, Float32List target) {
    _require(size == reader.size, _changed);
    reader.skip(offset);
    _require(reader._crc == headerCheck, _changed);
    reader.header = false;
    final mask = (1 << stored) - 1;
    final signBit = signed ? 1 << (stored - 1) : 0;
    final pixels = width * height;
    for (final frame in frames) {
      var dest = frame.order * pixels;
      final end = dest + pixels;
      while (dest < end) {
        final raw = (bits == 8 ? reader.byte() : reader.u16()) & mask;
        final value = (raw ^ signBit) - signBit;
        target[dest++] = value * frame.slope + frame.intercept;
      }
    }
    reader.finish();
  }
}

List<double> _vector(String? text, int length) {
  final values = (text ?? '')
      .split('\\')
      .map((s) => double.tryParse(s) ?? double.nan)
      .toList();
  _require(
    values.length == length && values.every((v) => v.isFinite),
    'Missing or invalid DICOM position, orientation or pixel spacing.',
  );
  return values;
}

_Image? _parse(_Reader reader) {
  if (reader.size < 132) return null;
  reader.skip(128);
  if (reader.text(4) != 'DICM') return null;
  final ds = _Parser(reader).dataset(reader.size);
  if (ds.pixelOffset == null) return null;
  final width = ds.number(0x00280011), height = ds.number(0x00280010);
  final count = ds.values.containsKey(0x00280008) ? ds.number(0x00280008) : 1;
  final study = ds.values[0x0020000d] ?? '',
      series = ds.values[0x0020000e] ?? '';
  final reference = ds.values[0x00200052] ?? '';
  _require(
    series.isNotEmpty && width > 0 && height > 0 && count > 0,
    'Missing DICOM series, image size or frame count.',
  );
  _require(reference.isNotEmpty, 'Missing DICOM frame of reference.');
  _require(
    count <= _frameLimit && width * height * count <= _voxelLimit,
    _volumeError,
  );
  final photo = ds.values[0x00280004] ?? '';
  _require(
    ds.number(0x00280002) == 1 &&
        (photo == 'MONOCHROME1' || photo == 'MONOCHROME2'),
    'Choose grayscale DICOM images.',
  );
  final bits = ds.number(0x00280100),
      stored = ds.number(0x00280101),
      signed = ds.number(0x00280103);
  final expected = width * height * count * bits ~/ 8;
  _require(
    (bits == 8 || bits == 16) &&
        stored > 0 &&
        stored <= bits &&
        ds.number(0x00280102) == stored - 1 &&
        (signed == 0 || signed == 1) &&
        (ds.pixelSize == expected || ds.pixelSize == expected + expected % 2),
    'Truncated or unsupported DICOM pixel data.',
  );

  final shared = ds.sequences[_shared]?.single;
  final individual = ds.sequences[_individual];
  _require(
    individual == null || individual.length == count,
    'Inconsistent DICOM functional groups.',
  );
  const positionTag = 0x00200032;
  final positioned =
      individual?.any((item) => item.group(_position, positionTag) != null) ??
      false;
  final frames = <_Frame>[];
  double? regularSpacing;
  for (var i = 0; i < count; i++) {
    final item = individual?[i];
    String? value(int sequence, int tag) =>
        item?.group(sequence, tag) ??
        shared?.group(sequence, tag) ??
        ds.values[tag];
    final spacing = _vector(value(_measures, 0x00280030), 2);
    _require(spacing.every((v) => v > 0), 'Invalid DICOM pixel spacing.');
    final orientation = _vector(value(_orientation, 0x00200037), 6);
    var origin = _vector(
      positioned
          ? item?.group(_position, positionTag)
          : value(_position, positionTag),
      3,
    );
    if (count > 1 && !positioned) {
      final dz =
          double.tryParse(value(_measures, 0x00180088) ?? '') ?? double.nan;
      final modality = ds.values[0x00080060], increment = ds.values[0x00280009];
      regularSpacing ??= dz;
      _require(
        dz.isFinite &&
            dz > 0 &&
            dz == regularSpacing &&
            (increment == null || increment == (0x00180088).toString()) &&
            !ds.values.containsKey(0x00181063) &&
            !ds.values.containsKey(0x00181065) &&
            !ds.values.containsKey(0x3004000c) &&
            (modality == null ||
                modality.isEmpty ||
                modality == 'CT' ||
                modality == 'DX'),
        _spatialError,
      );
      origin = _advance(origin, _normal(orientation), i * dz);
    }
    final slope =
        double.tryParse(value(_transform, 0x00281053) ?? '1') ?? double.nan;
    final intercept =
        double.tryParse(value(_transform, 0x00281052) ?? '0') ?? double.nan;
    _require(
      slope.isFinite && slope != 0 && intercept.isFinite,
      'Invalid DICOM intensity scaling.',
    );
    frames.add(_Frame(origin, orientation, spacing, slope, intercept));
  }
  return _Image(
    width,
    height,
    bits,
    stored,
    signed == 1,
    photo,
    study,
    series,
    reference,
    frames,
    ds.pixelOffset!,
    reader.size,
    reader._crc,
  );
}

List<double> _normal(List<double> a) => [
  a[1] * a[5] - a[2] * a[4],
  a[2] * a[3] - a[0] * a[5],
  a[0] * a[4] - a[1] * a[3],
];
double _dot(List<double> a, List<double> b) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
List<double> _advance(List<double> p, List<double> axis, double d) =>
    List.generate(3, (i) => p[i] + axis[i] * d);
List<double> _scale(List<double> v, double scale) =>
    v.map((n) => n * scale).toList();
bool _near(List<double> a, List<double> b, [double tolerance = .001]) {
  var sum = 0.0;
  for (var i = 0; i < a.length; i++) {
    final delta = a[i] - b[i];
    sum += delta * delta;
  }
  return sum <= tolerance * tolerance;
}

(List<double>, List<List<double>>) _geometry(List<_Frame> frames) {
  final first = frames.first;
  final row = first.orientation.sublist(0, 3),
      column = first.orientation.sublist(3);
  final normal = _normal(first.orientation);
  _require(
    (math.sqrt(_dot(row, row)) - 1).abs() < .001 &&
        (math.sqrt(_dot(column, column)) - 1).abs() < .001 &&
        _dot(row, column).abs() < .001,
    'Invalid DICOM orientation.',
  );
  for (final frame in frames) {
    _require(
      _near(first.orientation, frame.orientation) &&
          _near(first.spacing, frame.spacing) &&
          _dot(frame.origin, normal).isFinite,
      _seriesError,
    );
  }
  frames.sort(
    (a, b) => _dot(a.origin, normal).compareTo(_dot(b.origin, normal)),
  );
  final origin = frames.first.origin;
  final dz =
      (_dot(frames.last.origin, normal) - _dot(origin, normal)) /
      (frames.length - 1);
  const message = 'Duplicate, irregularly spaced or shifted slice positions.';
  _require(dz.isFinite && dz > .001, message);
  for (var i = 0; i < frames.length; i++) {
    final frame = frames[i];
    _require(
      _near(
        frame.origin,
        _advance(origin, normal, dz * i),
        math.min(.01, dz / 4),
      ),
      message,
    );
    frame.order = i;
  }
  final basis = [
    _scale(row, first.spacing[1]),
    _scale(column, first.spacing[0]),
    _scale(normal, dz),
  ];
  return (origin, basis);
}
