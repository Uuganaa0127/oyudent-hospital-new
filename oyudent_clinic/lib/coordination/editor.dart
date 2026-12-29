part of 'coordination.dart';

class _Editor extends StatefulWidget {
  const _Editor({
    required this.store,
    required this.snapshot,
    required this.row,
  });
  final ClinicStore store;
  final Clinic snapshot;
  final CoordinationRow? row;
  @override
  State<_Editor> createState() => _EditorState();
}

class _EditorState extends State<_Editor> {
  CoordinationRow? get row => widget.row;
  Clinic get clinic => widget.snapshot;
  ClinicStore get store => widget.store;
  late final user = store.session?.user;
  late final branch = clinic.branchId;
  late Patient? patient = row == null ? null : clinic.person(row!['patient']);
  late String kind = row?['kind'] ?? taskKinds.first;
  late String owner = row?['dentist'] ?? store.signedInDoctor?.id ?? '';
  late String status = switch (row?['status']) {
    'waiting' => 'waiting',
    'active' => 'active',
    _ => 'open',
  };
  late DateTime due = row == null
      ? dayOf(DateTime.now())
      : DateTime.parse(row!['due']);
  late String subject = row?['subject'] ?? '';
  String note = '', query = '';
  bool saving = false;
  String? issue;
  bool get current =>
      identical(store.clinic, clinic) &&
      canCoordinate(store) &&
      user == store.session?.user &&
      store.clinic.branchId == branch &&
      (row == null || canUpdateTask(store, row!));

  Future<void> _date() async {
    final day = await showDatePicker(
      context: context,
      initialDate: due,
      firstDate: DateTime(1900),
      lastDate: DateTime(2100, 12, 31),
    );
    if (mounted && day != null && current) setState(() => due = day);
  }

  Future<void> _save() async {
    if (saving || !current) return;
    if (patient == null ||
        owner == '' ||
        subject.trim().isEmpty ||
        note.trim().isEmpty) {
      setState(
        () => issue = _t(
          'Select a patient and owner, and fill in the request and note.',
          'Өвчтөн, хариуцагчийг сонгож хүсэлт болон тэмдэглэлээ бичнэ үү.',
        ),
      );
      return;
    }
    setState(() {
      saving = true;
      issue = null;
    });
    try {
      await saveCoordination(
        store,
        clinic,
        patient: patient!.id,
        kind: kind,
        subject: subject,
        owner: owner,
        due: due,
        status: status,
        note: note,
        previous: row,
      );
      if (mounted) Navigator.pop(context, status);
    } catch (_) {
      if (mounted) {
        setState(() {
          saving = false;
          issue = _t(
            'Save not confirmed. Refresh this branch and review the request before trying again.',
            'Хадгалалт баталгаажаагүй. Салбараа шинэчилж хүсэлтийг шалгаад дахин оролдоно уу.',
          );
        });
      }
    }
  }

  List<Widget> _form() {
    final p = patient;
    final closed =
        row != null && ['done', 'cancelled'].contains(row!['status']);
    final people = p == null ? clinic.searchPatients(query) : const <Patient>[];
    return [
      if (p == null) ...[
        TextField(
          key: const ValueKey('coord-patient'),
          autofocus: true,
          decoration: InputDecoration(
            labelText: _t(
              'Patient name, chart or phone',
              'Өвчтөний нэр, карт эсвэл утас',
            ),
            prefixIcon: const Icon(Icons.search),
          ),
          onChanged: (v) => setState(() => query = v),
        ),
        if (people.isEmpty)
          Text(
            _t('No matching patient.', 'Тохирох өвчтөн алга.'),
            style: caption,
          ),
        for (final person in people.take(4))
          ListTile(
            key: ValueKey('coord-patient-${person.id}'),
            leading: ClinicAvatar(person.name),
            title: Text(person.name),
            subtitle: Text('${person.chart} · ${person.phone}'),
            onTap: () => setState(() {
              patient = person;
              query = '';
            }),
          ),
      ] else
        Row(
          children: [
            ClinicAvatar(p.name),
            const SizedBox(width: 10),
            Expanded(child: Text('${p.name} · ${p.chart}', style: title(15))),
            if (row == null)
              TextButton(
                onPressed: () => setState(() => patient = null),
                child: Text(_t('Change', 'Солих')),
              ),
          ],
        ),
      _gap,
      if (row == null) ...[
        _select(_t('Request type', 'Хүсэлтийн төрөл'), kind, {
          for (final k in taskKinds) k: _kind(k),
        }, (v) => setState(() => kind = v)),
        _gap,
        TextField(
          key: const ValueKey('coord-subject'),
          maxLength: 140,
          decoration: InputDecoration(
            labelText: _t('Request', 'Хүсэлт'),
            helperMaxLines: 2,
            helperText: switch (kind) {
              'referral' => _t(
                'Service or destination',
                'Үйлчилгээ эсвэл илгээх газар',
              ),
              'recall' => _t(
                'Reason for follow-up',
                'Давтан хяналтын шалтгаан',
              ),
              'lab' => _t(
                'Lab case reference and next step',
                'Лабораторийн ажлын дугаар, дараагийн алхам',
              ),
              _ => _t(
                'What the receiving doctor needs to know',
                'Хүлээн авах эмчид өгөх мэдээлэл',
              ),
            },
          ),
          onChanged: (v) => subject = v,
        ),
      ] else ...[
        Text('${_kind(kind)} · $subject', style: title(16)),
        const SizedBox(height: 5),
        Text(
          row!['history'].last['note'],
          maxLines: 4,
          overflow: TextOverflow.ellipsis,
          style: caption,
        ),
        _gap,
        if (closed)
          Text(
            _t(
              'Reopening adds a new event and returns the request to the open queue.',
              'Дахин нээснийг түүхэд бүртгэж нээлттэй жагсаалтад шилжүүлнэ.',
            ),
          )
        else
          _select(_t('Status', 'Төлөв'), status, {
            for (final s in taskTransitions[row!['status']]!) s: _status(s),
          }, (v) => setState(() => status = v)),
      ],
      _gap,
      _select(_t('Responsible doctor', 'Хариуцсан эмч'), owner, {
        '': _t('Choose doctor', 'Эмч сонгох'),
        for (final d in clinic.doctors) d.id: d.name,
      }, (v) => setState(() => owner = v)),
      _gap,
      OutlinedButton.icon(
        onPressed: _date,
        icon: const Icon(Icons.calendar_month_outlined, size: 18),
        label: Text('${_t("Due", "Хугацаа")} · ${_short(taskDay(due))}'),
      ),
      if (store.isDoctor &&
          owner.isNotEmpty &&
          owner != store.signedInDoctor?.id) ...[
        const SizedBox(height: 8),
        Text(
          _t(
            'After saving, only the new owner or an administrator can update this request.',
            'Хадгалсны дараа зөвхөн шинэ хариуцагч эсвэл админ шинэчлэх боломжтой.',
          ),
          style: caption,
        ),
      ],
      _gap,
      TextField(
        key: const ValueKey('coord-note'),
        minLines: 2,
        maxLines: 4,
        maxLength: 800,
        decoration: InputDecoration(
          alignLabelWithHint: true,
          labelText: row == null
              ? _t('Next action', 'Дараагийн алхам')
              : _t('Update or reason', 'Шинэчлэлт эсвэл шалтгаан'),
        ),
        onChanged: (v) => note = v,
      ),
      if (issue != null) Text(issue!, style: const TextStyle(color: _late)),
    ];
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) => PopScope(
      canPop: !saving,
      child: AlertDialog(
        scrollable: true,
        title: Text(
          row == null
              ? _t('New request', 'Шинэ хүсэлт')
              : _t('Update request', 'Хүсэлт шинэчлэх'),
        ),
        content: !current
            ? Text(
                tr('The record or access changed. Close and reopen this form.'),
              )
            : IgnorePointer(
                ignoring: saving,
                child: SizedBox(
                  width: 510,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: _form(),
                  ),
                ),
              ),
        actions: [
          TextButton(
            onPressed: saving ? null : () => Navigator.pop(context),
            child: Text(tr('Cancel')),
          ),
          FilledButton(
            key: const ValueKey('coord-save'),
            onPressed: current && !saving ? _save : null,
            child: Text(saving ? _t('Saving…', 'Хадгалж байна…') : tr('Save')),
          ),
        ],
      ),
    ),
  );
}
