import '../clinic.dart';

typedef CoordinationRow = Map<String, dynamic>;

const taskKinds = ['referral', 'recall', 'lab', 'handover'];
const _working = ['active', 'waiting', 'done', 'cancelled'];
const taskTransitions = {
  'open': ['open', ..._working],
  'active': _working,
  'waiting': _working,
  'done': ['open'],
  'cancelled': ['open'],
};

bool canCoordinate(ClinicStore store) {
  final s = store.session;
  return store.portalPatient == null &&
      store.can('records') &&
      (s == null ||
          (s.branch == store.clinic.branchId &&
              s.user.trim().isNotEmpty &&
              (s.admin || (store.isDoctor && store.signedInDoctor != null))));
}

bool canUpdateTask(ClinicStore store, CoordinationRow row) =>
    canCoordinate(store) &&
    (!store.isDoctor || store.signedInDoctor!.id == row['dentist']);

String taskDay(DateTime date) => dayOf(date).toIso8601String().split('T').first;

enum QueueView { pending, overdue, today, closed }

bool inQueue(CoordinationRow task, QueueView view, String today) {
  final closed = task['status'] == 'done' || task['status'] == 'cancelled';
  if (view == QueueView.closed) return closed;
  if (closed) return false;
  return switch (view) {
    QueueView.overdue => (task['due'] as String).compareTo(today) < 0,
    QueueView.today => task['due'] == today,
    _ => true,
  };
}

List<CoordinationRow> taskQueue(
  Clinic clinic, {
  String owner = '',
  String kind = '',
  String search = '',
}) {
  final term = search.toLowerCase().trim();
  final patients = {for (final p in clinic.patients) p.id: p};
  final doctors = {for (final d in clinic.doctors) d.id: d.name};
  return clinic.rows('coordination').where((r) {
    if (owner.isNotEmpty && r['dentist'] != owner) return false;
    if (kind.isNotEmpty && r['kind'] != kind) return false;
    final p = patients[r['patient']];
    if (p == null || !doctors.containsKey(r['dentist'])) return false;
    if (term.isEmpty) return true;
    return [
      p.chart,
      p.name,
      r['subject'],
      doctors[r['dentist']],
      '#${r['id']}',
      for (final item in r['history'] as List) item['note'],
    ].any((v) => v.toString().toLowerCase().contains(term));
  }).toList()..sort((a, b) {
    final day = (a['due'] as String).compareTo(b['due']);
    return day == 0 ? (a['id'] as int).compareTo(b['id']) : day;
  });
}

/// Apply exactly one event to one branch revision. Other tables, including
/// the actual lab prescriptions and booking calendar, are untouched.
Future<void> saveCoordination(
  ClinicStore store,
  Clinic snapshot, {
  required int patient,
  required String kind,
  required String subject,
  required String owner,
  required DateTime due,
  required String status,
  required String note,
  CoordinationRow? previous,
}) {
  return store.update((clinic) {
    if (!identical(clinic, snapshot) ||
        !canCoordinate(store) ||
        !clinic.patients.any((p) => p.id == patient) ||
        !clinic.doctorIds.contains(owner) ||
        !taskKinds.contains(kind) ||
        subject.trim().isEmpty ||
        subject.trim().length > 140 ||
        due.year < 1900 ||
        due.year > 2100 ||
        note.trim().isEmpty ||
        note.trim().length > 800) {
      throw const FormatException('Check the request and branch.');
    }
    if (previous == null) {
      if (status != 'open') {
        throw const FormatException('Open the request first.');
      }
    } else if (!clinic
            .rows('coordination')
            .any((r) => identical(r, previous)) ||
        !canUpdateTask(store, previous) ||
        previous['patient'] != patient ||
        previous['kind'] != kind ||
        previous['subject'] != subject.trim() ||
        !(taskTransitions[previous['status']]?.contains(status) ?? false)) {
      throw const FormatException('Reopen the current request.');
    }
    final state = {'dentist': owner, 'due': taskDay(due), 'status': status};
    final event = <String, dynamic>{
      ...state,
      'at': DateTime.now().toUtc().toIso8601String(),
      'actor': store.session?.user ?? clinic.actor,
      'note': note.trim(),
    };
    return clinic.putRow('coordination', {
      if (previous != null) 'id': previous['id'],
      'patient': patient,
      'kind': kind,
      'subject': subject.trim(),
      ...state,
      'history': <dynamic>[
        if (previous != null) ...previous['history'] as List,
        event,
      ],
    });
  });
}
