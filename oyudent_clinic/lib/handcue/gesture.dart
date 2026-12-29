/// The camera transports only three foreground percentages, never its images.
/// The same hold logic is used by the Flutter web and desktop clients.
enum HandCue { previous, flag, next }

class ZoneSample {
  const ZoneSample(this.left, this.middle, this.right);
  final int left, middle, right;

  static ZoneSample? parse(String message) {
    if (message.length > 11) return null;
    final fields = message.split(',');
    if (fields.length != 3) return null;
    final values = <int>[];
    for (final field in fields) {
      if (!RegExp(r'^\d{1,3}$').hasMatch(field)) return null;
      final amount = int.parse(field);
      if (amount > 100) return null;
      values.add(amount);
    }
    return ZoneSample(values[0], values[1], values[2]);
  }

  bool get clear => left < 9 && middle < 9 && right < 9;

  HandCue? get target {
    final zones = [left, middle, right];
    for (final (i, amount) in zones.indexed) {
      if (amount >= 22 && zones[(i + 1) % 3] < 13 && zones[(i + 2) % 3] < 13) {
        return HandCue.values[i];
      }
    }
    return null;
  }
}

class HoldDetector {
  static const holdMs = 750, releaseMs = 400, maxGapMs = 310;
  bool armed = false;
  HandCue? candidate;
  double progress = 0;
  int? _last, _clearAt;
  int _since = 0;

  void reset() {
    _last = _clearAt = null;
    candidate = null;
    progress = 0;
    armed = false;
  }

  HandCue? receive(ZoneSample sample, int now) {
    final previous = _last;
    if (previous != null && (now <= previous || now - previous > maxGapMs)) {
      reset();
    }
    _last = now;
    if (!armed) {
      if (sample.clear) {
        _clearAt ??= now;
        armed = now - _clearAt! >= releaseMs;
      } else {
        _clearAt = null;
      }
      return null;
    }
    final target = sample.target;
    if (candidate != target) {
      candidate = target;
      _since = now;
      progress = 0;
    }
    if (target == null) return null;
    progress = (now - _since) / holdMs;
    if (progress < 1) return null;
    reset();
    return target;
  }
}

class ToothReview {
  // Chairside sequence starts at the patient's upper right. Continue around
  // the arch to the lower left, finishing on the patient's lower right.
  static const order = [
    18,
    17,
    16,
    15,
    14,
    13,
    12,
    11,
    21,
    22,
    23,
    24,
    25,
    26,
    27,
    28,
    38,
    37,
    36,
    35,
    34,
    33,
    32,
    31,
    41,
    42,
    43,
    44,
    45,
    46,
    47,
    48,
  ];
  int selected = 11;
  bool get upper => selected < 30;
  final flags = <int>{};

  void apply(HandCue cue) {
    if (cue == HandCue.flag) {
      // A second gesture cannot remove an existing flag.
      flags.add(selected);
      return;
    }
    final delta = cue == HandCue.next ? 1 : -1;
    selected = order[(order.indexOf(selected) + delta) % order.length];
  }
}
