import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'clinic.dart';
import 'day_board.dart';
import 'design.dart';
import 'l10n/language.dart';

class ClinicCalendar extends StatefulWidget {
  const ClinicCalendar({
    super.key,
    required this.clinic,
    required this.day,
    required this.selectDay,
    required this.openVisit,
    required this.book,
  });
  final Clinic clinic;
  final DateTime day;
  final ValueChanged<DateTime> selectDay;
  final ValueChanged<Visit> openVisit;
  final VoidCallback book;
  @override
  State<ClinicCalendar> createState() => _ClinicCalendarState();
}

enum _Filter {
  all('Appointments', Icons.calendar_month_outlined, actionColor, actionTint),
  waiting(
    'Waiting',
    Icons.schedule_rounded,
    Color(0xff946012),
    Color(0xfffff5e2),
  ),
  active(
    'In treatment',
    Icons.medical_services_outlined,
    Color(0xff7044b0),
    Color(0xfff3effe),
  ),
  done(
    'Completed',
    Icons.check_circle_outline_rounded,
    Color(0xff146b52),
    Color(0xffe9f7f1),
  );

  const _Filter(this.label, this.icon, this.fg, this.bg);
  final String label;
  final IconData icon;
  final Color fg, bg;
  bool matches(Visit v) => switch (this) {
    all => true,
    waiting => v.stage == Stage.arrived && !v.inTreatment,
    active => v.inTreatment,
    done => v.stage == Stage.finished,
  };
}

class _ClinicCalendarState extends State<ClinicCalendar> {
  String mode = 'Day';
  _Filter filter = _Filter.all;
  String? provider;
  DateTime get day => widget.day;
  bool get monthly => mode == 'Month';
  late Map<DateTime, List<Visit>> byDay;
  late Map<String, Color> doctorColors;
  static const _hues = [
    actionColor,
    Color(0xff8364ac),
    Color(0xffc46743),
    Color(0xff447ac7),
    Color(0xffb44c7b),
    Color(0xff6e8b43),
  ];

  void _indexVisits() {
    byDay = {};
    doctorColors = {
      for (final (i, d) in widget.clinic.doctors.indexed)
        d.id: _hues[i % _hues.length],
    };
    for (final v in widget.clinic.visits) {
      if (provider == null || provider == v.dentist) {
        (byDay[dayOf(v.start)] ??= []).add(v);
      }
    }
    for (final list in byDay.values) {
      list.sort((a, b) => a.start.compareTo(b.start));
    }
  }

  @override
  void initState() {
    super.initState();
    _indexVisits();
  }

  @override
  void didUpdateWidget(ClinicCalendar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.clinic == oldWidget.clinic) return;
    if (!widget.clinic.doctorIds.contains(provider)) provider = null;
    _indexVisits();
  }

  Widget _dot(String id, {bool selected = false}) => Container(
    width: 7,
    height: 7,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: doctorColors[id],
      border: selected ? Border.all(color: Colors.white) : null,
    ),
  );

  void select(DateTime d) {
    if (d.year < 2000 || d.year > 2100) return;
    setState(() => filter = _Filter.all);
    widget.selectDay(dayOf(d));
  }

  DateTime step(int by) {
    if (!monthly) {
      return DateTime(
        day.year,
        day.month,
        day.day + by * (mode == 'Week' ? 7 : 1),
      );
    }
    final end = DateTime(day.year, day.month + by + 1, 0);
    return DateTime(end.year, end.month, day.day.clamp(1, end.day));
  }

  Future<void> pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: day,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100, 12, 31),
    );
    if (mounted && picked != null) select(picked);
  }

  Widget _summary(List<Visit> visits) => panel(
    LayoutBuilder(
      builder: (context, c) {
        final columns = c.maxWidth < 680 ? 2 : 4;
        final width = c.maxWidth / columns;
        Widget tile(_Filter f) {
          final isOn = filter == f;
          final n = visits.where(f.matches).length;
          return Expanded(
            child: Semantics(
              button: true,
              selected: isOn,
              child: Material(
                color: isOn ? f.bg : Colors.white,
                child: InkWell(
                  onTap: () => setState(() => filter = isOn ? _Filter.all : f),
                  overlayColor: actionOverlay(f.fg),
                  mouseCursor: SystemMouseCursors.click,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      border: Border(
                        bottom: BorderSide(
                          color: isOn ? f.fg : Colors.transparent,
                          width: 2,
                        ),
                      ),
                    ),
                    child: Padding(
                      padding: EdgeInsets.symmetric(
                        horizontal: width < 190 ? 10 : 17,
                        vertical: width < 190 ? 12 : 15,
                      ),
                      child: Row(
                        children: [
                          if (width >= 175) ...[
                            Icon(f.icon, color: f.fg, size: 18),
                            const SizedBox(width: 8),
                          ],
                          Expanded(
                            child: Text(
                              tr(f.label),
                              style: caption.copyWith(
                                color: isOn ? f.fg : ink,
                                fontSize: width < 190 ? 12 : 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            '$n',
                            style: title(
                              width < 190 ? 18 : 21,
                            ).copyWith(color: f.fg, fontFeatures: tabular),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        }

        return Column(
          children: [
            for (int i = 0; i < _Filter.values.length; i += columns) ...[
              if (i > 0) const Divider(height: 1),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (int j = 0; j < columns; j++) ...[
                      if (j > 0) const VerticalDivider(width: 1, color: line),
                      tile(_Filter.values[i + j]),
                    ],
                  ],
                ),
              ),
            ],
          ],
        );
      },
    ),
  );

  Widget _controls(BuildContext context) => LayoutBuilder(
    builder: (context, c) {
      final textScale = MediaQuery.textScalerOf(context).scale(13) / 13;
      final compact =
          c.maxWidth < (isMongolian ? 780 : 740) * textScale.clamp(1, 2);
      final tiny = c.maxWidth < 370;
      Widget arrow(int delta) {
        final target = step(delta);
        return IconButton(
          onPressed: target.year < 2000 || target.year > 2100
              ? null
              : () => select(target),
          tooltip: tr(
            '${delta < 0 ? "Previous" : "Next"} ${mode.toLowerCase()}',
          ),
          style: IconButton.styleFrom(
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            padding: EdgeInsets.zero,
            minimumSize: const Size.square(36),
            foregroundColor: ink,
            visualDensity: VisualDensity.standard,
            shape: const RoundedRectangleBorder(),
          ).copyWith(overlayColor: actionOverlay()),
          icon: Icon(
            delta < 0
                ? Icons.chevron_left_rounded
                : Icons.chevron_right_rounded,
            size: 20,
          ),
        );
      }

      final navigation = Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Material(
            clipBehavior: Clip.antiAlias,
            color: Colors.white,
            shape: buttonShape.copyWith(side: const BorderSide(color: stroke)),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                arrow(-1),
                const SizedBox(
                  height: 36,
                  child: VerticalDivider(width: 1, color: stroke),
                ),
                arrow(1),
              ],
            ),
          ),
          SizedBox(width: tiny ? 4 : 8),
          Flexible(
            child: TextButton(
              onPressed: pickDate,
              style: TextButton.styleFrom(
                padding: EdgeInsets.symmetric(horizontal: tiny ? 2 : 8),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                minimumSize: const Size(0, 36),
              ).copyWith(overlayColor: actionOverlay()),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      displayDate(
                        day,
                        c.maxWidth < (isMongolian ? 375 : 310)
                            ? 'MMM yyyy'
                            : 'MMMM yyyy',
                      ),
                      style: title(tiny ? 15 : 17),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.expand_more_rounded, size: 18, color: muted),
                ],
              ),
            ),
          ),
          SizedBox(width: tiny ? 4 : 8),
          OutlinedButton(
            onPressed: () => select(DateTime.now()),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(54, 36),
              visualDensity: VisualDensity.standard,
              padding: EdgeInsets.symmetric(horizontal: tiny ? 7 : 12),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              foregroundColor: actionColor,
            ).copyWith(overlayColor: actionOverlay()),
            child: Text(tr('Today'), style: const TextStyle(fontSize: 12.5)),
          ),
        ],
      );
      final modeControl = SegmentedButton<String>(
        showSelectedIcon: false,
        style: scheduleSwitchStyle(inset: tiny ? 6 : 11),
        segments: [
          for (final name in ['Day', 'Week', 'Month'])
            ButtonSegment(value: name, label: Text(tr(name))),
        ],
        selected: {mode},
        onSelectionChanged: (selection) =>
            setState(() => mode = selection.single),
      );
      PopupMenuItem<String> dentist(String id, String name) {
        final selected = (provider ?? '') == id;
        return PopupMenuItem<String>(
          value: id,
          child: Semantics(
            selected: selected,
            child: Row(
              children: [
                SizedBox(
                  width: 18,
                  child: id.isEmpty
                      ? const Icon(
                          Icons.people_outline_rounded,
                          size: 17,
                          color: muted,
                        )
                      : Center(child: _dot(id)),
                ),
                const SizedBox(width: 9),
                Expanded(child: Text(name)),
                if (selected)
                  const Icon(Icons.check_rounded, color: actionColor, size: 17),
              ],
            ),
          ),
        );
      }

      final selector = Material(
        color: provider == null ? Colors.white : actionTint,
        shape: buttonShape.copyWith(
          side: BorderSide(color: provider == null ? stroke : actionColor),
        ),
        child: PopupMenuButton<String>(
          borderRadius: corner,
          tooltip: tr('Filter by dentist'),
          initialValue: provider ?? '',
          onSelected: (value) => setState(() {
            provider = value.isEmpty ? null : value;
            _indexVisits();
            filter = _Filter.all;
          }),
          itemBuilder: (_) => [
            dentist('', tr('All dentists')),
            for (final d in widget.clinic.doctors) dentist(d.id, d.name),
          ],
          child: Container(
            constraints: BoxConstraints(
              maxWidth: compact ? 180 : 165,
              minHeight: 36,
            ),
            padding: EdgeInsets.symmetric(horizontal: tiny ? 7 : 11),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (provider != null) ...[
                  _dot(provider!),
                  const SizedBox(width: 8),
                ] else if (!tiny) ...[
                  const Icon(
                    Icons.people_outline_rounded,
                    size: 17,
                    color: muted,
                  ),
                  const SizedBox(width: 8),
                ],
                Flexible(
                  child: Text(
                    provider == null
                        ? tr('All dentists')
                        : widget.clinic.doctor(provider!).name,
                    style: smallLabel.copyWith(
                      color: provider == null ? ink : actionColor,
                      fontSize: 12.5,
                    ),
                    overflow: TextOverflow.ellipsis,
                    maxLines: 1,
                  ),
                ),
                const SizedBox(width: 6),
                const Icon(Icons.expand_more_rounded, size: 17, color: muted),
              ],
            ),
          ),
        ),
      );
      if (compact) {
        final stackFilters =
            c.maxWidth < (isMongolian ? 350 : 310) * textScale.clamp(1, 2);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            navigation,
            const SizedBox(height: 10),
            if (stackFilters) ...[
              selector,
              const SizedBox(height: 8),
              modeControl,
            ] else
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(child: selector),
                  const SizedBox(width: 8),
                  modeControl,
                ],
              ),
          ],
        );
      }
      return Row(
        children: [
          Expanded(
            child: Align(alignment: Alignment.centerLeft, child: navigation),
          ),
          const SizedBox(width: 8),
          selector,
          const SizedBox(width: 12),
          modeControl,
        ],
      );
    },
  );

  Widget _dates(BuildContext context) {
    final now = dayOf(DateTime.now());
    final first = monthly ? DateTime(day.year, day.month) : day;
    final start = DateTime(
      first.year,
      first.month,
      first.day - first.weekday + 1,
    );
    final weeks = monthly
        ? ((first.weekday - 1 + DateTime(day.year, day.month + 1, 0).day) / 7)
              .ceil()
        : 1;
    final plain = mode == 'Day';
    return LayoutBuilder(
      builder: (context, c) {
        final small =
            c.maxWidth < 600 ||
            MediaQuery.textScalerOf(context).scale(12) > c.maxWidth / 45;
        final tiny = c.maxWidth < 340;
        final dotCount = ((c.maxWidth / 7 - 6) / 9).floor().clamp(
          1,
          small ? 3 : 6,
        );
        Widget cell(DateTime d) {
          final selected = day == d;
          final today = now == d;
          final enabled = d.year >= 2000 && d.year <= 2100;
          final items = (byDay[d] ?? const <Visit>[]).where(
            (v) => v.stage != Stage.cancelled,
          );
          final outside = monthly && d.month != day.month;
          final fg = !enabled
              ? muted.withValues(alpha: .5)
              : selected
              ? Colors.white
              : today
              ? actionColor
              : outside
              ? muted
              : ink;
          return Expanded(
            child: Padding(
              padding: EdgeInsets.all(small ? 1.5 : 3),
              child: Semantics(
                selected: selected,
                button: true,
                enabled: enabled,
                label: isMongolian
                    ? '${displayDate(d)}, ${items.length} үзлэг'
                    : '${DateFormat.yMMMMd().format(d)}, ${items.length} appointments',
                child: Material(
                  color: selected
                      ? actionColor
                      : today
                      ? actionTint
                      : outside
                      ? paper
                      : Colors.white,
                  shape: buttonShape.copyWith(
                    side: BorderSide(
                      color: today && !selected
                          ? actionColor
                          : monthly && !selected
                          ? line
                          : Colors.transparent,
                    ),
                  ),
                  child: InkWell(
                    borderRadius: corner,
                    overlayColor: actionOverlay(selected ? ink : actionColor),
                    onTap: enabled ? () => select(d) : null,
                    child: Padding(
                      padding: EdgeInsets.symmetric(
                        vertical: monthly ? 7 : 9,
                        horizontal: 1,
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.start,
                        children: [
                          if (!monthly) ...[
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                displayDate(d, 'E'),
                                style: smallLabel.copyWith(
                                  fontSize: tiny ? 11 : 12,
                                  color: selected ? Colors.white : muted,
                                ),
                              ),
                            ),
                            const SizedBox(height: 3),
                          ],
                          Text(
                            '${d.day}',
                            style:
                                title(
                                  monthly
                                      ? 14
                                      : small
                                      ? 16
                                      : 18,
                                ).copyWith(
                                  color: fg,
                                  fontFeatures: tabular,
                                  fontWeight: selected || today
                                      ? FontWeight.w700
                                      : FontWeight.w600,
                                ),
                          ),
                          const SizedBox(height: 4),
                          if (!plain) ...[
                            SizedBox(
                              height: 8,
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  for (final id
                                      in items
                                          .map((v) => v.dentist)
                                          .toSet()
                                          .take(dotCount))
                                    Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 1,
                                      ),
                                      child: _dot(id, selected: selected),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 3),
                          ],
                          if (!plain && !small)
                            Text(
                              items.isEmpty
                                  ? '—'
                                  : isMongolian
                                  ? '${items.length} үзлэг'
                                  : '${items.length} ${items.length == 1 ? 'visit' : 'visits'}',
                              style: smallLabel.copyWith(
                                color: selected ? Colors.white : muted,
                                fontSize: 11.5,
                              ),
                            )
                          else if (plain)
                            Container(
                              width: 5,
                              height: 5,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: items.isEmpty
                                    ? Colors.transparent
                                    : selected
                                    ? Colors.white
                                    : actionColor,
                              ),
                            ),
                          if (mode == 'Week' && !small)
                            for (final visit in items.take(2))
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(
                                  DateFormat.Hm().format(visit.start),
                                  style: smallLabel.copyWith(
                                    color: fg,
                                    fontFeatures: tabular,
                                  ),
                                ),
                              ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        }

        Widget weekRow(int row) {
          final showTimes = mode == 'Week' && !small;
          final dates = Row(
            crossAxisAlignment: showTimes
                ? CrossAxisAlignment.stretch
                : CrossAxisAlignment.start,
            children: [
              for (int i = 0; i < 7; i++)
                cell(
                  DateTime(start.year, start.month, start.day + row * 7 + i),
                ),
            ],
          );
          return showTimes ? IntrinsicHeight(child: dates) : dates;
        }

        return Column(
          children: [
            if (monthly)
              Row(
                children: [
                  for (final s in [
                    'Mon',
                    'Tue',
                    'Wed',
                    'Thu',
                    'Fri',
                    'Sat',
                    'Sun',
                  ])
                    Expanded(
                      child: Center(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(tr(s), style: smallLabel),
                        ),
                      ),
                    ),
                ],
              ),
            for (int row = 0; row < weeks; row++) weekRow(row),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final daily = byDay[day] ?? const <Visit>[];
    final filtered = daily.where(filter.matches).toList();
    final small = MediaQuery.sizeOf(context).width < 700;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _summary(daily),
        SizedBox(height: small ? 14 : 20),
        panel(
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: EdgeInsets.fromLTRB(
                  small ? 12 : 20,
                  small ? 12 : 16,
                  small ? 12 : 20,
                  small ? 12 : 15,
                ),
                child: _controls(context),
              ),
              const Divider(height: 1),
              Padding(
                padding: EdgeInsets.symmetric(
                  vertical: 9,
                  horizontal: small ? 6 : 13,
                ),
                child: _dates(context),
              ),
              if (mode != 'Day' &&
                  provider == null &&
                  widget.clinic.doctors.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 5, 20, 16),
                  child: Wrap(
                    spacing: 18,
                    runSpacing: 6,
                    children: [
                      for (final d in widget.clinic.doctors)
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _dot(d.id),
                            const SizedBox(width: 6),
                            Flexible(child: Text(d.name, style: smallLabel)),
                          ],
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        SizedBox(height: small ? 14 : 20),
        DayBoard(
          clinic: widget.clinic,
          day: day,
          doctors: widget.clinic.doctors
              .where((d) => provider == null || provider == d.id)
              .toList(),
          visits: filtered,
          open: widget.openVisit,
          book: widget.book,
          currentFilter: filter == _Filter.all ? null : tr(filter.label),
          clearFilter: () => setState(() => filter = _Filter.all),
        ),
      ],
    );
  }
}
