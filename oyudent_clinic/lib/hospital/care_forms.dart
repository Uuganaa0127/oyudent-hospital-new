part of 'care.dart';

Future<void> _editor(
  BuildContext context,
  ClinicStore store,
  int patient, {
  required String scope,
  required String heading,
  required String action,
  required List<Widget> Function(BuildContext, StateSetter) fields,
  required Clinic Function(Clinic) save,
}) async {
  final opened = store.clinic;
  final person = opened.person(patient);
  bool saving = false;
  String? error;
  final success = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (_) => StatefulBuilder(
      builder: (ctx, set) {
        Future<void> submit() async {
          if (saving) return;
          set(() {
            saving = true;
            error = null;
          });
          try {
            await store.update((clinic) {
              if (!store.can(scope) ||
                  store.portalPatient != null ||
                  !identical(clinic, opened)) {
                throw const FormatException(
                  'The record or access changed. Close and reopen this form.',
                );
              }
              return save(clinic);
            });
            if (ctx.mounted) Navigator.pop(ctx, true);
          } catch (e) {
            if (ctx.mounted) {
              set(() {
                saving = false;
                error = message(e);
              });
            }
          }
        }

        return PopScope(
          canPop: !saving,
          child: Dialog(
            insetPadding: const EdgeInsets.symmetric(
              horizontal: 14,
              vertical: 18,
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(heading, style: title(22)),
                    Text('${person.name} · ${person.chart}', style: caption),
                    gap,
                    Flexible(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: AbsorbPointer(
                          absorbing: saving,
                          child: _stack(fields(ctx, set)),
                        ),
                      ),
                    ),
                    errorLine(error),
                    const Divider(color: line, height: 25),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        TextButton(
                          onPressed: saving ? null : () => Navigator.pop(ctx),
                          child: Text(tr('Cancel')),
                        ),
                        FilledButton(
                          onPressed: saving ? null : submit,
                          child: Text(saving ? tr('Saving…') : action),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    ),
  );
  if (success == true && context.mounted) {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(
        content: Text('$heading · ${tr('Saved')}'),
        duration: const Duration(seconds: 2),
      ),
    );
  }
}

Widget _choice<T>(
  String label,
  T? value,
  Map<T, String> choices,
  ValueChanged<T> change,
) => DropdownButtonFormField<T>(
  initialValue: value,
  isExpanded: true,
  decoration: InputDecoration(labelText: label),
  items: [
    for (final pair in choices.entries)
      DropdownMenuItem(
        value: pair.key,
        child: Text(pair.value, overflow: TextOverflow.ellipsis),
      ),
  ],
  onChanged: (selected) {
    if (selected != null) change(selected);
  },
);

Widget _doctorChoice(Clinic c, String? dentist, ValueChanged<String> change) =>
    _choice(tr('Dentist'), dentist, {
      for (final d in c.doctors) d.id: d.name,
    }, change);

Widget _number(
  String label,
  int? value,
  ValueChanged<int?> change, {
  Key? key,
}) => TextFormField(
  key: key,
  initialValue: value?.toString(),
  keyboardType: TextInputType.number,
  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
  decoration: InputDecoration(labelText: label),
  onChanged: (s) => change(int.tryParse(s)),
);

Widget _when(
  BuildContext context,
  String label,
  DateTime date,
  ValueChanged<DateTime> change,
) => OutlinedButton.icon(
  icon: const Icon(Icons.event_outlined, size: 18),
  label: Text('$label · ${displayDate(date, 'd MMM y')}'),
  onPressed: () async {
    final result = await showDatePicker(
      context: context,
      initialDate: date,
      firstDate: DateTime(2000),
      lastDate: DateTime(2200),
    );
    if (context.mounted && result != null) change(result);
  },
);

Widget permanentToothSelector(Set<int> selected, ValueChanged<int> toggle) {
  Widget quadrantButtons(int q) => Row(
    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
    children: [
      for (int i = 1; i <= 8; i++)
        Expanded(
          child: Builder(
            builder: (_) {
              final tooth = q * 10 + ([1, 4].contains(q) ? 9 - i : i);
              final active = selected.contains(tooth);
              return Semantics(
                button: true,
                selected: active,
                child: Tooltip(
                  message: '${tr(quadrant(tooth))} · ${tr(toothName(tooth))}',
                  child: Padding(
                    padding: const EdgeInsets.all(1.5),
                    child: Material(
                      color: active ? actionColor : paper,
                      borderRadius: BorderRadius.circular(7),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: () => toggle(tooth),
                        child: SizedBox(
                          height: 36,
                          child: Center(
                            child: Text(
                              '$tooth',
                              style: TextStyle(
                                color: active ? Colors.white : ink,
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
    ],
  );
  return LayoutBuilder(
    builder: (_, box) {
      Widget arch(int a, int b) => box.maxWidth < 462
          ? _stack([quadrantButtons(a), quadrantButtons(b)])
          : Row(
              children: [
                Expanded(child: quadrantButtons(a)),
                const SizedBox(width: 10),
                Expanded(child: quadrantButtons(b)),
              ],
            );
      return _stack([
        Text(tr('Upper teeth · FDI'), style: caption),
        arch(1, 2),
        const SizedBox(height: 6),
        Text(tr('Lower teeth · FDI'), style: caption),
        arch(4, 3),
      ]);
    },
  );
}

void _planEditor(
  BuildContext context,
  ClinicStore store,
  int patient, {
  CareRow? plan,
}) {
  final c = store.clinic;
  String name = plan?['title'] ?? '';
  String? dentist =
      plan?['dentist'] ?? store.signedInDoctor?.id ?? c.doctorIds.firstOrNull;
  final lines = <CareRow>[if (plan != null) ...careItems(plan, 'lines')];
  final teeth = <int>{};
  int? phase = 1;
  ClinicService? service = c.catalog.firstOrNull;
  int? price = service?.price;
  List<CareRow> pending() => [
    for (final tooth in teeth)
      {
        'phase': phase,
        'tooth': tooth,
        'serviceId': service?.id,
        'service': service?.name,
        'amount': price,
      },
  ];
  bool canAdd() =>
      teeth.isNotEmpty &&
      (phase ?? 0) > 0 &&
      service != null &&
      price != null &&
      price! <= 999999999;
  _editor(
    context,
    store,
    patient,
    scope: 'care',
    heading: plan == null
        ? tr('New treatment plan')
        : tr('Revise treatment plan'),
    action: tr('Save draft'),
    fields: (ctx, set) => [
      TextFormField(
        initialValue: name,
        decoration: InputDecoration(labelText: tr('Plan name')),
        onChanged: (s) => name = s,
      ),
      gap,
      if (store.isDoctor && dentist != null)
        Text('${tr('Dentist')} · ${c.doctor(dentist!).name}', style: title(15))
      else
        _doctorChoice(c, dentist, (d) => dentist = d),
      gap,
      permanentToothSelector(
        teeth,
        (t) => set(() {
          if (!teeth.remove(t)) teeth.add(t);
        }),
      ),
      gap,
      _choice<int>(
        tr('Service'),
        service?.id,
        {
          for (final s in c.catalog)
            s.id: '${serviceName(s.name)} · ${money(s.price)}',
        },
        (id) => set(() {
          service = c.catalog.firstWhere((s) => s.id == id);
          price = service!.price;
        }),
      ),
      gap,
      Row(
        children: [
          Expanded(
            child: _number(tr('Phase'), phase, (v) => set(() => phase = v)),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: _number(
              tr('Fee per tooth (₮)'),
              price,
              (v) => set(() => price = v),
              key: ValueKey(service?.id),
            ),
          ),
        ],
      ),
      gap,
      _pair(
        OutlinedButton.icon(
          icon: const Icon(Icons.add, size: 18),
          onPressed: canAdd()
              ? () => set(() {
                  lines.addAll(pending());
                  teeth.clear();
                })
              : null,
          label: Text(tr('Add service')),
        ),
        Text(
          isMongolian
              ? '${teeth.length} шүд сонгосон · ${money((price ?? 0) * teeth.length)}'
              : '${teeth.length} selected · ${money((price ?? 0) * teeth.length)}',
          style: caption,
        ),
      ),
      if (teeth.isNotEmpty)
        Text(tr('Saving includes the selected teeth.'), style: caption),
      _phases(lines, remove: (line) => set(() => lines.remove(line))),
      const Divider(height: 24, color: line),
      _pair(
        Text(tr('Estimated total'), style: title(16)),
        _amount(careTotal(lines) + (price ?? 0) * teeth.length),
      ),
    ],
    save: (clinic) => clinic.savePlan(
      patient: patient,
      id: plan?['id'],
      title: name,
      dentist: dentist ?? '',
      lines: [...lines, ...pending()],
    ),
  );
}

void _review(
  BuildContext context,
  ClinicStore store,
  CareRow plan,
  bool approved,
) {
  String note = '';
  _editor(
    context,
    store,
    plan['patient'],
    scope: 'care',
    heading: approved ? tr('Record approval') : tr('Record decline'),
    action: approved ? tr('Confirm approval') : tr('Confirm decline'),
    fields: (_, _) => [
      _planSummary(store.clinic, plan),
      _phases(careItems(plan, 'lines')),
      gap,
      _pair(
        Text(tr('Estimated total'), style: title(16)),
        _amount(plan['amount']),
      ),
      gap,
      Text(
        approved
            ? tr(
                'Approving locks the plan and its fees. This records the review in the clinic history.',
              )
            : tr('The plan can be revised before the next review.'),
        style: caption,
      ),
      gap,
      TextFormField(
        decoration: InputDecoration(labelText: tr('Review note (optional)')),
        maxLines: 2,
        onChanged: (s) => note = s,
      ),
    ],
    save: (c) => c.reviewPlan(
      patient: plan['patient'],
      id: plan['id'],
      approved: approved,
      note: note,
    ),
  );
}

void _issue(
  BuildContext context,
  ClinicStore store,
  int patient, {
  CareRow? initialPlan,
}) {
  final c = store.clinic;
  final used = c.forPatient('invoices', patient).map((r) => r['plan']).toSet();
  final plans = c
      .forPatient('plans', patient)
      .where(
        (r) =>
            r['status'] == 'approved' &&
            r['amount'] > 0 &&
            !used.contains(r['id']),
      )
      .toList();
  CareRow? plan = initialPlan;
  String? dentist = c.doctorIds.firstOrNull;
  String description = '';
  int? amount;
  int? count = 1;
  var due = dayOf(DateTime.now());
  _editor(
    context,
    store,
    patient,
    scope: 'billing',
    heading: tr('New invoice'),
    action: tr('Issue invoice'),
    fields: (ctx, set) {
      final total = (plan?['amount'] as int?) ?? amount ?? 0;
      List<CareRow> preview = [];
      if (total > 0 &&
          total <= 999999999999 &&
          (count ?? 0) > 0 &&
          count! <= 60 &&
          count! <= total) {
        preview = paymentSchedule(total, due, count!);
      }
      return [
        if (plans.isNotEmpty && initialPlan == null) ...[
          _choice<int>(
            tr('Source'),
            plan?['id'] ?? 0,
            {
              0: tr('Separate charge'),
              for (final p in plans)
                p['id']:
                    "${tr('Plan')} #${p['id']} · ${p['title']} · ${money(p['amount'])}",
            },
            (id) =>
                set(() => plan = plans.where((p) => p['id'] == id).firstOrNull),
          ),
          gap,
        ],
        if (plan == null) ...[
          _doctorChoice(c, dentist, (id) => dentist = id),
          gap,
          TextFormField(
            initialValue: description,
            decoration: InputDecoration(labelText: tr('Description')),
            onChanged: (s) => description = s,
          ),
          gap,
          _number(
            tr('Invoice amount (₮)'),
            amount,
            (v) => set(() => amount = v),
          ),
        ] else ...[
          _planSummary(c, plan!),
          _phases(careItems(plan!, 'lines')),
        ],
        gap,
        _pair(Text(tr('Invoice total'), style: title(18)), _amount(total)),
        gap,
        _number(
          tr('Monthly installments'),
          count,
          (v) => set(() => count = v),
          key: const ValueKey('installments'),
        ),
        gap,
        _when(ctx, tr('First due date'), due, (d) => set(() => due = d)),
        if (preview.length > 1) ...[
          const Divider(height: 18, color: line),
          for (final row in preview)
            _costLine(_date(row['due']), row['amount']),
        ],
      ];
    },
    save: (c) => c.issueInvoice(
      patient: patient,
      firstDue: due,
      count: count ?? 0,
      planId: plan?['id'],
      dentist: dentist,
      description: description,
      amount: amount ?? 0,
    ),
  );
}

void _payment(BuildContext context, ClinicStore store, CareRow invoice) {
  final balance =
      (invoice['amount'] as int) - careTotal(store.clinic.paymentsFor(invoice));
  String method = paymentMethods.first;
  String reference = '';
  int? amount;
  _editor(
    context,
    store,
    invoice['patient'],
    scope: 'billing',
    heading: tr('Record payment'),
    action: tr('Save payment'),
    fields: (_, set) => [
      _pair(
        Text(
          "${tr('Invoice')} #${invoice['id']} · ${tr('Balance')}",
          style: title(17),
        ),
        _amount(balance),
      ),
      gap,
      Text(
        tr(
          'Record a payment already received. This entry does not move funds.',
        ),
        style: caption,
      ),
      gap,
      _number(tr('Amount received (₮)'), amount, (v) => set(() => amount = v)),
      gap,
      _choice<String>(tr('Payment method'), method, {
        for (final m in paymentMethods) m: tr(m),
      }, (m) => method = m),
      gap,
      TextFormField(
        decoration: InputDecoration(
          labelText: tr('Receipt reference (optional)'),
        ),
        onChanged: (s) => reference = s,
      ),
      if ((amount ?? 0) > 0 && amount! <= balance) ...[
        gap,
        _pair(Text(tr('Remaining balance')), _amount(balance - amount!)),
      ],
    ],
    save: (c) => c.recordPayment(
      patient: invoice['patient'],
      invoiceId: invoice['id'],
      amount: amount ?? 0,
      method: method,
      reference: reference,
    ),
  );
}

void _reminder(BuildContext context, ClinicStore store, int patient) {
  var date = dayOf(DateTime.now());
  String text = '';
  _editor(
    context,
    store,
    patient,
    scope: 'portal',
    heading: tr('Add reminder'),
    action: tr('Save reminder'),
    fields: (ctx, set) => [
      Text(
        tr('Visible on this patient’s portal. No message is sent.'),
        style: caption,
      ),
      gap,
      _when(ctx, tr('Reminder date'), date, (d) => set(() => date = d)),
      gap,
      TextFormField(
        decoration: InputDecoration(labelText: tr('Reminder')),
        maxLines: 3,
        onChanged: (s) => text = s,
      ),
    ],
    save: (c) => c.addReminder(patient: patient, due: date, message: text),
  );
}
