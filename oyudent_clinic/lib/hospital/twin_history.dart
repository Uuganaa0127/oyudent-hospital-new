part of 'twin.dart';

const _categories = [
  'Progress note',
  'Medical history',
  'Medication',
  'Dental history',
  'Examination',
  'Follow-up',
];

class _NoteEditor extends StatefulWidget {
  const _NoteEditor(this.store, this.patient, this.caseName, this.tooth);
  final ClinicStore store;
  final Patient patient;
  final String caseName;
  final int? tooth;

  @override
  State<_NoteEditor> createState() => _NoteEditorState();
}

class _NoteEditorState extends State<_NoteEditor> {
  String category = _categories.first;
  String note = '';
  late String tooth = widget.tooth?.toString() ?? '';
  String? error;
  bool saving = false;
  DateTime date = DateTime.now();

  Future<void> save() async {
    setState(() => saving = true);
    try {
      final id = int.tryParse(tooth.trim());
      if (tooth.trim().isNotEmpty && (id == null || !isPermanentTooth(id))) {
        throw const FormatException(
          'Enter a permanent tooth number in FDI format or leave it blank.',
        );
      }
      if (note.trim().isEmpty) throw const FormatException('Enter a note.');
      if (!widget.store.can('records')) {
        throw const FormatException('You cannot edit this patient.');
      }
      await widget.store.update((clinic) {
        clinic.person(widget.patient.id);
        return clinic.putRow('history', {
          'patient': widget.patient.id,
          'date': date.toUtc().toIso8601String(),
          'createdAt': DateTime.now().toUtc().toIso8601String(),
          'author': clinic.actor,
          'case': widget.caseName,
          'category': category,
          'text': note.trim(),
          'tooth': ?id,
        });
      });
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('Add history note')),
    content: dialogBody([
      Text(
        '${widget.patient.name} · ${widget.patient.chart} · ${_caseTitle(widget.caseName)}',
        style: caption,
      ),
      gap,
      DropdownButtonFormField<String>(
        initialValue: category,
        isExpanded: true,
        decoration: InputDecoration(labelText: tr('Category')),
        items: [
          for (final c in _categories)
            DropdownMenuItem(
              value: c,
              child: Text(tr(c), overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: saving ? null : (c) => setState(() => category = c!),
      ),
      gap,
      OutlinedButton.icon(
        icon: const Icon(Icons.calendar_today_outlined, size: 18),
        label: Text(_date(date)),
        onPressed: saving
            ? null
            : () async {
                final selected = await showDatePicker(
                  context: context,
                  initialDate: date,
                  firstDate: DateTime(1850),
                  lastDate: DateTime.now(),
                );
                if (mounted && selected != null) {
                  setState(() => date = selected);
                }
              },
      ),
      gap,
      TextFormField(
        enabled: !saving,
        initialValue: tooth,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: tr('Tooth (FDI, optional)')),
        onChanged: (s) => tooth = s,
      ),
      gap,
      TextFormField(
        enabled: !saving,
        minLines: 4,
        maxLines: 12,
        decoration: InputDecoration(
          labelText: tr('Note'),
          alignLabelWithHint: true,
        ),
        onChanged: (s) => note = s,
      ),
      errorLine(error),
    ]),
    actions: [
      TextButton(
        onPressed: saving ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: saving ? null : save,
        child: Text(tr('Save note')),
      ),
    ],
  );
}

// Both views read from the same longitudinal history. Appointments, notes
// and treatments remain traceable to their original sources.
class _Timeline extends StatefulWidget {
  const _Timeline(
    this.store,
    this.patient,
    this.caseName,
    this.tooth,
    this.onSelect,
  );
  final ClinicStore store;
  final Patient patient;
  final String caseName;
  final int? tooth;
  final ValueChanged<int?> onSelect;
  @override
  State<_Timeline> createState() => _TimelineState();
}

enum _Filter {
  all('All'),
  notes('Notes'),
  treatments('Treatments'),
  visits('Visits');

  const _Filter(this.label);
  final String label;
}

class _TimelineState extends State<_Timeline> {
  _Filter filter = _Filter.all;
  int limit = 12;

  @override
  void didUpdateWidget(_Timeline old) {
    super.didUpdateWidget(old);
    if (old.tooth != widget.tooth) {
      limit = 12;
      filter = _Filter.all;
    }
  }

  @override
  Widget build(BuildContext context) {
    final clinic = widget.store.clinic;
    final p = widget.patient;
    final selected = widget.tooth;
    final items = <({DateTime date, int id, Widget tile})>[];
    if (filter == _Filter.all || filter == _Filter.notes) {
      for (final note in clinic.rows('history')) {
        if (note['patient'] != p.id ||
            (selected != null && note['tooth'] != selected)) {
          continue;
        }
        final date = _when(note);
        items.add((
          date: date,
          id: note['id'],
          tile: _entry(
            Icons.notes_outlined,
            _categories.contains(note['category']) ||
                    note['category'] == 'Encounter summary'
                ? tr(note['category'])
                : note['category'],
            [
              _date(date),
              note['author'],
              if (note['case'] != null) _caseTitle(_caseOf(note)),
            ].join(' · '),
            note['text'],
            tooth: note['tooth'],
          ),
        ));
      }
    }
    if (filter == _Filter.all || filter == _Filter.treatments) {
      for (final item in clinic.entries) {
        if (item.patient != p.id ||
            (selected != null && item.tooth != selected)) {
          continue;
        }
        items.add((
          date: item.date,
          id: item.id,
          tile: _entry(
            Icons.medical_services_outlined,
            serviceName(item.service),
            '${_date(item.date)} · ${clinic.doctor(item.dentist).name} · ${money(item.price)}',
            [
              if (item.material.isNotEmpty) item.material,
              if (item.lot.isNotEmpty) '${tr('Lot')} ${item.lot}',
              if (item.note.isNotEmpty) item.note,
            ].join(' · '),
            tooth: item.tooth,
          ),
        ));
      }
    }
    if (filter == _Filter.all || filter == _Filter.visits) {
      for (final visit in clinic.visits) {
        if (visit.patient != p.id ||
            (selected != null && !visit.examined.contains(selected))) {
          continue;
        }
        items.add((
          date: visit.start,
          id: visit.id,
          tile: _entry(
            Icons.event_outlined,
            serviceName(visit.service),
            '${displayDate(visit.start.toLocal(), 'd MMM yyyy, HH:mm')} · ${clinic.doctor(visit.dentist).name}',
            visit.examined.isEmpty
                ? ''
                : '${tr('Examined teeth')} · ${visit.examined.join(', ')}',
            visit: visit,
          ),
        ));
      }
    }
    items.sort(
      (a, b) => b.date.compareTo(a.date) != 0
          ? b.date.compareTo(a.date)
          : b.id.compareTo(a.id),
    );
    return _block([
      _heading(
        selected == null
            ? 'Patient timeline'
            : '${tr('Tooth')} $selected · ${tr(toothName(selected))}',
        ifAllowed: widget.store.can('records')
            ? TextButton.icon(
                onPressed: () async {
                  await showDialog<void>(
                    context: context,
                    barrierDismissible: false,
                    builder: (_) =>
                        _NoteEditor(widget.store, p, widget.caseName, selected),
                  );
                  if (mounted) setState(() => filter = _Filter.all);
                },
                icon: const Icon(Icons.add, size: 18),
                label: Text(tr('Add note')),
              )
            : null,
      ),
      Text(
        selected == null
            ? tr('Across all cases')
            : '${tr(quadrant(selected))} · ${tr('Across all cases')}',
        style: caption,
      ),
      const SizedBox(height: 8),
      Wrap(
        spacing: 6,
        runSpacing: 4,
        children: [
          if (selected != null)
            InputChip(
              label: Text('FDI $selected'),
              onDeleted: () => widget.onSelect(null),
              deleteButtonTooltipMessage: tr('Show all teeth'),
            ),
          for (final f in _Filter.values)
            ChoiceChip(
              label: Text(tr(f.label)),
              selected: filter == f,
              showCheckmark: false,
              onSelected: (_) => setState(() {
                filter = f;
                limit = 12;
              }),
            ),
        ],
      ),
      if (items.isEmpty) ...[
        gap,
        Text(
          isMongolian
              ? switch (filter) {
                  _Filter.all => 'Бүртгэл байхгүй.',
                  _Filter.notes => 'Тэмдэглэл байхгүй.',
                  _Filter.visits => 'Үзлэг бүртгээгүй.',
                  _Filter.treatments => 'Эмчилгээ бүртгээгүй.',
                }
              : 'No ${filter == _Filter.all ? 'entries' : filter.label.toLowerCase()} recorded here.',
          style: caption,
        ),
      ],
      for (final item in items.take(limit)) ...[
        const Divider(height: 24, color: line),
        item.tile,
      ],
      if (items.length > limit)
        TextButton(
          onPressed: () => setState(() => limit += 12),
          child: Text(tr('Show older entries')),
        ),
    ]);
  }

  Widget _entry(
    IconData icon,
    String name,
    String details,
    String text, {
    int? tooth,
    Visit? visit,
  }) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      CircleAvatar(
        radius: 17,
        backgroundColor: actionTint,
        child: Icon(icon, color: actionColor, size: 18),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 10,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(name, style: title(16)),
                if (visit != null)
                  StatusTag(visit.stage, active: visit.startedAt != null),
                if (tooth != null)
                  TextButton(
                    onPressed: () => widget.onSelect(tooth),
                    child: Text('${tr('Tooth')} $tooth'),
                  ),
              ],
            ),
            Text(details, style: caption),
            if (text.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(text),
              ),
          ],
        ),
      ),
      if (visit != null && widget.store.can('records'))
        IconButton(
          onPressed: () => showDialog<void>(
            context: context,
            builder: (_) => VisitDetail(store: widget.store, visit: visit),
          ),
          tooltip: tr('Open visit'),
          icon: const Icon(Icons.chevron_right),
        ),
    ],
  );
}
