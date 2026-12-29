import 'dart:math' as math;

import '../clinic.dart';
import '../records.dart';

typedef CareRow = Map<String, dynamic>;

List<CareRow> careItems(CareRow row, String field) =>
    (row[field] as List? ?? const []).cast<CareRow>();

int careTotal(Iterable<CareRow> rows) =>
    rows.fold(0, (int sum, row) => sum + (row['amount'] as int));

const paymentMethods = ['Cash', 'Card', 'Bank transfer', 'Other'];

/// Work in whole tögrög. Carry the odd units into the first installments.
/// Keep the original day of the month when possible, including after February.
List<CareRow> paymentSchedule(int amount, DateTime first, int count) {
  if (amount <= 0 || amount > 999999999999) {
    throw const FormatException('Enter a positive invoice total in ₮.');
  }
  if (count < 1 || count > 60 || amount < count) {
    throw const FormatException(
      'Choose 1–60 installments of at least ₮1 each.',
    );
  }
  return [
    for (int i = 0; i < count; i++)
      {
        'due': DateTime(
          first.year,
          first.month + i,
          math.min(first.day, DateTime(first.year, first.month + i + 1, 0).day),
        ).toIso8601String(),
        'amount': amount ~/ count + (i < amount % count ? 1 : 0),
      },
  ];
}

/// Payments are applied to the earliest outstanding installment first.
List<CareRow> remainingSchedule(CareRow invoice, int paid) {
  final rows = <CareRow>[];
  for (final item in careItems(invoice, 'installments')) {
    final charge = item['amount'] as int;
    final applied = math.min(charge, paid);
    rows.add({...item, 'balance': charge - applied});
    paid -= applied;
  }
  return rows;
}

extension CareRecords on Clinic {
  List<CareRow> forPatient(String table, int patient) =>
      rows(table).where((row) => row['patient'] == patient).toList();

  CareRow _requireRecord(String table, int patient, int id) {
    final row = forPatient(
      table,
      patient,
    ).where((r) => r['id'] == id).firstOrNull;
    if (row == null) {
      throw const FormatException('Check the patient and branch.');
    }
    return row;
  }

  void _verify(int patient, [String? dentist]) {
    if (!patients.any((p) => p.id == patient) ||
        (dentist != null && !doctorIds.contains(dentist))) {
      throw const FormatException('Check the patient and dentist.');
    }
  }

  CareRow _event(String event, String note, int total) => {
    'date': DateTime.now().toIso8601String(),
    'event': event,
    'note': note.trim(),
    'actor': actor,
    'amount': total,
  };

  Clinic savePlan({
    required int patient,
    required String dentist,
    required String title,
    required List<CareRow> lines,
    int? id,
  }) {
    _verify(patient, dentist);
    final previous = id == null ? null : _requireRecord('plans', patient, id);
    if (previous != null && previous['status'] == 'approved') {
      throw const FormatException('Approved plans are locked.');
    }
    if (title.trim().isEmpty || lines.isEmpty) {
      throw const FormatException(
        'Name the plan and add at least one service.',
      );
    }
    final checked = <CareRow>[];
    for (final item in lines) {
      final tooth = item['tooth'];
      if (tooth is! int || !isPermanentTooth(tooth)) {
        throw const FormatException('Choose a permanent tooth.');
      }
      final phase = item['phase'];
      final fee = item['amount'];
      final service = catalog
          .where((s) => s.id == item['serviceId'])
          .firstOrNull;
      if (service == null ||
          phase is! int ||
          phase < 1 ||
          fee is! int ||
          fee < 0 ||
          fee > 999999999) {
        throw const FormatException('Check the service, phase and fee.');
      }
      checked.add({
        'tooth': tooth,
        'phase': phase,
        'amount': fee,
        'serviceId': service.id,
        'service': item['service'] ?? service.name,
      });
    }
    final total = careTotal(checked);
    return putRow('plans', {
      'id': ?id,
      'patient': patient,
      'dentist': dentist,
      'title': title.trim(),
      'date': previous?['date'] ?? DateTime.now().toIso8601String(),
      'lines': checked,
      'amount': total,
      'status': 'draft',
      'history': [
        if (previous != null) ...careItems(previous, 'history'),
        _event(previous == null ? 'Draft created' : 'Draft revised', '', total),
      ],
    });
  }

  Clinic reviewPlan({
    required int patient,
    required int id,
    required bool approved,
    required String note,
  }) {
    final plan = _requireRecord('plans', patient, id);
    if (plan['status'] != 'draft') {
      throw const FormatException('Only drafts can be reviewed.');
    }
    return putRow('plans', {
      ...plan,
      'status': approved ? 'approved' : 'declined',
      'history': [
        ...careItems(plan, 'history'),
        _event(approved ? 'Approved' : 'Declined', note, plan['amount']),
      ],
    });
  }

  Clinic issueInvoice({
    required int patient,
    required DateTime firstDue,
    required int count,
    int? planId,
    String? dentist,
    String description = '',
    int amount = 0,
  }) {
    final plan = planId == null
        ? null
        : _requireRecord('plans', patient, planId);
    if (plan != null) {
      if (plan['status'] != 'approved') {
        throw const FormatException('Approve the treatment plan first.');
      }
      if (forPatient('invoices', patient).any((r) => r['plan'] == planId)) {
        throw const FormatException('This plan has already been invoiced.');
      }
      amount = plan['amount'];
      dentist = plan['dentist'];
      description = plan['title'];
    }
    if (dentist == null || description.trim().isEmpty) {
      throw const FormatException('Add a description and select a dentist.');
    }
    _verify(patient, dentist);
    final schedule = paymentSchedule(amount, firstDue, count);
    return putRow('invoices', {
      'patient': patient,
      'dentist': dentist,
      'plan': planId,
      'date': DateTime.now().toIso8601String(),
      'actor': actor,
      'description': description.trim(),
      'amount': amount,
      'lines': plan?['lines'] ?? const [],
      'due': schedule.first['due'],
      'installments': schedule,
    });
  }

  List<CareRow> paymentsFor(CareRow invoice) => forPatient(
    'payments',
    invoice['patient'],
  ).where((row) => row['invoice'] == invoice['id']).toList();

  Clinic recordPayment({
    required int patient,
    required int invoiceId,
    required int amount,
    required String method,
    String reference = '',
  }) {
    final invoice = _requireRecord('invoices', patient, invoiceId);
    final remaining =
        (invoice['amount'] as int) - careTotal(paymentsFor(invoice));
    if (amount <= 0 || amount > remaining || !paymentMethods.contains(method)) {
      throw const FormatException(
        'Choose a method and enter a positive amount within the balance.',
      );
    }
    return putRow('payments', {
      'patient': patient,
      'dentist': invoice['dentist'],
      'invoice': invoiceId,
      'amount': amount,
      'method': method,
      'reference': reference.trim(),
      'date': DateTime.now().toIso8601String(),
      'actor': actor,
    });
  }

  Clinic addReminder({
    required int patient,
    required DateTime due,
    required String message,
  }) {
    _verify(patient);
    if (message.trim().isEmpty) {
      throw const FormatException('Enter a reminder.');
    }
    return putRow('reminders', {
      'patient': patient,
      'date': DateTime.now().toIso8601String(),
      'due': dayOf(due).toIso8601String(),
      'message': message.trim(),
      'actor': actor,
    });
  }
}
