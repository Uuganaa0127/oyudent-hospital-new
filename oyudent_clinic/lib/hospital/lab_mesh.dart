import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';

const maxStlSize = 100 * 1024 * 1024;
const maxLabTriangles = 2000000;
const _invalid = FormatException(
  'Select a valid STL with finite vertices and at least one usable triangle.',
);
const _tooMany = FormatException(
  'Select a scan with no more than 2,000,000 triangles.',
);

/// Faces are never merged, reordered or removed. A label is indexed by the
/// original facet, including any isolated zero-area faces in the scan.
class LabMesh {
  const LabMesh._(this.vertices);

  final Float32List vertices;
  int get count => vertices.length ~/ 9;

  (double, double, double) _cross(int i) {
    final v = vertices;
    final ax = v[i + 3] - v[i];
    final ay = v[i + 4] - v[i + 1];
    final az = v[i + 5] - v[i + 2];
    final bx = v[i + 6] - v[i];
    final by = v[i + 7] - v[i + 1];
    final bz = v[i + 8] - v[i + 2];
    return (ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  }

  /// Copy one face into a zero-initialized binary STL record. The scanner's
  /// normals can be absent or stale, so derive the unit normal from winding.
  void writeFacet(int face, ByteData output, int offset) {
    final start = face * 9;
    final (x, y, z) = _cross(start);
    final length = math.sqrt(x * x + y * y + z * z);
    if (length == 0) {
      throw const FormatException('Remove markings from zero-area triangles.');
    }
    output.setFloat32(offset, x / length, Endian.little);
    output.setFloat32(offset + 4, y / length, Endian.little);
    output.setFloat32(offset + 8, z / length, Endian.little);
    for (var i = 0; i < 9; i++) {
      output.setFloat32(
        offset + 12 + 4 * i,
        vertices[start + i],
        Endian.little,
      );
    }
  }
}

LabMesh parseLabMesh(Uint8List bytes) {
  if (bytes.isEmpty || bytes.length > maxStlSize) {
    throw const FormatException('Select an STL up to 100 MiB.');
  }
  final data = ByteData.sublistView(bytes);
  final count = bytes.length >= 84 ? data.getUint32(80, Endian.little) : 0;
  final Float32List vertices;
  // Binary STL headers may also start with "solid".
  if (bytes.length == 84 + 50 * count) {
    if (count > maxLabTriangles) throw _tooMany;
    vertices = Float32List(count * 9);
    for (var face = 0; face < count; face++) {
      final offset = 84 + 50 * face + 12;
      for (var i = 0; i < 9; i++) {
        vertices[face * 9 + i] = data.getFloat32(offset + 4 * i, Endian.little);
      }
    }
  } else {
    vertices = _AsciiStl(bytes).read();
  }
  final mesh = LabMesh._(vertices);
  var usable = false;
  for (var i = 0; i < vertices.length; i += 9) {
    for (var j = i; j < i + 9; j++) {
      if (!vertices[j].isFinite) throw _invalid;
    }
    if (!usable) {
      final (x, y, z) = mesh._cross(i);
      usable = x != 0 || y != 0 || z != 0;
    }
  }
  if (!usable) throw _invalid;
  return mesh;
}

/// Read tokens directly from the byte buffer, avoiding a scan-sized string or
/// a list of all lines. Solid names are metadata, never part of an export path.
class _AsciiStl {
  _AsciiStl(this.bytes);
  final Uint8List bytes;
  int pos = 0;

  String _next() {
    while (pos < bytes.length && bytes[pos] <= 32) {
      final c = bytes[pos++];
      if (c != 32 && c != 9 && c != 10 && c != 13) throw _invalid;
    }
    final start = pos;
    while (pos < bytes.length && bytes[pos] > 32) {
      if (bytes[pos] > 126 || pos - start >= 128) throw _invalid;
      pos++;
    }
    return ascii.decode(Uint8List.sublistView(bytes, start, pos));
  }

  void _expect(String word) {
    if (_next().toLowerCase() != word) throw _invalid;
  }

  void _skipName() {
    while (pos < bytes.length && bytes[pos] != 10 && bytes[pos] != 13) {
      if (bytes[pos] < 32 && bytes[pos] != 9) throw _invalid;
      pos++;
    }
  }

  double _number() {
    final n = double.tryParse(_next());
    if (n == null || !n.isFinite) throw _invalid;
    return n;
  }

  Float32List read() {
    // Even a facet with all one-digit numbers takes over 80 ASCII bytes.
    final values = Float32List((bytes.length ~/ 80) * 9);
    var used = 0;
    var tag = _next().toLowerCase();
    while (tag == 'solid') {
      _skipName();
      tag = _next().toLowerCase();
      while (tag == 'facet') {
        if (used >= maxLabTriangles * 9) throw _tooMany;
        if (used + 9 > values.length) throw _invalid;
        _expect('normal');
        for (var i = 0; i < 3; i++) {
          _number();
        }
        _expect('outer');
        _expect('loop');
        for (var i = 0; i < 3; i++) {
          _expect('vertex');
          for (var j = 0; j < 3; j++) {
            values[used++] = _number();
          }
        }
        _expect('endloop');
        _expect('endfacet');
        tag = _next().toLowerCase();
      }
      if (tag != 'endsolid') throw _invalid;
      _skipName();
      tag = _next().toLowerCase();
    }
    if (tag.isNotEmpty) throw _invalid;
    return Float32List.sublistView(values, 0, used);
  }
}
