part of 'supplies.dart';

class LabOrderButton extends StatelessWidget {
  const LabOrderButton({
    super.key,
    required this.store,
    required this.patient,
    required this.tooth,
  });
  final ClinicStore store;
  final Patient patient;
  final int tooth;
  @override
  Widget build(BuildContext context) => !store.can('lab')
      ? const SizedBox.shrink()
      : OutlinedButton.icon(
          onPressed: () =>
              _prescribe(context, store, patientId: patient.id, tooth: tooth),
          icon: const Icon(Icons.science_outlined, size: 18),
          label: Text(tr('Lab prescription')),
        );
}

typedef _Scan = ({String blob, String filename, String sha256});

Future<void> _saveWithScan(
  ClinicStore store,
  Clinic Function(Clinic, _Scan?) edit, {
  XFile? file,
  SupplyRow? record,
  bool fromFolder = false,
}) async {
  if (!store.can('lab')) throw const FormatException('Lab access is required.');
  final branch = store.clinic.branchId, actor = store.clinic.actor;
  void check() {
    if ((fromFolder || record != null) && !store.can('records')) {
      throw const FormatException('Access to patient files is required.');
    }
    if (!store.can('lab') ||
        branch != store.clinic.branchId ||
        actor != store.clinic.actor) {
      throw const FormatException('Reopen the order in your current clinic.');
    }
  }

  _Scan? attachment;
  String? uploaded;
  try {
    if (file != null || record != null) {
      check();
      final name = file?.name ?? record!['name'] as String;
      if (!name.toLowerCase().endsWith('.stl') ||
          (file != null && await file.length() > maxStlSize)) {
        throw const FormatException('Select an STL up to 100 MiB.');
      }
      final bytes = file != null
          ? await file.readAsBytes()
          : await store.readBlob(record!['blob']);
      final digest = await compute(stlDigest, bytes);
      check();
      // Keep the lab study independent of subsequent patient-file changes.
      uploaded = await store.saveBlob(bytes);
      attachment = (
        blob: uploaded,
        filename: name.split(RegExp(r'[/\\]')).last,
        sha256: digest,
      );
    }
    check();
    await store.update((c) => edit(c, attachment));
  } catch (_) {
    if (uploaded != null) {
      try {
        await store.deleteBlob(uploaded);
      } catch (_) {
        // The original upload or commit error is more useful to the operator.
      }
    }
    rethrow;
  }
}

Future<XFile?> _pickStl() => openFile(
  acceptedTypeGroups: [
    XTypeGroup(label: tr('STL mesh'), extensions: const ['stl']),
  ],
  confirmButtonText: tr('Attach STL'),
);

Future<void> _prescribe(
  BuildContext context,
  ClinicStore store, {
  int? patientId,
  int? tooth,
}) async {
  final openingClinic = store.clinic;
  int? person = patientId;
  String? dentist = store.signedInDoctor?.id;
  final teeth = <int>{?tooth};
  String lab = '', work = '', shade = '', instructions = '';
  DateTime? due;
  XFile? file;
  bool fromFolder = false;
  SupplyRow? existing;
  String? fileError;
  final ok = await showDialog<bool>(
    context: context,
    builder: (_) => _Editor(
      'Lab prescription',
      'Save order',
      (context, edit) {
        final clinic = store.clinic;
        final patient = person == null ? null : clinic.person(person!);
        final identity = patient == null
            ? ''
            : '${patient.chart} · ${patient.name}';
        Future<void> attach({bool saved = false}) async {
          if (saved && !store.can('records')) return;
          try {
            final scan = saved
                ? (await pickSavedScan(context, ScanSlot.lab)).firstOrNull
                : await _pickStl();
            if (context.mounted && scan != null) {
              edit(() {
                file = scan;
                fromFolder = saved;
                fileError = null;
              });
            }
          } catch (_) {
            if (context.mounted) {
              edit(
                () => fileError = tr(
                  'Could not open this file. Choose it again.',
                ),
              );
            }
          }
        }

        final stls = store.can('records')
            ? clinic
                  .rows('files')
                  .where(
                    (r) =>
                        r['patient'] == person &&
                        (r['name'] as String).toLowerCase().endsWith('.stl'),
                  )
                  .toList()
            : <SupplyRow>[];
        return [
          dialogPair(
            patientId != null
                ? Text(identity, style: title(17))
                : _pickerField('Patient', identity, () async {
                    final selected = await showDialog<Patient>(
                      context: context,
                      builder: (_) => PatientPicker(store: store),
                    );
                    if (context.mounted &&
                        selected != null &&
                        person != selected.id) {
                      edit(() {
                        person = selected.id;
                        file = null;
                        existing = null;
                        fileError = null;
                      });
                    }
                  }),
            DropdownButtonFormField<String>(
              initialValue: dentist,
              isExpanded: true,
              decoration: InputDecoration(labelText: tr('Prescribing dentist')),
              items: [
                for (final d in clinic.doctors)
                  DropdownMenuItem(
                    value: d.id,
                    child: Text(d.name, overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: store.isDoctor ? null : (v) => dentist = v,
            ),
          ),
          gap,
          dialogPair(
            _pickerField('Laboratory', lab, () async {
              final choice = await _pickLabValue(
                context,
                current: lab,
                options: _labNames(clinic, lab),
              );
              if (context.mounted && choice != null) edit(() => lab = choice);
            }),
            _pickerField('Shade (optional)', shade, () async {
              final choice = await _pickLabValue(
                context,
                current: shade,
                options: _shades.keys.toList(),
                shade: true,
              );
              if (context.mounted && choice != null) edit(() => shade = choice);
            }, shade: true),
          ),
          gap,
          _labTeeth(teeth, edit),
          gap,
          dialogPair(
            _field('Work and material', (v) => work = v),
            _dateButton(
              context,
              'Due date',
              due,
              (v) => edit(() => due = v),
              futureOnly: true,
            ),
          ),
          gap,
          _field('Instructions (optional)', (v) => instructions = v, lines: 2),
          const Divider(height: 24, color: line),
          if (stls.isNotEmpty) ...[
            DropdownButtonFormField<int>(
              key: ValueKey((person, existing?['id'])),
              initialValue: existing?['id'],
              isExpanded: true,
              decoration: InputDecoration(
                labelText: tr('STL from this patient'),
              ),
              items: [
                for (final r in stls)
                  DropdownMenuItem<int>(
                    value: r['id'],
                    child: Text(
                      "${r['case']} · ${r['name']}",
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
              onChanged: (v) => edit(() {
                existing = stls.firstWhere((r) => r['id'] == v);
                file = null;
                fileError = null;
              }),
            ),
            _space,
          ],
          if (existing != null || file != null)
            Row(
              children: [
                Expanded(
                  child: Text(
                    file?.name ?? existing!['name'],
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                IconButton(
                  tooltip: tr('Remove STL'),
                  onPressed: () => edit(() {
                    file = null;
                    existing = null;
                  }),
                  icon: const Icon(Icons.close),
                ),
              ],
            )
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  icon: const Icon(Icons.attach_file),
                  label: Text(tr('Attach STL')),
                  onPressed: person == null ? null : () => attach(),
                ),
                if (store.can('records'))
                  OutlinedButton.icon(
                    icon: const Icon(Icons.folder_open),
                    label: Text(tr('From oral scan folder')),
                    onPressed: person == null
                        ? null
                        : () => attach(saved: true),
                  ),
              ],
            ),
          errorLine(fileError),
          _space,
          Text(
            tr(
              'Check the scan and chart before saving. This order stays in the clinic until you export a copy.',
            ),
            style: caption,
          ),
        ];
      },
      () async {
        if (openingClinic.branchId != store.clinic.branchId ||
            openingClinic.actor != store.clinic.actor) {
          throw const FormatException(
            'Reopen the order in your current clinic.',
          );
        }
        if (person == null || dentist == null || due == null) {
          throw const FormatException(
            'Select a patient, dentist and due date.',
          );
        }
        Clinic create(Clinic c, _Scan? scan) => prescribeLab(
          c,
          patient: person!,
          dentist: dentist!,
          teeth: teeth,
          work: work,
          lab: lab,
          shade: shade,
          instructions: instructions,
          due: due!,
          attachment: scan,
        );
        create(
          store.clinic,
          null,
        ); // Validate the prescription before storing the attachment.
        await _saveWithScan(
          store,
          create,
          file: file,
          record: existing,
          fromFolder: file != null && fromFolder,
        );
      },
      width: 680,
    ),
  );
  if (ok == true && context.mounted) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(tr('Order saved in Laboratory.'))));
  }
}

class Laboratory extends StatefulWidget {
  const Laboratory({super.key, required this.store, this.patientId});
  final ClinicStore store;
  final int? patientId;
  @override
  State<Laboratory> createState() => _LaboratoryState();
}

class _LaboratoryState extends State<Laboratory> {
  ClinicStore get store => widget.store;
  final search = TextEditingController();
  String filter = 'All';
  int? busy;

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  bool _matches(SupplyRow order, String query) {
    if (query.isEmpty) return true;
    final person = store.clinic.person(order['patient']);
    return [
      labNumber(order),
      person.name,
      person.chart,
      store.clinic.doctor(order['dentist']).name,
      order['lab'],
      order['shade'],
      order['work'],
      labTeeth(order).join(', '),
    ].join(' ').toLowerCase().contains(query);
  }

  String _toothLabel(SupplyRow order) {
    final teeth = labTeeth(order);
    return "${tr(teeth.length == 1 ? 'Tooth' : 'Teeth')} ${teeth.join(', ')}";
  }

  Future<void> _run(SupplyRow item, Future<void> Function() task) async {
    if (busy != null || !store.can('lab')) return;
    setState(() => busy = item['id']);
    try {
      await task();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(
                e is FormatException
                    ? e.message
                    : 'Could not finish this action. Check file access and try again.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> _export(SupplyRow item, {bool segment = false}) async {
    final clinic = store.clinic;
    final bytes = item['blob'] == null
        ? null
        : await store.readBlob(item['blob']);
    final LabExport data = (
      order: item,
      chart: clinic.person(item['patient']).chart,
      doctor: clinic.doctor(item['dentist']).name,
      mesh: bytes,
    );
    void checkOrder() {
      final current = store.clinic;
      final latest = current
          .rows('lab')
          .where((row) => row['id'] == item['id'])
          .firstOrNull;
      if (!mounted ||
          !store.can('lab') ||
          clinic.branchId != current.branchId ||
          clinic.actor != current.actor ||
          latest == null ||
          latest['stage'] == labVoid ||
          latest['patient'] != item['patient'] ||
          latest['sha256'] != item['sha256'] ||
          !listEquals(labTeeth(latest), labTeeth(item))) {
        throw const FormatException('This order changed. Review it again.');
      }
    }

    if (!mounted) return;
    checkOrder();
    if (segment) {
      if (bytes == null) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => LabSegmentationPage(
            input: data,
            onExport: (package) async {
              checkOrder();
              await exportFile('${labNumber(item)}-segments.zip', package);
            },
          ),
        ),
      );
      return;
    }
    final package = await compute(makeLabPackage, data);
    checkOrder();
    await exportFile('${labNumber(item)}.zip', package);
  }

  Future<void> _attach(SupplyRow item, {bool saved = false}) async {
    if (!store.can('lab') || (saved && !store.can('records'))) return;
    final clinic = store.clinic;
    final file = saved
        ? (await pickSavedScan(context, ScanSlot.lab)).firstOrNull
        : await _pickStl();
    if (file == null || !mounted) return;
    if (clinic.actor != store.clinic.actor ||
        clinic.branchId != store.clinic.branchId ||
        (saved && !store.can('records'))) {
      throw const FormatException('Reopen the order in your current clinic.');
    }
    await _saveWithScan(
      store,
      (c, attachment) {
        final fresh = c
            .rows('lab')
            .where((r) => r['id'] == item['id'])
            .firstOrNull;
        if (fresh == null ||
            fresh['blob'] != null ||
            fresh['stage'] != labStages.first ||
            fresh['patient'] != item['patient']) {
          throw const FormatException('This order changed. Review it again.');
        }
        return c.putRow('lab', {
          ...fresh,
          'blob': attachment!.blob,
          'filename': attachment.filename,
          'sha256': attachment.sha256,
        });
      },
      file: file,
      fromFolder: saved,
    );
  }

  Future<void> _mark(SupplyRow item, String stage) async {
    if (busy != null || !store.can('lab')) return;
    final approved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          isMongolian
              ? '${labNumber(item)} захиалгын төлөвийг “${tr(stage)}” болгож өөрчлөх үү?'
              : 'Mark ${labNumber(item)} as ${stage.toLowerCase()}?',
        ),
        content: Text(
          "${item['work']} · ${_toothLabel(item)}\n${store.clinic.person(item['patient']).chart} · ${item['lab']}\n\n${tr('This updates the clinic record only.')}",
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(tr('Go back')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(tr('Confirm status')),
          ),
        ],
      ),
    );
    if (approved == true && mounted && store.can('lab')) {
      await _run(
        item,
        () => store.update((c) => updateLabStage(c, item['id'], stage)),
      );
    }
  }

  Widget _order(SupplyRow item, DateTime today) {
    final person = store.clinic.person(item['patient']);
    final open = labOpen(item);
    final late = open && DateTime.parse(item['due']).isBefore(today);
    final next = open ? labStages[labStages.indexOf(item['stage']) + 1] : null;
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              Text("${labNumber(item)} · ${person.chart}", style: caption),
              _chip(item['stage'], open ? actionColor : muted),
            ],
          ),
          _space,
          Text("${item['work']} · ${_toothLabel(item)}", style: title(20)),
          Text(
            "${person.name} · ${store.clinic.doctor(item['dentist']).name}",
            style: caption,
          ),
          gap,
          Wrap(
            spacing: 16,
            runSpacing: 6,
            children: [
              Text("${item['lab']}"),
              Text(
                "${late
                    ? tr('Overdue')
                    : isMongolian
                    ? tr('Due date')
                    : 'Due'} · ${_date(item['due'])}",
                style: TextStyle(
                  color: late ? _red : muted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (item['shade'] != '')
                Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 8,
                  children: [
                    if (_shades.containsKey(
                      (item['shade'] as String).toUpperCase(),
                    ))
                      _shadeDot(item['shade']),
                    Flexible(child: Text("${tr('Shade')} ${item['shade']}")),
                  ],
                ),
            ],
          ),
          if (item['instructions'] != '') ...[
            _space,
            Text(item['instructions']),
          ],
          if (item['blob'] != null) ...[
            _space,
            Text("STL · ${item['filename']}", style: caption),
          ],
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(tr('Order history'), style: caption),
            children: [
              for (final event in item['history'] as List)
                Align(
                  alignment: Alignment.centerLeft,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      "${tr(event['stage'])} · ${displayDate(DateTime.parse(event['at']).toLocal(), 'd MMM y, HH:mm')} · ${event['actor']}",
                      style: caption,
                    ),
                  ),
                ),
            ],
          ),
          if (busy == item['id'])
            const LinearProgressIndicator()
          else
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                if (next != null)
                  FilledButton.tonal(
                    onPressed: () => _mark(item, next),
                    child: Text(
                      isMongolian
                          ? '“${tr(next)}” гэж тэмдэглэх'
                          : 'Mark ${next.toLowerCase()}',
                    ),
                  ),
                if (item['blob'] == null &&
                    item['stage'] == labStages.first) ...[
                  OutlinedButton.icon(
                    onPressed: () => _run(item, () => _attach(item)),
                    icon: const Icon(Icons.attach_file, size: 18),
                    label: Text(tr('Attach STL')),
                  ),
                  if (store.can('records'))
                    OutlinedButton.icon(
                      onPressed: () =>
                          _run(item, () => _attach(item, saved: true)),
                      icon: const Icon(Icons.folder_open_outlined, size: 18),
                      label: Text(tr('From oral scan folder')),
                    ),
                ],
                if (item['stage'] != labVoid && item['blob'] != null)
                  OutlinedButton.icon(
                    onPressed: () =>
                        _run(item, () => _export(item, segment: true)),
                    icon: const Icon(Icons.brush_outlined, size: 18),
                    label: Text(tr('Segment teeth')),
                  ),
                if (item['stage'] != labVoid)
                  OutlinedButton.icon(
                    onPressed: () => _run(item, () => _export(item)),
                    icon: const Icon(Icons.file_download_outlined, size: 18),
                    label: Text(tr('Export ZIP')),
                  ),
                if (open)
                  TextButton(
                    onPressed: () => _mark(item, labVoid),
                    child: Text(tr('Cancel order')),
                  ),
              ],
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      if (!store.can('lab')) return const SizedBox.shrink();
      final today = dayOf(DateTime.now());
      final orders =
          store.clinic
              .rows('lab')
              .where(
                (r) =>
                    widget.patientId == null ||
                    r['patient'] == widget.patientId,
              )
              .toList()
            ..sort(
              (a, b) => labOpen(a) == labOpen(b)
                  ? (a['due'] as String).compareTo(b['due'])
                  : labOpen(a)
                  ? -1
                  : 1,
            );
      final filters = <String, bool Function(SupplyRow)>{
        'All': (_) => true,
        'Active': labOpen,
        'Overdue': (r) =>
            labOpen(r) && DateTime.parse(r['due']).isBefore(today),
        'Received': (r) => r['stage'] == 'Received',
        'Closed': (r) => !labOpen(r),
      };
      final query = search.text.trim().toLowerCase();
      final matching = orders.where((order) => _matches(order, query)).toList();
      final filtered = matching.where(filters[filter]!);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _heading(
            'Laboratory',
            isMongolian
                ? '${orders.where(labOpen).length} идэвхтэй захиалга · Хугацаагаар эрэмбэлсэн'
                : '${orders.where(labOpen).length} active orders · Sorted by due date',
            'New prescription',
            store.clinic.patients.isEmpty
                ? null
                : () => _prescribe(context, store, patientId: widget.patientId),
          ),
          gap,
          Text(
            tr(
              'Export ZIP saves a local copy of the prescription and any attached STL. Nothing is sent to a lab.',
            ),
            style: caption,
          ),
          gap,
          if (orders.isNotEmpty) ...[
            TextField(
              key: const ValueKey('lab-order-search'),
              controller: search,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search, size: 20),
                labelText: tr('Search orders, patients, labs, teeth or shades'),
                suffixIcon: search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: tr('Clear search'),
                        icon: const Icon(Icons.close, size: 18),
                        onPressed: () => setState(search.clear),
                      ),
              ),
            ),
            gap,
          ],
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final f in filters.entries)
                ChoiceChip(
                  showCheckmark: false,
                  label: Text(
                    '${tr(f.key)}  ${matching.where(f.value).length}',
                  ),
                  selected: filter == f.key,
                  onSelected: (_) => setState(() => filter = f.key),
                ),
            ],
          ),
          gap,
          if (filtered.isEmpty)
            _card(
              Text(
                tr(
                  store.clinic.patients.isEmpty
                      ? 'Register a patient to start a prescription.'
                      : orders.isEmpty
                      ? 'No prescriptions yet. Create an order here or from a tooth chart.'
                      : 'No orders match this filter.',
                ),
                style: caption,
              ),
            ),
          for (final item in filtered) ...[_order(item, today), _space],
        ],
      );
    },
  );
}
