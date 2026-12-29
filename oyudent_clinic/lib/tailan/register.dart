import '../clinic.dart';
import '../l10n/language.dart';

String reportText(String en, String mn) => isMongolian ? mn : en;

// Local dental census for the annual resource cross-check under §3.4.
// A blank field remains unknown. A measured zero is a distinct value.
Map<String, String> get censusCounts => {
  'dentists': reportText('Dentists', 'Шүдний эмч'),
  'nurses': reportText('Nurses', 'Сувилагч'),
  'assistants': reportText('Assistants', 'Туслах ажилтан'),
  'otherStaff': reportText('Other staff', 'Бусад ажилтан'),
  'chairs': reportText('Dental chairs', 'Шүдний сандал'),
  'xray': reportText('X-ray units', 'Рентген аппарат'),
  'sterilizers': reportText('Sterilizers', 'Ариутгагч'),
};

Map<String, String> get censusChecks => {
  'staffChecked': reportText('Staffing', 'Хүний нөөц'),
  'buildingChecked': reportText('Building', 'Барилга'),
  'equipmentChecked': reportText('Equipment', 'Тоног төхөөрөмж'),
  'infrastructureChecked': reportText('Infrastructure', 'Дэд бүтэц'),
};

// A working subset of A/123 annex 2, ЭММ-18. Persist enum names, not labels.
enum DentalKind {
  general('General dentistry', 'Нүүр амны эмчилгээ'),
  child('Paediatric dentistry', 'Хүүхдийн нүүр амны эмчилгээ'),
  surgery('Oral surgery', 'Нүүр амны мэс засал'),
  prosthetics('Prosthodontics', 'Согог засал'),
  orthodontics('Orthodontics', 'Гажиг засал'),
  prevention('Prevention', 'Урьдчилан сэргийлэлт');

  const DentalKind(this.en, this.mn);
  final String en, mn;
  String get label => reportText(en, mn);

  List<String> get actions => [
    ...switch (this) {
      general || child => [
        'caries',
        'pulp',
        'apical',
        'periodontal',
        'hardTissue',
        'mucosa',
      ],
      surgery => [
        'primaryExtraction',
        'permanentExtraction',
        'implant',
        'complication',
      ],
      prosthetics => [
        'removable',
        'crown',
        'bridge',
        'veneer',
        'inlay',
        'onlay',
        'implantCrown',
      ],
      orthodontics => [
        'removableAppliance',
        'fixedAppliance',
        'aligner',
        'retainer',
        'monitoring',
      ],
      prevention => [
        'education',
        'sealant',
        'fluoride',
        'plaque',
        'scaling',
        'polish',
      ],
    },
    'other',
  ];
}

const clinicalLabels = {
  'decayed': ('Decayed', 'Цоорсон'),
  'filled': ('Filled', 'Ломбодсон'),
  'missing': ('Extracted', 'Авхуулсан'),
  'caries': ('Caries', 'Цоорол'),
  'pulp': ('Pulpitis', 'Зөөлцийн үрэвсэл'),
  'apical': ('Apical periodontitis', 'Холбоосын үрэвсэл'),
  'periodontal': ('Periodontal care', 'Тулгуур эдийн эмчилгээ'),
  'hardTissue': ('Non-carious lesion', 'Цоорлын бус эмгэг'),
  'mucosa': ('Mucosa', 'Салст'),
  'primaryExtraction': ('Primary extraction', 'Сүүн шүд авах'),
  'permanentExtraction': ('Permanent extraction', 'Байнгын шүд авах'),
  'implant': ('Implant', 'Имплант'),
  'complication': ('Extraction complication', 'Шүд авалтын хүндрэл'),
  'removable': ('Removable prosthesis', 'Авагддаг шүдэлбэр'),
  'crown': ('Crown', 'Бүрээс'),
  'bridge': ('Bridge', 'Гүүр'),
  'veneer': ('Veneer', 'Нүүрэвч'),
  'inlay': ('Inlay', 'Зоомол'),
  'onlay': ('Onlay / overlay', 'Onlay / Overlay'),
  'implantCrown': ('Implant crown', 'Имплант бүрээс'),
  'removableAppliance': ('Removable appliance', 'Авагддаг зэмсэг'),
  'fixedAppliance': ('Fixed appliance', 'Авагддаггүй зэмсэг'),
  'aligner': ('Aligner', 'Тунгалаг зэмсэг'),
  'retainer': ('Retainer', 'Бэхжүүлэгч зэмсэг'),
  'monitoring': ('Monitoring', 'Хяналт'),
  'education': ('Counselling', 'Зөвлөгөө'),
  'sealant': ('Sealant', 'Сийлант'),
  'fluoride': ('Fluoride', 'Фторт түрхлэг'),
  'plaque': ('Plaque removal', 'Өнгөр цэвэрлэх'),
  'scaling': ('Scaling', 'Чулуу цэвэрлэх'),
  'polish': ('Polishing', 'Өнгөлгөө'),
  'other': ('Other', 'Бусад'),
};

String actionName(String key) {
  final (en, mn) = clinicalLabels[key]!;
  return reportText(en, mn);
}

final icdPattern = RegExp(r'^[A-Z][0-9]{2}(?:\.[A-Z0-9]{1,4})?$');

class Classification {
  const Classification({
    required this.kind,
    required this.initial,
    required this.rehabilitated,
    required this.icd,
    this.dmf = const {},
    this.actions = const {},
  });

  final DentalKind kind;
  final bool initial;
  final bool? rehabilitated;
  final String icd;
  final Set<String> dmf, actions;

  factory Classification.read(Map<String, dynamic> row) => Classification(
    kind: DentalKind.values.byName(row['kind']),
    initial: row['initial'],
    rehabilitated: row['rehabilitated'],
    icd: row['icd'],
    dmf: Set<String>.from(row['dmf']),
    actions: Set<String>.from(row['actions']),
  );

  Clinic append(Clinic clinic, Visit visit) {
    if (visit.stage != Stage.finished ||
        !clinic.visits.contains(visit) ||
        !kind.actions.toSet().containsAll(actions) ||
        !const {'decayed', 'missing', 'filled'}.containsAll(dmf) ||
        (icd.isNotEmpty && !icdPattern.hasMatch(icd))) {
      throw const FormatException('Check this visit and classification.');
    }
    return clinic.putRow('tailan', {
      'visit': visit.id,
      'patient': visit.patient,
      'actor': clinic.actor,
      'at': DateTime.now().toUtc().toIso8601String(),
      'kind': kind.name,
      'initial': initial,
      'rehabilitated': rehabilitated,
      'icd': icd,
      'dmf': dmf.toList(),
      'actions': actions.toList(),
    });
  }
}
