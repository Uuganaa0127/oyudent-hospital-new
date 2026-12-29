import 'dart:convert';
import 'dart:ffi';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:ffi/ffi.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'dicom_import.dart';

@Native<Int32 Function(Pointer<Double>, Int32)>(
  symbol: 'oyudent_predict_threshold',
  assetId: 'package:oyudent_clinic/scan/native.dart',
)
external int _predict(Pointer<Double> rows, int length);

const _limit = 128;
const _key = 'oyudent.scan.threshold.v1';
const _invalid = FormatException(
  'Invalid local examples. Clear them to start again.',
);

/// Contains no reference to the imported volume or the worker's native buffer.
final class ThresholdFeatures {
  final String _fingerprint;
  final List<double> _x;
  final double _low, _range, _baseline, _min, _max;
  const ThresholdFeatures._(
    this._fingerprint,
    this._x,
    this._low,
    this._range,
    this._baseline,
    this._min,
    this._max,
  );

  double _decode(double value) =>
      (_low + value * _range).clamp(_min, _max).toDouble();
}

/// Invoke only on request, before the import worker releases the volume.
ThresholdFeatures thresholdFeatures(DicomVolume volume) {
  final low = volume.windowLow;
  final range = volume.windowHigh - low;
  final data = volume.data;
  final count = math.min(data.length, 4096);
  // Sample one value per stratum to avoid repeatedly hitting empty borders.
  final sample = Float64List(count + 12);
  sample.setAll(count, volume.dims.map((v) => v.toDouble()));
  sample.setAll(count + 3, volume.basis.expand((axis) => axis));
  final random = math.Random(0x35117c41);
  for (var i = 0; i < count; i++) {
    sample[i] = data[((i + random.nextDouble()) * data.length / count).floor()];
  }
  final digest = sha256.convert(sample.buffer.asUint8List()).toString();
  final pixels = Float64List.sublistView(sample, 0, count)..sort();
  final x = <double>[];
  for (var i = 0; i < 3; i++) {
    final axis = volume.basis[i];
    final pitch = math.sqrt(axis.fold<double>(0, (s, n) => s + n * n));
    x.add(3 * math.log(volume.dims[i] * pitch / 100));
  }
  for (final p in [.5, .75, .9]) {
    x.add(4 * (pixels[(p * count).floor()] - low) / range);
  }
  if (x.any((v) => !v.isFinite || v.abs() > 200) || range <= 0) {
    throw const FormatException('Unsupported scan for local learning.');
  }
  return ThresholdFeatures._(
    digest,
    x,
    low,
    range,
    (volume.threshold - low) / range,
    volume.min,
    volume.max,
  );
}

final class ThresholdAdvice {
  final int count, checked, support;
  final bool saved, held;
  final double? suggestion;
  const ThresholdAdvice({
    this.count = 0,
    this.checked = 0,
    this.support = 0,
    this.saved = false,
    this.held = false,
    this.suggestion,
  });
}

// Each value is six numeric descriptors, one reviewed setting and one baseline.
// The sampled digest is used only to replace a repeat review of the same study.
typedef _Examples = Map<String, List<double>>;

_Examples _decodeExamples(String? raw) {
  if (raw == null) return {};
  if (raw.length > 64000) throw _invalid;
  final Object? data;
  try {
    data = jsonDecode(raw);
  } on FormatException {
    throw _invalid;
  }
  if (data is! Map<String, dynamic> || data.length > _limit) throw _invalid;
  final hash = RegExp(r'^[0-9a-f]{64}$');
  return data.map((key, entry) {
    if (!hash.hasMatch(key) || entry is! List || entry.length != 8) {
      throw _invalid;
    }
    final row = <double>[];
    for (final v in entry) {
      if (v is! num || !v.isFinite || v.abs() > (row.length < 6 ? 200 : 10)) {
        throw _invalid;
      }
      row.add(v.toDouble());
    }
    return MapEntry(key, row);
  });
}

ThresholdAdvice _advise(ThresholdFeatures scan, _Examples rows) {
  if (rows.isEmpty) return const ThresholdAdvice();
  final length = (rows.length + 1) * 8;
  final buffer = calloc<Double>(length);
  try {
    final values = buffer.asTypedList(length);
    var offset = 0;
    for (final row in rows.values) {
      values.setAll(offset, row);
      offset += 8;
    }
    values.setAll(offset, scan._x);
    final support = _predict(buffer, length);
    if (support < 0) throw _invalid;
    final checked = values.last.toInt();
    final saved = rows[scan._fingerprint];
    final held = saved == null && support > 0 && checked < 0;
    final prediction =
        saved?[6] ?? (support == 0 || held ? null : values[offset + 6]);
    return ThresholdAdvice(
      count: rows.length,
      checked: checked.abs(),
      support: support,
      saved: saved != null,
      held: held,
      suggestion: prediction == null ? null : scan._decode(prediction),
    );
  } finally {
    calloc.free(buffer);
  }
}

/// Page-local opt-in. Keep this controller on the UI isolate. Dataset updates
/// are serialized across viewer instances and never apply a threshold directly.
final class NativeLearning {
  static Future<void> _tail = Future.value();
  ThresholdFeatures? _scan;
  ThresholdAdvice _advice = const ThresholdAdvice();
  bool _enabled = false;
  int _generation = 0;
  bool get enabled => _enabled;
  bool get canSave => _enabled && _scan != null;
  ThresholdAdvice get advice => _advice;

  void disable() {
    _generation++;
    _enabled = false;
    _scan = null;
    _advice = const ThresholdAdvice();
  }

  /// A null scan is the demo. It neither reads nor contributes examples.
  Future<ThresholdAdvice> enable(ThresholdFeatures? scan) {
    disable();
    _enabled = true;
    _scan = scan;
    return scan == null ? Future.value(_advice) : _update();
  }

  Future<ThresholdAdvice> save(double threshold) async {
    final scan = _scan;
    if (!canSave || scan == null) {
      throw StateError('Enable learning on an imported scan.');
    }
    final y = (threshold - scan._low) / scan._range;
    if (!y.isFinite ||
        y.abs() > 10 ||
        threshold < scan._min ||
        threshold > scan._max) {
      throw const FormatException('Threshold outside the supported range.');
    }
    return _update(reviewed: y);
  }

  Future<ThresholdAdvice> clear() async {
    if (!_enabled) {
      throw StateError('Enable learning before clearing examples.');
    }
    return _update(clear: true);
  }

  Future<ThresholdAdvice> _update({double? reviewed, bool clear = false}) {
    final generation = _generation;
    final scan = _scan;
    final operation = _tail.then((_) async {
      if (generation != _generation) return _advice;
      final prefs = SharedPreferencesAsync();
      if (clear) {
        await prefs.remove(_key);
        if (generation == _generation) _advice = const ThresholdAdvice();
        return _advice;
      }
      final raw = await prefs.getString(_key);
      if (generation != _generation || scan == null) return _advice;
      final rows = _decodeExamples(raw);
      if (reviewed != null) {
        rows.remove(scan._fingerprint);
        rows[scan._fingerprint] = [...scan._x, reviewed, scan._baseline];
        if (rows.length > _limit) rows.remove(rows.keys.first);
        await prefs.setString(_key, jsonEncode(rows));
        if (generation != _generation) return _advice;
      }
      return _advice = _advise(scan, rows);
    });
    _tail = operation.then<void>((_) {}, onError: (Object _) {});
    return operation;
  }
}
