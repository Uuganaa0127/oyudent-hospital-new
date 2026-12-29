import '../clinic.dart';
import '../workforce/model.dart' show hrAlerts;

/// Count each staff member once even if two documents require renewal.
class ClinicPriorities {
  ClinicPriorities(
    Clinic clinic,
    DateTime date, {
    String? doctor,
    bool includeHR = false,
  }) {
    final day = dayOf(date).toIso8601String().substring(0, 10);
    for (final item in clinic.rows('coordination')) {
      if ((doctor != null && item['dentist'] != doctor) ||
          !const {'open', 'waiting', 'active'}.contains(item['status'])) {
        continue;
      }
      open++;
      final cmp = (item['due'] as String).compareTo(day);
      if (cmp < 0) lateCount++;
      if (cmp == 0) dueToday++;
    }
    if (!includeHR) return;
    leave = clinic
        .rows('leaveRequests')
        .where((r) => r['status'] == 'pending')
        .length;
    renewals = clinic
        .rows('employees')
        .where((r) => hrAlerts(r, date).isNotEmpty)
        .length;
  }
  int open = 0, lateCount = 0, dueToday = 0, leave = 0, renewals = 0;
}
