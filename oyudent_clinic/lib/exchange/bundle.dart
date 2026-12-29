import 'dart:convert';
import 'dart:math';

import '../clinic.dart';
import '../coordination/tasks.dart';

final _random = Random.secure();

// A fresh UUID per resource and export. These are references within the
// collection only. A local chart number is not a global patient identifier.
String _urn() {
  final bytes = List<int>.generate(16, (_) => _random.nextInt(256));
  bytes[6] = bytes[6] & 0x0f | 0x40;
  bytes[8] = bytes[8] & 0x3f | 0x80;
  final text = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return 'urn:uuid:${text.substring(0, 8)}-${text.substring(8, 12)}-${text.substring(12, 16)}-${text.substring(16, 20)}-${text.substring(20)}';
}

/// Only appointments that are visible in this branch and belong to this
/// patient. Recheck doctor ownership even on an unfiltered demo fixture.
List<Visit> exchangeVisits(ClinicStore store, int patient) {
  if (!canCoordinate(store) || !store.can('schedule')) return const [];
  return store.clinic.visits
      .where(
        (v) =>
            v.patient == patient &&
            v.stage != Stage.cancelled &&
            (!store.isDoctor || store.signedInDoctor!.id == v.dentist),
      )
      .toList()
    ..sort((a, b) => a.start.compareTo(b.start));
}

String patientBundle(
  ClinicStore store,
  int patient, {
  bool contact = false,
  bool appointments = false,
}) {
  if (!canCoordinate(store) || (appointments && !store.can('schedule'))) {
    throw StateError('Record access required');
  }
  final person = store.clinic.person(patient);
  final entries = <Map<String, dynamic>>[];
  String add(Map<String, dynamic> resource) {
    final url = _urn();
    entries.add({'fullUrl': url, 'resource': resource});
    return url;
  }

  final clinic = add({
    'resourceType': 'Organization',
    'name': store.branchName,
  });
  final patientRef = add({
    'resourceType': 'Patient',
    'name': [
      {'text': person.name},
    ],
    'managingOrganization': {'reference': clinic},
    if (contact && person.phone.trim().isNotEmpty)
      'telecom': [
        {'system': 'phone', 'value': person.phone},
      ],
    if (contact && person.birthDate != null)
      'birthDate': person.birthDate!.toIso8601String().split('T').first,
  });
  if (appointments) {
    final doctors = <String, String>{};
    for (final visit in exchangeVisits(store, patient)) {
      final practitioner = doctors.putIfAbsent(
        visit.dentist,
        () => add({
          'resourceType': 'Practitioner',
          'name': [
            {'text': store.clinic.doctor(visit.dentist).name},
          ],
        }),
      );
      add({
        'resourceType': 'Appointment',
        'status': switch (visit.stage) {
          Stage.booked => 'booked',
          Stage.arrived => 'arrived',
          Stage.finished => 'fulfilled',
          Stage.cancelled => throw StateError('Cancelled visit'),
        },
        'start': visit.start.toUtc().toIso8601String(),
        'end': visit.end.toUtc().toIso8601String(),
        'minutesDuration': visit.minutes,
        if (visit.service.trim().isNotEmpty) 'description': visit.service,
        'participant': [
          for (final ref in [patientRef, practitioner])
            {
              'actor': {'reference': ref},
              'status': 'accepted',
            },
        ],
      });
    }
  }
  return const JsonEncoder.withIndent('  ').convert({
    'resourceType': 'Bundle',
    'type': 'collection',
    'timestamp': DateTime.now().toUtc().toIso8601String(),
    'entry': entries,
  });
}
