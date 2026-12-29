import 'dart:convert';
import 'dart:typed_data';

import '../clinic.dart';
import '../hospital/attendance_model.dart';
import '../l10n/language.dart';

typedef HrRow = Map<String, dynamic>;

String hrText(String en, String mn) => isMongolian ? mn : en;

Map<String, String> get staffRoles => {
  'doctor': hrText('Doctor', 'Эмч'),
  'assistant': hrText('Dental assistant', 'Эмчийн туслах'),
  'nurse': hrText('Nurse', 'Сувилагч'),
  'reception': hrText('Reception', 'Бүртгэл'),
  'billing': hrText('Billing', 'Тооцоо'),
  'lab': hrText('Laboratory', 'Лаборатори'),
  'stock': hrText('Inventory', 'Агуулах'),
  'admin': hrText('Administrator', 'Удирдлага'),
  'other': hrText('Other', 'Бусад'),
};

String hrDay(DateTime day) => day.toIso8601String().substring(0, 10);

DateTime _day(String? text) {
  final day = DateTime.tryParse('${text ?? ''}T00:00:00Z');
  if (day == null || day.year < 1900 || day.year > 2100 || hrDay(day) != text) {
    throw FormatException(hrText('Check the date.', 'Огноог шалгана уу.'));
  }
  return day;
}

int leaveLength(HrRow row) =>
    _day(row['end']).difference(_day(row['start'])).inDays + 1;

int leaveUsed(Clinic clinic, int employee, int year) => clinic
    .rows('leaveRequests')
    .where(
      (r) =>
          r['employee'] == employee &&
          r['status'] == 'approved' &&
          r['start'].startsWith('$year-'),
    )
    .fold(0, (sum, r) => sum + leaveLength(r));

bool _covers(HrRow employee, HrRow request) =>
    (employee['start'] as String).compareTo(request['start']) <= 0 &&
    (employee['end'] == null ||
        (employee['end'] as String).compareTo(request['end']) >= 0);

Clinic saveEmployee(Clinic clinic, HrRow person) {
  final name = person['name'] as String;
  if (name.trim().isEmpty ||
      name.trim() != name ||
      name.runes.length > 100 ||
      RegExp(r'[\x00-\x1f\x7f-\x9f]').hasMatch(name) ||
      !staffRoles.containsKey(person['role'])) {
    throw FormatException(
      hrText(
        'Enter a name and choose a role.',
        'Нэр оруулж, албан тушаал сонгоно уу.',
      ),
    );
  }
  if (person['id'] != null &&
      !clinic.rows('employees').any((r) => r['id'] == person['id'])) {
    throw FormatException(
      hrText('Refresh this branch.', 'Салбарын мэдээллээ шинэчилнэ үү.'),
    );
  }
  final doctor = person['doctorId'];
  if (doctor != null &&
      (!clinic.doctorIds.contains(doctor) ||
          clinic
              .rows('employees')
              .any(
                (r) => r['id'] != person['id'] && r['doctorId'] == doctor,
              ))) {
    throw FormatException(
      hrText(
        'Choose an unlinked doctor.',
        'Бүртгэлд холбоогүй эмч сонгоно уу.',
      ),
    );
  }
  final rate = person['rate'], allowance = person['leaveDays'];
  if (rate is! int ||
      rate < 0 ||
      rate > 999999999 ||
      !['monthly', 'hourly'].contains(person['payType'])) {
    throw FormatException(
      hrText(
        'Enter a rate from 0 to 999,999,999 ₮.',
        '0–999,999,999 ₮ дүн оруулна уу.',
      ),
    );
  }
  if (allowance is! int || allowance < 0 || allowance > 366) {
    throw FormatException(
      hrText('Enter 0–366 leave days.', 'Амралтын хоног 0–366 байна.'),
    );
  }
  final start = _day(person['start']);
  if (person['end'] != null && _day(person['end']).isBefore(start)) {
    throw FormatException(
      hrText('Check contract dates.', 'Гэрээний хугацааг шалгана уу.'),
    );
  }
  if (person['licenseExpiry'] != null) _day(person['licenseExpiry']);
  final totals = <int, int>{};
  for (final r in clinic.rows('leaveRequests')) {
    if (r['employee'] != person['id'] || r['status'] == 'rejected') continue;
    final year = _day(r['start']).year;
    if (r['status'] == 'approved') {
      totals[year] = (totals[year] ?? 0) + leaveLength(r);
    }
    if (!_covers(person, r) || (totals[year] ?? 0) > allowance) {
      throw FormatException(
        hrText(
          'Existing leave conflicts with this contract or allowance.',
          'Гэрээ эсвэл хоногийн хязгаар нь бүртгэлтэй амралттай зөрчилдөж байна.',
        ),
      );
    }
  }
  return clinic.putRow('employees', person);
}

Clinic requestLeave(Clinic clinic, int employee, String start, String end) {
  final first = _day(start), last = _day(end);
  final row = <String, dynamic>{
    'employee': employee,
    'start': start,
    'end': end,
    'status': 'pending',
    'actor': clinic.actor,
  };
  final person = clinic
      .rows('employees')
      .where((r) => r['id'] == employee)
      .firstOrNull;
  if (first.isAfter(last) ||
      first.year != last.year ||
      person == null ||
      !_covers(person, row)) {
    throw FormatException(
      hrText(
        'Choose dates in one calendar year within the contract.',
        'Гэрээнд багтах нэг жилийн доторх хугацааг сонгоно уу.',
      ),
    );
  }
  for (final r in clinic.rows('leaveRequests')) {
    if (r['employee'] == employee &&
        r['status'] != 'rejected' &&
        start.compareTo(r['end']) <= 0 &&
        end.compareTo(r['start']) >= 0) {
      throw FormatException(
        hrText(
          'Overlaps a pending or approved request.',
          'Хүлээгдэж буй эсвэл зөвшөөрсөн хүсэлттэй давхцана.',
        ),
      );
    }
  }
  return clinic.putRow('leaveRequests', row);
}

Clinic decideLeave(Clinic clinic, int id, {required bool approve}) {
  final r = clinic
      .rows('leaveRequests')
      .where((r) => r['id'] == id)
      .firstOrNull;
  if (r == null || r['status'] != 'pending') {
    throw FormatException(
      hrText(
        'This request is no longer pending.',
        'Хүсэлтийг аль хэдийн шийдсэн байна.',
      ),
    );
  }
  final person = clinic
      .rows('employees')
      .firstWhere((p) => p['id'] == r['employee']);
  if (approve &&
      leaveUsed(clinic, r['employee'], _day(r['start']).year) + leaveLength(r) >
          person['leaveDays']) {
    throw FormatException(
      hrText(
        'Insufficient leave balance.',
        'Амралтын үлдэгдэл хүрэлцэхгүй байна.',
      ),
    );
  }
  return clinic.putRow('leaveRequests', {
    ...r,
    'status': approve ? 'approved' : 'rejected',
    'actor': clinic.actor,
  });
}

List<String> hrAlerts(HrRow person, DateTime today) {
  final date = _day(hrDay(today));
  final messages = <String>[];
  void expiry(String label, String? value) {
    if (value == null) return;
    final days = _day(value).difference(date).inDays;
    if (days < 0) {
      messages.add(hrText('$label expired', '$label дууссан'));
    } else if (days <= 30) {
      messages.add(
        hrText('$label ends in $days d', '$label дуусахад $days хоног'),
      );
    }
  }

  expiry(hrText('Contract', 'Гэрээ'), person['end']);
  expiry(hrText('License', 'Лиценз'), person['licenseExpiry']);
  if (person['licenseExpiry'] == null && person['role'] == 'doctor') {
    messages.add(hrText('License date missing', 'Лицензийн огноо дутуу'));
  }
  return messages;
}

/// Minutes are exact. Overtime is part of total time. Estimates apply current
/// rates and explicitly chosen hours, never post to the billing ledger.
class PayHours {
  const PayHours(
    this.total,
    this.overtime, {
    this.factor = 150,
    this.standard = 160,
    this.manual = false,
  });
  final int total, overtime, factor, standard;
  final bool manual;
  int get regular => total - overtime;

  int gross(HrRow person) {
    if (total < 0 ||
        total > 744 * 60 ||
        overtime < 0 ||
        overtime > total ||
        factor < 100 ||
        factor > 500 ||
        standard < 1 ||
        standard > 744) {
      throw FormatException(
        hrText(
          'Check hours, overtime and multiplier.',
          'Ажилласан цаг, илүү цаг, коэффициентоо шалгана уу.',
        ),
      );
    }
    final int rate = person['rate'];
    final divisor = person['payType'] == 'monthly' ? standard : 1;
    return (rate * (regular * 100 + overtime * factor) / (6000 * divisor))
        .round();
  }
}

class PayEstimate {
  PayEstimate(this.person, this.hours);
  final HrRow person;
  final PayHours hours;
  int get gross => hours.gross(person);
}

List<PayEstimate> estimates(
  Clinic clinic,
  DateTime month,
  Map<int, PayHours> overrides,
) {
  final first = hrDay(DateTime(month.year, month.month));
  final last = hrDay(DateTime(month.year, month.month + 1, 0));
  final hours = <String, List<DoctorShift>>{};
  for (final row in clinic.rows('attendance')) {
    if (row['outAt'] != null) {
      (hours[row['dentist']] ??= []).add(DoctorShift(row));
    }
  }
  DateTime wall(DateTime d) =>
      DateTime.utc(d.year, d.month, d.day, d.hour, d.minute);
  final estimates = <PayEstimate>[];
  for (final p in clinic.rows('employees')) {
    if (first.compareTo(p['end'] ?? last) > 0 ||
        last.compareTo(p['start']) < 0) {
      continue;
    }
    final totals = <String, int>{};
    final from = _day(first.compareTo(p['start']) > 0 ? first : p['start']);
    final stop = _day(
      last.compareTo(p['end'] ?? last) <= 0 ? last : p['end'],
    ).add(const Duration(days: 1));
    // Count only completed attendance within this month and contract.
    // Midnight splits ensure no lost or duplicated minutes at month edges.
    for (final shift in hours[p['doctorId']] ?? const <DoctorShift>[]) {
      var cursor = wall(shift.start);
      if (cursor.isBefore(from)) cursor = from;
      final end = wall(shift.end!);
      while (cursor.isBefore(stop) && cursor.isBefore(end)) {
        final day = hrDay(cursor);
        final midnight = DateTime.utc(
          cursor.year,
          cursor.month,
          cursor.day + 1,
        );
        final next = end.isBefore(midnight) ? end : midnight;
        totals[day] = (totals[day] ?? 0) + next.difference(cursor).inMinutes;
        cursor = next;
      }
    }
    final worked = totals.values.fold<int>(0, (sum, m) => sum + m);
    final overtime = totals.values.fold<int>(
      0,
      (sum, m) => sum + (m > 480 ? m - 480 : 0),
    );
    estimates.add(
      PayEstimate(p, overrides[p['id']] ?? PayHours(worked, overtime)),
    );
  }
  return estimates;
}

Uint8List payCsv(String branch, DateTime month, List<PayEstimate> estimates) {
  String cell(Object value) {
    final text = value.toString();
    final safe = RegExp(r'^[\s\x00-\x1f]*[=+@-]').hasMatch(text)
        ? "'$text"
        : text;
    return '"${safe.replaceAll('"', '""')}"';
  }

  final rows = <List<Object>>[
    [
      'Branch',
      'Month',
      'Employee ID',
      'Name',
      'Role',
      'Basis',
      'Rate MNT',
      'Source',
      'Regular min',
      'Overtime min',
      'Overtime %',
      'Standard monthly h',
      'Estimated gross MNT',
    ],
    for (final e in estimates)
      [
        branch,
        hrDay(month).substring(0, 7),
        e.person['id'],
        e.person['name'],
        e.person['role'],
        e.person['payType'],
        e.person['rate'],
        e.hours.manual
            ? 'Manual'
            : e.person['doctorId'] == null
            ? 'No input'
            : 'Attendance',
        e.hours.regular,
        e.hours.overtime,
        e.hours.factor,
        e.hours.standard,
        e.gross,
      ],
  ];
  return utf8.encode(
    '\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n',
  );
}
