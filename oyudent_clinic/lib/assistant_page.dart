import 'l10n/language.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'assistant_logic.dart';
import 'assistant_model_stub.dart'
    if (dart.library.io) 'assistant_model_io.dart';
import 'clinic.dart';
import 'records.dart';
import 'design.dart';

class ClinicAssistant extends StatefulWidget {
  const ClinicAssistant({super.key, required this.store});
  final ClinicStore store;
  @override
  State<ClinicAssistant> createState() => _ClinicAssistantState();
}

class _ClinicAssistantState extends State<ClinicAssistant> {
  final query = TextEditingController(), model = TextEditingController();
  bool useModel = false, busy = false;
  String? error;
  DeskScope? scope;
  bool get schedulingOnly =>
      !widget.store.can('records') || widget.store.session?.role == 'reception';
  int revision = 0;
  @override
  void dispose() {
    query.dispose();
    model.dispose();
    super.dispose();
  }

  Future<void> ask([String? example]) async {
    if (busy) return;
    if (example != null) query.text = example;
    final question = query.text.trim();
    if (question.isEmpty) return;
    setState(() {
      busy = true;
      error = null;
      scope = null;
    });
    try {
      final now = DateTime.now();
      final request = useModel
          ? await routeLocal(question, model.text, now)
          : interpretOffline(question, widget.store.clinic);
      if (!mounted) return;
      if (schedulingOnly &&
          !const {
            DeskTask.schedule,
            DeskTask.queue,
            DeskTask.openings,
          }.contains(request.task)) {
        throw const FormatException(
          'Ask about the schedule, waiting list or available times.',
        );
      }
      if (request.task == DeskTask.unsupported) {
        throw const FormatException(
          'Try a schedule, waiting list, treatment-time report, examined teeth or booking request.',
        );
      }
      final result = DeskScope.resolve(request, widget.store.clinic, now);
      setState(() {
        scope = result;
        revision++;
      });
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FormatException
              ? e.message
              : 'Could not interpret the request. Try a quick action.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  List<(IconData, String, String)> get _actions => [
    (Icons.calendar_today_outlined, 'Schedule', 'Show today’s schedule'),
    (Icons.people_outline_rounded, 'Waiting list', 'Who is waiting today?'),
    if (!schedulingOnly) ...[
      (Icons.timer_outlined, 'Doctor minutes', 'Treatment minutes today'),
      (Icons.fact_check_outlined, 'Examined teeth', 'Examined teeth today'),
    ],
    (Icons.event_available_outlined, 'Find opening', 'Find openings tomorrow'),
  ];

  @override
  Widget build(BuildContext context) {
    final result = scope;
    final compact = MediaQuery.sizeOf(context).width < 600;
    final inset = compact ? 16.0 : 24.0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Container(
              width: compact ? 42 : 48,
              height: compact ? 42 : 48,
              decoration: BoxDecoration(
                color: actionTint,
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Icon(Icons.forum_outlined, color: actionColor),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tr('Clinic assistant'), style: title(compact ? 24 : 28)),
                  const SizedBox(height: 4),
                  Text(
                    tr(
                      schedulingOnly
                          ? 'Schedules, waiting list and available times'
                          : 'Schedules, visit records and appointment openings',
                    ),
                    style: caption,
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 22),
        panel(
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: EdgeInsets.all(inset),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(tr('Ask the clinic assistant'), style: title(16)),
                    const SizedBox(height: 12),
                    TextField(
                      controller: query,
                      enabled: !busy,
                      onSubmitted: (_) => ask(),
                      textInputAction: TextInputAction.send,
                      minLines: 1,
                      maxLines: 3,
                      textAlignVertical: TextAlignVertical.center,
                      decoration: InputDecoration(
                        hintText: tr('Who is waiting today?'),
                        fillColor: subtle,
                        contentPadding: const EdgeInsets.fromLTRB(
                          16,
                          18,
                          8,
                          18,
                        ),
                        suffixIcon: Padding(
                          padding: const EdgeInsets.all(7),
                          child: IconButton.filled(
                            tooltip: tr('Send request'),
                            onPressed: busy ? null : () => ask(),
                            icon: const Icon(
                              Icons.arrow_upward_rounded,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (error != null)
                      Semantics(
                        liveRegion: true,
                        child: Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: Text(
                            tr(error!),
                            style: caption.copyWith(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      ),
                    const SizedBox(height: 18),
                    Text(tr('Quick actions'), style: smallLabel),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 8,
                      runSpacing: 2,
                      children: [
                        for (final (icon, label, example) in _actions)
                          ActionChip(
                            avatar: Icon(icon, size: 17, color: actionColor),
                            label: Text(tr(label)),
                            tooltip: tr(example),
                            onPressed: busy ? null : () => ask(tr(example)),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              if (supportsLocalModel) ...[
                const Divider(height: 1),
                ExpansionTile(
                  dense: true,
                  shape: const Border(),
                  collapsedShape: const Border(),
                  tilePadding: EdgeInsets.symmetric(horizontal: inset),
                  childrenPadding: EdgeInsets.fromLTRB(inset, 0, inset, inset),
                  leading: const Icon(
                    Icons.tune_rounded,
                    size: 18,
                    color: muted,
                  ),
                  title: Text(
                    tr(
                      useModel
                          ? 'Input mode · Ollama'
                          : 'Input mode · Built-in',
                    ),
                    style: caption,
                  ),
                  children: [
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(tr('Interpret requests with Ollama')),
                      subtitle: Text(
                        tr(
                          'Sends your typed request to Ollama on this computer.',
                        ),
                        style: caption,
                      ),
                      value: useModel,
                      onChanged: busy
                          ? null
                          : (v) => setState(() => useModel = v),
                    ),
                    if (useModel) ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: model,
                        enabled: !busy,
                        decoration: InputDecoration(
                          labelText: tr('Installed model name'),
                          hintText: tr('Enter a name from ollama list'),
                        ),
                      ),
                    ],
                  ],
                ),
              ],
              if (busy) const LinearProgressIndicator(minHeight: 3),
            ],
          ),
        ),
        if (result != null) ...[
          const SizedBox(height: 16),
          if (result.task == DeskTask.openings)
            _OpeningPlanner(
              key: ValueKey(revision),
              store: widget.store,
              scope: result,
            )
          else
            panel(
              Padding(
                padding: EdgeInsets.all(inset),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tr(switch (result.task) {
                        DeskTask.queue => 'Waiting list',
                        DeskTask.time => 'Completed treatment time',
                        DeskTask.teeth => 'Examined teeth',
                        _ => isMongolian ? 'Appointment' : 'Appointments',
                      }),
                      style: title(20),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      [
                        deskDate(result.day),
                        result.doctor?.name ?? tr('All doctors'),
                        if (result.patient != null) result.patient!.name,
                        if (result.service != null)
                          serviceName(result.service!.name),
                      ].join(' · '),
                      style: caption,
                    ),
                    const Divider(height: 30),
                    SelectableText(
                      result.report(widget.store.clinic),
                      style: const TextStyle(
                        color: ink,
                        height: 1.65,
                        fontFeatures: tabular,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ],
    );
  }
}

class _OpeningPlanner extends StatefulWidget {
  const _OpeningPlanner({super.key, required this.store, required this.scope});
  final ClinicStore store;
  final DeskScope scope;
  @override
  State<_OpeningPlanner> createState() => _OpeningPlannerState();
}

class _OpeningPlannerState extends State<_OpeningPlanner> {
  late DateTime day = widget.scope.day;
  late int? patient = widget.scope.patient?.id;
  late String? doctor = widget.scope.doctor?.id;
  late int? service = widget.scope.service?.id;
  bool busy = false;
  String? notification;
  DateTime? selected;
  void revise(VoidCallback change) => setState(() {
    change();
    selected = null;
    notification = null;
  });
  Widget choose<T>(
    String label,
    T? value,
    List<DropdownMenuItem<T>> items,
    ValueChanged<T?> change,
  ) => DropdownButtonFormField<T>(
    isExpanded: true,
    initialValue: value,
    decoration: InputDecoration(labelText: tr(label)),
    items: items,
    onChanged: busy ? null : (v) => revise(() => change(v)),
  );
  Future<void> confirm(ClinicService reviewed) async {
    final start = selected;
    if (busy || start == null || patient == null || doctor == null) return;
    setState(() => busy = true);
    try {
      await widget.store.update((c) {
        final current = c.catalog.where((s) => s.id == reviewed.id).firstOrNull;
        if (current == null ||
            current.name != reviewed.name ||
            current.minutes != reviewed.minutes ||
            current.price != reviewed.price) {
          throw const FormatException(
            'Service details changed. Review the updated booking.',
          );
        }
        if (start.isBefore(DateTime.now())) {
          throw const FormatException(
            'That time has passed. Choose another opening.',
          );
        }
        return c.book(patient!, doctor!, current.name, start, current.minutes);
      });
      if (mounted) {
        setState(() {
          notification = isMongolian
              ? '${widget.store.clinic.person(patient!).name} · ${widget.store.clinic.doctor(doctor!).name} · ${serviceName(reviewed.name)} · ${deskDate(start)} ${DateFormat.Hm().format(start)} цагт захиалга баталгаажлаа.'
              : 'Booked ${widget.store.clinic.person(patient!).name} with ${widget.store.clinic.doctor(doctor!).name} for ${reviewed.name} on ${deskDate(start)} at ${DateFormat.Hm().format(start)}.';
          selected = null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          selected = null;
          notification = e is FormatException
              ? e.message
              : 'Could not save this booking. Please retry.';
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.store.clinic;
    final svc = c.catalog.where((s) => s.id == service).firstOrNull;
    final ready = patient != null && doctor != null && svc != null;
    final slots = ready
        ? findOpenings(
            c,
            patient: patient!,
            doctor: c.doctor(doctor!),
            service: svc,
            day: day,
            now: DateTime.now(),
          )
        : <DateTime>[];
    return panel(
      Padding(
        padding: EdgeInsets.all(
          MediaQuery.sizeOf(context).width < 600 ? 16 : 24,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(tr('Appointment openings'), style: title(20)),
            const SizedBox(height: 5),
            Text(
              tr('Search window 09:00–18:00 · 15-minute intervals'),
              style: caption,
            ),
            const SizedBox(height: 16),
            LayoutBuilder(
              builder: (_, box) {
                final filters = [
                  choose<int>('Patient', patient, [
                    for (final p in c.patients)
                      DropdownMenuItem(
                        value: p.id,
                        child: Text(
                          '${p.name} · ${p.chart}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ], (v) => patient = v),
                  choose<String>('Doctor', doctor, [
                    for (final d in c.doctors)
                      DropdownMenuItem(
                        value: d.id,
                        child: Text(d.name, overflow: TextOverflow.ellipsis),
                      ),
                  ], (v) => doctor = v),
                  choose<int>('Service', service, [
                    for (final s in c.catalog)
                      DropdownMenuItem(
                        value: s.id,
                        child: Text(
                          '${serviceName(s.name)} · ${s.minutes} ${tr('min')}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ], (v) => service = v),
                ];
                if (box.maxWidth < 760) {
                  return Column(
                    spacing: 12,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: filters,
                  );
                }
                return Row(
                  spacing: 12,
                  children: [
                    for (final field in filters) Expanded(child: field),
                  ],
                );
              },
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                icon: const Icon(Icons.calendar_today_outlined),
                label: Text(deskDate(day)),
                onPressed: busy
                    ? null
                    : () async {
                        final d = await showDatePicker(
                          context: context,
                          initialDate: day,
                          firstDate: DateTime(1900),
                          lastDate: DateTime(2199, 12, 31),
                        );
                        if (mounted && d != null) revise(() => day = d);
                      },
              ),
            ),
            if (!ready)
              Text(
                tr(
                  'Choose a patient, doctor and service to see matching times.',
                ),
                style: caption,
              )
            else if (slots.isEmpty)
              Text(tr('No matching openings. Try another day or doctor.'))
            else
              Wrap(
                spacing: 6,
                runSpacing: 5,
                children: [
                  for (final time in slots)
                    ChoiceChip(
                      showCheckmark: false,
                      label: Text(
                        DateFormat.Hm().format(time),
                        style: TextStyle(
                          color: selected == time ? Colors.white : ink,
                          fontFeatures: tabular,
                        ),
                      ),
                      selectedColor: actionColor,
                      selected: selected == time,
                      onSelected: busy
                          ? null
                          : (_) => setState(() {
                              selected = time;
                              notification = null;
                            }),
                    ),
                ],
              ),
            if (selected != null && ready) ...[
              const Divider(height: 24),
              Text(tr('Review booking'), style: title(18)),
              const SizedBox(height: 6),
              Text(
                '${c.person(patient!).name} · ${c.doctor(doctor!).name}\n${deskDate(selected!)} · ${DateFormat.Hm().format(selected!)}\n${serviceName(svc.name)} · ${svc.minutes} ${tr('min')} · ${money(svc.price)}',
              ),
              const SizedBox(height: 10),
              Align(
                alignment: Alignment.centerLeft,
                child: FilledButton.icon(
                  onPressed: busy ? null : () => confirm(svc),
                  icon: const Icon(Icons.check_rounded, size: 18),
                  label: Text(tr('Confirm booking')),
                ),
              ),
            ],
            if (notification != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(
                  tr(notification!),
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
