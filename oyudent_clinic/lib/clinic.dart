import 'dart:convert';
import 'records.dart';
import 'hospital/files.dart';
import 'hospital/session.dart';
import 'hospital/supplies_model.dart';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

const dentists = ['Dr. Anu', 'Dr. Temuulen', 'Dr. Enkhjin'];
const durations = [15, 30, 45, 60, 90, 120];

enum Stage {
  booked('Booked'),
  arrived('Checked in'),
  finished('Completed'),
  cancelled('Cancelled');

  const Stage(this.label);
  final String label;
}

class Patient {
  const Patient(
    this.id,
    this.name,
    this.phone, {
    this.birthDate,
    this.gender = '',
    this.address = '',
    this.emergency = '',
    this.allergies = '',
    this.medicalNotes = '',
  });
  final int id;
  final String name, phone, gender, address, emergency, allergies, medicalNotes;
  final DateTime? birthDate;
  int? ageOn(DateTime day) {
    final birth = birthDate;
    if (birth == null || day.isBefore(birth)) return null;
    final beforeBirthday =
        day.month < birth.month ||
        day.month == birth.month && day.day < birth.day;
    return day.year - birth.year - (beforeBirthday ? 1 : 0);
  }

  String get chart => 'PT-${id.toString().padLeft(4, '0')}';
  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'phone': phone,
    'birthDate': birthDate?.toIso8601String(),
    'gender': gender,
    'address': address,
    'emergency': emergency,
    'allergies': allergies,
    'medicalNotes': medicalNotes,
  };
  factory Patient.fromJson(Map<String, dynamic> j) => Patient(
    j['id'],
    j['name'],
    j['phone'],
    birthDate: DateTime.tryParse(j['birthDate'] ?? ''),
    gender: j['gender'] ?? '',
    address: j['address'] ?? '',
    emergency: j['emergency'] ?? '',
    allergies: j['allergies'] ?? '',
    medicalNotes: j['medicalNotes'] ?? '',
  );
}

class Visit {
  const Visit(
    this.id,
    this.patient,
    this.dentist,
    this.service,
    this.start,
    this.minutes,
    this.stage, {
    this.checkedInAt,
    this.startedAt,
    this.endedAt,
    this.examined = const [],
    bool activeAtReception = false,
  }) : _activeAtReception = activeAtReception;
  final int id, patient, minutes;
  final String dentist, service;
  final DateTime start;
  final Stage stage;
  DateTime get end => start.add(Duration(minutes: minutes));
  final DateTime? checkedInAt, startedAt, endedAt;
  // Reception receives a read-only status, without the treatment timestamps.
  final bool _activeAtReception;
  bool get inTreatment =>
      stage == Stage.arrived && (startedAt != null || _activeAtReception);
  final List<int> examined;
  Duration? elapsed(DateTime now) {
    if (startedAt == null) return null;
    final duration = (endedAt ?? now).difference(startedAt!);
    return duration.isNegative ? Duration.zero : duration;
  }

  Visit update({
    Stage? stage,
    DateTime? checkedInAt,
    DateTime? startedAt,
    DateTime? endedAt,
    List<int>? examined,
  }) => Visit(
    id,
    patient,
    dentist,
    service,
    start,
    minutes,
    stage ?? this.stage,
    checkedInAt: checkedInAt ?? this.checkedInAt,
    startedAt: startedAt ?? this.startedAt,
    endedAt: endedAt ?? this.endedAt,
    activeAtReception: _activeAtReception,
    examined: examined ?? this.examined,
  );
  Map<String, dynamic> toJson() => {
    'id': id,
    'patient': patient,
    'dentist': dentist,
    'service': service,
    'start': start.toIso8601String(),
    'minutes': minutes,
    'stage': stage.name,
    'checkedInAt': checkedInAt?.toIso8601String(),
    'startedAt': startedAt?.toIso8601String(),
    'endedAt': endedAt?.toIso8601String(),
    'examined': examined,
  };
  factory Visit.fromJson(
    Map<String, dynamic> j, {
    bool activeAtReception = false,
  }) => Visit(
    j['id'],
    j['patient'],
    j['dentist'],
    j['service'],
    DateTime.parse(j['start']),
    j['minutes'],
    Stage.values.byName(j['stage']),
    checkedInAt: DateTime.tryParse(j['checkedInAt'] ?? ''),
    startedAt: DateTime.tryParse(j['startedAt'] ?? ''),
    endedAt: DateTime.tryParse(j['endedAt'] ?? ''),
    examined: List<int>.from(j['examined'] ?? []),
    activeAtReception: activeAtReception,
  );
}

DateTime dayOf(DateTime d) => DateTime(d.year, d.month, d.day);

class Clinic {
  const Clinic(
    this.patients,
    this.visits, {
    this.doctors = starterDoctors,
    this.catalog = starterCatalog,
    this.entries = const [],
    this.tables = const {},
    this.branchId = 0,
    this.actor = 'Local demo',
  });
  final String actor;
  final int branchId;
  final Map<String, List<Map<String, dynamic>>> tables;

  List<Map<String, dynamic>> rows(String table) => tables[table] ?? const [];
  int nextId(String table) => _next(rows(table).map((r) => r['id'] as int));

  Clinic putRow(String table, Map<String, dynamic> row) {
    final id = row['id'] ?? nextId(table);
    if (id is! int || id < 1) {
      throw const FormatException('Invalid record number.');
    }
    final old = rows(table);
    final value = <String, dynamic>{...row, 'id': id};
    return copy(
      tables: {
        ...tables,
        table: [
          for (final r in old)
            if (r['id'] == id) value else r,
          if (!old.any((r) => r['id'] == id)) value,
        ],
      },
    );
  }

  Clinic removeRow(String table, int id) => copy(
    tables: {
      ...tables,
      table: rows(table).where((r) => r['id'] != id).toList(),
    },
  );

  final List<Doctor> doctors;
  Doctor doctor(String id) => doctors.firstWhere((d) => d.id == id);
  List<String> get doctorIds => doctors.map((d) => d.id).toList();
  Visit visit(int id) => visits.firstWhere((v) => v.id == id);
  Clinic saveDoctor({
    String? id,
    required String name,
    required String specialty,
    required String room,
    required String phone,
    required String email,
  }) {
    if (name.trim().isEmpty) {
      throw const FormatException('Enter the doctor’s name.');
    }
    if (id != null && !doctorIds.contains(id)) {
      throw const FormatException('Unknown doctor.');
    }
    final d = Doctor(
      id ?? 'doctor-${doctors.length + 1}',
      name.trim(),
      specialty: specialty.trim(),
      room: room.trim(),
      phone: phone.trim(),
      email: email.trim(),
    );
    return copy(
      doctors: id == null
          ? [...doctors, d]
          : [for (final old in doctors) old.id == id ? d : old],
    );
  }

  final List<ClinicService> catalog;
  final List<ToothEntry> entries;
  Clinic copy({
    List<Doctor>? doctors,
    List<Patient>? patients,
    List<Visit>? visits,
    List<ClinicService>? catalog,
    List<ToothEntry>? entries,
    Map<String, List<Map<String, dynamic>>>? tables,
    int? branchId,
    String? actor,
  }) => Clinic(
    patients ?? this.patients,
    visits ?? this.visits,
    doctors: doctors ?? this.doctors,
    catalog: catalog ?? this.catalog,
    entries: entries ?? this.entries,
    tables: tables ?? this.tables,
    branchId: branchId ?? this.branchId,
    actor: actor ?? this.actor,
  );
  Clinic saveService({
    int? id,
    required String name,
    required int price,
    required int minutes,
    required String category,
  }) {
    final clean = name.trim();
    if (clean.isEmpty || category.trim().isEmpty) {
      throw const FormatException('Enter a service name and category.');
    }
    if (price < 0 || price > 999999999 || !durations.contains(minutes)) {
      throw const FormatException('Enter a valid price and duration.');
    }
    if (id != null && !catalog.any((s) => s.id == id)) {
      throw const FormatException('Unknown service.');
    }
    if (catalog.any(
      (s) => s.id != id && s.name.toLowerCase() == clean.toLowerCase(),
    )) {
      throw const FormatException('A service with this name already exists.');
    }
    final service = ClinicService(
      id ?? _next(catalog.map((s) => s.id)),
      clean,
      price,
      minutes,
      category.trim(),
    );
    return copy(
      catalog: id == null
          ? [...catalog, service]
          : [for (final s in catalog) s.id == id ? service : s],
    );
  }

  Clinic recordTooth({
    required int patient,
    required int tooth,
    required int serviceId,
    required String material,
    required String lot,
    required String note,
    required String dentist,
    required DateTime date,
    int? visitId,
    int units = 1,
  }) {
    if (!patients.any((p) => p.id == patient) ||
        !isPermanentTooth(tooth) ||
        !doctorIds.contains(dentist)) {
      throw const FormatException('Choose a patient, tooth and dentist.');
    }
    final linked = visitId == null ? null : visit(visitId);
    if (linked != null &&
        (linked.stage != Stage.arrived ||
            linked.startedAt == null ||
            linked.dentist != dentist ||
            linked.patient != patient)) {
      throw const FormatException(
        'Start treatment for this patient and doctor first.',
      );
    }
    final service = catalog.where((s) => s.id == serviceId).firstOrNull;
    if (service == null) throw const FormatException('Select a service.');
    if (lot.trim().isNotEmpty && material.trim().isEmpty) {
      throw const FormatException('Add the material name for this lot.');
    }
    final entry = ToothEntry(
      _next(entries.map((e) => e.id)),
      patient,
      tooth,
      service.id,
      service.name,
      service.price,
      material.trim(),
      lot.trim(),
      note.trim(),
      dentist,
      dayOf(date),
      visitId: visitId,
    );
    final next = (linked == null ? this : setExamined(linked.id, tooth, true))
        .copy(entries: [...entries, entry]);
    return deductTreatmentStock(next, entry, units: units);
  }

  final List<Patient> patients;
  final List<Visit> visits;
  Patient person(int id) => patients.firstWhere((p) => p.id == id);
  List<Visit> on(DateTime date) =>
      visits.where((v) => dayOf(v.start) == dayOf(date)).toList()
        ..sort((a, b) => a.start.compareTo(b.start));
  List<Patient> searchPatients(String query) {
    final q = query.toLowerCase().trim();
    final digits = q.replaceAll(RegExp(r'[\s()+-]'), '');
    final phoneQuery = RegExp(r'^\d+$').hasMatch(digits);
    return patients
        .where(
          (p) =>
              p.name.toLowerCase().contains(q) ||
              p.chart.toLowerCase().contains(q) ||
              (phoneQuery &&
                  p.phone.replaceAll(RegExp(r'\D'), '').contains(digits)),
        )
        .toList()
      ..sort((a, b) => a.name.compareTo(b.name));
  }

  String encode() => jsonEncode({
    'version': 4,
    'tables': tables,
    'doctors': doctors,
    'patients': patients,
    'visits': visits,
    'catalog': catalog,
    'entries': entries,
  });
  factory Clinic.decode(String s) => Clinic.fromMap(jsonDecode(s));
  factory Clinic.fromMap(Map<String, dynamic> j) {
    if (![1, 2, 3, 4].contains(j['version'])) {
      throw const FormatException('Unknown data version');
    }
    final active = Set<int>.from(j['activeVisitIds'] ?? const []);
    return Clinic(
      [for (final p in j['patients']) Patient.fromJson(p)],
      [
        for (final v in j['visits'])
          Visit.fromJson(v, activeAtReception: active.contains(v['id'])),
      ],
      tables: {
        for (final entry in (j['tables'] as Map? ?? {}).entries)
          entry.key as String: List<Map<String, dynamic>>.from(entry.value),
      },
      doctors: j['version'] >= 3
          ? [for (final d in j['doctors']) Doctor.fromJson(d)]
          : starterDoctors,
      catalog: j['version'] == 1
          ? starterCatalog
          : [for (final s in j['catalog']) ClinicService.fromJson(s)],
      entries: j['version'] == 1
          ? []
          : [for (final e in j['entries']) ToothEntry.fromJson(e)],
    );
  }
  factory Clinic.demo(DateTime now) {
    const names = [
      'Ariunaa Bold',
      'Bilguun Enkh',
      'Nomin Ganbaatar',
      'Tenuun Bat',
      'Anujin Dorj',
      'Saruul Erdene',
    ];
    final people = [
      for (var i = 0; i < names.length; i++)
        Patient(i + 1, names[i], '0000 000${i + 1}'),
    ];
    const times = [540, 585, 630, 690, 810, 900];
    return Clinic(people, [
      for (var i = 0; i < times.length; i++)
        Visit(
          i + 1,
          i + 1,
          dentists[i % 3],
          starterCatalog[i % 5].name,
          DateTime(now.year, now.month, now.day, times[i] ~/ 60, times[i] % 60),
          [30, 45, 30, 60, 45, 30][i],
          [
            Stage.finished,
            Stage.arrived,
            Stage.booked,
            Stage.booked,
            Stage.booked,
            Stage.booked,
          ][i],
        ),
    ]);
  }
  int _next(Iterable<int> ids) => ids.fold(0, (a, b) => a > b ? a : b) + 1;
  Clinic register(
    String name,
    String phone, {
    int? id,
    DateTime? birthDate,
    String gender = '',
    String address = '',
    String emergency = '',
    String allergies = '',
    String medicalNotes = '',
  }) {
    if (id != null && !patients.any((p) => p.id == id)) {
      throw const FormatException('Unknown patient.');
    }
    if (birthDate != null && dayOf(birthDate).isAfter(dayOf(DateTime.now()))) {
      throw const FormatException('Date of birth must be today or earlier.');
    }
    final digits = phone.replaceAll(RegExp(r'[\s()+-]'), '');
    if (name.trim().isEmpty || !RegExp(r'^\d{6,15}$').hasMatch(digits)) {
      throw const FormatException(
        'Enter a patient name and a valid phone number.',
      );
    }
    final patient = Patient(
      id ?? _next(patients.map((p) => p.id)),
      name.trim(),
      phone.trim(),
      birthDate: birthDate,
      gender: gender.trim(),
      address: address.trim(),
      emergency: emergency.trim(),
      allergies: allergies.trim(),
      medicalNotes: medicalNotes.trim(),
    );
    return copy(
      patients: id == null
          ? [...patients, patient]
          : [for (final p in patients) p.id == id ? patient : p],
    );
  }

  Clinic book(
    int patient,
    String dentist,
    String service,
    DateTime start,
    int minutes,
  ) {
    if (!patients.any((p) => p.id == patient) ||
        !doctorIds.contains(dentist) ||
        !catalog.any((s) => s.name == service) ||
        !durations.contains(minutes)) {
      throw const FormatException(
        'Choose a patient, dentist, service and duration.',
      );
    }
    final end = start.add(Duration(minutes: minutes));
    if (dayOf(start) != dayOf(end.subtract(const Duration(microseconds: 1)))) {
      throw const FormatException(
        'Choose a booking that finishes the same day.',
      );
    }
    for (final v in visits) {
      if (v.stage == Stage.cancelled ||
          !start.isBefore(v.end) ||
          !v.start.isBefore(end)) {
        continue;
      }
      if (v.dentist == dentist) {
        throw const FormatException(
          'This dentist already has a visit at that time.',
        );
      }
      if (v.patient == patient) {
        throw const FormatException(
          'This patient already has a visit at that time.',
        );
      }
    }
    return copy(
      visits: [
        ...visits,
        Visit(
          _next(visits.map((v) => v.id)),
          patient,
          dentist,
          service,
          start,
          minutes,
          Stage.booked,
        ),
      ],
    );
  }

  Clinic _replaceVisit(Visit visit) =>
      copy(visits: [for (final v in visits) v.id == visit.id ? visit : v]);
  Duration completedTime(String doctorId, DateTime day) {
    var total = Duration.zero;
    for (final v in visits) {
      final end = v.endedAt;
      if (v.dentist == doctorId &&
          v.stage == Stage.finished &&
          end != null &&
          dayOf(end.toLocal()) == dayOf(day)) {
        total += v.elapsed(end) ?? Duration.zero;
      }
    }
    return total;
  }

  Clinic startTreatment(int id, {DateTime? at}) {
    final v = visit(id), now = (at ?? DateTime.now()).toUtc();
    if (v.stage != Stage.arrived || v.startedAt != null) {
      throw const FormatException('This visit cannot start treatment.');
    }
    if (visits.any(
      (other) =>
          other.stage == Stage.arrived &&
          other.startedAt != null &&
          (other.dentist == v.dentist || other.patient == v.patient),
    )) {
      throw const FormatException(
        'Finish the active treatment for this doctor or patient first.',
      );
    }
    if (v.checkedInAt != null && now.isBefore(v.checkedInAt!)) {
      throw const FormatException(
        'Treatment starts before check-in. Check the device clock.',
      );
    }
    return _replaceVisit(v.update(startedAt: now));
  }

  Clinic setExamined(int id, int tooth, bool seen) {
    final v = visit(id);
    if (!isPermanentTooth(tooth) || v.stage != Stage.arrived) {
      throw const FormatException(
        'Only an open visit can record examined teeth.',
      );
    }
    if (!seen && entries.any((e) => e.visitId == id && e.tooth == tooth)) {
      throw const FormatException(
        'This tooth has a treatment recorded for this visit.',
      );
    }
    final teeth = v.examined.toSet();
    if (seen) {
      teeth.add(tooth);
    } else {
      teeth.remove(tooth);
    }
    return _replaceVisit(v.update(examined: teeth.toList()..sort()));
  }

  Clinic change(int id, Stage stage, {DateTime? at}) {
    final old = visits.firstWhere((v) => v.id == id);
    final allowed = switch (old.stage) {
      Stage.booked => [Stage.arrived, Stage.cancelled],
      Stage.arrived => [Stage.finished, Stage.cancelled],
      _ => <Stage>[],
    };
    if (!allowed.contains(stage)) {
      throw const FormatException('This status change is unavailable.');
    }
    final now = (at ?? DateTime.now()).toUtc();
    if (old.startedAt != null && now.isBefore(old.startedAt!)) {
      throw const FormatException(
        'The device clock is earlier than the treatment start.',
      );
    }
    return _replaceVisit(
      old.update(
        stage: stage,
        checkedInAt: stage == Stage.arrived ? now : null,
        endedAt: old.startedAt != null ? now : null,
      ),
    );
  }
}

typedef SaveClinic = Future<void> Function(String data);

class ClinicStore extends ChangeNotifier {
  ClinicStore(this.clinic, this._write, {this.session});

  final HospitalSession? session;
  int? get portalPatient => session?.patient;
  bool get isDoctor => session?.role == 'doctor';
  Doctor? get signedInDoctor {
    if (!isDoctor) return null;
    final id = session!.doctorId;
    if (id == null || id.isEmpty) return null;
    return clinic.doctors.where((d) => d.id == id).firstOrNull;
  }

  bool get frontDesk =>
      session == null || session!.admin || session!.role == 'reception';

  // Shared branches are authoritative. Only a successful explicit save writes
  // to the API. Polling never merges local demo records or retries a write.
  static const _autoKey = 'oyudent.shared.autoSync';
  final autoSync = ValueNotifier<bool>(false);
  final syncStatus = ValueNotifier<({DateTime? checked, String? issue})>((
    checked: null,
    issue: null,
  ));
  bool _polling = false;

  Future<bool> setAutoSync(bool enabled) async {
    if (session == null || portalPatient != null) return false;
    autoSync.value = enabled;
    syncStatus.value = (checked: null, issue: null);
    try {
      await SharedPreferencesAsync().setBool(_autoKey, enabled);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> pollChanges({
    required bool Function() canApply,
    // An explicit chair-side read can run independently of background sync.
    // Reject a reassigned visit before replacing a chart that's still open.
    bool Function(Clinic, RowData)? acceptForChair,
  }) async {
    final remote = session;
    final manual = acceptForChair != null;
    if (manual && (_saving || _polling)) {
      throw const FormatException('Please wait for the current save.');
    }
    if (remote == null ||
        portalPatient != null ||
        _saving ||
        _polling ||
        !(manual || autoSync.value) ||
        !canApply()) {
      return;
    }
    final initial = clinic;
    final revision = remote.revision;
    final branch = remote.branch;
    final actor = remote.user;
    bool current() =>
        canApply() &&
        (manual || autoSync.value) &&
        !_saving &&
        identical(clinic, initial) &&
        remote.revision == revision &&
        branch == remote.branch &&
        actor == remote.user;
    _polling = true;
    try {
      final latest = (await remote.call('revision'))['revision'] as int;
      if (!current()) return;
      if (latest != revision) {
        final info = await remote.call('state');
        if (!current()) return;
        if ((info['revision'] as int) < revision) {
          throw const FormatException('Refresh this branch before saving.');
        }
        final next = Clinic.fromMap(
          info['clinic'],
        ).copy(actor: actor, branchId: branch);
        if (acceptForChair != null && !acceptForChair(next, info)) {
          throw const FormatException(
            'The record or access changed. Close and reopen this form.',
          );
        }
        remote.acceptSnapshot(info);
        clinic = next;
        notifyListeners();
      }
      syncStatus.value = (checked: DateTime.now(), issue: null);
    } catch (e) {
      if (manual) rethrow;
      if (current()) {
        syncStatus.value = (
          checked: syncStatus.value.checked,
          issue: e is FormatException
              ? e.message
              : 'Sync unavailable. Retrying automatically.',
        );
      }
    } finally {
      _polling = false;
    }
  }

  bool can(String scope) {
    final api = session;
    if (api == null) return true;
    if (api.role == 'reception' &&
        !const {'schedule', 'patients', 'assistant'}.contains(scope)) {
      return false;
    }
    if (isDoctor && signedInDoctor == null) return false;
    return api.scopes.contains(scope);
  }

  String get branchName => session?.branchName ?? 'Local demo';

  static Future<ClinicStore> shared(HospitalSession session) async {
    final data = await session.read();
    final store = ClinicStore(
      Clinic.decode(data).copy(actor: session.user, branchId: session.branch),
      session.write,
      session: session,
    );
    if (session.patient == null) {
      try {
        store.autoSync.value =
            await SharedPreferencesAsync().getBool(_autoKey) ??
            Uri.base.queryParameters.containsKey('station');
      } catch (_) {
        // Optional storage may be unavailable in a private browser window.
      }
    }
    return store;
  }

  Future<void> refresh() async {
    final remote = session;
    if (remote == null) return;
    if (_saving) {
      throw const FormatException('Please wait for the current save.');
    }
    _saving = true;
    try {
      final snapshot = await remote.read();
      clinic = Clinic.decode(
        snapshot,
      ).copy(actor: remote.user, branchId: remote.branch);
      notifyListeners();
    } finally {
      _saving = false;
    }
  }

  Future<String> saveBlob(Uint8List bytes) async {
    if (bytes.isEmpty || bytes.length > 128 * 1024 * 1024) {
      throw const FormatException('Choose a file between 1 byte and 128 MB.');
    }
    return session?.upload(bytes) ?? saveLocalFile(bytes);
  }

  Future<Uint8List> readBlob(String key) =>
      session?.download(key) ?? readLocalFile(key);
  Future<void> deleteBlob(String key) async {
    if (clinic.tables.values.any((rows) => rows.any((r) => r['blob'] == key))) {
      return;
    }
    await (session?.discard(key) ?? removeLocalFile(key));
  }

  Clinic clinic;
  final SaveClinic _write;
  bool _saving = false;
  static Future<ClinicStore> open() async {
    final prefs = SharedPreferencesAsync();
    const key = 'oyudent.clinic.demo.v1';
    final saved = await prefs.getString(key);
    final initial = saved == null
        ? Clinic.demo(DateTime.now())
        : Clinic.decode(saved);
    if (saved == null) await prefs.setString(key, initial.encode());
    return ClinicStore(initial, (data) => prefs.setString(key, data));
  }

  Future<void> update(Clinic Function(Clinic) edit) async {
    if (_saving) {
      throw const FormatException(
        'Another change is saving. Please try again.',
      );
    }
    _saving = true;
    try {
      final next = edit(clinic);
      await _write(next.encode());
      clinic = next;
      notifyListeners();
    } finally {
      _saving = false;
    }
  }
}
