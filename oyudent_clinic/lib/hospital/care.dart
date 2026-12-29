import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../forms.dart' show errorLine, gap, message;
import '../records.dart';
import 'care_model.dart';

part 'care_forms.dart';

String _date(String raw, {bool time = false}) {
  final date = DateTime.parse(raw).toLocal();
  return displayDate(date, time ? 'd MMM y, HH:mm' : 'd MMM y');
}

String _doctor(Clinic c, String id) =>
    c.doctors.where((d) => d.id == id).firstOrNull?.name ?? id;

Widget _stack(List<Widget> children) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  mainAxisSize: MainAxisSize.min,
  children: children,
);

Widget _pair(Widget left, Widget right) => Wrap(
  alignment: WrapAlignment.spaceBetween,
  crossAxisAlignment: WrapCrossAlignment.center,
  spacing: 10,
  runSpacing: 8,
  children: [left, right],
);

Widget _card(List<Widget> children) =>
    panel(Padding(padding: const EdgeInsets.all(18), child: _stack(children)));

Widget _badge(String label, {bool warning = false}) => DecoratedBox(
  decoration: BoxDecoration(
    color: warning ? const Color(0xffffedcf) : actionTint,
    borderRadius: BorderRadius.circular(8),
  ),
  child: Padding(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    child: Text(
      label,
      style: TextStyle(
        color: warning ? const Color(0xff795215) : actionColor,
        fontWeight: FontWeight.w600,
        fontSize: 13,
      ),
    ),
  ),
);

Widget _action(String label, IconData icon, VoidCallback onTap) =>
    FilledButton.icon(
      onPressed: onTap,
      icon: Icon(icon, size: 18),
      label: Text(label),
    );

Widget _amount(int value) => Text(
  money(value),
  style: const TextStyle(
    color: actionColor,
    fontWeight: FontWeight.w700,
    fontSize: 16,
  ),
);

Widget _costLine(String label, int amount, {Widget? action}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 5),
  child: Row(
    children: [
      Expanded(child: Text(label)),
      const SizedBox(width: 8),
      Expanded(
        child: Align(alignment: Alignment.centerRight, child: _amount(amount)),
      ),
      ?action,
    ],
  ),
);

Widget _phases(List<CareRow> rows, {void Function(CareRow)? remove}) {
  final phases = rows.map((r) => r['phase'] as int).toSet().toList()..sort();
  return _stack([
    for (final phase in phases) ...[
      const Divider(height: 24, color: line),
      _pair(
        Text(
          isMongolian ? '$phase-р үе шат' : 'Phase $phase',
          style: title(16),
        ),
        Text(
          money(careTotal(rows.where((r) => r['phase'] == phase))),
          style: caption,
        ),
      ),
      for (final row in rows.where((r) => r['phase'] == phase))
        _costLine(
          '${tr('Tooth')} ${row['tooth']} · ${serviceName(row['service'])}',
          row['amount'],
          action: remove == null
              ? null
              : IconButton(
                  icon: const Icon(Icons.close, size: 18),
                  tooltip: isMongolian
                      ? "${row['tooth']}-р шүдний «${serviceName(row['service'])}» үйлчилгээг хасах"
                      : 'Remove tooth ${row['tooth']} · ${row['service']}',
                  onPressed: () => remove(row),
                ),
        ),
    ],
  ]);
}

abstract class _PatientSection extends StatelessWidget {
  const _PatientSection({
    super.key,
    required this.store,
    required this.patientId,
  });
  final ClinicStore store;
  final int patientId;
  String get scope;
  Widget section(BuildContext context, Clinic clinic);
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final assigned = store.portalPatient;
      if (!store.can(scope) ||
          (assigned != null && (scope != 'portal' || assigned != patientId))) {
        return Text(tr('This view is unavailable for this account.'));
      }
      final clinic = store.clinic;
      if (!clinic.patients.any((p) => p.id == patientId)) {
        return Text(tr('Select a patient to continue.'));
      }
      return section(context, clinic);
    },
  );
}

class TreatmentPlans extends _PatientSection {
  const TreatmentPlans({
    super.key,
    required super.store,
    required super.patientId,
  });
  @override
  String get scope => 'care';

  @override
  Widget section(BuildContext context, Clinic clinic) {
    final plans = clinic.forPatient('plans', patientId).reversed;
    final invoiced = clinic
        .forPatient('invoices', patientId)
        .map((r) => r['plan'])
        .toSet();
    return _stack([
      _pair(
        Text(
          isMongolian
              ? "${plans.length} төлөвлөгөө · ${plans.where((p) => p['status'] == 'approved').length} баталсан"
              : '${plans.length} ${plans.length == 1 ? "plan" : "plans"} · ${plans.where((p) => p['status'] == 'approved').length} approved',
          style: caption,
        ),
        _action(
          tr('New plan'),
          Icons.add,
          () => _planEditor(context, store, patientId),
        ),
      ),
      gap,
      if (plans.isEmpty)
        _card([
          Text(tr('Build a plan by tooth'), style: title(20)),
          gap,
          Text(
            tr(
              'Choose teeth and services for each phase. Review the estimate before issuing an invoice.',
            ),
            style: caption,
          ),
        ]),
      for (final plan in plans) ...[
        _card([
          _planSummary(clinic, plan),
          _phases(careItems(plan, 'lines')),
          const Divider(height: 22, color: line),
          _pair(
            Text(tr('Estimated total'), style: title(16)),
            _amount(plan['amount']),
          ),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(tr('Approval history')),
            children: [
              for (final e in careItems(plan, 'history').reversed)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    "${tr(e['event'])} · ${money(e['amount'] ?? plan['amount'])}",
                  ),
                  subtitle: Text(
                    "${e['actor'] == 'Local demo' ? tr('Local demo') : e['actor']} · ${_date(e['date'], time: true)}${(e['note'] ?? '').isEmpty ? '' : '\n${e['note']}'}",
                  ),
                ),
            ],
          ),
          if (plan['status'] != 'approved')
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton(
                  onPressed: () =>
                      _planEditor(context, store, patientId, plan: plan),
                  child: Text(
                    plan['status'] == 'draft'
                        ? tr('Edit draft')
                        : tr('Revise plan'),
                  ),
                ),
                if (plan['status'] == 'draft') ...[
                  TextButton(
                    onPressed: () => _review(context, store, plan, false),
                    child: Text(tr('Decline')),
                  ),
                  _action(
                    tr('Approve plan'),
                    Icons.check,
                    () => _review(context, store, plan, true),
                  ),
                ],
              ],
            )
          else if (invoiced.contains(plan['id']))
            Text(tr('Invoice issued'), style: caption)
          else if (store.can('billing') && plan['amount'] > 0)
            Align(
              alignment: Alignment.centerLeft,
              child: _action(
                tr('Create invoice'),
                Icons.receipt_long_outlined,
                () => _issue(context, store, patientId, initialPlan: plan),
              ),
            ),
        ]),
        gap,
      ],
    ]);
  }
}

Widget _planSummary(Clinic c, CareRow plan) => _stack([
  _pair(
    Text(plan['title'], style: title(20)),
    _badge(switch (plan['status']) {
      'approved' => tr('Approved'),
      'declined' => tr('Declined'),
      _ => tr('Draft'),
    }, warning: plan['status'] == 'declined'),
  ),
  const SizedBox(height: 6),
  Text(
    "${tr('Plan')} #${plan['id']}  ·  ${_doctor(c, plan['dentist'])}  ·  ${_date(plan['date'])}",
    style: caption,
  ),
]);

Widget _balance(int invoiced, int paid) => Container(
  padding: const EdgeInsets.all(20),
  decoration: BoxDecoration(
    color: ink,
    borderRadius: BorderRadius.circular(16),
  ),
  child: Wrap(
    spacing: 28,
    runSpacing: 16,
    alignment: WrapAlignment.spaceBetween,
    children: [
      for (final item in [
        ('Outstanding', invoiced - paid),
        ('Invoiced', invoiced),
        ('Received', paid),
      ])
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(tr(item.$1), style: const TextStyle(color: Color(0xffc4d6e5))),
            const SizedBox(height: 5),
            Text(
              money(item.$2),
              style: title(23).copyWith(
                color: item.$1 == 'Outstanding'
                    ? const Color(0xffabede0)
                    : Colors.white,
              ),
            ),
          ],
        ),
    ],
  ),
);

class Billing extends _PatientSection {
  const Billing({super.key, required super.store, required super.patientId});
  @override
  String get scope => 'billing';
  @override
  Widget section(BuildContext context, Clinic clinic) {
    final invoices = clinic.forPatient('invoices', patientId);
    final paid = clinic.forPatient('payments', patientId);
    return _stack([
      _balance(careTotal(invoices), careTotal(paid)),
      gap,
      _pair(
        Text(tr('Invoices'), style: title(20)),
        _action(
          tr('New invoice'),
          Icons.add,
          () => _issue(context, store, patientId),
        ),
      ),
      gap,
      if (invoices.isEmpty)
        _card([
          Text(
            tr(
              'Issue an invoice from an approved plan or add a separate charge.',
            ),
          ),
        ]),
      for (final invoice in invoices.reversed) ...[
        _invoiceCard(
          clinic,
          invoice,
          pay: () => _payment(context, store, invoice),
        ),
        gap,
      ],
    ]);
  }
}

Widget _invoiceCard(Clinic c, CareRow invoice, {VoidCallback? pay}) {
  final payments = c.paymentsFor(invoice);
  final total = invoice['amount'] as int;
  final paid = careTotal(payments);
  final balance = total - paid;
  final schedule = remainingSchedule(invoice, paid);
  final next = schedule.where((row) => row['balance'] > 0).firstOrNull;
  final overdue =
      next != null &&
      DateTime.parse(next['due']).isBefore(dayOf(DateTime.now()));
  return _card([
    _pair(
      Text("${tr('Invoice')} #${invoice['id']}", style: title(19)),
      _badge(
        balance == 0
            ? tr('Paid')
            : overdue
            ? tr('Overdue')
            : paid > 0
            ? tr('Part paid')
            : tr('Unpaid'),
        warning: overdue,
      ),
    ),
    const SizedBox(height: 5),
    Text(
      "${invoice['description']} · ${_doctor(c, invoice['dentist'])} · ${_date(invoice['date'])}",
      style: caption,
    ),
    if (invoice['plan'] != null)
      ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: Text("${tr('Plan')} #${invoice['plan']} · ${tr('Services')}"),
        children: [_phases(careItems(invoice, 'lines'))],
      ),
    gap,
    ClipRRect(
      borderRadius: BorderRadius.circular(4),
      child: LinearProgressIndicator(
        minHeight: 7,
        value: total == 0 ? 0 : paid / total,
        backgroundColor: line,
        color: actionColor,
      ),
    ),
    const SizedBox(height: 8),
    _pair(
      Text(
        isMongolian
            ? 'Нийт ${money(total)} · Төлсөн ${money(paid)}'
            : '${money(paid)} received of ${money(total)}',
        style: caption,
      ),
      _amount(balance),
    ),
    if (next != null)
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text(
          isMongolian
              ? "${_date(next['due'])} гэхэд төлөх дүн · ${money(next['balance'])}"
              : "${money(next['balance'])} due ${_date(next['due'])}",
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
    if (schedule.length > 1)
      ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: Text(
          isMongolian
              ? '${schedule.length} сарын төлбөрийн хуваарь'
              : '${schedule.length} monthly installments',
        ),
        children: [
          for (final row in schedule)
            _costLine(
              "${_date(row['due'])} · ${row['balance'] == 0
                  ? tr('Paid')
                  : row['balance'] == row['amount']
                  ? tr('Due')
                  : tr('Remaining')}",
              row['balance'] == 0 ? row['amount'] : row['balance'],
            ),
        ],
      ),
    if (payments.isNotEmpty) ...[
      const Divider(color: line, height: 24),
      Text(tr('Payments'), style: title(16)),
      for (final row in payments.reversed)
        _costLine(
          "${_date(row['date'], time: true)} · ${tr(row['method'])}${pay != null && (row['reference'] ?? '').isNotEmpty ? ' · ${row['reference']}' : ''}",
          row['amount'],
        ),
    ],
    if (balance > 0 && pay != null) ...[
      gap,
      Align(
        alignment: Alignment.centerLeft,
        child: _action(tr('Record payment'), Icons.add_card, pay),
      ),
    ],
  ]);
}

class PatientPortal extends _PatientSection {
  const PatientPortal({
    super.key,
    required super.store,
    required super.patientId,
  });
  @override
  String get scope => 'portal';
  @override
  Widget section(BuildContext context, Clinic clinic) {
    final patient = clinic.person(patientId);
    final invoices = clinic.forPatient('invoices', patientId);
    final paid = clinic.forPatient('payments', patientId);
    final plans = clinic
        .forPatient('plans', patientId)
        .where((p) => p['status'] == 'approved')
        .toList();
    final reminders = clinic.forPatient('reminders', patientId)
      ..sort((a, b) => (a['due'] as String).compareTo(b['due']));
    final visits = clinic.visits.where((v) => v.patient == patientId).toList()
      ..sort((a, b) => a.start.compareTo(b.start));
    final upcoming = visits
        .where(
          (v) =>
              v.stage == Stage.arrived ||
              (v.stage == Stage.booked && !v.end.isBefore(DateTime.now())),
        )
        .toList();
    final past = visits.where((v) => !upcoming.contains(v)).toList().reversed;
    Widget appointment(Visit v) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: _stack([
        _pair(
          Text(serviceName(v.service), style: title(16)),
          StatusTag(v.stage),
        ),
        Text(
          '${_date(v.start.toIso8601String(), time: true)} · ${_doctor(clinic, v.dentist)} · ${v.minutes} ${tr('min')}',
          style: caption,
        ),
      ]),
    );
    return _stack([
      Text('${patient.name}  ·  ${patient.chart}', style: title(20)),
      gap,
      _balance(careTotal(invoices), careTotal(paid)),
      gap,
      _card([
        Text(tr('Upcoming appointments'), style: title(19)),
        if (upcoming.isEmpty)
          Padding(
            padding: EdgeInsets.only(top: 10),
            child: Text(tr('No upcoming appointments.'), style: caption),
          ),
        ...upcoming.map(appointment),
        if (past.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(tr('Appointment history')),
            children: past.map(appointment).toList(),
          ),
      ]),
      gap,
      _card([
        _pair(
          Text(tr('Reminders'), style: title(19)),
          store.portalPatient == null
              ? OutlinedButton.icon(
                  onPressed: () => _reminder(context, store, patientId),
                  icon: const Icon(Icons.add_alert_outlined, size: 18),
                  label: Text(tr('Add reminder')),
                )
              : const SizedBox.shrink(),
        ),
        if (reminders.isEmpty) Text(tr('No reminders.'), style: caption),
        for (final item in reminders) ...[
          const Divider(height: 20, color: line),
          Text(_date(item['due']), style: caption),
          Text(item['message']),
        ],
      ]),
      gap,
      _card([
        Text(tr('Approved treatment plans'), style: title(19)),
        if (plans.isEmpty) Text(tr('No approved plans.'), style: caption),
        for (final plan in plans.reversed)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(plan['title']),
            subtitle: Text(money(plan['amount'])),
            children: [_phases(careItems(plan, 'lines'))],
          ),
      ]),
      gap,
      Text(tr('Invoices and payments'), style: title(20)),
      gap,
      if (invoices.isEmpty) Text(tr('No invoices.'), style: caption),
      for (final invoice in invoices.reversed) ...[
        _invoiceCard(clinic, invoice),
        gap,
      ],
    ]);
  }
}
