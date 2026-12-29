import 'dart:async';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'clinic.dart';
import 'l10n/language.dart';
import 'design.dart';
import 'forms.dart' show PatientForm, message;
import 'team.dart';

class VisitHeader extends StatelessWidget {
  const VisitHeader({super.key, required this.store, required this.visit});
  final ClinicStore store;
  final Visit visit;
  Future<void> act(BuildContext context) async {
    try {
      await store.update(
        (c) => visit.startedAt == null
            ? c.startTreatment(visit.id)
            : c.change(visit.id, Stage.finished),
      );
      if (context.mounted && visit.startedAt != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr('Visit completed. Treatment time and examined teeth saved.'),
            ),
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(message(e))));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = store.clinic.doctor(visit.dentist),
        p = store.clinic.person(visit.patient);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: ink,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            runSpacing: 10,
            spacing: 16,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    d.name,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                      fontSize: 19,
                    ),
                  ),
                  Text(
                    [
                      serviceName(visit.service),
                      roomName(d.room),
                      isMongolian
                          ? '${visit.minutes} минут товлосон'
                          : '${visit.minutes} min booked',
                    ].where((s) => s.isNotEmpty).join(' · '),
                    style: const TextStyle(color: Colors.white70),
                  ),
                ],
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    visit.checkedInAt == null
                        ? tr('Check-in time not recorded')
                        : isMongolian
                        ? 'Ирсэн цаг · ${DateFormat.Hm().format(visit.checkedInAt!.toLocal())}'
                        : 'Checked in ${DateFormat.Hm().format(visit.checkedInAt!.toLocal())}',
                    style: const TextStyle(color: Colors.white70),
                  ),
                  VisitClock(visit: visit),
                ],
              ),
              if (visit.stage == Stage.arrived)
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: actionTint,
                    foregroundColor: ink,
                  ),
                  onPressed: () => act(context),
                  icon: Icon(
                    visit.startedAt == null ? Icons.play_arrow : Icons.task_alt,
                  ),
                  label: Text(
                    visit.startedAt == null
                        ? tr('Start treatment')
                        : tr('Complete visit'),
                  ),
                )
              else
                StatusTag(visit.stage),
            ],
          ),
        ),
        const SizedBox(height: 12),
        panel(
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 16),
            child: PatientFacts(
              patient: p,
              edit: () => showDialog<Patient>(
                context: context,
                builder: (_) => PatientForm(store: store, patient: p),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          '${tr('Examined this visit')} · ${visit.examined.isEmpty ? tr('No teeth marked') : visit.examined.join(', ')}',
          style: const TextStyle(color: ink, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 12),
      ],
    );
  }
}

class VisitClock extends StatefulWidget {
  const VisitClock({super.key, required this.visit});
  final Visit visit;
  @override
  State<VisitClock> createState() => _VisitClockState();
}

class _VisitClockState extends State<VisitClock> {
  Timer? timer;
  void sync() {
    timer?.cancel();
    if (widget.visit.startedAt != null &&
        widget.visit.endedAt == null &&
        widget.visit.stage == Stage.arrived) {
      timer = Timer.periodic(
        const Duration(seconds: 1),
        (_) => setState(() {}),
      );
    }
  }

  @override
  void initState() {
    super.initState();
    sync();
  }

  @override
  void didUpdateWidget(VisitClock old) {
    super.didUpdateWidget(old);
    if (old.visit != widget.visit) sync();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final elapsed = widget.visit.elapsed(DateTime.now());
    final label = elapsed == null
        ? (widget.visit.stage == Stage.arrived
              ? tr('Ready for treatment')
              : tr('Treatment time unavailable'))
        : '${tr('Treatment')} · ${elapsed.inMinutes} ${tr('min')} ${(elapsed.inSeconds % 60).toString().padLeft(2, '0')} ${tr('s')}';
    return Text(
      label,
      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
    );
  }
}
