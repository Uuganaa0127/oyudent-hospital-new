import 'hospital/hub.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'clinic.dart';
import 'records.dart';
import 'tooth_chart.dart';
import 'team.dart';
import 'l10n/language.dart';
import 'design.dart';
import 'hospital/chairside.dart';

String message(Object e) => tr(
  e is FormatException
      ? e.message
      : 'Could not save this change. Please try again.',
);
Widget errorLine(String? msg) => msg == null
    ? const SizedBox.shrink()
    : Semantics(
        liveRegion: true,
        child: Container(
          margin: const EdgeInsets.only(top: 12),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: const Color(0xfffff2ef),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.error_outline,
                size: 18,
                color: Color(0xff9e392d),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  tr(msg),
                  style: const TextStyle(
                    color: Color(0xff9e392d),
                    fontSize: 13,
                  ),
                ),
              ),
            ],
          ),
        ),
      );

Widget dialogBody(List<Widget> children, {double width = 430}) => SizedBox(
  width: width,
  child: SingleChildScrollView(
    padding: const EdgeInsets.only(top: 6),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: children,
    ),
  ),
);
const gap = SizedBox(height: 14);

/// Keep related controls side by side when their labels have room.
Widget dialogPair(Widget first, Widget second) => LayoutBuilder(
  builder: (context, c) {
    if (c.maxWidth < 414 || MediaQuery.textScalerOf(context).scale(14) > 17) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [first, gap, second],
      );
    }
    return Row(
      children: [
        Expanded(child: first),
        const SizedBox(width: 14),
        Expanded(child: second),
      ],
    );
  },
);

class _PatientHeading extends StatelessWidget {
  const _PatientHeading(this.patient, this.subtitle, {this.trailing});
  final Patient patient;
  final String subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      ClinicAvatar(patient.name, size: 44),
      const SizedBox(width: 12),
      Expanded(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Tooltip(
              message: patient.name,
              child: Text(
                patient.name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: title(20),
              ),
            ),
            const SizedBox(height: 4),
            Text(subtitle, style: caption),
          ],
        ),
      ),
      ?trailing,
    ],
  );
}

class PatientForm extends StatefulWidget {
  const PatientForm({
    super.key,
    required this.store,
    this.patient,
    this.receptionOnly = false,
  });
  final ClinicStore store;
  final Patient? patient;
  final bool receptionOnly;
  @override
  State<PatientForm> createState() => _PatientFormState();
}

class _PatientFormState extends State<PatientForm> {
  late String name = widget.patient?.name ?? '',
      phone = widget.patient?.phone ?? '',
      gender = widget.patient?.gender ?? '',
      address = widget.patient?.address ?? '',
      emergency = widget.patient?.emergency ?? '',
      allergies = widget.patient?.allergies ?? '',
      notes = widget.patient?.medicalNotes ?? '';
  late DateTime? birth = widget.patient?.birthDate;
  bool busy = false;
  String? error;
  Future<void> save() async {
    setState(() => busy = true);
    try {
      await widget.store.update((c) {
        final id = widget.patient?.id;
        // A registration edit must preserve the chart fields it never showed.
        final chart = widget.receptionOnly && id != null ? c.person(id) : null;
        return c.register(
          name,
          phone,
          id: id,
          birthDate: birth,
          gender: gender,
          address: address,
          emergency: emergency,
          allergies: chart?.allergies ?? allergies,
          medicalNotes: chart?.medicalNotes ?? notes,
        );
      });
      if (mounted) {
        Navigator.pop(
          context,
          widget.patient == null
              ? widget.store.clinic.patients.last
              : widget.store.clinic.person(widget.patient!.id),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  Widget field(
    String label,
    String value,
    ValueChanged<String> change, {
    TextInputType? keyboard,
  }) => TextFormField(
    initialValue: value,
    onChanged: change,
    keyboardType: keyboard,
    decoration: InputDecoration(labelText: tr(label)),
  );
  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(
      widget.patient == null
          ? tr('Register patient')
          : tr('Edit patient information'),
    ),
    content: dialogBody([
      dialogPair(
        field('Full name', name, (v) => name = v),
        field(
          'Phone number',
          phone,
          (v) => phone = v,
          keyboard: TextInputType.phone,
        ),
      ),
      if (widget.store.can('records')) ...[
        gap,
        dialogPair(
          OutlinedButton.icon(
            icon: const Icon(Icons.cake_outlined, size: 18),
            label: Text(
              birth == null
                  ? tr('Set date of birth')
                  : isMongolian
                  ? displayDate(birth!)
                  : DateFormat.yMMMd().format(birth!),
            ),
            onPressed: () async {
              final now = DateTime.now();
              final date = await showDatePicker(
                context: context,
                initialDate:
                    birth ?? DateTime(now.year - 30, now.month, now.day),
                firstDate: DateTime(1850),
                lastDate: now,
              );
              if (mounted && date != null) setState(() => birth = date);
            },
          ),
          DropdownButtonFormField<String>(
            initialValue: gender,
            isExpanded: true,
            decoration: InputDecoration(labelText: tr('Gender')),
            items: [
              for (final g in [
                '',
                'Female',
                'Male',
                'Non-binary',
                'Self-described / other',
                'Prefer not to say',
              ])
                DropdownMenuItem(
                  value: g,
                  child: Text(
                    tr(g.isEmpty ? 'Not recorded' : g),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: (v) => setState(() => gender = v ?? ''),
          ),
        ),
        gap,
        dialogPair(
          field('Address', address, (v) => address = v),
          field('Emergency contact / phone', emergency, (v) => emergency = v),
        ),
      ],
      if (!widget.receptionOnly && widget.store.can('records')) ...[
        const Divider(height: 36, color: line),
        field('Allergies', allergies, (v) => allergies = v),
        gap,
        TextFormField(
          initialValue: notes,
          onChanged: (v) => notes = v,
          minLines: 2,
          maxLines: 5,
          decoration: InputDecoration(
            labelText: tr('Medical notes'),
            alignLabelWithHint: true,
          ),
        ),
      ],
      errorLine(error),
    ], width: 550),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: busy ? null : save,
        child: Text(tr('Save patient')),
      ),
    ],
  );
}

class BookingForm extends StatefulWidget {
  const BookingForm({
    super.key,
    required this.store,
    required this.day,
    this.patient,
    this.receptionOnly = false,
  });
  final ClinicStore store;
  final DateTime day;
  final Patient? patient;
  final bool receptionOnly;
  @override
  State<BookingForm> createState() => _BookingFormState();
}

class _BookingFormState extends State<BookingForm> {
  late Patient? patient = widget.patient;
  late DateTime date = widget.day;
  TimeOfDay time = const TimeOfDay(hour: 9, minute: 0);
  late String dentist = widget.store.clinic.doctors.first.id;
  late ClinicService service = widget.store.clinic.catalog.first;
  late int minutes = service.minutes;
  String? error;
  bool busy = false;
  Future<void> selectPatient() async {
    final p = await showDialog<Patient>(
      context: context,
      builder: (_) => PatientPicker(
        store: widget.store,
        receptionOnly: widget.receptionOnly,
      ),
    );
    if (mounted && p != null) setState(() => patient = p);
  }

  Future<void> save() async {
    if (patient == null) {
      setState(() => error = 'Select a patient.');
      return;
    }
    setState(() => busy = true);
    try {
      final start = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      );
      await widget.store.update(
        (c) => c.book(patient!.id, dentist, service.name, start, minutes),
      );
      if (mounted) Navigator.pop(context, date);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  Widget select<T>(
    String label,
    List<T> items,
    T value,
    ValueChanged<T> change,
    String Function(T) display,
  ) => DropdownButtonFormField<T>(
    key: ValueKey((label, value)),
    initialValue: value,
    decoration: InputDecoration(labelText: tr(label)),
    isExpanded: true,
    items: [
      for (final v in items)
        DropdownMenuItem<T>(
          value: v,
          child: Tooltip(
            message: display(v),
            child: Text(
              display(v),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
    ],
    onChanged: (v) {
      if (v != null) setState(() => change(v));
    },
  );
  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('Book appointment')),
    content: dialogBody([
      OutlinedButton.icon(
        onPressed: busy ? null : selectPatient,
        style: OutlinedButton.styleFrom(
          alignment: Alignment.centerLeft,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          backgroundColor: patient == null ? paper : actionTint,
          foregroundColor: patient == null ? actionColor : ink,
          side: BorderSide(color: patient == null ? line : actionTint),
        ),
        icon: patient == null
            ? const Icon(Icons.person_search_outlined, size: 20)
            : ClinicAvatar(patient!.name, size: 28),
        label: Text(
          patient == null
              ? tr('Select patient')
              : '${patient!.name} · ${patient!.chart}',
        ),
      ),
      gap,
      select(
        'Dentist',
        widget.store.clinic.doctorIds,
        dentist,
        (v) => dentist = v,
        (v) => widget.store.clinic.doctor(v).name,
      ),
      gap,
      select('Service', widget.store.clinic.catalog, service, (v) {
        service = v;
        minutes = v.minutes;
      }, (v) => '${serviceName(v.name)} · ${money(v.price)}'),
      gap,
      select(
        'Duration',
        durations,
        minutes,
        (v) => minutes = v,
        (v) => '$v ${tr('minutes')}',
      ),
      gap,
      dialogPair(
        OutlinedButton.icon(
          icon: const Icon(Icons.today_outlined, size: 18),
          label: Text(displayDate(date)),
          onPressed: () async {
            final d = await showDatePicker(
              context: context,
              initialDate: date,
              firstDate: DateTime(2000),
              lastDate: DateTime(2100, 12, 31),
            );
            if (mounted && d != null) setState(() => date = d);
          },
        ),
        OutlinedButton.icon(
          icon: const Icon(Icons.access_time, size: 18),
          label: Text(time.format(context)),
          onPressed: () async {
            final t = await showTimePicker(context: context, initialTime: time);
            if (mounted && t != null) setState(() => time = t);
          },
        ),
      ),
      errorLine(error),
    ]),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: busy ? null : save,
        child: Text(tr('Save booking')),
      ),
    ],
  );
}

class PatientPicker extends StatefulWidget {
  const PatientPicker({
    super.key,
    required this.store,
    this.receptionOnly = false,
  });
  final ClinicStore store;
  final bool receptionOnly;
  @override
  State<PatientPicker> createState() => PatientPickerState();
}

class PatientPickerState extends State<PatientPicker> {
  final _search = TextEditingController();
  String get query => _search.text;
  set query(String value) => _search.text = value;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final people = widget.store.clinic.searchPatients(query);
    return AlertDialog(
      title: Text(tr('Select patient')),
      content: SizedBox(
        width: 470,
        height: 420,
        child: Column(
          children: [
            const SizedBox(height: 6),
            TextField(
              controller: _search,
              autofocus: true,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search, size: 20),
                labelText: tr('Name, phone or chart number'),
                suffixIcon: query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: tr('Clear search'),
                        icon: const Icon(Icons.close, size: 17),
                        onPressed: () => setState(_search.clear),
                      ),
              ),
            ),
            const SizedBox(height: 10),
            Expanded(
              child: people.isEmpty
                  ? Center(
                      child: Text(tr('No matching patients.'), style: caption),
                    )
                  : ListView.separated(
                      key: ValueKey(query),
                      itemCount: people.length,
                      separatorBuilder: (_, _) =>
                          const Divider(height: 1, indent: 54, color: line),
                      itemBuilder: (context, i) {
                        final p = people[i];
                        return ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          horizontalTitleGap: 12,
                          leading: ClinicAvatar(p.name),
                          title: Text(p.name, style: title(15)),
                          subtitle: Text(
                            '${p.chart} · ${p.phone}',
                            style: caption,
                          ),
                          trailing: const Icon(
                            Icons.chevron_right_rounded,
                            color: muted,
                            size: 20,
                          ),
                          onTap: () => Navigator.pop(context, p),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(tr('Close')),
        ),
        if (widget.store.frontDesk && widget.store.can('patients'))
          FilledButton.icon(
            icon: const Icon(Icons.person_add_alt_outlined, size: 18),
            onPressed: () async {
              final p = await showDialog<Patient>(
                context: context,
                builder: (_) => PatientForm(
                  store: widget.store,
                  receptionOnly: widget.receptionOnly,
                ),
              );
              if (context.mounted && p != null) Navigator.pop(context, p);
            },
            label: Text(tr('Register patient')),
          ),
      ],
    );
  }
}

class PatientProfile extends StatelessWidget {
  const PatientProfile({
    super.key,
    required this.store,
    required this.patient,
    this.receptionOnly = false,
  });
  final ClinicStore store;
  final Patient patient;
  final bool receptionOnly;

  Widget _registrationDetails(Patient p, VoidCallback edit) {
    final fields = [
      ('Phone', p.phone),
      if (store.can('records')) ...[
        if (p.birthDate != null) ('Date of birth', displayDate(p.birthDate!)),
        if (p.gender.isNotEmpty) ('Gender', tr(p.gender)),
        if (p.address.isNotEmpty) ('Address', p.address),
        if (p.emergency.isNotEmpty) ('Emergency contact', p.emergency),
      ],
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(tr('Patient information'), style: title(17))),
            if (store.can('patients'))
              TextButton.icon(
                onPressed: edit,
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: Text(tr('Edit')),
              ),
          ],
        ),
        Wrap(
          spacing: 22,
          runSpacing: 12,
          children: [
            for (final (label, value) in fields)
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr(label), style: caption),
                  Text(value, style: title(14)),
                ],
              ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final current = store.clinic.person(patient.id);
      final history =
          store.clinic.visits
              .where(
                (v) =>
                    v.patient == patient.id &&
                    (!store.isDoctor || v.dentist == store.signedInDoctor?.id),
              )
              .toList()
            ..sort((a, b) => b.start.compareTo(a.start));
      final wide = MediaQuery.sizeOf(context).width >= 500;
      final clinical = !receptionOnly && store.can('records');
      final modules = [
        if (!receptionOnly) ...[
          Module.records,
          Module.twin,
          Module.plans,
          Module.billing,
          Module.portal,
        ],
      ].where((module) => module.allowed(store));
      void edit() => showDialog<Patient>(
        context: context,
        builder: (_) => PatientForm(
          store: store,
          patient: current,
          receptionOnly: receptionOnly,
        ),
      );
      return AlertDialog(
        title: _PatientHeading(
          current,
          current.chart,
          trailing: wide && clinical
              ? ChairsideTools(store: store, patientId: current.id)
              : null,
        ),
        content: dialogBody([
          const Divider(height: 1, color: line),
          const SizedBox(height: 8),
          if (receptionOnly)
            _registrationDetails(current, edit)
          else
            PatientFacts(patient: current, edit: edit),
          const Divider(height: 32, color: line),
          if (clinical || modules.isNotEmpty) ...[
            LayoutBuilder(
              builder: (context, constraints) {
                final columns =
                    constraints.maxWidth >= 430 &&
                        MediaQuery.textScalerOf(context).scale(14) <= 17
                    ? 2
                    : 1;
                final actions = [
                  if (clinical)
                    FilledButton.tonalIcon(
                      style: FilledButton.styleFrom(
                        foregroundColor: actionColor,
                        backgroundColor: actionTint,
                      ),
                      icon: const Icon(Icons.view_in_ar_outlined, size: 18),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) =>
                              ToothChart(store: store, patient: current),
                        ),
                      ),
                      label: Text(tr('Open 3D tooth chart')),
                    ),
                  if (!wide && clinical)
                    ChairsideTools(store: store, patientId: current.id),
                  for (final module in modules)
                    OutlinedButton.icon(
                      onPressed: () => openModule(
                        context,
                        store,
                        module,
                        patientId: current.id,
                      ),
                      icon: Icon(module.icon, size: 18),
                      label: Text(tr(module.label)),
                    ),
                ];
                return Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    for (final button in actions)
                      SizedBox(
                        width:
                            (constraints.maxWidth - 10 * (columns - 1)) /
                            columns,
                        child: button,
                      ),
                  ],
                );
              },
            ),
            const SizedBox(height: 24),
          ],
          Text(
            isMongolian ? 'Цаг захиалгын түүх' : 'Appointments',
            style: title(17),
          ),
          const SizedBox(height: 10),
          if (history.isEmpty) Text(tr('No appointments yet.'), style: caption),
          for (final (i, v) in history.indexed) ...[
            if (i > 0) const Divider(height: 1, color: line),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(serviceName(v.service), style: title(15)),
              subtitle: Text(
                '${displayDate(v.start, 'd MMM yyyy, HH:mm')}\n${store.clinic.doctor(v.dentist).name}${wide ? '' : ' · ${tr(v.inTreatment ? 'In treatment' : v.stage.label)}'}',
                style: caption,
              ),
              trailing: wide
                  ? StatusTag(v.stage, active: v.inTreatment)
                  : const Icon(
                      Icons.chevron_right_rounded,
                      color: muted,
                      size: 18,
                    ),
              onTap: () => showDialog<void>(
                context: context,
                builder: (_) => VisitDetail(
                  store: store,
                  visit: v,
                  receptionOnly: receptionOnly,
                ),
              ),
            ),
          ],
        ], width: 550),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(tr('Close')),
          ),
          if (store.frontDesk && store.can('schedule'))
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(tr('Book appointment')),
            ),
        ],
      );
    },
  );
}

class VisitDetail extends StatefulWidget {
  const VisitDetail({
    super.key,
    required this.store,
    required this.visit,
    this.receptionOnly = false,
  });
  final ClinicStore store;
  final Visit visit;
  final bool receptionOnly;
  @override
  State<VisitDetail> createState() => _VisitDetailState();
}

class _VisitDetailState extends State<VisitDetail> {
  bool busy = false;
  String? error;
  bool get clinical => !widget.receptionOnly && widget.store.can('records');
  void openEncounter() {
    final store = widget.store, v = widget.visit;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => ToothChart(
          store: store,
          patient: store.clinic.person(v.patient),
          visitId: v.id,
        ),
      ),
    );
  }

  Future<void> change(Stage s) async {
    setState(() => busy = true);
    try {
      await widget.store.update((c) => c.change(widget.visit.id, s));
      if (mounted) {
        if (s == Stage.arrived && clinical) {
          openEncounter();
        } else {
          Navigator.pop(context);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final v = widget.store.clinic.visit(widget.visit.id),
        p = widget.store.clinic.person(v.patient);
    Widget detail(IconData icon, String label) => Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Row(
        children: [
          Icon(icon, size: 18, color: muted),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              label,
              style: const TextStyle(color: ink, fontSize: 14),
            ),
          ),
        ],
      ),
    );
    return AlertDialog(
      title: _PatientHeading(p, '${p.chart} · ${p.phone}'),
      content: dialogBody([
        const Divider(height: 1, color: line),
        const SizedBox(height: 18),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          alignment: WrapAlignment.spaceBetween,
          children: [
            Text(serviceName(v.service), style: title(18)),
            StatusTag(v.stage, active: v.inTreatment),
          ],
        ),
        detail(
          Icons.event_outlined,
          '${displayDate(v.start, 'EEE, d MMM yyyy')} · ${DateFormat('HH:mm').format(v.start)}–${DateFormat('HH:mm').format(v.end)}',
        ),
        detail(
          Icons.medical_services_outlined,
          widget.store.clinic.doctor(v.dentist).name,
        ),
        if (clinical &&
            (v.stage == Stage.finished ||
                v.stage == Stage.cancelled && v.startedAt != null)) ...[
          detail(
            Icons.schedule_outlined,
            '${tr('Actual treatment')} · ${actualTime(v.elapsed(DateTime.now()))}',
          ),
          detail(
            Icons.checklist_outlined,
            '${tr('Examined teeth')} · ${v.examined.isEmpty ? tr('None recorded') : v.examined.join(', ')}',
          ),
        ],
        const SizedBox(height: 14),
        if (clinical)
          OutlinedButton.icon(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => ToothChart(
                  store: widget.store,
                  patient: p,
                  visitId: v.stage == Stage.booked ? null : v.id,
                ),
              ),
            ),
            icon: const Icon(Icons.view_in_ar_outlined),
            label: Text(tr('Open 3D tooth chart')),
          ),
        errorLine(error),
      ]),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(tr('Close')),
        ),
        if (v.stage == Stage.booked && widget.store.frontDesk ||
            v.stage == Stage.arrived &&
                clinical &&
                (!widget.store.isDoctor || v.startedAt == null))
          TextButton(
            style: TextButton.styleFrom(
              foregroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: busy
                ? null
                : () async {
                    final ok = await showDialog<bool>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: Text(tr('Cancel this appointment?')),
                        content: Text(
                          isMongolian
                              ? '${p.name} үйлчлүүлэгчийн товлосон цагийг чөлөөлнө.'
                              : 'Release the reserved time for ${p.name}.',
                        ),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.pop(ctx, false),
                            child: Text(tr('Keep booking')),
                          ),
                          FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: Theme.of(ctx).colorScheme.error,
                              foregroundColor: Theme.of(
                                ctx,
                              ).colorScheme.onError,
                            ),
                            onPressed: () => Navigator.pop(ctx, true),
                            child: Text(tr('Cancel appointment')),
                          ),
                        ],
                      ),
                    );
                    if (ok == true && mounted) await change(Stage.cancelled);
                  },
            child: Text(tr('Cancel visit')),
          ),
        if (v.stage == Stage.booked && widget.store.frontDesk)
          FilledButton(
            onPressed: busy ? null : () => change(Stage.arrived),
            child: Text(tr('Check in')),
          ),
        if (v.stage == Stage.arrived && clinical)
          FilledButton(
            onPressed: busy ? null : openEncounter,
            child: Text(tr('Resume visit')),
          ),
      ],
    );
  }
}
