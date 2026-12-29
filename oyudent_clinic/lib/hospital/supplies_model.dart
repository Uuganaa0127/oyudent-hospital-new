import '../l10n/language.dart';
import '../clinic.dart';
import '../records.dart';

typedef SupplyRow = Map<String, dynamic>;

String supplyDate(DateTime date) =>
    dayOf(date).toIso8601String().split('T').first;
String _normalized(String value) => value.trim().toLowerCase();

bool expiredLot(SupplyRow lot, DateTime on) =>
    (lot['expiry'] as String).compareTo(supplyDate(on)) < 0;

bool lowLot(SupplyRow lot) => lot['quantity'] <= lot['minimum'];

bool expiresSoon(SupplyRow lot, DateTime on) =>
    !expiredLot(lot, on) &&
    !DateTime.parse(
      lot['expiry'],
    ).isAfter(DateTime(on.year, on.month, on.day + 30));

Clinic addStockLot(
  Clinic clinic, {
  required String material,
  required String lot,
  required String unit,
  required int quantity,
  required int minimum,
  required DateTime expiry,
  DateTime? received,
}) {
  if ([material, lot, unit].any((s) => s.trim().isEmpty)) {
    throw const FormatException('Enter a material, lot number and unit.');
  }
  if (minimum < 0 || minimum > 999999999 || quantity < 1) {
    throw const FormatException(
      'Enter positive stock and a non-negative reorder level.',
    );
  }
  if (clinic
      .rows('stock')
      .any(
        (s) =>
            _normalized(s['material']) == _normalized(material) &&
            _normalized(s['lot']) == _normalized(lot),
      )) {
    throw const FormatException(
      'This lot already exists. Use Receive on its row.',
    );
  }
  final id = clinic.nextId('stock');
  final date = received ?? DateTime.now();
  final withLot = clinic.putRow('stock', {
    'id': id,
    'material': material.trim(),
    'lot': lot.trim(),
    'unit': unit.trim(),
    'minimum': minimum,
    'quantity': 0,
    'expiry': supplyDate(expiry),
    'received': supplyDate(date),
  });
  // Existing expired lots may be counted for disposal, never for consumption.
  return _post(withLot, id, quantity, 'Opening count', date);
}

Clinic changeStock(
  Clinic clinic,
  int id,
  int quantity, {
  required String kind,
  String note = '',
  DateTime? on,
}) {
  if (quantity <= 0 || !['Receive', 'Use', 'Discard'].contains(kind)) {
    throw const FormatException('Enter a positive whole number.');
  }
  if (kind != 'Receive' && note.trim().isEmpty) {
    throw const FormatException('Add a reason for this stock movement.');
  }
  return _post(
    clinic,
    id,
    kind == 'Receive' ? quantity : -quantity,
    kind,
    on ?? DateTime.now(),
    note: note.trim(),
  );
}

Clinic _post(
  Clinic clinic,
  int id,
  int delta,
  String kind,
  DateTime on, {
  String note = '',
  ToothEntry? entry,
}) {
  final stock = clinic.rows('stock').where((s) => s['id'] == id).firstOrNull;
  if (stock == null) throw const FormatException('Unknown stock lot.');
  if (kind != 'Discard' && kind != 'Opening count' && expiredLot(stock, on)) {
    throw const FormatException('This lot has expired. Select another lot.');
  }
  if (supplyDate(on).compareTo(stock['received']) < 0) {
    throw const FormatException(
      'This lot was received after the treatment date.',
    );
  }
  final balance = (stock['quantity'] as int) + delta;
  if (balance < 0) {
    throw FormatException(
      isMongolian
          ? 'Энэ цувралд ${stock['quantity']} ${stock['unit'] == 'unit' ? 'нэгж' : stock['unit']} л үлдсэн байна.'
          : 'Only ${stock['quantity']} ${stock['unit']} available in this lot.',
    );
  }
  if (balance > 999999999 || delta.abs() > 999999999) {
    throw const FormatException('Check the quantity.');
  }
  return clinic.putRow('stock', {...stock, 'quantity': balance}).putRow(
    'usage',
    {
      'stock': id,
      'delta': delta,
      'kind': kind,
      'on': supplyDate(on),
      'actor': clinic.actor,
      'balance': balance,
      'note': note,
      if (entry != null) ...{
        'entry': entry.id,
        'patient': entry.patient,
        'tooth': entry.tooth,
      },
    },
  );
}

/// Called in the same ClinicStore update as the chart entry. No stock is
/// inferred for free-text products outside the registered inventory.
Clinic deductTreatmentStock(Clinic clinic, ToothEntry entry, {int units = 1}) {
  final matches = clinic
      .rows('stock')
      .where((s) => _normalized(s['material']) == _normalized(entry.material));
  if (matches.isEmpty) return clinic;
  final item = matches
      .where((s) => _normalized(s['lot']) == _normalized(entry.lot))
      .firstOrNull;
  if (item == null) {
    throw const FormatException(
      'Choose the matching inventory lot for this material.',
    );
  }
  if (units < 1) throw const FormatException('Enter the whole units used.');
  if (clinic.rows('usage').any((event) => event['entry'] == entry.id)) {
    throw const FormatException('This treatment already has a stock movement.');
  }
  return _post(
    clinic,
    item['id'],
    -units,
    'Treatment',
    entry.date,
    entry: entry,
    note: entry.service,
  );
}

const labStages = ['Prescribed', 'In production', 'Received', 'Fitted'];
const labVoid = 'Cancelled';
bool labOpen(SupplyRow order) =>
    order['stage'] != labStages.last && order['stage'] != labVoid;
String labNumber(SupplyRow item) =>
    'LAB-${item['id'].toString().padLeft(4, '0')}';

/// Preserve the order in which the dentist selected the teeth. Older
/// prescriptions only store the first FDI number in the tooth field.
List<int> labTeeth(SupplyRow order) => order.containsKey('teeth')
    ? List<int>.unmodifiable(order['teeth'] as List)
    : [order['tooth'] as int];

SupplyRow _event(Clinic c, String stage) => {
  'stage': stage,
  'at': DateTime.now().toUtc().toIso8601String(),
  'actor': c.actor,
};

Clinic prescribeLab(
  Clinic clinic, {
  required int patient,
  required String dentist,
  int? tooth,
  Iterable<int>? teeth,
  required String lab,
  required String work,
  required DateTime due,
  String shade = '',
  String instructions = '',
  DateTime? created,
  ({String blob, String filename, String sha256})? attachment,
}) {
  final today = created ?? DateTime.now();
  final selected = List<int>.unmodifiable(teeth ?? [?tooth]);
  if (!clinic.patients.any((p) => p.id == patient) ||
      !clinic.doctorIds.contains(dentist) ||
      selected.isEmpty ||
      (tooth != null && selected.first != tooth) ||
      !selected.every(isPermanentTooth) ||
      selected.toSet().length != selected.length) {
    throw const FormatException(
      'Choose a patient, prescribing dentist and permanent tooth.',
    );
  }
  if (lab.trim().isEmpty || work.trim().isEmpty) {
    throw const FormatException('Enter the lab and the work requested.');
  }
  if (dayOf(due).isBefore(dayOf(today))) {
    throw const FormatException('Choose a due date from today onward.');
  }
  return clinic.putRow('lab', {
    'patient': patient,
    'dentist': dentist,
    'tooth': selected.first,
    if (selected.length > 1) 'teeth': selected,
    'lab': lab.trim(),
    'work': work.trim(),
    'shade': shade.trim(),
    'instructions': instructions.trim(),
    'due': supplyDate(due),
    'created': supplyDate(today),
    'stage': labStages.first,
    'history': [_event(clinic, labStages.first)],
    if (attachment != null) ...{
      'blob': attachment.blob,
      'filename': attachment.filename,
      'sha256': attachment.sha256,
    },
  });
}

Clinic updateLabStage(Clinic clinic, int id, String stage) {
  final order = clinic.rows('lab').where((r) => r['id'] == id).firstOrNull;
  if (order == null) throw const FormatException('Unknown lab order.');
  final index = labStages.indexOf(order['stage']);
  if (!labOpen(order) ||
      index < 0 ||
      (stage != labVoid && stage != labStages[index + 1])) {
    throw const FormatException('Review the current status of this order.');
  }
  return clinic.putRow('lab', {
    ...order,
    'stage': stage,
    'history': [...order['history'] as List, _event(clinic, stage)],
  });
}
