import 'dart:convert';
import 'dart:math' as math;

import 'package:crypto/crypto.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../clinic.dart';

/// Half-open intervals in local clinic wall-clock minutes. Only full-day
/// absence uses the midnight endpoint 1440.
class RosterPeriod {
  RosterPeriod(this.start, this.end) {
    if (start < 0 || end > 1440 || end <= start) {
      throw const FormatException('Invalid local planning period.');
    }
  }
  final int start, end;
  bool get fullDay => start == 0 && end == 1440;
  int get minutes => end - start;
  int overlap(RosterPeriod other) =>
      math.max(0, math.min(end, other.end) - math.max(start, other.start));
  List<int> toJson() => [start, end];

  static RosterPeriod? decode(dynamic row) {
    if (row == null) return null;
    if (row case [int start, int end]) return RosterPeriod(start, end);
    throw const FormatException('Invalid planning period.');
  }
}

enum Coverage { scheduled, noShift, outsideShift, onLeave }

class DoctorPlan {
  const DoctorPlan({this.shift, this.leave});
  final RosterPeriod? shift, leave;
  bool get empty => shift == null && leave == null;
  int get coveredMinutes {
    final period = shift, absence = leave;
    if (period == null) return 0;
    return period.minutes - (absence == null ? 0 : period.overlap(absence));
  }

  Coverage check(Visit visit) {
    final start = visit.start.hour * 60 + visit.start.minute;
    final end = start + visit.minutes;
    final absence = leave, duty = shift;
    if (absence != null && start < absence.end && end > absence.start) {
      return Coverage.onLeave;
    }
    if (duty == null) return Coverage.noShift;
    if (start < duty.start || end > duty.end) return Coverage.outsideShift;
    return Coverage.scheduled;
  }

  Map<String, dynamic> toJson() => {'shift': shift, 'leave': leave};
}

List<Visit> scheduledVisits(Clinic clinic, DateTime day, String doctor) => [
  for (final v in clinic.on(day))
    if (v.dentist == doctor &&
        (v.stage == Stage.booked || v.stage == Stage.arrived))
      v,
];

/// Shift planning is restricted to the administrator of the current branch.
bool canPlan(ClinicStore store) {
  final session = store.session;
  return store.portalPatient == null &&
      (session == null ||
          (session.admin &&
              session.branch == store.clinic.branchId &&
              store.can('hr') &&
              store.can('schedule')));
}

String planScope(ClinicStore store) {
  final session = store.session;
  final scope = [session?.base, session?.user, store.clinic.branchId];
  final digest = sha256.convert(utf8.encode(jsonEncode(scope)));
  return 'oyudent.staffing.v1.$digest';
}

String _dateKey(DateTime date) =>
    dayOf(date).toIso8601String().split('T').first;
String planKey(ClinicStore store, DateTime date) =>
    '${planScope(store)}.${_dateKey(date)}';

/// Shared plans travel as normal branch-specific rows, protected by the
/// hospital snapshot revision. Never read demo preferences for a signed-in user.
Map<String, DoctorPlan> sharedPlans(Clinic clinic, DateTime day) {
  final key = _dateKey(day);
  return {
    for (final row in clinic.rows('staffing'))
      if (row['day'] == key && (row['shift'] != null || row['leave'] != null))
        row['dentist'] as String: DoctorPlan(
          shift: RosterPeriod.decode(row['shift']),
          leave: RosterPeriod.decode(row['leave']),
        ),
  };
}

/// Employee leave overlays the roster. Never copy this derived absence to
/// staffing rows, where it could overwrite manually planned partial leave.
Set<String> approvedAbsences(Clinic clinic, DateTime day) {
  final date = _dateKey(day);
  final absent = {
    for (final row in clinic.rows('leaveRequests'))
      if (row['status'] == 'approved' &&
          date.compareTo(row['start']) >= 0 &&
          date.compareTo(row['end']) <= 0)
        row['employee'],
  };
  return {
    for (final row in clinic.rows('employees'))
      if (absent.contains(row['id']) && row['doctorId'] != null)
        row['doctorId'] as String,
  };
}

DoctorPlan effectivePlan(DoctorPlan planned, bool absent) => absent
    ? DoctorPlan(shift: planned.shift, leave: RosterPeriod(0, 1440))
    : planned;

Map<String, DoctorPlan> branchCoverage(Clinic clinic, DateTime day) {
  final plans = sharedPlans(clinic, day);
  for (final id in approvedAbsences(clinic, day)) {
    plans[id] = effectivePlan(plans[id] ?? const DoctorPlan(), true);
  }
  return plans;
}

Clinic withSharedPlan(
  Clinic clinic,
  DateTime day,
  String doctor,
  DoctorPlan plan,
) {
  if (!clinic.doctorIds.contains(doctor)) {
    throw const FormatException('Unknown dentist.');
  }
  final key = _dateKey(day);
  final existing = clinic
      .rows('staffing')
      .where((r) => r['day'] == key && r['dentist'] == doctor)
      .firstOrNull;
  if (existing == null && plan.empty) {
    throw const FormatException('Choose a shift or time off.');
  }
  return clinic.putRow('staffing', {
    if (existing != null) 'id': existing['id'],
    'dentist': doctor,
    'day': key,
    'shift': plan.shift?.toJson(),
    'leave': plan.leave?.toJson(),
  });
}

class DayPlan {
  DayPlan._(this.key, this.revision, this.entries);
  final String key;
  final String? revision;
  final Map<String, DoctorPlan> entries;

  static Future<DayPlan> load(String key) async {
    final text = await SharedPreferencesAsync().getString(key);
    final items = <String, DoctorPlan>{};
    if (text != null) {
      final data = jsonDecode(text) as Map<String, dynamic>;
      for (final pair in data.entries) {
        final row = pair.value as Map<String, dynamic>;
        if (row.length != 2 ||
            !row.containsKey('leave') ||
            !row.containsKey('shift')) {
          throw const FormatException('Invalid staff plan.');
        }
        items[pair.key] = DoctorPlan(
          shift: RosterPeriod.decode(row['shift']),
          leave: RosterPeriod.decode(row['leave']),
        );
      }
    }
    return DayPlan._(key, text, Map.unmodifiable(items));
  }

  Future<DayPlan> save(
    String doctor,
    DoctorPlan next, {
    required bool Function() current,
  }) async {
    final prefs = SharedPreferencesAsync();
    if (!current() || revision != await prefs.getString(key) || !current()) {
      throw StateError('Changed schedule.');
    }
    final copy = Map<String, DoctorPlan>.of(entries);
    if (next.empty) {
      copy.remove(doctor);
    } else {
      copy[doctor] = next;
    }
    final encoded = jsonEncode(copy);
    await prefs.setString(key, encoded);
    return DayPlan._(key, encoded, Map.unmodifiable(copy));
  }
}
