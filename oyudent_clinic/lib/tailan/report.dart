import 'dart:convert';
import 'dart:typed_data';
import '../clinic.dart';
import '../hospital/attendance_model.dart';
import 'register.dart';

String isoDay(DateTime day) => day.toIso8601String().substring(0, 10);

/// Calendar boundaries and private-clinic deadlines from A/123 §7.
class ReportPeriod {
  ReportPeriod(DateTime date, {this.annual = false})
    : start = DateTime(date.year, annual ? 1 : date.month);
  final DateTime start;
  final bool annual;
  DateTime get stop => DateTime(start.year, start.month + (annual ? 12 : 1));
  DateTime get due => DateTime(stop.year, stop.month, annual ? 10 : 2);
  String get key => isoDay(start).substring(0, annual ? 4 : 7);
  bool includes(DateTime stamp) =>
      !stamp.isBefore(start) && stamp.isBefore(stop);
  ReportPeriod move(int by) => ReportPeriod(
    DateTime(start.year, start.month + (annual ? 12 : 1) * by),
    annual: annual,
  );
}

// Use the same local wall dates as the clinic's chair and attendance functions.
DateTime visitDate(Visit v) =>
    dayOf((v.startedAt ?? v.checkedInAt ?? v.start).toLocal());

enum Group {
  young('5–6', '5–6'),
  twelve('12', '12'),
  eighteen('18', '18'),
  other('Other ages', 'Бусад нас'),
  unknown('Unknown age', 'Нас тодорхойгүй');

  const Group(this.en, this.mn);
  final String en, mn;
  String get label => reportText(en, mn);
  static Group of(int? age) => switch (age) {
    5 || 6 => young,
    12 => twelve,
    18 => eighteen,
    null => unknown,
    _ => other,
  };
}

typedef ReportLine = ({String section, String label, int count});
typedef LedgerRow = Map<String, dynamic>;

class Encounter {
  Encounter(this.visit, this.person, this.history)
    : info = history.isEmpty ? null : Classification.read(history.last);
  final Visit visit;
  final Patient? person;
  final List<LedgerRow> history;
  final Classification? info;
  Group get age => Group.of(person?.ageOn(visitDate(visit)));
  String get sex => switch (person?.gender) {
    'Female' => 'Female',
    'Male' => 'Male',
    _ => 'Unclassified',
  };
  bool get fallback => visit.startedAt == null && visit.checkedInAt == null;
  bool get noCode => info == null || info!.icd.isEmpty;
  bool get review =>
      fallback ||
      age == Group.unknown ||
      sex == 'Unclassified' ||
      noCode ||
      info!.actions.isEmpty ||
      info!.rehabilitated == null;
}

class ClinicReport {
  ClinicReport(Clinic clinic, this.period) : branchId = clinic.branchId {
    if (period.annual) {
      for (final row in clinic.rows('annualResources')) {
        if (row['year'] == period.start.year &&
            (census == null || row['id'] > census!['id'])) {
          census = row;
        }
      }
    }
    final people = {for (final p in clinic.patients) p.id: p};
    final history = <int, List<LedgerRow>>{};
    for (final row in clinic.rows('tailan')) {
      (history[row['visit']] ??= []).add(row);
    }
    final finished = <int>{};
    for (final v in clinic.visits) {
      if (!period.includes(visitDate(v))) continue;
      if (v.stage != Stage.finished) {
        if (v.stage == Stage.arrived) openVisits++;
        continue;
      }
      final rows = history[v.id] ?? [];
      rows.sort((a, b) => (a['id'] as int).compareTo(b['id'] as int));
      final encounter = Encounter(v, people[v.patient], rows);
      visits.add(encounter);
      finished.add(v.id);
      unique.add(v.patient);
      doctors.add(v.dentist);
      examined += v.examined.toSet().length;
      final item = encounter.info;
      if (item == null) continue;
      if (item.icd.isNotEmpty) _increment(codes, item.icd);
      for (final action in item.actions) {
        _increment(actions, (item.kind, action));
      }
      for (final flag in item.dmf) {
        _increment(flags, flag);
      }
      if (item.rehabilitated == true) rehabilitated.add(v.patient);
    }
    visits.sort((a, b) {
      final cmp = visitDate(b.visit).compareTo(visitDate(a.visit));
      return cmp == 0 ? b.visit.id.compareTo(a.visit.id) : cmp;
    });
    for (final e in clinic.entries) {
      if (finished.contains(e.visitId)) {
        treatments++;
      } else if (e.visitId == null && period.includes(e.date.toLocal())) {
        unlinked++;
      }
    }
    for (final row in clinic.rows('attendance')) {
      final shift = DoctorShift(row);
      if (!period.includes(shift.start)) continue;
      if (shift.end == null) {
        openShifts++;
      } else {
        shiftMinutes += shift.minutes;
        shiftDoctors.add(shift.dentist);
      }
    }
  }

  static void _increment<T>(Map<T, int> counts, T key) =>
      counts.update(key, (v) => v + 1, ifAbsent: () => 1);

  final ReportPeriod period;
  LedgerRow? census;
  final int branchId;
  final visits = <Encounter>[];
  final unique = <int>{}, rehabilitated = <int>{};
  final doctors = <String>{}, shiftDoctors = <String>{};
  final actions = <(DentalKind, String), int>{};
  final codes = <String, int>{}, flags = <String, int>{};
  int openVisits = 0,
      examined = 0,
      treatments = 0,
      unlinked = 0,
      shiftMinutes = 0,
      openShifts = 0;

  int get classified => visits.where((e) => e.info != null).length;
  int get pending => visits.where((e) => e.review).length;
  int countKind(DentalKind k) => visits.where((e) => e.info?.kind == k).length;

  List<ReportLine> get lines {
    final t = reportText;
    final items = <ReportLine>[];
    void add(String section, String label, int count) =>
        items.add((section: section, label: label, count: count));
    if (period.annual) {
      final section = t('31 Dec census', '12 сарын 31-ний бүртгэл');
      final checked = t('Reviewed (1=yes)', 'Хянасан (1=тийм)');
      final missing = t('Missing count (1=yes)', 'Дутуу тоо (1=тийм)');
      for (final item in censusCounts.entries) {
        final value = census?[item.key] as int?;
        if (value == null) {
          add(missing, item.value, 1);
        } else {
          add(section, item.value, value);
        }
      }
      for (final item in censusChecks.entries) {
        add(checked, item.value, census?[item.key] == true ? 1 : 0);
      }
    }
    final activity = t('Activity', 'Үйл ажиллагаа');
    add(activity, t('Completed visits', 'Дууссан үзлэг'), visits.length);
    add(activity, t('Unique patients', 'Үйлчлүүлэгчийн тоо'), unique.length);
    add(activity, t('Teeth examined', 'Үзсэн шүд'), examined);
    add(
      activity,
      t('Linked tooth entries', 'Үзлэгтэй холбосон шүдний бүртгэл'),
      treatments,
    );
    add(
      activity,
      t('Patients marked rehabilitated', 'Амны хөндий эрүүлжсэн хүн'),
      rehabilitated.length,
    );
    final hr = t('Doctor activity', 'Эмчийн ажил');
    add(
      hr,
      t('Doctors with completed visits', 'Үзлэг дуусгасан эмч'),
      doctors.length,
    );
    add(
      hr,
      t('Doctors with closed shifts', 'Ээлжээ хаасан эмч'),
      shiftDoctors.length,
    );
    add(hr, t('Closed shift minutes', 'Хаасан ээлжийн минут'), shiftMinutes);
    final checks = t('Review', 'Шалгах');
    add(checks, t('Visits to review', 'Шалгах үзлэг'), pending);
    add(
      checks,
      t('Missing classification', 'Төрөл бүртгээгүй'),
      visits.length - classified,
    );
    add(
      checks,
      t('Missing primary ICD code', 'Үндсэн оношийн кодгүй'),
      visits.where((e) => e.noCode).length,
    );
    add(
      checks,
      t('No treatment tags', 'Эмчилгээний тэмдэглэгээгүй'),
      visits.where((e) => e.info?.actions.isNotEmpty != true).length,
    );
    add(
      checks,
      t('Oral health status unset', 'Эрүүлжсэн эсэх тодорхойгүй'),
      visits.where((e) => e.info?.rehabilitated == null).length,
    );
    add(
      checks,
      t('Scheduled date used', 'Захиалгын огноогоор тооцсон'),
      visits.where((e) => e.fallback).length,
    );
    add(
      checks,
      t('Unlinked tooth entries', 'Үзлэгтэй холбоогүй бүртгэл'),
      unlinked,
    );
    add(checks, t('Open visits', 'Дуусаагүй үзлэг'), openVisits);
    add(checks, t('Open shifts', 'Хаагаагүй ээлж'), openShifts);
    final types = t('Visit type', 'Үзлэгийн төрөл');
    add(
      types,
      t('Initial', 'Анхан'),
      visits.where((e) => e.info?.initial == true).length,
    );
    add(
      types,
      t('Repeat', 'Давтан'),
      visits.where((e) => e.info?.initial == false).length,
    );
    for (final k in DentalKind.values) {
      add('ЭММ-18', k.label, countKind(k));
    }
    for (final g in Group.values) {
      final rows = visits.where((e) => e.age == g);
      add(t('Visits by age', 'Үзлэг насаар'), g.label, rows.length);
      add(
        g.label,
        t('Female', 'Эмэгтэй'),
        rows.where((e) => e.sex == 'Female').length,
      );
      add(
        g.label,
        t('Male', 'Эрэгтэй'),
        rows.where((e) => e.sex == 'Male').length,
      );
      add(
        g.label,
        t('Other / unspecified', 'Бусад / тодорхойгүй'),
        rows.where((e) => e.sex == 'Unclassified').length,
      );
    }
    for (final flag in ['decayed', 'filled', 'missing']) {
      add(
        t('DMF flags by visit', 'ЦЛА үзлэгээр'),
        actionName(flag),
        flags[flag] ?? 0,
      );
    }
    for (final entry in actions.entries) {
      add(entry.key.$1.label, actionName(entry.key.$2), entry.value);
    }
    for (final code in codes.keys.toList()..sort()) {
      add(t('Primary ICD', 'Үндсэн онош • ӨОУА'), code, codes[code]!);
    }
    return items;
  }

  /// Only aggregate values, known labels and the branch label enter the CSV.
  Uint8List csv(String clinic) {
    String cell(String text) {
      final value = text.replaceAll(RegExp(r'[\x00-\x1f]'), ' ').trim();
      final escaped = value.replaceAll('"', '""');
      return '"${RegExp(r'^[=+@-]').hasMatch(value) ? "'" : ""}$escaped"';
    }

    final t = reportText;
    final header = [
      t('Status', 'Төлөв'),
      t('Clinic', 'Эмнэлэг'),
      t('Branch ID', 'Салбарын ID'),
      t('Period', 'Хугацаа'),
      t('Due', 'Хугацааны эцэс'),
      t('Section', 'Бүлэг'),
      t('Indicator', 'Үзүүлэлт'),
      t('Value', 'Тоо'),
    ];
    final prefix = [
      t('Draft • not submitted', 'Ноорог • илгээгээгүй'),
      clinic,
      '$branchId',
      period.key,
      isoDay(period.due),
    ];
    final data = [
      header.map(cell).join(','),
      for (final item in lines)
        '${[...prefix, item.section, item.label].map(cell).join(',')},${item.count}',
    ];
    return Uint8List.fromList(utf8.encode('\uFEFF${data.join('\r\n')}\r\n'));
  }
}
