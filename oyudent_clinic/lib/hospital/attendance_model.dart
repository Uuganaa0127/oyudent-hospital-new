import '../clinic.dart';

typedef ShiftRow = Map<String, dynamic>;

/// Clinic clock times use local wall minutes. Only audit timestamps are UTC.
DateTime shiftMinute(DateTime time) {
  final d = time.toLocal();
  return DateTime(d.year, d.month, d.day, d.hour, d.minute);
}

class DoctorShift {
  DoctorShift(ShiftRow row)
    : id = row['id'],
      dentist = row['dentist'],
      start = DateTime.parse(row['inAt']),
      end = row['outAt'] == null ? null : DateTime.parse(row['outAt']),
      history = List<ShiftRow>.unmodifiable(row['history'] as List);

  final int id;
  final String dentist;
  final DateTime start;
  final DateTime? end;
  final List<ShiftRow> history;
  int get minutes => end?.difference(start).inMinutes ?? 0;
}

/// Only append to history after validating the full interval against all days.
/// Include the prior revision so an open edit dialog cannot overwrite a sync.
Clinic recordShift(
  Clinic clinic, {
  required String dentist,
  required DateTime start,
  required DateTime? end,
  required String reason,
  DoctorShift? previous,
  DateTime? now,
}) {
  final at = now ?? DateTime.now();
  final first = shiftMinute(start);
  final last = end == null ? null : shiftMinute(end);
  if (!clinic.doctorIds.contains(dentist)) {
    throw const FormatException('Unknown doctor.');
  }
  if (reason.trim().isEmpty || reason.trim().length > 240) {
    throw const FormatException('Enter a reason of up to 240 characters.');
  }
  if (first.isAfter(at) || (last != null && last.isAfter(at))) {
    throw const FormatException('Attendance times cannot be in the future.');
  }
  if (last != null && !last.isAfter(first)) {
    throw const FormatException(
      'Clock-out must be at least one minute after clock-in.',
    );
  }
  final shifts = clinic
      .rows('attendance')
      .where((row) => row['dentist'] == dentist)
      .map(DoctorShift.new)
      .toList();
  DoctorShift? prior;
  if (previous != null) {
    prior = shifts.where((s) => s.id == previous.id).firstOrNull;
    if (prior == null ||
        prior.dentist != previous.dentist ||
        prior.history.length != previous.history.length ||
        prior.start != previous.start ||
        prior.end != previous.end ||
        DateTime.parse(prior.history.last['at']).isAfter(at)) {
      throw const FormatException(
        'This shift changed. Reopen it before editing.',
      );
    }
    if (prior.end != null && last == null) {
      throw const FormatException('A completed shift needs a clock-out time.');
    }
    if (prior.start == first && prior.end == last) {
      throw const FormatException('Change a time before saving.');
    }
  }
  for (final other in shifts) {
    if (other.id == prior?.id) continue;
    if ((other.end == null || first.isBefore(other.end!)) &&
        (last == null || last.isAfter(other.start))) {
      throw const FormatException(
        'This shift overlaps another shift for the doctor.',
      );
    }
  }
  final times = {
    'inAt': first.toIso8601String(),
    'outAt': last?.toIso8601String(),
  };
  return clinic.putRow('attendance', {
    if (prior != null) 'id': prior.id,
    'dentist': dentist,
    ...times,
    'history': [
      ...?prior?.history,
      {
        ...times,
        'reason': reason.trim(),
        'at': at.toUtc().toIso8601String(),
        'actor': clinic.actor,
      },
    ],
  });
}

/// Each completed shift contributes to its start day, including night shifts.
/// Split shifts share the same daily allowance.
class DoctorHours {
  DoctorHours._(this._dailyMinutes);
  final int _dailyMinutes;
  final shifts = <DoctorShift>[];
  final _days = <DateTime, int>{};
  DoctorShift? active;
  int minutes = 0;
  int get overtime => _days.values.fold(
    0,
    (result, m) => result + (m > _dailyMinutes ? m - _dailyMinutes : 0),
  );
  int get days => _days.length;

  void _add(DoctorShift shift) {
    shifts.add(shift);
    if (shift.end == null) return;
    final day = dayOf(shift.start);
    _days[day] = (_days[day] ?? 0) + shift.minutes;
    minutes += shift.minutes;
  }
}

Map<String, DoctorHours> doctorHours(
  Clinic clinic,
  DateTime date, {
  bool monthly = false,
  int dailyMinutes = 480,
}) {
  final start = monthly ? DateTime(date.year, date.month) : dayOf(date);
  final stop = monthly
      ? DateTime(date.year, date.month + 1)
      : DateTime(date.year, date.month, date.day + 1);
  final result = {
    for (final d in clinic.doctors) d.id: DoctorHours._(dailyMinutes),
  };
  for (final row in clinic.rows('attendance')) {
    final hours = result[row['dentist']];
    if (hours == null) continue;
    final shift = DoctorShift(row);
    if (shift.end == null) hours.active = shift;
    if (!shift.start.isBefore(start) && shift.start.isBefore(stop)) {
      hours._add(shift);
    }
  }
  for (final h in result.values) {
    h.shifts.sort((a, b) => b.start.compareTo(a.start));
  }
  return result;
}
