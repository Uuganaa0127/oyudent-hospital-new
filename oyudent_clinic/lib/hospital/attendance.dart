import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../forms.dart' show dialogBody, dialogPair, errorLine, gap, message;
import '../l10n/language.dart';
import '../records.dart';
import 'attendance_model.dart';

const _green = Color(0xff087360);
const _shiftNote =
    'Use local clinic time. Completed shifts count toward their start day. Overtime applies to the combined hours of each doctor per day.';
String _two(int n) => n.toString().padLeft(2, '0');
String _clock(DateTime value) => '${_two(value.hour)}:${_two(value.minute)}';
String _hours(int minutes) => '${minutes ~/ 60}:${_two(minutes % 60)}';
bool _canEdit(ClinicStore store) =>
    store.can('hr') && store.portalPatient == null;

String _range(DateTime first, DateTime? last) {
  final start = displayDate(first, 'd MMM, HH:mm');
  final end = last == null
      ? tr('On duty')
      : dayOf(first) == dayOf(last)
      ? _clock(last)
      : displayDate(last, 'd MMM, HH:mm');
  return '$start  –  $end';
}

class DoctorAttendance extends StatefulWidget {
  const DoctorAttendance({super.key, required this.store});
  final ClinicStore store;
  @override
  State<DoctorAttendance> createState() => _DoctorAttendanceState();
}

class _DoctorAttendanceState extends State<DoctorAttendance> {
  DateTime date = dayOf(DateTime.now());
  bool monthly = false;
  bool busy = false;
  String selected = '';
  int dailyMinutes = 480;

  void _move(int offset) => setState(
    () => date = monthly
        ? DateTime(date.year, date.month + offset)
        : DateTime(date.year, date.month, date.day + offset),
  );

  Future<void> _pickDay() async {
    final d = await showDatePicker(
      context: context,
      initialDate: date,
      firstDate: DateTime(1900),
      lastDate: dayOf(DateTime.now()),
    );
    if (mounted && d != null) setState(() => date = d);
  }

  Widget _controls(Clinic c, String dentist) {
    final now = DateTime.now();
    final latest = monthly
        ? date.year == now.year && date.month == now.month
        : date == dayOf(now);
    final first = monthly ? DateTime(date.year, date.month) : date;
    return Wrap(
      spacing: 12,
      runSpacing: 10,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        SizedBox(
          width: 214,
          child: DropdownButtonFormField<String>(
            initialValue: dentist,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: tr('Doctor'),
              filled: true,
              fillColor: Colors.white,
            ),
            items: [
              DropdownMenuItem(value: '', child: Text(tr('All dentists'))),
              for (final d in c.doctors)
                DropdownMenuItem(
                  value: d.id,
                  child: Text(d.name, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (id) => setState(() => selected = id ?? ''),
          ),
        ),
        SegmentedButton<bool>(
          showSelectedIcon: false,
          selected: {monthly},
          segments: [
            ButtonSegment(value: false, label: Text(tr('Day'))),
            ButtonSegment(value: true, label: Text(tr('Month'))),
          ],
          onSelectionChanged: (values) =>
              setState(() => monthly = values.single),
        ),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              tooltip: tr('Previous period'),
              icon: const Icon(Icons.chevron_left),
              onPressed: first == DateTime(1900) ? null : () => _move(-1),
            ),
            Flexible(
              child: TextButton(
                onPressed: _pickDay,
                child: Text(displayDate(date, monthly ? 'MMMM y' : 'd MMM y')),
              ),
            ),
            IconButton(
              tooltip: tr('Next period'),
              icon: const Icon(Icons.chevron_right),
              onPressed: latest ? null : () => _move(1),
            ),
          ],
        ),
        OutlinedButton(
          onPressed: () => setState(() {
            date = dayOf(DateTime.now());
            monthly = false;
          }),
          child: Text(tr('Today')),
        ),
        SizedBox(
          width: 208,
          child: DropdownButtonFormField<int>(
            initialValue: dailyMinutes,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: tr('Overtime after'),
              filled: true,
              fillColor: Colors.white,
            ),
            items: [
              for (var m = 30; m <= 24 * 60; m += 30)
                DropdownMenuItem(value: m, child: Text(_hours(m))),
            ],
            onChanged: (m) => setState(() => dailyMinutes = m ?? dailyMinutes),
          ),
        ),
      ],
    );
  }

  Future<void> _punch(Doctor d, DoctorShift? shift) async {
    if (busy) return;
    final now = DateTime.now();
    setState(() => busy = true);
    try {
      await widget.store.update((clinic) {
        if (!_canEdit(widget.store)) {
          throw const FormatException(
            'This view is unavailable for this account.',
          );
        }
        return recordShift(
          clinic,
          dentist: d.id,
          start: shift?.start ?? now,
          end: shift == null ? null : now,
          previous: shift,
          reason: shift == null ? 'Clock in' : 'Clock out',
          now: now,
        );
      });
      if (mounted) setState(() => date = dayOf(shift?.start ?? now));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(message(e))));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _edit(Doctor d, [DoctorShift? shift]) async {
    final start = await showDialog<DateTime>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _ShiftEditor(
        store: widget.store,
        doctor: d,
        date: date,
        shift: shift,
      ),
    );
    if (start != null && mounted) setState(() => date = dayOf(start));
  }

  Future<void> _history(Doctor d, DoctorShift shift) => showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(tr('Shift history')),
      content: dialogBody([
        Text(d.name, style: title(16)),
        for (final h in shift.history.reversed) ...[
          const Divider(height: 22),
          Text(
            _range(
              DateTime.parse(h['inAt']),
              h['outAt'] == null ? null : DateTime.parse(h['outAt']),
            ),
            style: title(15),
          ),
          Text(
            ['Clock in', 'Clock out'].contains(h['reason'])
                ? tr(h['reason'])
                : h['reason'],
          ),
          Text(
            "${h['actor']}  ·  ${displayDate(DateTime.parse(h['at']).toLocal(), 'd MMM y, HH:mm')}",
            style: caption,
          ),
        ],
      ]),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: Text(tr('Close')),
        ),
      ],
    ),
  );

  Widget _line(Doctor d, DoctorShift shift) => Row(
    children: [
      Expanded(
        child: Text(
          _range(shift.start, shift.end),
          style: TextStyle(
            color: shift.end == null ? _green : ink,
            fontFeatures: tabular,
          ),
        ),
      ),
      if (shift.end != null)
        Text(
          _hours(shift.minutes),
          style: caption.copyWith(fontFeatures: tabular),
        ),
      IconButton(
        onPressed: () => _history(d, shift),
        tooltip: tr('Shift history'),
        icon: const Icon(Icons.history, size: 19, color: muted),
      ),
      IconButton(
        onPressed: busy ? null : () => _edit(d, shift),
        tooltip: tr('Edit times'),
        icon: const Icon(Icons.edit_outlined, size: 18, color: actionColor),
      ),
    ],
  );

  Widget _doctor(Doctor d, DoctorHours h) {
    final live = !monthly && date == dayOf(DateTime.now());
    final active = h.active;
    final carried = live && active != null && dayOf(active.start) != date;
    final shifts = [if (carried) active, ...h.shifts];
    final info = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ClinicAvatar(d.name, size: 38),
        const SizedBox(width: 12),
        Flexible(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(d.name, style: title(17)),
              Text(
                "${tr('Hours')}  ${_hours(h.minutes)}    ${tr('Overtime')}  ${_hours(h.overtime)}",
                style: caption.copyWith(fontFeatures: tabular),
              ),
            ],
          ),
        ),
      ],
    );
    final actions = Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        OutlinedButton.icon(
          onPressed: busy ? null : () => _edit(d),
          icon: const Icon(Icons.add, size: 17),
          label: Text(tr('Add shift')),
        ),
        if (live)
          FilledButton.icon(
            key: ValueKey('attendance-${d.id}'),
            style: FilledButton.styleFrom(
              backgroundColor: active == null ? _green : ink,
            ),
            onPressed: busy ? null : () => _punch(d, active),
            icon: Icon(active == null ? Icons.login : Icons.logout, size: 17),
            label: Text(tr(active == null ? 'Clock in' : 'Clock out')),
          ),
      ],
    );
    return panel(
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 10,
              spacing: 16,
              children: [info, actions],
            ),
            if (shifts.isNotEmpty) ...[
              const Divider(height: 18),
              if (monthly)
                ExpansionTile(
                  key: ValueKey((date.year, date.month, d.id)),
                  tilePadding: EdgeInsets.zero,
                  title: Text(
                    "${tr('Days worked')}  ${h.days}    ·    ${tr('Shifts')}  ${shifts.length}",
                  ),
                  children: [for (final shift in shifts) _line(d, shift)],
                )
              else
                for (final shift in shifts) _line(d, shift),
            ],
          ],
        ),
      ),
    );
  }

  Widget _summary(Iterable<DoctorHours> hours) {
    final minutes = hours.fold<int>(0, (n, h) => n + h.minutes);
    final overtime = hours.fold<int>(0, (n, h) => n + h.overtime);
    return Container(
      decoration: const BoxDecoration(
        color: Color(0xff123f39),
        borderRadius: panelRadius,
      ),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      child: Wrap(
        spacing: 28,
        runSpacing: 14,
        alignment: WrapAlignment.spaceBetween,
        children: [
          for (final stat in [
            if (!monthly && date == dayOf(DateTime.now()))
              (
                'On duty',
                hours.where((h) => h.active != null).length.toString(),
              ),
            (
              'Shifts',
              hours.fold<int>(0, (n, h) => n + h.shifts.length).toString(),
            ),
            ('Regular hours', _hours(minutes - overtime)),
            ('Overtime', _hours(overtime)),
            ('Total hours', _hours(minutes)),
          ])
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr(stat.$1),
                  style: caption.copyWith(color: const Color(0xffcbe5dd)),
                ),
                Text(
                  stat.$2,
                  style: title(
                    23,
                  ).copyWith(color: Colors.white, fontFeatures: tabular),
                ),
              ],
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (context, _) {
      if (!_canEdit(widget.store)) {
        return Text(tr('This view is unavailable for this account.'));
      }
      final c = widget.store.clinic;
      final dentist = c.doctorIds.contains(selected) ? selected : '';
      final report = doctorHours(
        c,
        date,
        monthly: monthly,
        dailyMinutes: dailyMinutes,
      );
      final doctors = c.doctors.where(
        (d) => dentist.isEmpty || d.id == dentist,
      );
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _controls(c, dentist),
          gap,
          _summary(doctors.map((d) => report[d.id]!)),
          const SizedBox(height: 10),
          Text(tr(_shiftNote), style: caption),
          for (final d in doctors) ...[gap, _doctor(d, report[d.id]!)],
        ],
      );
    },
  );
}

class _ShiftEditor extends StatefulWidget {
  const _ShiftEditor({
    required this.store,
    required this.doctor,
    required this.date,
    this.shift,
  });
  final ClinicStore store;
  final Doctor doctor;
  final DateTime date;
  final DoctorShift? shift;
  @override
  State<_ShiftEditor> createState() => _ShiftEditorState();
}

class _ShiftEditorState extends State<_ShiftEditor> {
  late final Clinic opening;
  late DateTime start, end;
  late String startText, endText;
  late bool closed;
  bool busy = false;
  String reason = '';
  String? error;

  @override
  void initState() {
    super.initState();
    opening = widget.store.clinic;
    final shift = widget.shift, d = widget.date, now = DateTime.now();
    final today = d == dayOf(now);
    start =
        shift?.start ??
        DateTime(d.year, d.month, d.day, today && now.hour < 9 ? 0 : 9);
    end =
        shift?.end ??
        (today || shift != null ? now : DateTime(d.year, d.month, d.day, 17));
    startText = _clock(start);
    endText = _clock(end);
    closed = shift == null || shift.end != null;
  }

  Future<void> _date(bool first) async {
    final d = await showDatePicker(
      context: context,
      initialDate: first ? start : end,
      firstDate: DateTime(1900),
      lastDate: DateTime.now(),
    );
    if (!mounted || d == null) return;
    setState(() {
      if (first) {
        if (dayOf(start) == dayOf(end)) end = d;
        start = d;
      } else {
        end = d;
      }
    });
  }

  DateTime _parse(DateTime day, String value) {
    final match = RegExp(
      r'^([01]?\d|2[0-3]):([0-5]\d)$',
    ).firstMatch(value.trim());
    if (match == null) {
      throw const FormatException('Use 24-hour time, such as 08:30.');
    }
    return DateTime(
      day.year,
      day.month,
      day.day,
      int.parse(match[1]!),
      int.parse(match[2]!),
    );
  }

  Future<void> _save() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final first = _parse(start, startText);
      final last = closed ? _parse(end, endText) : null;
      await widget.store.update((c) {
        if (!_canEdit(widget.store) ||
            opening.actor != c.actor ||
            opening.branchId != c.branchId) {
          throw const FormatException(
            'Access changed. Refresh and reopen the form.',
          );
        }
        return recordShift(
          c,
          dentist: widget.doctor.id,
          start: first,
          end: last,
          reason: reason,
          previous: widget.shift,
        );
      });
      if (mounted) Navigator.pop(context, first);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  Widget _time(bool first) => dialogPair(
    OutlinedButton.icon(
      onPressed: busy ? null : () => _date(first),
      icon: const Icon(Icons.calendar_today, size: 17),
      label: Text(displayDate(first ? start : end)),
    ),
    TextFormField(
      key: ValueKey(first),
      initialValue: first ? startText : endText,
      enabled: !busy,
      decoration: InputDecoration(
        labelText: tr(first ? 'Clock-in time' : 'Clock-out time'),
        hintText: 'HH:mm',
      ),
      onChanged: (v) => first ? startText = v : endText = v,
    ),
  );

  @override
  Widget build(BuildContext context) => PopScope<DateTime>(
    canPop: !busy,
    child: AlertDialog(
      title: Text(tr(widget.shift == null ? 'Add shift' : 'Edit times')),
      content: dialogBody([
        Text(widget.doctor.name, style: title(18)),
        gap,
        _time(true),
        if (widget.shift?.end == null)
          CheckboxListTile(
            value: closed,
            onChanged: busy ? null : (v) => setState(() => closed = v!),
            contentPadding: EdgeInsets.zero,
            title: Text(tr('Include clock-out')),
          ),
        if (closed) ...[gap, _time(false)],
        gap,
        TextFormField(
          enabled: !busy,
          maxLength: 240,
          decoration: InputDecoration(labelText: tr('Reason')),
          onChanged: (v) => reason = v,
        ),
        errorLine(error),
      ], width: 470),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(tr('Cancel')),
        ),
        FilledButton(
          onPressed: busy ? null : _save,
          child: Text(tr('Save shift')),
        ),
      ],
    ),
  );
}
