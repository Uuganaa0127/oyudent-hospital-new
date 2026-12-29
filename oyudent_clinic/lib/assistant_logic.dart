import 'l10n/language.dart';
import 'package:intl/intl.dart';
import 'clinic.dart';
import 'records.dart';

enum DeskTask { schedule, queue, time, openings, teeth, unsupported }

class DeskRequest {
  const DeskRequest(
    this.task, {
    this.doctor = '',
    this.patient = '',
    this.service = '',
    this.date = '',
  });
  final DeskTask task;
  final String doctor, patient, service, date;
  factory DeskRequest.fromModel(Map<String, dynamic> json) {
    final task = DeskTask.values
        .where((e) => e.name == json['task'])
        .firstOrNull;
    if (task == null) {
      throw const FormatException('Unrecognized model response.');
    }
    String field(String key) {
      final value = json[key] ?? '';
      if (value is! String || value.length > 250) {
        throw const FormatException('Invalid model response.');
      }
      return value.trim();
    }

    return DeskRequest(
      task,
      doctor: field('doctor'),
      patient: field('patient'),
      service: field('service'),
      date: field('date'),
    );
  }
}

String deskDate(DateTime value) => displayDate(value, 'EEE, d MMM yyyy');
DateTime requestDay(String date, DateTime now) {
  final today = dayOf(now);
  if (date.isEmpty || date == 'today') return today;
  if (date == 'tomorrow') return DateTime(now.year, now.month, now.day + 1);
  if (date == 'yesterday') return DateTime(now.year, now.month, now.day - 1);
  try {
    final parsed = DateFormat('yyyy-MM-dd').parseStrict(date);
    if (parsed.year < 1900 || parsed.year > 2199) {
      throw const FormatException('Unsupported year.');
    }
    return parsed;
  } catch (_) {
    throw const FormatException(
      'Use today, tomorrow, yesterday or a date such as 2026-12-14.',
    );
  }
}

DeskRequest interpretOffline(String question, Clinic c) {
  final q = question.trim().toLowerCase();
  // Keep the search string intact for names and chart numbers. Match Mongolian
  // stems explicitly because RegExp word boundaries are ASCII-based.
  bool mn(String pattern) => isMongolian && RegExp(pattern).hasMatch(q);
  if (mn(r'устга|цуцал|хойшлуул|шилжүүл|өөрчил|онош|эм бич|жор бич')) {
    return const DeskRequest(DeskTask.unsupported);
  }
  if (RegExp(
    r'\b(delete|cancel|reschedule|diagnos\w*|prescri\w*)\b',
  ).hasMatch(q)) {
    return const DeskRequest(DeskTask.unsupported);
  }
  final task = switch (q) {
    _ when mn(r'үзсэн шүд|шүдний үзлэг|шалгасан шүд') => DeskTask.teeth,
    _ when mn(r'хүлээж|хүлээгдэж|хүлээлг|хүлээгч|дараалал') => DeskTask.queue,
    _ when mn(r'эмчилгээний хугацаа|эмчилгээний цаг|ажилласан|минут') =>
      DeskTask.time,
    _
        when mn(
          r'сул цаг|чөлөөтэй цаг|цаг захиал(?:ах|ъя|ж|маар|на|уул|\s|$)|цаг товло',
        ) =>
      DeskTask.openings,
    _ when mn(r'хуваар|захиалга|цагийн бүртгэл|үзлэгүүд') => DeskTask.schedule,
    _ when RegExp(r'\b(teeth|tooth|examined)\b').hasMatch(q) => DeskTask.teeth,
    _ when RegExp(r'\b(waiting|queue|checked in)\b').hasMatch(q) =>
      DeskTask.queue,
    _ when RegExp(r'\b(minutes|treatment time|chair time)\b').hasMatch(q) =>
      DeskTask.time,
    _
        when RegExp(
          r'\b(book|openings?|slots?|free|available|availability)\b',
        ).hasMatch(q) =>
      DeskTask.openings,
    _ when RegExp(r'\b(schedule|appointments?|calendar)\b').hasMatch(q) =>
      DeskTask.schedule,
    _ => DeskTask.unsupported,
  };
  final date =
      RegExp(
        r'\b(\d{4}-\d{2}-\d{2}|today|tomorrow|yesterday)\b',
      ).firstMatch(q)?.group(0) ??
      (mn(r'маргааш')
          ? 'tomorrow'
          : mn(r'өчигд')
          ? 'yesterday'
          : mn(r'өнөөд')
          ? 'today'
          : '');
  if (date.isEmpty &&
      mn(
        r'(?:^|\s)(?:дараагийн|өмнөх|даваа|мягмар|лхагва|пүрэв|баасан|бямба|ням|долоо хоног|сарын)(?:д|т|ийн|гийн|ын|ны|нд)?(?:\s|[?.,]|$)',
      )) {
    throw const FormatException(
      'Please specify a day using YYYY-MM-DD, today, tomorrow or yesterday.',
    );
  }
  if (date.isEmpty &&
      RegExp(
        r'\b(next|last|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b',
      ).hasMatch(q)) {
    throw const FormatException(
      'Please specify a day using YYYY-MM-DD, today, tomorrow or yesterday.',
    );
  }
  String named(Iterable<String> names) =>
      names.where((s) => q.contains(s.toLowerCase())).firstOrNull ?? '';
  var doctor = named(c.doctors.map((d) => d.name));
  doctor = doctor.isNotEmpty
      ? doctor
      : (RegExp(
              r'\bdr\.?\s+([^\s?,]+)',
              caseSensitive: false,
            ).firstMatch(q)?.group(1) ??
            '');
  final patient =
      RegExp(r'\bpt-\d+\b').firstMatch(q)?.group(0) ??
      named(c.patients.map((p) => p.name));
  final service = named(c.catalog.map((s) => s.name));
  final alias = isMongolian && service.isEmpty
      ? c.catalog
            .where((s) => q.contains(serviceName(s.name).toLowerCase()))
            .firstOrNull
            ?.name
      : null;
  return DeskRequest(
    task,
    doctor: doctor,
    patient: patient,
    service: alias ?? service,
    date: date,
  );
}

T? resolveName<T>(
  String query,
  Iterable<T> records,
  String Function(T) name,
  String label,
) {
  if (query.isEmpty) return null;
  final q = query.toLowerCase().trim();
  final exact = records.where((r) => name(r).toLowerCase() == q).toList();
  final matches = exact.isEmpty
      ? records.where((r) => name(r).toLowerCase().contains(q)).toList()
      : exact;
  if (matches.length != 1) {
    if (isMongolian) {
      final term = switch (label) {
        'doctor' => 'эмч',
        'patient' => 'үйлчлүүлэгч',
        'service' => 'үйлчилгээ',
        _ => 'бүртгэл',
      };
      throw FormatException(
        matches.isEmpty
            ? '“$query” гэсэн $term олдсонгүй.'
            : '“$query” гэсэн хэд хэдэн $term байна. Бүтэн нэр эсвэл картын дугаараа оруулна уу.',
      );
    }
    throw FormatException(
      matches.isEmpty
          ? 'No $label matches “$query”.'
          : 'More than one $label matches “$query”. Please use the full name or patient chart number.',
    );
  }
  return matches.single;
}

class DeskScope {
  const DeskScope(this.task, this.day, this.doctor, this.patient, this.service);
  final DeskTask task;
  final DateTime day;
  final Doctor? doctor;
  final Patient? patient;
  final ClinicService? service;
  factory DeskScope.resolve(DeskRequest r, Clinic c, DateTime now) {
    final chart = c.patients
        .where((p) => p.chart.toLowerCase() == r.patient.toLowerCase())
        .firstOrNull;
    return DeskScope(
      r.task,
      requestDay(r.date, now),
      resolveName(r.doctor, c.doctors, (d) => d.name, 'doctor'),
      chart ?? resolveName(r.patient, c.patients, (p) => p.name, 'patient'),
      resolveName(r.service, c.catalog, (s) => s.name, 'service'),
    );
  }
  String report(Clinic c) {
    var visits = c
        .on(day)
        .where(
          (v) =>
              (doctor == null || v.dentist == doctor!.id) &&
              (patient == null || v.patient == patient!.id) &&
              (service == null || v.service == service!.name),
        );
    final lines = <String>[];
    switch (task) {
      case DeskTask.schedule:
      case DeskTask.queue:
        if (task == DeskTask.queue) {
          visits = visits.where(
            (v) => v.stage == Stage.arrived && !v.inTreatment,
          );
        }
        for (final v in visits) {
          lines.add(
            '${DateFormat.Hm().format(v.start)}   ${c.person(v.patient).name} · ${c.doctor(v.dentist).name}\n${serviceName(v.service)} · ${tr(v.inTreatment ? 'In treatment' : v.stage.label)}',
          );
        }
        return lines.isEmpty
            ? tr(
                task == DeskTask.queue
                    ? 'No patients waiting in this selection.'
                    : 'No appointments in this selection.',
              )
            : lines.join('\n\n');
      case DeskTask.time:
        // The clinic attributes actual minutes to the day the visit was completed.
        for (final d in c.doctors.where(
          (d) => doctor == null || d.id == doctor!.id,
        )) {
          final completed = c.visits.where(
            (v) =>
                v.dentist == d.id &&
                v.stage == Stage.finished &&
                v.endedAt != null &&
                dayOf(v.endedAt!.toLocal()) == day &&
                (patient == null || v.patient == patient!.id) &&
                (service == null || v.service == service!.name),
          );
          final total = completed.fold(
            Duration.zero,
            (sum, v) => sum + (v.elapsed(v.endedAt!) ?? Duration.zero),
          );
          lines.add(
            isMongolian
                ? '${d.name} · ${total.inMinutes} мин · Хугацааг нь бүртгэсэн ${completed.length} үзлэг'
                : '${d.name} · ${total.inMinutes} min · ${completed.length} timed visits',
          );
        }
        return lines.join('\n');
      case DeskTask.teeth:
        if (patient == null) {
          return tr(
            'Include the patient’s full name or chart number, for example “Examined teeth for PT-0001 today”.',
          );
        }
        for (final v in visits) {
          lines.add(
            '${DateFormat.Hm().format(v.start)} · ${c.doctor(v.dentist).name}\n${tr('Examined teeth')} · ${v.examined.isEmpty ? tr('None recorded') : v.examined.join(', ')}',
          );
        }
        return lines.isEmpty
            ? tr('No visits for this patient in this selection.')
            : lines.join('\n\n');
      default:
        return '';
    }
  }
}

List<DateTime> findOpenings(
  Clinic c, {
  required int patient,
  required Doctor doctor,
  required ClinicService service,
  required DateTime day,
  required DateTime now,
}) {
  final slots = <DateTime>[];
  final visits = c.visits
      .where(
        (v) =>
            v.stage != Stage.cancelled &&
            (v.dentist == doctor.id || v.patient == patient),
      )
      .toList();
  for (int minute = 9 * 60; minute + service.minutes <= 18 * 60; minute += 15) {
    final start = DateTime(
          day.year,
          day.month,
          day.day,
          minute ~/ 60,
          minute % 60,
        ),
        end = start.add(Duration(minutes: service.minutes));
    if (!start.isBefore(now) &&
        !visits.any((v) => start.isBefore(v.end) && v.start.isBefore(end))) {
      slots.add(start);
    }
  }
  return slots;
}
