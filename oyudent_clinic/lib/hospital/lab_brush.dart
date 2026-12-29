import 'dart:math' as math;
import 'dart:typed_data';

import '../records.dart' show isPermanentTooth;

/// One label per STL face. Zero represents an unpainted face.
class LabBrush {
  LabBrush(int faceCount)
    : labels = Uint8List(faceCount),
      _original = Uint8List(faceCount) {
    _counts[0] = faceCount;
  }

  final Uint8List labels;
  final _counts = Uint32List(49);
  final Uint8List _original;
  final _touched = <int>[];
  final _history = <_Edit>[];
  int _position = 0, _bytes = 0;
  bool _drawing = false;
  math.Point<double>? _last;

  int count(int tooth) =>
      tooth >= 0 && tooth < _counts.length ? _counts[tooth] : 0;
  bool get hasMarks => _counts[0] != labels.length;
  bool get canUndo => _position > 0 || _touched.isNotEmpty;
  bool get canRedo => _position < _history.length && _touched.isEmpty;

  void begin() {
    end();
    _drawing = true;
  }

  void _set(int face, int tooth) {
    _counts[labels[face]]--;
    labels[face] = tooth;
    _counts[tooth]++;
  }

  void _mark(int face, int tooth) {
    if (_original[face] == 0) {
      _original[face] = labels[face] + 1;
      _touched.add(face);
    }
    _set(face, tooth);
  }

  /// Sweep a disc along the pointer segment. Each pixel contributes only its
  /// frontmost face, even when the drag crosses several frames in one event.
  bool paint(
    Int32List faces,
    int width,
    int height,
    double x,
    double y,
    double radius,
    int tooth,
  ) {
    if (tooth != 0 && !isPermanentTooth(tooth)) {
      throw ArgumentError.value(tooth, 'tooth');
    }
    if (width < 0 || height < 0 || faces.length != width * height) {
      throw ArgumentError('Invalid face buffer dimensions.');
    }
    if (!x.isFinite || !y.isFinite || !radius.isFinite || radius < 0) {
      return false;
    }
    final ax = _last?.x ?? x, ay = _last?.y ?? y;
    if (_drawing) _last = math.Point(x, y);
    final dx = x - ax, dy = y - ay;
    final length2 = dx * dx + dy * dy;
    final left = math.max(0, (math.min(ax, x) - radius).ceil());
    final right = math.min(width - 1, (math.max(ax, x) + radius).floor());
    final top = math.max(0, (math.min(ay, y) - radius).ceil());
    final bottom = math.min(height - 1, (math.max(ay, y) + radius).floor());
    var changed = false;
    for (var row = top; row <= bottom; row++) {
      for (var col = left; col <= right; col++) {
        final face = faces[row * width + col];
        if (face < 0 || face >= labels.length || labels[face] == tooth) {
          continue;
        }
        final u = col - ax, v = row - ay;
        final t = length2 == 0
            ? 0.0
            : ((u * dx + v * dy) / length2).clamp(0.0, 1.0);
        final px = u - t * dx, py = v - t * dy;
        if (px * px + py * py > radius * radius) continue;
        _mark(face, tooth);
        changed = true;
      }
    }
    if (!_drawing) end();
    return changed;
  }

  void clear(int tooth) {
    end();
    if (!isPermanentTooth(tooth) || count(tooth) == 0) return;
    for (var i = 0; i < labels.length; i++) {
      if (labels[i] == tooth) _mark(i, 0);
    }
    end();
  }

  void end() {
    _drawing = false;
    _last = null;
    if (_touched.isEmpty) return;
    // Returning to the original label should preserve redo history.
    _touched.removeWhere((face) {
      if (_original[face] != labels[face] + 1) return false;
      _original[face] = 0;
      return true;
    });
    if (_touched.isEmpty) return;
    while (_history.length > _position) {
      _bytes -= _history.removeLast().bytes;
    }
    final edit = _Edit(_touched.length);
    for (var i = 0; i < _touched.length; i++) {
      final face = _touched[i];
      edit.faces[i] = face;
      edit.delta[i] = (_original[face] - 1) ^ labels[face];
      _original[face] = 0;
    }
    _touched.clear();
    _history.add(edit);
    _bytes += edit.bytes;
    // Keep at least the latest edit undoable even for a full-arch clear.
    while (_history.length > 1 &&
        (_bytes > 16 * 1024 * 1024 || _history.length > 80)) {
      _bytes -= _history.removeAt(0).bytes;
    }
    _position = _history.length;
  }

  void undo() {
    end();
    if (canUndo) _apply(_history[--_position]);
  }

  void redo() {
    end();
    if (canRedo) _apply(_history[_position++]);
  }

  void _apply(_Edit edit) {
    for (var i = 0; i < edit.faces.length; i++) {
      final face = edit.faces[i];
      _set(face, labels[face] ^ edit.delta[i]);
    }
  }
}

// XOR is reversible, so the same five bytes per touched face handle both
// directions, including strokes that overwrite multiple different labels.
class _Edit {
  _Edit(int length) : faces = Uint32List(length), delta = Uint8List(length);
  final Uint32List faces;
  final Uint8List delta;
  int get bytes => faces.lengthInBytes + delta.lengthInBytes;
}
