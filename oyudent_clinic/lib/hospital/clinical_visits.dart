import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../forms.dart' show VisitDetail;
import '../l10n/language.dart';

/// Check-in hands the visit to this queue until it is completed or cancelled.
class ClinicalVisits extends StatefulWidget {
  const ClinicalVisits({super.key, required this.store});
  final ClinicStore store;

  @override
  State<ClinicalVisits> createState() => _ClinicalVisitsState();
}

class _ClinicalVisitsState extends State<ClinicalVisits> {
  DateTime day = dayOf(DateTime.now());

  Future<void> chooseDay() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: day,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100, 12, 31),
    );
    if (mounted && picked != null) setState(() => day = picked);
  }

  Widget visitRow(Visit visit, bool wide) {
    final clinic = widget.store.clinic;
    final patient = clinic.person(visit.patient);
    final doctor = clinic.doctor(visit.dentist);
    final waiting = visit.stage == Stage.arrived && visit.startedAt == null;
    final status = waiting
        ? Text(
            tr('Waiting'),
            style: smallLabel.copyWith(
              color: const Color(0xff91500b),
              fontWeight: FontWeight.w600,
            ),
          )
        : StatusTag(visit.stage, active: visit.startedAt != null);
    final appointment = Text(
      "${displayDate(visit.start, 'd MMM y, HH:mm')}  ·  ${serviceName(visit.service)}",
      style: caption.copyWith(fontFeatures: tabular),
    );
    return InkWell(
      onTap: () => showDialog<void>(
        context: context,
        builder: (_) => VisitDetail(store: widget.store, visit: visit),
      ),
      overlayColor: actionOverlay(),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
        child: Row(
          children: [
            if (wide) ...[
              ClinicAvatar(patient.name, size: 36),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(patient.name, style: title(15)),
                  const SizedBox(height: 4),
                  Text('${patient.chart}  ·  ${doctor.name}', style: caption),
                  if (!wide) ...[
                    appointment,
                    const SizedBox(height: 6),
                    status,
                  ],
                ],
              ),
            ),
            if (wide) ...[
              const SizedBox(width: 12),
              Expanded(child: appointment),
              SizedBox(
                width: 148,
                child: Align(alignment: Alignment.centerRight, child: status),
              ),
            ],
            const SizedBox(width: 8),
            const Icon(Icons.chevron_right_rounded, color: muted, size: 20),
          ],
        ),
      ),
    );
  }

  Widget visits(List<Visit> items, String empty) => panel(
    LayoutBuilder(
      builder: (context, box) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (items.isEmpty)
            Padding(
              padding: const EdgeInsets.all(18),
              child: Text(empty, style: caption),
            ),
          for (final (index, visit) in items.indexed) ...[
            if (index > 0) const Divider(height: 1),
            visitRow(visit, box.maxWidth >= 680),
          ],
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    if (!store.can('records') || !store.can('schedule')) {
      return const SizedBox.shrink();
    }
    // Keep open visits visible across midnight and while browsing other dates.
    final queue =
        store.clinic.visits.where((v) => v.stage == Stage.arrived).toList()
          ..sort(
            (a, b) =>
                (a.checkedInAt ?? a.start).compareTo(b.checkedInAt ?? b.start),
          );
    final other = store.clinic
        .on(day)
        .where((v) => v.stage != Stage.arrived)
        .toList();
    final today = dayOf(DateTime.now());
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          isMongolian
              ? 'Идэвхтэй үзлэг · ${queue.length}'
              : 'Open visits · ${queue.length}',
          style: title(19),
        ),
        const SizedBox(height: 4),
        Text(
          isMongolian
              ? 'Бүх өдрийн хүлээгдэж буй болон эмчилгээ эхэлсэн үзлэгүүд'
              : 'Waiting and in treatment across all dates',
          style: caption,
        ),
        const SizedBox(height: 12),
        visits(queue, isMongolian ? 'Идэвхтэй үзлэг алга.' : 'No open visits.'),
        const SizedBox(height: 24),
        Wrap(
          spacing: 12,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              isMongolian ? 'Бусад үзлэг' : 'Other visits',
              style: title(19),
            ),
            OutlinedButton.icon(
              onPressed: chooseDay,
              icon: const Icon(Icons.calendar_month_outlined, size: 18),
              label: Text(displayDate(day)),
            ),
            if (day != today)
              TextButton(
                onPressed: () => setState(() => day = today),
                child: Text(tr('Today')),
              ),
          ],
        ),
        const SizedBox(height: 12),
        visits(other, tr('No appointments for this selection.')),
      ],
    );
  }
}
