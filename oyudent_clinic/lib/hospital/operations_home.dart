import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../records.dart' show money;
import 'care_model.dart' show careTotal;
import 'hub.dart';
import 'supplies_model.dart';

/// Each operational role sees one task list from the current branch snapshot.
class OperationsHome extends StatelessWidget {
  const OperationsHome({super.key, required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) {
    if (store.portalPatient != null) return const SizedBox.shrink();
    return switch (store.session?.role) {
      'billing' when Module.billing.allowed(store) => _billing(context),
      'lab' when Module.laboratory.allowed(store) => _lab(context),
      'stock' when Module.inventory.allowed(store) => _stock(context),
      _ => const SizedBox.shrink(),
    };
  }

  Widget _billing(BuildContext context) {
    final clinic = store.clinic;
    final invoices = clinic.rows('invoices');
    final payments = clinic.rows('payments');
    final balances = <int, int>{};
    for (final row in invoices) {
      final id = row['patient'] as int;
      balances[id] = (balances[id] ?? 0) + (row['amount'] as int);
    }
    for (final row in payments) {
      final id = row['patient'] as int;
      balances[id] = (balances[id] ?? 0) - (row['amount'] as int);
    }
    final due = clinic.patients.where((p) => (balances[p.id] ?? 0) > 0).toList()
      ..sort((a, b) => balances[b.id]!.compareTo(balances[a.id]!));
    final invoiced = careTotal(invoices), paid = careTotal(payments);
    return _board(
      context,
      heading: isMongolian ? 'Төлбөр тооцооны самбар' : 'Billing dashboard',
      module: Module.billing,
      metrics: [
        (tr('Outstanding'), money(invoiced - paid)),
        (tr('Invoiced'), money(invoiced)),
        (tr('Paid'), money(paid)),
      ],
      listTitle: isMongolian
          ? 'Төлбөрийн үлдэгдэлтэй үйлчлүүлэгчид'
          : 'Patient balances',
      empty: isMongolian
          ? 'Төлбөрийн үлдэгдэл байхгүй.'
          : 'No outstanding balances.',
      rows: due.map(
        (p) => _row(
          p.name,
          p.chart,
          money(balances[p.id]!),
          onTap: () =>
              openModule(context, store, Module.billing, patientId: p.id),
        ),
      ),
    );
  }

  Widget _lab(BuildContext context) {
    final today = dayOf(DateTime.now());
    final orders = store.clinic.rows('lab').where(labOpen).toList()
      ..sort((a, b) => (a['due'] as String).compareTo(b['due']));
    bool overdue(SupplyRow order) =>
        DateTime.parse(order['due']).isBefore(today);
    return _board(
      context,
      heading: isMongolian ? 'Лабораторийн самбар' : 'Laboratory dashboard',
      module: Module.laboratory,
      metrics: [
        (tr('Open cases'), orders.length),
        (
          tr('In production'),
          orders.where((o) => o['stage'] == 'In production').length,
        ),
        (tr('Overdue'), orders.where(overdue).length),
      ],
      listTitle: isMongolian
          ? 'Хугацаагаар эрэмбэлсэн захиалгууд'
          : 'Orders by due date',
      empty: isMongolian ? 'Идэвхтэй захиалга байхгүй.' : 'No open orders.',
      rows: orders.map((order) {
        final patient = store.clinic.person(order['patient']);
        return _row(
          "${labNumber(order)}  ·  ${order['work']}",
          "${patient.chart}  ·  ${patient.name}  ·  ${tr(order['stage'])}",
          "${tr(overdue(order) ? 'Overdue' : 'Due date')}  ${displayDate(DateTime.parse(order['due']))}",
          warning: overdue(order),
          onTap: () => openModule(
            context,
            store,
            Module.laboratory,
            patientId: patient.id,
          ),
        );
      }),
    );
  }

  Widget _stock(BuildContext context) {
    final today = DateTime.now();
    final lots = store.clinic.rows('stock');
    bool expired(SupplyRow lot) => expiredLot(lot, today);
    bool soon(SupplyRow lot) => expiresSoon(lot, today);
    final alerts =
        lots.where((lot) => lowLot(lot) || expired(lot) || soon(lot)).toList()
          ..sort((a, b) => (a['expiry'] as String).compareTo(b['expiry']));
    return _board(
      context,
      heading: isMongolian ? 'Агуулахын самбар' : 'Inventory dashboard',
      module: Module.inventory,
      metrics: [
        (tr('Low stock'), lots.where(lowLot).length),
        (tr('Expires soon'), lots.where(soon).length),
        (tr('Expired'), lots.where(expired).length),
      ],
      listTitle: isMongolian ? 'Шалгах цувралууд' : 'Lots to review',
      empty: isMongolian ? 'Шалгах цуврал байхгүй.' : 'No lots need review.',
      rows: alerts.map((lot) {
        final unit = isMongolian && lot['unit'] == 'unit'
            ? 'нэгж'
            : lot['unit'];
        return _row(
          "${lot['material']}  ·  ${tr('Lot')} ${lot['lot']}",
          "${tr('Expires')} ${displayDate(DateTime.parse(lot['expiry']))}  ·  ${lot['quantity']} $unit",
          [
            if (expired(lot))
              tr('Expired')
            else if (soon(lot))
              tr('Expires soon'),
            if (lowLot(lot))
              tr(lot['quantity'] == 0 ? 'Out of stock' : 'Low stock'),
          ].join('  ·  '),
          warning: expired(lot) || lot['quantity'] == 0,
        );
      }),
    );
  }

  Widget _board(
    BuildContext context, {
    required String heading,
    required Module module,
    required List<(String, Object)> metrics,
    required String listTitle,
    required String empty,
    required Iterable<Widget> rows,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 16,
        runSpacing: 14,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                heading,
                style: title(MediaQuery.sizeOf(context).width < 600 ? 24 : 29),
              ),
              const SizedBox(height: 6),
              Text(
                '${store.branchName}  ·  ${displayDate(DateTime.now(), "EEEE, d MMMM yyyy")}',
                style: caption,
              ),
            ],
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                onPressed: () => openModule(context, store, module),
                icon: Icon(module.icon, size: 18),
                label: Text(
                  tr(module == Module.laboratory ? 'Dental lab' : module.label),
                ),
              ),
              if (module == Module.billing && Module.portal.allowed(store))
                OutlinedButton.icon(
                  onPressed: () => openModule(context, store, Module.portal),
                  icon: Icon(Module.portal.icon, size: 18),
                  label: Text(tr(Module.portal.label)),
                ),
            ],
          ),
        ],
      ),
      const SizedBox(height: 22),
      panel(
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
          child: Wrap(
            spacing: 24,
            runSpacing: 16,
            alignment: WrapAlignment.spaceBetween,
            children: [
              for (final (label, value) in metrics)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: caption),
                    const SizedBox(height: 4),
                    Text(
                      '$value',
                      style: title(22).copyWith(fontFeatures: tabular),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 24),
      Text('$listTitle  ·  ${rows.length}', style: title(18)),
      const SizedBox(height: 12),
      _Queue(key: ValueKey((store, module)), rows: rows, empty: empty),
    ],
  );

  Widget _row(
    String name,
    String detail,
    String status, {
    bool warning = false,
    VoidCallback? onTap,
  }) => InkWell(
    onTap: onTap,
    overlayColor: actionOverlay(),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      child: Row(
        children: [
          Expanded(
            child: Wrap(
              spacing: 12,
              runSpacing: 6,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: title(15)),
                    const SizedBox(height: 4),
                    Text(detail, style: caption),
                  ],
                ),
                Text(
                  status,
                  style: title(14).copyWith(
                    fontFeatures: tabular,
                    color: warning ? const Color(0xffa63e34) : ink,
                  ),
                ),
              ],
            ),
          ),
          if (onTap != null) ...[
            const SizedBox(width: 10),
            const Icon(Icons.chevron_right_rounded, color: muted, size: 20),
          ],
        ],
      ),
    ),
  );
}

/// The surrounding dashboard scrolls as one page. Build long queues in batches.
class _Queue extends StatefulWidget {
  const _Queue({super.key, required this.rows, required this.empty});
  final Iterable<Widget> rows;
  final String empty;

  @override
  State<_Queue> createState() => _QueueState();
}

class _QueueState extends State<_Queue> {
  static const batch = 12;
  int limit = batch;

  @override
  Widget build(BuildContext context) => panel(
    Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.rows.isEmpty)
          Padding(
            padding: const EdgeInsets.all(18),
            child: Text(widget.empty, style: caption),
          ),
        for (final (index, row) in widget.rows.take(limit).indexed) ...[
          if (index > 0) const Divider(height: 1, color: line),
          row,
        ],
        if (widget.rows.length > limit) ...[
          const Divider(height: 1, color: line),
          TextButton(
            onPressed: () => setState(() => limit += batch),
            child: Text(isMongolian ? 'Нэмж харуулах' : 'Show more'),
          ),
        ],
      ],
    ),
  );
}
