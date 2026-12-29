import 'package:intl/intl.dart';

String money(int amount) =>
    '₮${NumberFormat.decimalPattern('en').format(amount)}';

class ClinicService {
  const ClinicService(
    this.id,
    this.name,
    this.price,
    this.minutes,
    this.category,
  );
  final int id, price, minutes;
  final String name, category;
  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'price': price,
    'minutes': minutes,
    'category': category,
  };
  factory ClinicService.fromJson(Map<String, dynamic> j) => ClinicService(
    j['id'],
    j['name'],
    j['price'],
    j['minutes'],
    j['category'],
  );
}

const starterCatalog = [
  ClinicService(1, 'Consultation', 30000, 30, 'General'),
  ClinicService(2, 'Cleaning', 80000, 45, 'Preventive'),
  ClinicService(3, 'Restoration', 120000, 45, 'Restorative'),
  ClinicService(4, 'Crown fitting', 200000, 60, 'Prosthodontics'),
  ClinicService(5, 'Follow-up', 0, 15, 'General'),
];

bool isPermanentTooth(int id) =>
    id ~/ 10 >= 1 && id ~/ 10 <= 4 && id % 10 >= 1 && id % 10 <= 8;
String toothName(int id) => const [
  'Central incisor',
  'Lateral incisor',
  'Canine',
  'First premolar',
  'Second premolar',
  'First molar',
  'Second molar',
  'Third molar',
][id % 10 - 1];
String quadrant(int id) => const [
  'Upper right',
  'Upper left',
  'Lower left',
  'Lower right',
][id ~/ 10 - 1];

class ToothEntry {
  const ToothEntry(
    this.id,
    this.patient,
    this.tooth,
    this.serviceId,
    this.service,
    this.price,
    this.material,
    this.lot,
    this.note,
    this.dentist,
    this.date, {
    this.visitId,
  });
  final int? visitId;
  final int id, patient, tooth, serviceId, price;
  final String service, material, lot, note, dentist;
  final DateTime date;
  Map<String, dynamic> toJson() => {
    'id': id,
    'patient': patient,
    'tooth': tooth,
    'serviceId': serviceId,
    'service': service,
    'price': price,
    'material': material,
    'lot': lot,
    'note': note,
    'dentist': dentist,
    'date': date.toIso8601String(),
    'visitId': visitId,
  };
  factory ToothEntry.fromJson(Map<String, dynamic> j) => ToothEntry(
    j['id'],
    j['patient'],
    j['tooth'],
    j['serviceId'],
    j['service'],
    j['price'],
    j['material'],
    j['lot'],
    j['note'],
    j['dentist'],
    DateTime.parse(j['date']),
    visitId: j['visitId'],
  );
}

class Doctor {
  const Doctor(
    this.id,
    this.name, {
    this.specialty = '',
    this.room = '',
    this.phone = '',
    this.email = '',
  });
  final String id, name, specialty, room, phone, email;
  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'specialty': specialty,
    'room': room,
    'phone': phone,
    'email': email,
  };
  factory Doctor.fromJson(Map<String, dynamic> j) => Doctor(
    j['id'],
    j['name'],
    specialty: j['specialty'],
    room: j['room'],
    phone: j['phone'],
    email: j['email'],
  );
}

const starterDoctors = [
  Doctor('Dr. Anu', 'Dr. Anu', specialty: 'General dentistry', room: 'Chair 1'),
  Doctor(
    'Dr. Temuulen',
    'Dr. Temuulen',
    specialty: 'Restorative dentistry',
    room: 'Chair 2',
  ),
  Doctor(
    'Dr. Enkhjin',
    'Dr. Enkhjin',
    specialty: 'Prosthodontics',
    room: 'Chair 3',
  ),
];
