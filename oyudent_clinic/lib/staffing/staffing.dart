import 'package:flutter/material.dart';
import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../records.dart';
import 'plan.dart';

String _t(String en, String mn) => isMongolian ? mn : en;
String _pad(int v) => v.toString().padLeft(2, '0');
String _clock(int value) => '${_pad(value ~/ 60)}:${_pad(value % 60)}';
String _period(RosterPeriod p) => p.fullDay
    ? _t('All day', 'Бүтэн өдөр')
    : '${_clock(p.start)}–${_clock(p.end)}';
String get _shift => _t('Planned shift', 'Ээлж');
String get _leave => _t('Time off', 'Чөлөө');
String _issue(Coverage c) => switch (c) {
  Coverage.noShift => _t('No shift planned', 'Ээлж төлөвлөөгүй'),
  Coverage.onLeave => _t('During time off', 'Чөлөөтэй үед'),
  Coverage.outsideShift => _t('Outside shift', 'Ээлжийн бус цаг'),
  Coverage.scheduled => _t('Covered', 'Хуваарьт багтсан'),
};

class Staffing extends StatelessWidget {
  const Staffing({super.key, required this.store});
  final ClinicStore store;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) => canPlan(store)
        ? _Roster(key: ValueKey((store, planScope(store))), store: store)
        : const SizedBox.shrink(),
  );
}

class _Roster extends StatefulWidget {
  const _Roster({super.key, required this.store});
  final ClinicStore store;
  @override
  State<_Roster> createState() => _RosterState();
}

class _RosterState extends State<_Roster> {
  DateTime _date = dayOf(DateTime.now());
  DayPlan? _plan;
  bool _error = false, _saving = false;
  int _generation = 0;
  ClinicStore get store => widget.store;
  bool get _shared => store.session != null;
  @override
  void initState() {
    super.initState();
    if (!_shared) _read();
  }

  Future<void> _read() async {
    final gen = ++_generation;
    final key = planKey(store, _date);
    try {
      final next = await DayPlan.load(key);
      if (mounted && _generation == gen && key == planKey(store, _date)) {
        setState(() => _plan = next);
      }
    } catch (_) {
      if (mounted && _generation == gen) setState(() => _error = true);
    }
  }

  void _change(DateTime next) {
    if (!mounted || _saving) return;
    setState(() {
      _date = dayOf(next);
      _plan = null;
      _error = false;
    });
    if (!_shared) _read();
  }

  Future<void> _reload() async {
    if (!_shared) {
      _change(_date);
      return;
    }
    final key = planKey(store, _date);
    bool current() => mounted && canPlan(store) && key == planKey(store, _date);
    setState(() => _saving = true);
    try {
      await store.pollChanges(
        canApply: current,
        acceptForChair: (clinic, _) =>
            current() && clinic.branchId == store.clinic.branchId,
      );
      if (current()) setState(() => _error = false);
    } catch (_) {
      if (current()) setState(() => _error = true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _pick() async {
    final day = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(1900),
      lastDate: DateTime(2100, 12, 31),
    );
    if (day != null) _change(day);
  }

  Future<void> _edit(Doctor doctor, DoctorPlan plan) async {
    final original = _plan, clinic = store.clinic;
    final key = planKey(store, _date);
    final revision = store.session?.revision;
    if ((!_shared && original == null) || _saving || !canPlan(store)) return;
    final updated = await showDialog<DoctorPlan>(
      context: context,
      builder: (_) => _PlanEditor(
        doctor: doctor,
        date: _date,
        visits: scheduledVisits(clinic, _date, doctor.id),
        initial: plan,
      ),
    );
    if (!mounted || updated == null) return;
    bool current() =>
        mounted &&
        identical(_plan, original) &&
        identical(store.clinic, clinic) &&
        canPlan(store) &&
        revision == store.session?.revision &&
        key == planKey(store, _date);
    setState(() => _saving = true);
    try {
      if (_shared) {
        await store.update((snapshot) {
          if (!current()) throw StateError('Schedule changed.');
          return withSharedPlan(snapshot, _date, doctor.id, updated);
        });
      } else {
        final saved = await original!.save(
          doctor.id,
          updated,
          current: current,
        );
        if (mounted && original.key == planKey(store, _date)) {
          setState(() => _plan = saved);
        }
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _shared
                  ? _t(
                      'Save not confirmed. Reload this branch and review changes before trying again.',
                      'Хадгалалт баталгаажаагүй. Салбарын мэдээллийг шинэчилж, өөрчлөлтийг шалгаад дахин оролдоно уу.',
                    )
                  : _t(
                      'Plan not saved. Reload and check the schedule or device storage.',
                      'Хуваарь хадгалагдсангүй. Дахин ачаалж хуваарь болон санах ойг шалгана уу.',
                    ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _doctor(Doctor doctor, DoctorPlan original, bool absent) {
    final plan = effectivePlan(original, absent);
    final visits = scheduledVisits(store.clinic, _date, doctor.id);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(doctor.name, style: title(15)),
                    const SizedBox(height: 3),
                    Text(
                      '${_t('Bookings', 'Захиалга')} ${visits.length}  ·  ${_t('Planned', 'Төлөвлөсөн')} ${_clock(plan.coveredMinutes)}',
                      style: caption.copyWith(fontFeatures: tabular),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: _saving ? null : () => _edit(doctor, original),
                key: ValueKey('plan-${doctor.id}'),
                child: Text(
                  plan.empty ? _t('Plan', 'Төлөвлөх') : _t('Edit', 'Засах'),
                ),
              ),
            ],
          ),
          if (!plan.empty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                if (plan.shift != null)
                  _label(
                    '$_shift  ${_period(plan.shift!)}',
                    const Color(0xff087360),
                  ),
                if (absent)
                  _label(
                    _t(
                      'Approved leave · Workforce',
                      'Баталсан чөлөө · Ажилтны удирдлага',
                    ),
                    const Color(0xff963d17),
                  )
                else if (plan.leave != null)
                  _label('$_leave  ${_period(plan.leave!)}', actionColor),
              ],
            ),
          ],
          _warnings(visits, plan),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final min = DateTime(1900), max = DateTime(2100, 12, 31);
    final plans = _shared ? sharedPlans(store.clinic, _date) : _plan?.entries;
    final absent = approvedAbsences(store.clinic, _date);
    return panel(
      Padding(
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 12,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(_t('Shifts & time off', 'Ээлж, чөлөө'), style: title(20)),
                _label(
                  store.session == null
                      ? _t('Local demo', 'Туршилтын салбар')
                      : store.branchName,
                  actionColor,
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              _shared
                  ? _t(
                      'Shared with administrators in this branch. Reload for the latest changes. Warnings do not block bookings or change attendance.',
                      'Энэ салбарын администраторууд хамтран ашиглана. Сүүлийн өөрчлөлтийг харахын тулд дахин ачаална уу. Анхааруулга нь захиалгыг хориглохгүй, ирцийг өөрчлөхгүй.',
                    )
                  : _t(
                      'Your plan stays on this device for this account and branch. It checks active bookings but does not block them or change attendance.',
                      'Энэ төлөвлөгөө зөвхөн таны бүртгэл, салбараар энэ төхөөрөмжид хадгалагдана. Идэвхтэй цаг захиалгыг шалгана. Захиалгыг хориглохгүй, ирцийг өөрчлөхгүй.',
                    ),
              style: caption,
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                IconButton(
                  tooltip: _t('Previous day', 'Өмнөх өдөр'),
                  icon: const Icon(Icons.chevron_left),
                  onPressed: _saving || _date == min
                      ? null
                      : () => _change(
                          DateTime(_date.year, _date.month, _date.day - 1),
                        ),
                ),
                TextButton(
                  onPressed: _saving ? null : _pick,
                  child: Text(displayDate(_date)),
                ),
                IconButton(
                  tooltip: _t('Next day', 'Дараагийн өдөр'),
                  icon: const Icon(Icons.chevron_right),
                  onPressed: _saving || _date == max
                      ? null
                      : () => _change(
                          DateTime(_date.year, _date.month, _date.day + 1),
                        ),
                ),
                TextButton(
                  onPressed: _saving ? null : () => _change(DateTime.now()),
                  child: Text(_t('Today', 'Өнөөдөр')),
                ),
                IconButton(
                  tooltip: _t('Reload plan', 'Хуваарь дахин ачаалах'),
                  icon: const Icon(Icons.refresh_rounded),
                  onPressed: _saving ? null : _reload,
                ),
              ],
            ),
            if (_error)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 14),
                child: Text(
                  _shared
                      ? _t(
                          'Could not refresh the branch. Check the server connection and reload.',
                          'Салбарын мэдээллийг шинэчилж чадсангүй. Серверийн холболтыг шалгаад дахин ачаална уу.',
                        )
                      : _t(
                          'Could not read this local plan. Check storage and reload.',
                          'Хуваарийг уншиж чадсангүй. Хадгалах санг шалгаад дахин ачаална уу.',
                        ),
                ),
              )
            else if (plans == null || _saving)
              const LinearProgressIndicator()
            else if (store.clinic.doctors.isEmpty)
              Text(
                _t(
                  'Add a doctor to plan shifts.',
                  'Ээлж төлөвлөхийн тулд эмч нэмнэ үү.',
                ),
              )
            else
              for (final doctor in store.clinic.doctors) ...[
                const Divider(height: 1),
                _doctor(
                  doctor,
                  plans[doctor.id] ?? const DoctorPlan(),
                  absent.contains(doctor.id),
                ),
              ],
          ],
        ),
      ),
    );
  }
}

Widget _label(String label, Color color) => Container(
  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
  decoration: BoxDecoration(
    color: color.withValues(alpha: .08),
    borderRadius: corner,
  ),
  child: Text(
    label,
    style: smallLabel.copyWith(
      color: color,
      fontWeight: FontWeight.w600,
      fontFeatures: tabular,
    ),
  ),
);

Widget _warnings(List<Visit> visits, DoctorPlan plan) {
  final issues = visits
      .where((v) => plan.check(v) != Coverage.scheduled)
      .toList();
  if (issues.isEmpty) return const SizedBox.shrink();
  return Padding(
    padding: const EdgeInsets.only(top: 8),
    child: Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final visit in issues)
          _label(
            '${displayDate(visit.start, 'HH:mm')}  ·  ${_issue(plan.check(visit))}',
            plan.check(visit) == Coverage.noShift
                ? muted
                : const Color(0xffa14a13),
          ),
      ],
    ),
  );
}

class _PlanEditor extends StatefulWidget {
  const _PlanEditor({
    required this.doctor,
    required this.date,
    required this.initial,
    required this.visits,
  });
  final Doctor doctor;
  final DateTime date;
  final DoctorPlan initial;
  final List<Visit> visits;
  @override
  State<_PlanEditor> createState() => _PlanEditorState();
}

class _PlanEditorState extends State<_PlanEditor> {
  late bool working = widget.initial.shift != null || widget.initial.empty;
  late bool away = widget.initial.leave != null;
  late bool full = widget.initial.leave?.fullDay ?? true;
  late int from = widget.initial.shift?.start ?? 540;
  late int to = widget.initial.shift?.end ?? 1080;
  late int out = widget.initial.leave?.fullDay == false
      ? widget.initial.leave!.start
      : 780;
  late int back = widget.initial.leave?.fullDay == false
      ? widget.initial.leave!.end
      : 840;

  Widget _time(String title, int value, ValueChanged<int> update) =>
      OutlinedButton(
        onPressed: () async {
          final next = await showTimePicker(
            context: context,
            initialTime: TimeOfDay(
              hour: (value ~/ 60) % 24,
              minute: value % 60,
            ),
          );
          if (next != null && mounted) {
            setState(() => update(next.hour * 60 + next.minute));
          }
        },
        child: Text('$title  ${_clock(value)}'),
      );

  @override
  Widget build(BuildContext context) {
    final invalid = (working && to <= from) || (away && !full && back <= out);
    final draft = invalid
        ? null
        : DoctorPlan(
            shift: working ? RosterPeriod(from, to) : null,
            leave: away
                ? (full ? RosterPeriod(0, 1440) : RosterPeriod(out, back))
                : null,
          );
    final clearing = draft?.empty == true;
    final begin = _t('From', 'Эхлэх'), end = _t('To', 'Дуусах');
    return AlertDialog(
      title: Text(widget.doctor.name),
      content: SingleChildScrollView(
        child: SizedBox(
          width: 390,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(displayDate(widget.date), style: caption),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text(_shift),
                value: working,
                onChanged: (v) => setState(() => working = v),
              ),
              if (working)
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    _time(begin, from, (v) => from = v),
                    _time(end, to, (v) => to = v),
                  ],
                ),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text(_leave),
                value: away,
                onChanged: (v) => setState(() => away = v),
              ),
              if (away) ...[
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(_t('All day', 'Бүтэн өдөр')),
                  value: full,
                  onChanged: (v) => setState(() => full = v!),
                ),
                if (!full)
                  Wrap(
                    spacing: 10,
                    runSpacing: 8,
                    children: [
                      _time(begin, out, (v) => out = v),
                      _time(end, back, (v) => back = v),
                    ],
                  ),
              ],
              const SizedBox(height: 14),
              if (draft == null)
                Text(
                  _t(
                    'End time must be later on the same day.',
                    'Дуусах цаг тухайн өдөр, эхлэх цагаас хойш байна.',
                  ),
                  style: const TextStyle(color: Color(0xffac381f)),
                )
              else ...[
                Text(
                  '${_t('Available', 'Ажиллах хугацаа')}  ${_clock(draft.coveredMinutes)}',
                  style: title(15),
                ),
                _warnings(widget.visits, draft),
              ],
              const SizedBox(height: 10),
              Text(
                _t(
                  'Review any conflicts. Existing appointments will stay in place.',
                  'Давхардлыг шалгана уу. Өмнөх захиалга хэвээр үлдэнэ.',
                ),
                style: caption,
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(_t('Cancel', 'Болих')),
        ),
        FilledButton(
          onPressed: invalid || (clearing && widget.initial.empty)
              ? null
              : () => Navigator.pop(context, draft),
          child: Text(
            clearing
                ? _t('Remove plan', 'Хуваарь хасах')
                : _t('Save plan', 'Хадгалах'),
          ),
        ),
      ],
    );
  }
}
