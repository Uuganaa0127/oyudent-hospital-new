import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'clinic.dart';
import 'design.dart';
import 'l10n/language.dart';
import 'records.dart';
import 'team.dart';

ButtonStyle scheduleSwitchStyle({double inset = 10}) =>
    SegmentedButton.styleFrom(
      foregroundColor: muted,
      backgroundColor: Colors.white,
      selectedForegroundColor: actionColor,
      selectedBackgroundColor: actionTint,
      side: const BorderSide(color: stroke),
      shape: buttonShape,
      visualDensity: const VisualDensity(vertical: -1),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      padding: EdgeInsets.symmetric(horizontal: inset, vertical: 7),
      textStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
    ).copyWith(overlayColor: actionOverlay());

class DayBoard extends StatefulWidget {
  const DayBoard({
    super.key,
    required this.clinic,
    required this.day,
    required this.doctors,
    required this.visits,
    required this.open,
    required this.book,
    required this.currentFilter,
    required this.clearFilter,
  });
  final Clinic clinic;
  final DateTime day;
  final List<Doctor> doctors;
  final List<Visit> visits;
  final ValueChanged<Visit> open;
  final VoidCallback book;
  final String? currentFilter;
  final VoidCallback clearFilter;
  @override
  State<DayBoard> createState() => _DayBoardState();
}

class _DayBoardState extends State<DayBoard> {
  bool board = false;
  List<Visit> get visits => widget.visits;
  Clinic get clinic => widget.clinic;
  List<Doctor> get doctors => widget.doctors;
  final hm = DateFormat.Hm();

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, c) {
      final wide = c.maxWidth >= 680;
      final inset = wide ? 20.0 : 14.0;
      final view = board && wide;
      return panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(inset, 13, inset, 13),
              child: Row(
                children: [
                  Expanded(
                    child: Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 10,
                      runSpacing: 5,
                      children: [
                        Text(tr('Daily schedule'), style: title(17)),
                        if (widget.currentFilter != null)
                          InputChip(
                            label: Text(widget.currentFilter!),
                            backgroundColor: actionTint,
                            deleteIconColor: actionColor,
                            labelStyle: smallLabel.copyWith(color: actionColor),
                            onDeleted: widget.clearFilter,
                            deleteButtonTooltipMessage: tr(
                              'Clear status filter',
                            ),
                            visualDensity: VisualDensity.compact,
                          )
                        else
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: paper,
                              borderRadius: BorderRadius.circular(5),
                            ),
                            child: Text(
                              '${visits.length}',
                              style: smallLabel.copyWith(
                                fontWeight: FontWeight.w600,
                                color: muted,
                                fontFeatures: tabular,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (wide)
                    SegmentedButton<bool>(
                      showSelectedIcon: false,
                      selected: {board},
                      onSelectionChanged: (selection) =>
                          setState(() => board = selection.single),
                      style: scheduleSwitchStyle(),
                      segments: [
                        ButtonSegment(
                          value: false,
                          tooltip: tr('List view'),
                          icon: const Icon(
                            Icons.format_list_bulleted_rounded,
                            size: 19,
                          ),
                        ),
                        ButtonSegment(
                          value: true,
                          tooltip: tr('Chair view'),
                          icon: const Icon(
                            Icons.view_column_outlined,
                            size: 19,
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
            const Divider(height: 1),
            if (visits.isEmpty)
              _empty()
            else if (view)
              _chairs(c.maxWidth)
            else if (wide)
              _table(c.maxWidth)
            else
              _compact(),
          ],
        ),
      );
    },
  );

  Widget _empty() => Padding(
    padding: const EdgeInsets.all(24),
    child: Column(
      children: [
        const Icon(Icons.event_available_outlined, color: muted, size: 26),
        const SizedBox(height: 12),
        Text(
          tr('No appointments for this selection.'),
          style: title(15),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 10),
        if (widget.currentFilter == null)
          OutlinedButton.icon(
            onPressed: widget.book,
            icon: const Icon(Icons.add_rounded, size: 18),
            label: Text(tr('Book this day')),
          )
        else
          TextButton(
            onPressed: widget.clearFilter,
            child: Text(tr('Show all appointments')),
          ),
      ],
    ),
  );

  Widget _name(Visit visit) {
    final p = clinic.person(visit.patient);
    return Row(
      children: [
        ClinicAvatar(p.name, size: 34),
        const SizedBox(width: 11),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                p.name,
                style: title(14),
                overflow: TextOverflow.ellipsis,
                maxLines: 2,
              ),
              const SizedBox(height: 3),
              Text(
                p.chart,
                style: smallLabel.copyWith(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w400,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _time(Visit v) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        '${hm.format(v.start)} – ${hm.format(v.end)}',
        style: title(13.5).copyWith(fontFeatures: tabular),
      ),
      const SizedBox(height: 3),
      Text(
        v.stage == Stage.finished && v.endedAt != null
            ? isMongolian
                  ? 'Бодит хугацаа · ${actualTime(v.elapsed(v.endedAt!))}'
                  : '${actualTime(v.elapsed(v.endedAt!))} actual'
            : isMongolian
            ? '${v.minutes} мин'
            : '${v.minutes} min',
        style: smallLabel.copyWith(fontWeight: FontWeight.w400),
      ),
    ],
  );
  Widget _doctor(Visit v) {
    final d = clinic.doctor(v.dentist);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          d.name,
          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
        const SizedBox(height: 2),
        Text(
          d.room.isEmpty ? tr('Chair unassigned') : roomName(d.room),
          style: smallLabel.copyWith(fontWeight: FontWeight.w400),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
  }

  Widget _row(Visit v, Widget child, {Color accent = actionColor}) => Semantics(
    button: true,
    child: InkWell(
      onTap: () => widget.open(v),
      mouseCursor: SystemMouseCursors.click,
      overlayColor: actionOverlay(accent),
      child: child,
    ),
  );

  Widget _table(double width) {
    final slim = width < 850;
    final pad = slim ? 12.0 : 20.0;
    Widget content(Visit? v) {
      final header = v == null;
      Widget label(String name) => Text(
        tr(name),
        style: smallLabel.copyWith(fontWeight: FontWeight.w600),
      );
      return Padding(
        padding: EdgeInsets.fromLTRB(
          pad,
          header ? 11 : 15,
          pad,
          header ? 11 : 15,
        ),
        child: Row(
          children: [
            SizedBox(
              width: slim
                  ? 112
                  : width < 1070
                  ? 143
                  : 171,
              child: header ? label('Time') : _time(v),
            ),
            Expanded(
              flex: 12,
              child: Padding(
                padding: const EdgeInsets.only(right: 12),
                child: header ? label('Patient') : _name(v),
              ),
            ),
            Expanded(
              flex: 9,
              child: Padding(
                padding: const EdgeInsets.only(right: 12),
                child: header
                    ? label('Service')
                    : Text(
                        serviceName(v.service),
                        style: const TextStyle(
                          fontSize: 13.5,
                          color: Color(0xff3c5066),
                        ),
                      ),
              ),
            ),
            Expanded(
              flex: 9,
              child: Padding(
                padding: const EdgeInsets.only(right: 10),
                child: header ? label('Dentist') : _doctor(v),
              ),
            ),
            SizedBox(
              width: slim ? 114 : 134,
              child: Align(
                alignment: Alignment.centerLeft,
                child: header
                    ? label('Status')
                    : StatusTag(v.stage, active: v.inTreatment),
              ),
            ),
            if (header)
              const SizedBox(width: 18)
            else
              const Icon(Icons.chevron_right_rounded, size: 18, color: muted),
          ],
        ),
      );
    }

    return Column(
      children: [
        ColoredBox(color: subtle, child: content(null)),
        for (final v in visits) ...[
          const Divider(height: 1),
          _row(v, content(v)),
        ],
      ],
    );
  }

  Widget _compact() => Column(
    children: [
      for (final (i, v) in visits.indexed) ...[
        if (i > 0) const Divider(height: 1),
        _row(
          v,
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(child: _name(v)),
                    const SizedBox(width: 6),
                    StatusTag(v.stage, active: v.inTreatment),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 10,
                  runSpacing: 5,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      '${hm.format(v.start)} – ${hm.format(v.end)}',
                      style: title(13).copyWith(fontFeatures: tabular),
                    ),
                    Text(
                      serviceName(v.service),
                      style: caption.copyWith(color: ink),
                    ),
                  ],
                ),
                const SizedBox(height: 5),
                Text(
                  [
                    clinic.doctor(v.dentist).name,
                    roomName(clinic.doctor(v.dentist).room),
                    if (v.endedAt != null)
                      isMongolian
                          ? 'Бодит хугацаа · ${actualTime(v.elapsed(v.endedAt!))}'
                          : '${actualTime(v.elapsed(v.endedAt!))} actual',
                  ].where((s) => s.isNotEmpty).join('  ·  '),
                  style: caption,
                ),
              ],
            ),
          ),
        ),
      ],
    ],
  );

  Widget _chairs(double available) {
    final width = math.max(available, 84 + doctors.length * 195.0);
    final slots = <DateTime, Map<String, List<Visit>>>{};
    for (final v in visits) {
      ((slots[v.start] ??= {})[v.dentist] ??= []).add(v);
    }
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: SizedBox(
        width: width,
        child: Column(
          children: [
            Container(
              color: subtle,
              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 10),
              child: Row(
                children: [
                  const SizedBox(
                    width: 64,
                    child: Icon(Icons.schedule_rounded, color: muted, size: 18),
                  ),
                  for (final d in doctors)
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        child: Row(
                          children: [
                            ClinicAvatar(d.name, size: 32),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(d.name, style: title(14)),
                                  Text(
                                    d.room.isEmpty
                                        ? tr('Chair unassigned')
                                        : roomName(d.room),
                                    style: smallLabel,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
            for (final slot in slots.entries) ...[
              const Divider(height: 1),
              Padding(
                padding: const EdgeInsets.symmetric(
                  vertical: 6,
                  horizontal: 10,
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      width: 64,
                      child: Padding(
                        padding: const EdgeInsets.only(top: 8, left: 7),
                        child: Text(
                          hm.format(slot.key),
                          style: smallLabel.copyWith(fontFeatures: tabular),
                        ),
                      ),
                    ),
                    for (final d in doctors)
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              for (final v
                                  in slot.value[d.id] ?? const <Visit>[])
                                _appointment(v),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _appointment(Visit v) {
    final (bg, accent) = switch (v.stage) {
      Stage.booked => (actionTint, actionColor),
      Stage.arrived =>
        !v.inTreatment
            ? (const Color(0xfffff5e2), const Color(0xff946012))
            : (const Color(0xfff3effe), const Color(0xff7044b0)),
      Stage.finished => (const Color(0xffe9f7f1), const Color(0xff146b52)),
      Stage.cancelled => (paper, muted),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Material(
        color: bg,
        borderRadius: corner,
        clipBehavior: Clip.antiAlias,
        child: _row(
          v,
          Container(
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
            decoration: BoxDecoration(
              border: Border(left: BorderSide(width: 3, color: accent)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(clinic.person(v.patient).name, style: title(14)),
                const SizedBox(height: 4),
                Text(
                  '${hm.format(v.start)}–${hm.format(v.end)}  ·  ${serviceName(v.service)}',
                  style: caption,
                ),
                const SizedBox(height: 5),
                Text(
                  v.inTreatment ? tr('In treatment') : tr(v.stage.label),
                  style: smallLabel.copyWith(
                    color: accent,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          accent: accent,
        ),
      ),
    );
  }
}
