import 'dart:async';

import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../hospital/care_model.dart' show careTotal, remainingSchedule;
import '../hospital/supplies_model.dart' show lowLot, labOpen;
import '../l10n/language.dart';
import '../records.dart' show money;
import '../staffing/plan.dart';
import 'priorities.dart';
import '../tailan/report.dart' show ReportPeriod;

String _t(String en, String mn) => isMongolian ? mn : en;
const _green = Color(0xff087966), _amber = Color(0xffa34a12);

DateTime? _day(Object? value) {
  final date = value is String ? DateTime.tryParse(value)?.toLocal() : null;
  return date == null ? null : dayOf(date);
}

String _hours(int minutes) =>
    '${minutes ~/ 60}:${(minutes % 60).toString().padLeft(2, '0')}';

/// Read-only financial summary. Receipts count on the payment date even if
/// the invoice is older. Only overdue installments count as overdue.
class BranchBalances {
  BranchBalances(Clinic clinic, DateTime today) {
    final bills = clinic.rows('invoices'), receipts = clinic.rows('payments');
    billedToday = careTotal(bills.where((r) => _day(r['date']) == today));
    collectedToday = careTotal(receipts.where((r) => _day(r['date']) == today));
    outstanding = careTotal(bills) - careTotal(receipts);
    final applied = <int, int>{};
    for (final payment in receipts) {
      if (payment['invoice'] case final int id) {
        applied[id] = (applied[id] ?? 0) + (payment['amount'] as int);
      }
    }
    for (final invoice in bills) {
      final paid = applied[invoice['id']] ?? 0;
      final installments = remainingSchedule(invoice, paid);
      if (installments.isEmpty &&
          _day(invoice['due'])?.isBefore(today) == true) {
        overdue += (invoice['amount'] as int) - paid;
      }
      for (final line in installments) {
        if (_day(line['due'])?.isBefore(today) == true) {
          overdue += line['balance'] as int;
        }
      }
    }
  }
  late final int billedToday, collectedToday, outstanding;
  int overdue = 0;
}

/// On the first days of a month the prior period may still be due.
ReportPeriod upcomingReport(DateTime today, {required bool annual}) {
  final current = ReportPeriod(today, annual: annual);
  final previous = current.move(-1);
  return previous.due.isBefore(dayOf(today)) ? current : previous;
}

/// This body belongs inside the host screen's scroll view. It does not expose
/// individual patients or navigate to other workspaces.
class ManagementOverview extends StatefulWidget {
  const ManagementOverview({super.key, required this.store, this.asOf});
  final ClinicStore store;
  final DateTime? asOf;

  static bool allowed(ClinicStore store) =>
      store.session?.admin == true &&
      canPlan(store) &&
      const ['billing', 'stock', 'lab', 'records', 'team'].every(store.can);

  @override
  State<ManagementOverview> createState() => _ManagementOverviewState();
}

class _ManagementOverviewState extends State<ManagementOverview> {
  Timer? _midnight;
  bool _showConflicts = false;
  ClinicStore get store => widget.store;
  DateTime get today => dayOf(widget.asOf ?? DateTime.now());

  @override
  void initState() {
    super.initState();
    _schedule();
  }

  void _schedule() {
    _midnight?.cancel();
    if (widget.asOf != null) return;
    final now = DateTime.now();
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    _midnight = Timer(tomorrow.difference(now), () {
      if (mounted) {
        setState(() {});
        _schedule();
      }
    });
  }

  @override
  void didUpdateWidget(ManagementOverview oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.asOf != widget.asOf) _schedule();
    if (oldWidget.store != widget.store) {
      _showConflicts = false;
    }
  }

  @override
  void dispose() {
    _midnight?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      if (!ManagementOverview.allowed(store)) return const SizedBox.shrink();
      final clinic = store.clinic;
      final day = today;
      final visits = clinic.on(day);
      final active = visits.where((v) => v.stage != Stage.cancelled).toList();
      final staff = _workload(clinic, active, branchCoverage(clinic, day));
      final revenue = _finance(BranchBalances(clinic, day));
      final alerts = _operations(clinic, day);
      final review = _reviews(ClinicPriorities(clinic, day, includeHR: true));
      final due = _deadlines(day);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr('Management dashboard'),
            style: title(MediaQuery.sizeOf(context).width < 600 ? 24 : 29),
          ),
          const SizedBox(height: 6),
          Text(
            '${store.branchName}   ·   ${displayDate(day, "EEEE, d MMMM yyyy")}',
            style: caption,
          ),
          const SizedBox(height: 18),
          _flow(active, visits.length - active.length),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, box) {
              if (box.maxWidth < 820) {
                return Column(
                  spacing: 16,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [review, staff, revenue, alerts, due],
                );
              }
              return Row(
                spacing: 16,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    flex: 7,
                    child: Column(
                      spacing: 16,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [staff, review, due],
                    ),
                  ),
                  Expanded(
                    flex: 5,
                    child: Column(
                      spacing: 16,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [revenue, alerts],
                    ),
                  ),
                ],
              );
            },
          ),
        ],
      );
    },
  );

  Widget _flow(List<Visit> visits, int cancelled) {
    final counts = [
      (
        _t('Booked', 'Захиалсан'),
        visits.where((v) => v.stage == Stage.booked).length,
        const Color(0xff99baff),
      ),
      (
        _t('Waiting', 'Хүлээж буй'),
        visits.where((v) => v.stage == Stage.arrived && !v.inTreatment).length,
        const Color(0xffffca83),
      ),
      (
        _t('In treatment', 'Эмчилгээ хийж буй'),
        visits.where((v) => v.inTreatment).length,
        const Color(0xffb8a6ff),
      ),
      (
        _t('Completed', 'Дууссан'),
        visits.where((v) => v.stage == Stage.finished).length,
        const Color(0xff72e6cb),
      ),
    ];
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: Color(0xff172e50),
        borderRadius: panelRadius,
      ),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 16,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '${_t("Today’s visits", "Өнөөдрийн үзлэг")}  ${visits.length}',
                  style: title(20).copyWith(color: Colors.white),
                ),
                Text(
                  '${_t("Cancelled", "Цуцалсан")}  $cancelled',
                  style: caption.copyWith(color: Colors.white70),
                ),
              ],
            ),
            const SizedBox(height: 18),
            ClipRRect(
              borderRadius: corner,
              child: SizedBox(
                height: 10,
                child: Row(
                  children: [
                    if (visits.isEmpty)
                      const Expanded(child: ColoredBox(color: Colors.white24))
                    else
                      for (final (_, count, color) in counts)
                        if (count > 0)
                          Expanded(
                            flex: count,
                            child: ColoredBox(
                              color: color,
                              child: const SizedBox.expand(),
                            ),
                          ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 24,
              runSpacing: 8,
              children: [
                for (final (label, count, color) in counts)
                  Text(
                    '●  $label  $count',
                    style: caption.copyWith(
                      fontWeight: FontWeight.w600,
                      color: color,
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _workload(
    Clinic clinic,
    List<Visit> visits,
    Map<String, DoctorPlan> plans,
  ) {
    final present = clinic
        .rows('attendance')
        .where((r) => r['outAt'] == null)
        .toList();
    final clockedIn = present.map((r) => r['dentist']).toSet();
    final rows = [
      for (final doctor in clinic.doctors)
        _Load(
          doctor.name,
          visits.where((v) => v.dentist == doctor.id).toList(),
          plans[doctor.id] ?? const DoctorPlan(),
          clockedIn.contains(doctor.id),
        ),
    ]..sort((a, b) => b.booked.compareTo(a.booked));
    final warnings = rows.fold<int>(0, (total, row) => total + row.conflicts);
    final filtered = _showConflicts;
    final visible = rows.where((r) => !filtered || r.conflicts > 0);
    return _section(Icons.groups_2_outlined, _t('Doctor workload', 'Эмчийн ачаалал'), [
      Wrap(
        spacing: 14,
        runSpacing: 6,
        children: [
          Text('${tr("Clocked in")}  ${present.length}', style: caption),
          Text(
            '${_t("Planned shifts", "Төлөвлөсөн ээлж")}  ${rows.where((r) => r.plan.shift != null).length}',
            style: caption,
          ),
          Text(
            '${_t("With leave", "Чөлөөтэй")}  ${rows.where((r) => r.plan.leave != null).length}',
            style: caption,
          ),
        ],
      ),
      if (warnings > 0 || filtered)
        Align(
          alignment: Alignment.centerLeft,
          child: FilterChip(
            label: Text(
              '${_t("Uncovered bookings", "Ээлжгүй цаг захиалга")}  $warnings',
            ),
            selected: filtered,
            onSelected: (value) => setState(() => _showConflicts = value),
          ),
        ),
      if (visible.isEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text(
            filtered
                ? _t(
                    'All active bookings have cover.',
                    'Бүх захиалга ээлжийн хуваарьтай таарч байна.',
                  )
                : _t('No doctors listed', 'Эмч бүртгэлгүй байна'),
            style: caption,
          ),
        ),
      for (final row in visible) ...[
        const Divider(height: 26),
        Row(
          children: [
            ClinicAvatar(row.name, size: 32),
            const SizedBox(width: 10),
            Expanded(child: Text(row.name, style: title(15))),
            if (row.present)
              Tooltip(
                message: tr('Clocked in'),
                child: const Icon(
                  Icons.check_circle_rounded,
                  color: _green,
                  size: 18,
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 14,
          runSpacing: 4,
          children: [
            Text(
              '${_t("Visits", "Үзлэг")}  ${row.visits.length}',
              style: caption,
            ),
            Text(
              '${_t("Booked time", "Захиалсан хугацаа")}  ${_hours(row.booked)}',
              style: caption,
            ),
            Text(
              '${_t("Available hours", "Ажиллах хугацаа")}  ${_hours(row.plan.coveredMinutes)}',
              style: caption,
            ),
          ],
        ),
        if (row.plan.coveredMinutes > 0)
          Padding(
            padding: const EdgeInsets.only(top: 9),
            child: LinearProgressIndicator(
              value: (row.booked / row.plan.coveredMinutes).clamp(0, 1),
              minHeight: 6,
              borderRadius: corner,
              color: row.booked > row.plan.coveredMinutes ? _amber : _green,
              backgroundColor: line,
            ),
          ),
        if (row.plan.leave != null || row.conflicts > 0)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              [
                if (row.plan.leave case final RosterPeriod leave)
                  leave.fullDay
                      ? _t('Full-day leave', 'Бүтэн өдрийн чөлөө')
                      : '${_t("Leave", "Чөлөө")} ${_hours(leave.start)}–${_hours(leave.end)}',
                if (row.conflicts > 0)
                  '${_t("Check coverage", "Ээлжийг шалгах")}  ${row.conflicts}',
              ].join('   ·   '),
              style: caption.copyWith(color: _amber),
            ),
          ),
      ],
    ]);
  }

  Widget _finance(BranchBalances data) => _section(
    Icons.account_balance_wallet_outlined,
    _t('Payments & balances', 'Төлбөр ба үлдэгдэл'),
    [
      _line(
        _t('Collected today', 'Өнөөдрийн орлого'),
        money(data.collectedToday),
        color: _green,
      ),
      _line(
        _t('Invoiced today', 'Өнөөдрийн нэхэмжлэх'),
        money(data.billedToday),
      ),
      const Divider(height: 18),
      _line(tr('Outstanding'), money(data.outstanding)),
      _line(
        _t('Overdue installments', 'Хугацаа хэтэрсэн төлбөр'),
        money(data.overdue),
        alert: data.overdue > 0,
      ),
    ],
  );

  Widget _reviews(ClinicPriorities p) => _section(
    Icons.pending_actions_outlined,
    _t('Care & workforce review', 'Тусламж ба ажилтны хяналт'),
    [
      _line(_t('Open requests', 'Нээлттэй ажил'), '${p.open}'),
      _line(_t('Due today', 'Өнөөдөр дуусах'), '${p.dueToday}'),
      _line(
        _t('Overdue requests', 'Хугацаа хэтэрсэн ажил'),
        '${p.lateCount}',
        alert: p.lateCount > 0,
      ),
      const Divider(height: 18),
      _line(
        _t('Pending leave decisions', 'Чөлөөний хүсэлт'),
        '${p.leave}',
        alert: p.leave > 0,
      ),
      _line(
        _t('Staff with renewal alerts', 'Сунгалт шалгах ажилтан'),
        '${p.renewals}',
        alert: p.renewals > 0,
      ),
    ],
  );

  Widget _operations(Clinic clinic, DateTime day) {
    final stock = clinic.rows('stock');
    final low = stock.where(lowLot).length;
    final expired = stock
        .where(
          (r) => r['quantity'] > 0 && _day(r['expiry'])?.isBefore(day) == true,
        )
        .length;
    final open = clinic.rows('lab').where(labOpen);
    final late = open
        .where((r) => _day(r['due'])?.isBefore(day) == true)
        .length;
    return _section(
      Icons.inventory_2_outlined,
      _t('Stock & laboratory', 'Агуулах ба лаборатори'),
      [
        _line(tr('Low stock'), '$low', alert: low > 0),
        _line(
          _t('Expired lots on hand', 'Үлдэгдэлтэй хугацаа дууссан цуврал'),
          '$expired',
          alert: expired > 0,
        ),
        const Divider(height: 18),
        _line(tr('Open cases'), '${open.length}'),
        _line(
          _t('Late lab orders', 'Хугацаа хэтэрсэн захиалга'),
          '$late',
          alert: late > 0,
        ),
      ],
    );
  }

  Widget _deadlines(DateTime day) {
    final reports = [
      for (final annual in [false, true]) upcomingReport(day, annual: annual),
    ]..sort((a, b) => a.due.compareTo(b.due));
    return _section(
      Icons.event_note_outlined,
      _t('Tailan deadlines', 'Тайлан хүргүүлэх өдөр'),
      [
        for (final period in reports)
          _line(
            '${period.annual ? _t("Annual", "Жилийн") : _t("Monthly", "Сарын")} · ${period.key}',
            displayDate(period.due),
            alert: period.due == day,
          ),
      ],
    );
  }
}

class _Load {
  _Load(this.name, this.visits, this.plan, this.present);
  final String name;
  final List<Visit> visits;
  final DoctorPlan plan;
  final bool present;
  late final booked = visits.fold<int>(0, (sum, v) => sum + v.minutes);
  late final conflicts = visits
      .where(
        (v) => v.stage != Stage.finished && plan.check(v) != Coverage.scheduled,
      )
      .length;
}

Widget _section(IconData icon, String heading, List<Widget> body) => panel(
  Padding(
    padding: const EdgeInsets.all(18),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Icon(icon, size: 21, color: actionColor),
            const SizedBox(width: 9),
            Expanded(child: Text(heading, style: title(17))),
          ],
        ),
        const SizedBox(height: 14),
        ...body,
      ],
    ),
  ),
);

Widget _line(
  String label,
  String value, {
  bool alert = false,
  Color color = ink,
}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 6),
  child: Wrap(
    alignment: WrapAlignment.spaceBetween,
    spacing: 14,
    runSpacing: 4,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      Text(label, style: caption),
      Text(
        value,
        style: title(
          15,
        ).copyWith(color: alert ? _amber : color, fontFeatures: tabular),
      ),
    ],
  ),
);
