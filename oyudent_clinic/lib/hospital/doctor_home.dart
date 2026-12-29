import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../forms.dart' show VisitDetail;
import '../l10n/language.dart';
import '../tooth_chart.dart';
import '../visit_header.dart' show VisitClock;
import 'doctor_requests.dart';
import 'hub.dart';

/// Personal appointment book and live chair queue for an approved doctor.
class DoctorHome extends StatefulWidget {
  const DoctorHome({super.key, required this.store});
  final ClinicStore store;

  @override
  State<DoctorHome> createState() => _DoctorHomeState();
}

class _DoctorHomeState extends State<DoctorHome> {
  ClinicStore get store => widget.store;
  DateTime? selection;
  DateTime get day => selection ?? dayOf(DateTime.now());

  void select(DateTime date) => setState(() {
    selection = date == dayOf(DateTime.now()) ? null : date;
  });

  Future<void> chooseDay() async {
    final date = await showDatePicker(
      context: context,
      initialDate: day,
      firstDate: DateTime(1900),
      lastDate: DateTime(2200, 12, 31),
    );
    if (mounted && date != null) select(date);
  }

  void open(Visit visit) {
    final current = store.clinic.visit(visit.id);
    if (current.dentist != store.signedInDoctor?.id || !store.can('records')) {
      return;
    }
    if (current.stage != Stage.arrived) {
      showDialog<void>(
        context: context,
        builder: (_) => VisitDetail(store: store, visit: current),
      );
      return;
    }
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => ToothChart(
          store: store,
          patient: store.clinic.person(current.patient),
          visitId: current.id,
        ),
      ),
    );
  }

  Widget patientActions(Visit v, {bool onDark = false}) =>
      PopupMenuButton<Module>(
        tooltip: tr('Patient care'),
        icon: Icon(Icons.more_horiz, color: onDark ? Colors.white : muted),
        onSelected: (m) => openModule(context, store, m, patientId: v.patient),
        itemBuilder: (_) => [
          for (final m in [
            Module.records,
            Module.plans,
            Module.twin,
            Module.drafts,
          ])
            if (m.allowed(store))
              PopupMenuItem(
                value: m,
                child: Row(
                  children: [
                    Icon(m.icon, color: actionColor, size: 18),
                    const SizedBox(width: 12),
                    Expanded(child: Text(tr(m.label))),
                  ],
                ),
              ),
        ],
      );

  Widget activeVisit(Visit v) {
    final p = store.clinic.person(v.patient);
    return Material(
      color: const Color(0xff105d50),
      borderRadius: panelRadius,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: ValueKey('queue-${v.id}'),
        onTap: () => open(v),
        overlayColor: actionOverlay(Colors.white),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 12, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(
                    Icons.medical_services_outlined,
                    color: Colors.white,
                    size: 18,
                  ),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(
                      tr('In treatment'),
                      style: title(15).copyWith(color: Colors.white),
                    ),
                  ),
                  patientActions(v, onDark: true),
                ],
              ),
              Text(p.name, style: title(22).copyWith(color: Colors.white)),
              const SizedBox(height: 3),
              Text(
                '${p.chart}  ·  ${serviceName(v.service)}',
                style: caption.copyWith(color: Colors.white),
              ),
              const SizedBox(height: 18),
              Wrap(
                spacing: 12,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  VisitClock(visit: v),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: ink,
                    ),
                    onPressed: () => open(v),
                    icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                    label: Text(tr('Resume visit')),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget waitingPatient(Visit v) {
    final p = store.clinic.person(v.patient);
    final at = v.checkedInAt?.toLocal();
    final sameDay = at != null && dayOf(at) == dayOf(DateTime.now());
    final arrival = at == null
        ? tr('Check-in time not recorded')
        : '${tr('Checked in')} ${displayDate(at, sameDay ? 'HH:mm' : 'd MMM, HH:mm')}';
    return InkWell(
      key: ValueKey('queue-${v.id}'),
      onTap: () => open(v),
      overlayColor: actionOverlay(),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 6, 14),
        child: Row(
          children: [
            ClinicAvatar(p.name),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(p.name, style: title(16)),
                  const SizedBox(height: 3),
                  Text(
                    '${p.chart}  ·  ${serviceName(v.service)}',
                    style: caption,
                  ),
                  Text(arrival, style: caption.copyWith(fontFeatures: tabular)),
                  const SizedBox(height: 7),
                  Text(
                    tr('Open visit'),
                    style: title(14).copyWith(color: actionColor),
                  ),
                ],
              ),
            ),
            patientActions(v),
          ],
        ),
      ),
    );
  }

  Widget queue(List<Visit> active, List<Visit> waiting) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      for (final v in active) activeVisit(v),
      panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  const Icon(
                    Icons.people_outline_rounded,
                    size: 22,
                    color: Color(0xff9e591b),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(tr('Waiting patients'), style: title(18)),
                  ),
                  Text('${waiting.length}', style: title(18)),
                ],
              ),
            ),
            const Divider(height: 1),
            if (waiting.isEmpty)
              Padding(
                padding: const EdgeInsets.all(18),
                child: Text(tr('No patients waiting.'), style: caption),
              ),
            for (final (i, v) in waiting.indexed) ...[
              if (i > 0) const Divider(height: 1),
              waitingPatient(v),
            ],
          ],
        ),
      ),
    ],
  );

  Widget appointment(Visit v) {
    final p = store.clinic.person(v.patient);
    return InkWell(
      key: ValueKey('schedule-${v.id}'),
      overlayColor: actionOverlay(),
      onTap: () => open(v),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 15, horizontal: 16),
        child: Row(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  displayDate(v.start, 'HH:mm'),
                  style: title(16).copyWith(fontFeatures: tabular),
                ),
                Text('${v.minutes} ${tr("min")}', style: caption),
              ],
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Wrap(
                runSpacing: 8,
                spacing: 12,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(p.name, style: title(15)),
                      Text(serviceName(v.service), style: caption),
                    ],
                  ),
                  StatusTag(v.stage, active: v.startedAt != null),
                ],
              ),
            ),
            const SizedBox(width: 8),
            const Icon(Icons.chevron_right_rounded, color: muted, size: 19),
          ],
        ),
      ),
    );
  }

  Widget schedule(List<Visit> appointments) {
    final date = day;
    final today = dayOf(DateTime.now());
    void shift(int n) => select(DateTime(date.year, date.month, date.day + n));
    return panel(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 12, 8),
            child: Row(
              children: [
                const Icon(
                  Icons.calendar_month_outlined,
                  color: actionColor,
                  size: 21,
                ),
                const SizedBox(width: 10),
                Expanded(child: Text(tr('My schedule'), style: title(18))),
                if (date != today)
                  TextButton(
                    onPressed: () => select(today),
                    child: Text(tr('Today')),
                  ),
              ],
            ),
          ),
          Row(
            children: [
              IconButton(
                tooltip: tr('Previous day'),
                onPressed: date.isAfter(DateTime(1900))
                    ? () => shift(-1)
                    : null,
                icon: const Icon(Icons.chevron_left),
              ),
              Expanded(
                child: TextButton(
                  onPressed: chooseDay,
                  child: Text(
                    displayDate(date, 'EEE, d MMM yyyy'),
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
              IconButton(
                tooltip: tr('Next day'),
                onPressed: date.isBefore(DateTime(2200, 12, 31))
                    ? () => shift(1)
                    : null,
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
          const Divider(height: 1),
          if (appointments.isEmpty)
            Padding(
              padding: const EdgeInsets.all(18),
              child: Text(
                tr('No appointments for this selection.'),
                style: caption,
              ),
            ),
          for (final (i, v) in appointments.indexed) ...[
            if (i > 0) const Divider(height: 1),
            appointment(v),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!store.isDoctor) return const SizedBox.shrink();
    final doctor = store.signedInDoctor;
    if (doctor == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(tr('Link your doctor profile'), style: title(25)),
          const SizedBox(height: 8),
          Text(
            tr(
              'Approve an invitation from your branch to see your schedule. If none is listed, ask your administrator to invite this username.',
            ),
            style: caption,
          ),
          const SizedBox(height: 6),
          Text(
            '${store.branchName}  ·  ${store.session!.user}',
            style: title(16),
          ),
          const SizedBox(height: 20),
          DoctorRequests(store: store),
        ],
      );
    }
    if (!store.can('records') || !store.can('schedule')) {
      return Text(tr('This view is unavailable for this account.'));
    }
    // The appointment date selector must never hide an unfinished encounter.
    final openVisits =
        store.clinic.visits
            .where((v) => v.dentist == doctor.id && v.stage == Stage.arrived)
            .toList()
          ..sort(
            (a, b) =>
                (a.checkedInAt ?? a.start).compareTo(b.checkedInAt ?? b.start),
          );
    final active = openVisits.where((v) => v.startedAt != null).toList();
    final waiting = openVisits.where((v) => v.startedAt == null).toList();
    final appointments = store.clinic
        .on(day)
        .where((v) => v.dentist == doctor.id)
        .toList();
    final info = [
      store.branchName,
      roomName(doctor.room),
      displayDate(DateTime.now(), 'EEEE, d MMMM yyyy'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          doctor.name,
          style: title(MediaQuery.sizeOf(context).width < 600 ? 24 : 29),
        ),
        const SizedBox(height: 5),
        Text(info.where((s) => s.isNotEmpty).join('  ·  '), style: caption),
        const SizedBox(height: 22),
        LayoutBuilder(
          builder: (_, constraints) {
            final work = queue(active, waiting);
            final book = schedule(appointments);
            return constraints.maxWidth >= 820
                ? Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 18,
                    children: [
                      Expanded(flex: 5, child: work),
                      Expanded(flex: 7, child: book),
                    ],
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 16,
                    children: [work, book],
                  );
          },
        ),
      ],
    );
  }
}
