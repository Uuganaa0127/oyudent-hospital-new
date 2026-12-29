part of 'workforce.dart';

Future<T?> _edit<T>(
  BuildContext context,
  String heading,
  String action,
  List<Widget> Function(StateSetter repaint) fields,
  T Function() submit,
) {
  String? error;
  return showDialog<T>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, repaint) => AlertDialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        scrollable: true,
        title: Text(heading, style: title(19)),
        content: SizedBox(
          width: 425,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final field in fields(repaint))
                Padding(padding: const EdgeInsets.only(top: 12), child: field),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(error!, style: caption.copyWith(color: _amber)),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(hrText('Cancel', 'Болих')),
          ),
          FilledButton(
            onPressed: () {
              try {
                final result = submit();
                Navigator.pop(context, result);
              } on FormatException catch (e) {
                repaint(() => error = e.message);
              }
            },
            child: Text(action),
          ),
        ],
      ),
    ),
  );
}

Widget _input(
  String label,
  String value,
  ValueChanged<String> change, {
  bool numeric = true,
}) => TextFormField(
  initialValue: value,
  decoration: InputDecoration(
    labelText: label,
    floatingLabelBehavior: FloatingLabelBehavior.always,
  ),
  keyboardType: numeric
      ? const TextInputType.numberWithOptions(decimal: true)
      : TextInputType.name,
  onChanged: change,
);

Widget _select(
  String label,
  Map<String, String> values,
  String selected,
  ValueChanged<String> change,
) => DropdownButtonFormField<String>(
  isExpanded: true,
  initialValue: selected,
  decoration: InputDecoration(labelText: label),
  items: [
    for (final e in values.entries)
      DropdownMenuItem(
        value: e.key,
        child: Text(e.value, overflow: TextOverflow.ellipsis),
      ),
  ],
  onChanged: (x) {
    if (x != null) change(x);
  },
);

Widget _dateField(
  String label,
  String? value,
  ValueChanged<String?> change, {
  bool required = false,
}) => Builder(
  builder: (context) => Row(
    children: [
      Expanded(
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            alignment: Alignment.centerLeft,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
          ),
          onPressed: () async {
            final picked = await showDatePicker(
              context: context,
              firstDate: DateTime(1900),
              lastDate: DateTime(2100, 12, 31),
              initialDate: value == null
                  ? DateTime.now()
                  : DateTime.parse(value),
              helpText: label,
            );
            if (picked != null && context.mounted) change(hrDay(picked));
          },
          child: Row(
            children: [
              const Icon(Icons.calendar_today_outlined, size: 17),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: smallLabel),
                    Text(
                      value == null
                          ? hrText('Optional', 'Сонголтоор')
                          : displayDate(DateTime.parse(value)),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      if (!required && value != null)
        IconButton(
          onPressed: () => change(null),
          tooltip: hrText('Clear date', 'Огноог арилгах'),
          icon: const Icon(Icons.close, size: 17),
        ),
    ],
  ),
);

Future<Clinic?> _editProfile(
  BuildContext context,
  Clinic clinic,
  HrRow? person,
) {
  final draft = <String, dynamic>{
    'name': '',
    'role': 'doctor',
    'doctorId': null,
    'start': hrDay(DateTime.now()),
    'end': null,
    'licenseExpiry': null,
    'payType': 'monthly',
    'rate': 0,
    'leaveDays': 0,
    ...?person,
  };
  final doctors = {
    '': hrText('No linked doctor', 'Эмчтэй холбоогүй'),
    for (final d in clinic.doctors)
      if (!clinic
          .rows('employees')
          .any((p) => p['doctorId'] == d.id && p['id'] != draft['id']))
        d.id: d.name,
  };
  return _edit(
    context,
    person == null
        ? hrText('New employee', 'Шинэ ажилтан')
        : hrText('Employee profile', 'Ажилтны мэдээлэл'),
    hrText('Save profile', 'Хадгалах'),
    (refresh) => [
      _input(
        hrText('Full name', 'Овог, нэр'),
        draft['name'],
        (v) => draft['name'] = v.trim(),
        numeric: false,
      ),
      _select(
        hrText('Position', 'Албан тушаал'),
        staffRoles,
        draft['role'],
        (v) => draft['role'] = v,
      ),
      _select(
        hrText('Attendance link', 'Ирцийн холбоос'),
        doctors,
        draft['doctorId'] ?? '',
        (v) => draft['doctorId'] = v.isEmpty ? null : v,
      ),
      _dateField(
        hrText('Contract start', 'Гэрээний эхлэл'),
        draft['start'],
        (v) => refresh(() => draft['start'] = v),
        required: true,
      ),
      _dateField(
        hrText('Contract end', 'Гэрээний төгсгөл'),
        draft['end'],
        (v) => refresh(() => draft['end'] = v),
      ),
      _dateField(
        hrText('License expiry', 'Лиценз дуусах огноо'),
        draft['licenseExpiry'],
        (v) => refresh(() => draft['licenseExpiry'] = v),
      ),
      _input(
        hrText('Annual leave days', 'Жилийн амралтын хоног'),
        '${draft['leaveDays']}',
        (v) => draft['leaveDays'] = int.tryParse(v),
      ),
      _select(
        hrText('Pay basis', 'Цалингийн төрөл'),
        {
          'monthly': hrText('Monthly', 'Сараар'),
          'hourly': hrText('Hourly', 'Цагаар'),
        },
        draft['payType'],
        (v) => refresh(() => draft['payType'] = v),
      ),
      _input(
        draft['payType'] == 'monthly'
            ? hrText('Monthly rate · ₮', 'Сарын цалин · ₮')
            : hrText('Hourly rate · ₮', 'Цагийн хөлс · ₮'),
        '${draft['rate']}',
        (v) => draft['rate'] = int.tryParse(v),
      ),
      Text(
        hrText(
          'Only this branch. This profile does not grant account access.',
          'Зөвхөн энэ салбарт хамаарна. Ажилтанд системд нэвтрэх эрх үүсэхгүй.',
        ),
        style: caption,
      ),
    ],
    () => saveEmployee(clinic, draft),
  );
}

int _visits(Clinic clinic, HrRow p, String start, String end) => clinic.visits
    .where(
      (v) =>
          v.dentist == p['doctorId'] &&
          (v.stage == Stage.booked || v.stage == Stage.arrived) &&
          start.compareTo(hrDay(v.start)) <= 0 &&
          end.compareTo(hrDay(v.start)) >= 0,
    )
    .length;

Future<Clinic?> _newLeave(
  BuildContext context,
  Clinic clinic,
  HrRow p,
  DateTime initial,
) {
  String first = hrDay(initial), last = first;
  return _edit(
    context,
    p['name'],
    hrText('Submit request', 'Хүсэлт илгээх'),
    (refresh) => [
      Text(
        hrText(
          'Annual leave • calendar days, including both dates',
          'Ээлжийн амралт • эхлэх, дуусах өдрийг оруулан хуанлийн хоногоор тооцно',
        ),
        style: caption,
      ),
      _dateField(
        hrText('First day', 'Эхлэх өдөр'),
        first,
        (v) => refresh(() {
          first = v!;
          if (first.compareTo(last) > 0) last = first;
        }),
        required: true,
      ),
      _dateField(
        hrText('Last day', 'Сүүлийн өдөр'),
        last,
        (v) => refresh(() => last = v!),
        required: true,
      ),
      if (first.compareTo(last) <= 0)
        Text(
          '${leaveLength({'start': first, 'end': last})} ${hrText('days', 'хоног')}   ·   ${_visits(clinic, p, first, last)} ${hrText('bookings', 'захиалга')}',
          style: title(15),
        ),
    ],
    () => requestLeave(clinic, p['id'], first, last),
  );
}

String _decimal(int mins) => (mins / 60).toStringAsFixed(2);
String _clock(int mins) =>
    '${mins ~/ 60}:${(mins % 60).toString().padLeft(2, '0')}';

Future<PayHours?> _editHours(BuildContext context, PayEstimate estimate) {
  final hours = estimate.hours, p = estimate.person;
  var total = _decimal(hours.total),
      extra = _decimal(hours.overtime),
      factor = '${hours.factor}',
      standard = '${hours.standard}';
  int minutes(String raw) {
    final value = double.tryParse(raw.trim().replaceAll(',', '.'));
    if (value == null || !value.isFinite || value < 0 || value > 744) return -1;
    return (value * 60).round();
  }

  return _edit(
    context,
    p['name'],
    hrText('Apply estimate', 'Тооцоолох'),
    (_) => [
      Text(
        hrText(
          'Decimal hours. Total includes overtime. Changes apply to this preview only.',
          'Цагийг аравтын бутархайгаар оруулна. Нийт цагт илүү цаг багтана. Өөрчлөлт зөвхөн энэ тооцоонд хамаарна.',
        ),
        style: caption,
      ),
      _input(hrText('Total hours', 'Нийт цаг'), total, (v) => total = v),
      _input(hrText('Overtime hours', 'Илүү цаг'), extra, (v) => extra = v),
      _input(
        hrText('Overtime rate · 100–500%', 'Илүү цагийн хувь · 100–500%'),
        factor,
        (v) => factor = v,
      ),
      if (p['payType'] == 'monthly')
        _input(
          hrText('Standard monthly hours', 'Сарын норм цаг'),
          standard,
          (v) => standard = v,
        ),
    ],
    () {
      final next = PayHours(
        minutes(total),
        minutes(extra),
        manual: true,
        factor: int.tryParse(factor) ?? 0,
        standard: int.tryParse(standard) ?? 0,
      );
      next.gross(p);
      return next;
    },
  );
}
