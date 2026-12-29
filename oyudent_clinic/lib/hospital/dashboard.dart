import 'package:flutter/material.dart';

import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../records.dart';

enum ActivityPeriod {
  day('Day'),
  week('Week'),
  month('Month');

  const ActivityPeriod(this.label);
  final String label;

  DateTime start(DateTime date) {
    final d = dayOf(date);
    return switch (this) {
      day => d,
      week => DateTime(d.year, d.month, d.day - d.weekday + 1),
      month => DateTime(d.year, d.month),
    };
  }

  DateTime shift(DateTime date, int steps) {
    final d = start(date);
    return switch (this) {
      day => DateTime(d.year, d.month, d.day + steps),
      week => DateTime(d.year, d.month, d.day + 7 * steps),
      month => DateTime(d.year, d.month + steps),
    };
  }
}

/// The visit date, service date, issue date and payment date are independent.
/// Receipts for older invoices still count in the day they were collected.
class DoctorActivity {
  DoctorActivity(
    Clinic clinic,
    DateTime date,
    ActivityPeriod period, {
    String? dentist,
  }) {
    final first = period.start(date), end = period.shift(date, 1);
    bool includes(String id, DateTime time) {
      if (dentist != null && dentist != id) return false;
      final d = time.toLocal();
      return !d.isBefore(first) && d.isBefore(end);
    }

    visits = clinic.visits.where((v) => includes(v.dentist, v.start)).toList()
      ..sort((a, b) => a.start.compareTo(b.start));
    treatments =
        clinic.entries.where((e) => includes(e.dentist, e.date)).toList()
          ..sort((a, b) => b.date.compareTo(a.date));
    int total(String table) => clinic
        .rows(table)
        .where((r) => includes(r['dentist'], DateTime.parse(r['date'])))
        .fold<int>(0, (n, r) => n + (r['amount'] as int));
    invoiced = total('invoices');
    collected = total('payments');
  }

  late final List<Visit> visits;
  late final List<ToothEntry> treatments;
  late final int invoiced, collected;
  int get cancelled => visits.where((v) => v.stage == Stage.cancelled).length;
  int get scheduled => visits.length - cancelled;
  int get completed => visits.where((v) => v.stage == Stage.finished).length;
  int get patients => visits
      .where((v) => v.stage != Stage.cancelled)
      .map((v) => v.patient)
      .toSet()
      .length;
  int get fees => treatments.fold(0, (n, e) => n + e.price);
  int get chairMinutes => visits
      .where(
        (v) =>
            v.stage == Stage.finished &&
            v.endedAt != null &&
            v.startedAt != null,
      )
      .fold<Duration>(Duration.zero, (sum, v) => sum + v.elapsed(v.endedAt!)!)
      .inMinutes;
}

class DoctorDashboard extends StatefulWidget {
  const DoctorDashboard({super.key, required this.store});
  final ClinicStore store;
  @override
  State<DoctorDashboard> createState() => _DoctorDashboardState();
}

class _DoctorDashboardState extends State<DoctorDashboard> {
  DateTime date = dayOf(DateTime.now());
  ActivityPeriod period = ActivityPeriod.day;
  String selected = '';

  Future<void> chooseDate() async {
    final result = await showDatePicker(
      context: context,
      initialDate: date,
      firstDate: DateTime(1900),
      lastDate: DateTime(2200),
    );
    if (result != null && mounted) setState(() => date = result);
  }

  String get range {
    final start = period.start(date), next = period.shift(date, 1);
    final end = DateTime(next.year, next.month, next.day - 1);
    return switch (period) {
      ActivityPeriod.day => displayDate(start, 'd MMM y'),
      ActivityPeriod.week =>
        '${displayDate(start, 'd MMM')} – ${displayDate(end, 'd MMM y')}',
      ActivityPeriod.month => displayDate(start, 'MMMM y'),
    };
  }

  Widget controls(Clinic clinic, String dentist) => LayoutBuilder(
    builder: (context, box) {
      final width = box.maxWidth;
      return Wrap(
        spacing: 15,
        runSpacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          if (!widget.store.isDoctor)
            SizedBox(
              width: width < 470 ? width : 240,
              child: DropdownButtonFormField<String>(
                initialValue: dentist,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: tr('Dentist'),
                  filled: true,
                  fillColor: Colors.white,
                ),
                items: [
                  DropdownMenuItem(value: '', child: Text(tr('All dentists'))),
                  for (final doctor in clinic.doctors)
                    DropdownMenuItem(
                      value: doctor.id,
                      child: Text(doctor.name, overflow: TextOverflow.ellipsis),
                    ),
                ],
                onChanged: (value) => setState(() => selected = value ?? ''),
              ),
            ),
          SegmentedButton<ActivityPeriod>(
            showSelectedIcon: false,
            segments: [
              for (final p in ActivityPeriod.values)
                ButtonSegment(
                  value: p,
                  label: Text(tr(p.label), textAlign: TextAlign.center),
                ),
            ],
            selected: {period},
            onSelectionChanged: (s) => setState(() => period = s.single),
          ),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                tooltip: tr('Previous period'),
                onPressed: () => setState(() => date = period.shift(date, -1)),
                icon: const Icon(Icons.chevron_left),
              ),
              Flexible(
                child: TextButton(
                  onPressed: chooseDate,
                  child: Text(range, textAlign: TextAlign.center),
                ),
              ),
              IconButton(
                tooltip: tr('Next period'),
                onPressed: () => setState(() => date = period.shift(date, 1)),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
          OutlinedButton(
            onPressed: () => setState(() => date = dayOf(DateTime.now())),
            child: Text(tr('Today')),
          ),
        ],
      );
    },
  );

  Widget summary(DoctorActivity stats) => Container(
    padding: const EdgeInsets.all(20),
    decoration: BoxDecoration(
      color: ink,
      borderRadius: BorderRadius.circular(16),
    ),
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      spacing: 18,
      runSpacing: 18,
      children: [
        for (final pair in [
          (tr('Visits'), '${stats.scheduled}'),
          (tr('Completed'), '${stats.completed}'),
          (tr('Patients'), '${stats.patients}'),
          (tr('Treatments'), '${stats.treatments.length}'),
          (tr('Chair time'), '${stats.chairMinutes} ${tr('min')}'),
          (tr('Cancelled'), '${stats.cancelled}'),
        ])
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                pair.$1,
                style: caption.copyWith(color: const Color(0xffc4d6e5)),
              ),
              const SizedBox(height: 5),
              Text(pair.$2, style: title(24).copyWith(color: Colors.white)),
            ],
          ),
      ],
    ),
  );

  Widget moneyRow(
    String name,
    DoctorActivity data, {
    bool total = false,
  }) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 10),
    child: LayoutBuilder(
      builder: (_, box) {
        final items = [
          (tr('Recorded fees'), data.fees),
          (tr('Invoiced'), data.invoiced),
          (tr('Collected'), data.collected),
        ];
        final label = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(name, style: title(16)),
            Text(
              isMongolian
                  ? 'Дууссан ${data.completed} · Эмчилгээ ${data.treatments.length}'
                  : '${data.completed} completed · ${data.treatments.length} treatments',
              style: caption,
            ),
          ],
        );
        if (box.maxWidth < 720) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              label,
              const SizedBox(height: 6),
              for (final item in items)
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 8,
                  children: [
                    Text(item.$1, style: caption),
                    Text(
                      money(item.$2),
                      style: title(15).copyWith(color: actionColor),
                    ),
                  ],
                ),
            ],
          );
        }
        return Row(
          children: [
            Expanded(flex: 4, child: label),
            for (final item in items)
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (total) Text(item.$1, style: caption),
                    Text(
                      money(item.$2),
                      style: title(
                        total ? 18 : 15,
                      ).copyWith(color: total ? actionColor : ink),
                    ),
                  ],
                ),
              ),
          ],
        );
      },
    ),
  );

  Widget section(String heading, List<Widget> contents) => panel(
    Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(heading, style: title(20)),
          const SizedBox(height: 8),
          ...contents,
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (context, _) {
      if (!widget.store.can('dashboard') ||
          widget.store.portalPatient != null) {
        return Text(tr('This view is unavailable for this account.'));
      }
      final c = widget.store.clinic;
      final dentist = widget.store.isDoctor
          ? widget.store.signedInDoctor!.id
          : c.doctorIds.contains(selected)
          ? selected
          : '';
      final stats = DoctorActivity(
        c,
        date,
        period,
        dentist: dentist.isEmpty ? null : dentist,
      );
      final names = {for (final p in c.patients) p.id: p.name};
      final doctors = {for (final d in c.doctors) d.id: d.name};
      final schedule = section(tr('Schedule'), [
        if (stats.visits.isEmpty)
          Text(tr('No visits during this period.'), style: caption),
        for (final (index, v) in stats.visits.indexed) ...[
          if (index > 0) const Divider(color: line, height: 22),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                '${displayDate(v.start, 'd MMM, HH:mm')} · ${names[v.patient] ?? tr('Patient')}',
                style: title(16),
              ),
              StatusTag(v.stage),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '${serviceName(v.service)} · ${doctors[v.dentist] ?? v.dentist} · ${v.minutes} ${tr('min')}',
            style: caption,
          ),
        ],
      ]);
      final history = section(tr('Treatment history'), [
        if (stats.treatments.isEmpty)
          Text(
            tr('No treatments recorded during this period.'),
            style: caption,
          ),
        for (final (index, e) in stats.treatments.indexed) ...[
          if (index > 0) const Divider(color: line, height: 22),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 8,
            runSpacing: 6,
            children: [
              Text(
                '${tr('Tooth')} ${e.tooth} · ${serviceName(e.service)}',
                style: title(16),
              ),
              Text(
                money(e.price),
                style: title(16).copyWith(color: actionColor),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '${displayDate(e.date, 'd MMM')} · ${names[e.patient] ?? tr('Patient')} · ${doctors[e.dentist] ?? e.dentist}',
            style: caption,
          ),
        ],
      ]);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          controls(c, dentist),
          const SizedBox(height: 18),
          summary(stats),
          const SizedBox(height: 16),
          section(tr('Revenue by dentist'), [
            moneyRow(
              doctors[dentist] ?? tr('All dentists'),
              stats,
              total: true,
            ),
            if (dentist.isEmpty)
              for (final d in c.doctors) ...[
                const Divider(color: line, height: 1),
                moneyRow(
                  d.name,
                  DoctorActivity(c, date, period, dentist: d.id),
                ),
              ],
            const Divider(color: line, height: 20),
            Text(
              tr(
                'Fees use the recorded treatment date. Invoices and payments use their own dates. Chair time counts completed visits with a recorded timer.',
              ),
              style: caption,
            ),
          ]),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (_, box) => box.maxWidth < 850
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [schedule, const SizedBox(height: 16), history],
                  )
                : Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: schedule),
                      const SizedBox(width: 16),
                      Expanded(child: history),
                    ],
                  ),
          ),
        ],
      );
    },
  );
}
