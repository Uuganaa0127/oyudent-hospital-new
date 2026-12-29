import 'package:flutter/material.dart';

import '../design.dart';
import '../l10n/language.dart';
import 'register.dart';
import 'report.dart';

class ReviewVisit extends StatefulWidget {
  const ReviewVisit({super.key, required this.entry, required this.branch});
  final Encounter entry;
  final String branch;

  @override
  State<ReviewVisit> createState() => _ReviewVisitState();
}

class _ReviewVisitState extends State<ReviewVisit> {
  Classification? get prior => widget.entry.info;
  late DentalKind? kind = prior?.kind;
  late bool? initial = prior?.initial, rehab = prior?.rehabilitated;
  late final dmf = <String>{...?prior?.dmf};
  late final actions = <String>{...?prior?.actions};
  late String code = prior?.icd ?? '';
  final form = GlobalKey<FormState>();

  void submit() {
    if (!form.currentState!.validate() || kind == null || initial == null) {
      return;
    }
    Navigator.pop(
      context,
      Classification(
        kind: kind!,
        initial: initial!,
        rehabilitated: rehab,
        icd: code,
        dmf: dmf,
        actions: actions,
      ),
    );
  }

  Widget tags(List<String> values, Set<String> current) => Wrap(
    spacing: 6,
    runSpacing: 3,
    children: [
      for (final item in values)
        FilterChip(
          label: Text(actionName(item)),
          selected: current.contains(item),
          onSelected: (selected) => setState(() {
            if (selected) {
              current.add(item);
            } else {
              current.remove(item);
            }
          }),
        ),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final t = reportText;
    final visit = widget.entry.visit;
    final patient = widget.entry.person;
    return AlertDialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 24),
      contentPadding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      title: Text(
        'ЭММ-18  ·  ${t("Visit", "Үзлэг")} #${visit.id}',
        style: title(19),
      ),
      content: SizedBox(
        width: 540,
        child: SingleChildScrollView(
          child: Form(
            key: form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  '${widget.branch}   /   ${isoDay(visitDate(visit))}',
                  style: caption,
                ),
                Text(
                  '${patient?.chart ?? "—"}  ·  ${patient?.name ?? "—"}',
                  style: title(16),
                ),
                Text(serviceName(visit.service), style: caption),
                const SizedBox(height: 14),
                Text(
                  t(
                    'Transcribe the signed record. This worksheet covers selected fields only.',
                    'Баталгаажсан бүртгэлээс хуулна уу. Энд маягтын зарим талбар багтсан.',
                  ),
                  style: caption,
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<DentalKind>(
                  initialValue: kind,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: t('Record type', 'Бүртгэлийн төрөл'),
                  ),
                  validator: (v) => v == null
                      ? t('Select a record type', 'Төрөл сонгоно уу')
                      : null,
                  items: [
                    for (final k in DentalKind.values)
                      DropdownMenuItem(
                        value: k,
                        child: Text(k.label, overflow: TextOverflow.ellipsis),
                      ),
                  ],
                  onChanged: (v) => setState(() {
                    if (v != kind) actions.clear();
                    kind = v;
                  }),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<bool>(
                  initialValue: initial,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: t('Visit type', 'Үзлэгийн төрөл'),
                  ),
                  validator: (v) => v == null
                      ? t('Select a visit type', 'Төрөл сонгоно уу')
                      : null,
                  items: [
                    DropdownMenuItem(
                      value: true,
                      child: Text(t('Initial', 'Анхан')),
                    ),
                    DropdownMenuItem(
                      value: false,
                      child: Text(t('Repeat', 'Давтан')),
                    ),
                  ],
                  onChanged: (v) => initial = v,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  initialValue: code,
                  decoration: InputDecoration(
                    labelText: t(
                      'Primary ICD code',
                      'Үндсэн оношийн код • ӨОУА',
                    ),
                  ),
                  autocorrect: false,
                  enableSuggestions: false,
                  textCapitalization: TextCapitalization.characters,
                  onChanged: (v) => code = v.trim().toUpperCase(),
                  validator: (_) => code.isEmpty || icdPattern.hasMatch(code)
                      ? null
                      : t(
                          'Check the code format',
                          'Кодын хэлбэрийг шалгана уу',
                        ),
                ),
                const SizedBox(height: 14),
                if (kind != null) ...[
                  Text(
                    t('Treatment or procedure', 'Эмчилгээ, ажилбар'),
                    style: title(14),
                  ),
                  tags(kind!.actions, actions),
                  const SizedBox(height: 12),
                ],
                Text(t('DMF flags', 'ЦЛА'), style: title(14)),
                tags(const ['decayed', 'filled', 'missing'], dmf),
                const SizedBox(height: 12),
                Text(
                  t(
                    'Oral rehabilitation completed',
                    'Амны хөндийг эрүүлжүүлсэн эсэх',
                  ),
                  style: title(14),
                ),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final value in [true, false, null])
                      ChoiceChip(
                        label: Text(switch (value) {
                          true => t('Yes', 'Тийм'),
                          false => t('No', 'Үгүй'),
                          null => t('Unknown', 'Тодорхойгүй'),
                        }),
                        selected: rehab == value,
                        onSelected: (_) => setState(() => rehab = value),
                      ),
                  ],
                ),
                if (widget.entry.history.isNotEmpty)
                  ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    title: Text(
                      t('Previous entries', 'Өмнөх бүртгэл'),
                      style: title(14),
                    ),
                    children: [
                      for (final row in widget.entry.history.reversed)
                        Builder(
                          builder: (context) {
                            final revision = Classification.read(row);
                            final fields = [
                              revision.kind.label,
                              revision.initial
                                  ? t('Initial', 'Анхан')
                                  : t('Repeat', 'Давтан'),
                              if (revision.icd.isNotEmpty) revision.icd,
                              ...revision.actions.map(actionName),
                              ...revision.dmf.map(actionName),
                              '${t('Rehabilitation', 'Эрүүлжсэн')} — ${switch (revision.rehabilitated) {
                                true => t('Yes', 'Тийм'),
                                false => t('No', 'Үгүй'),
                                null => '—',
                              }}',
                            ];
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(
                                '${row['actor']}  ·  ${DateTime.parse(row['at']).toLocal().toString().substring(0, 16)}',
                                style: title(13),
                              ),
                              subtitle: Text(fields.join(' · ')),
                            );
                          },
                        ),
                    ],
                  ),
                const SizedBox(height: 8),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(t('Cancel', 'Цуцлах')),
        ),
        FilledButton(
          onPressed: submit,
          child: Text(
            prior == null
                ? t('Save entry', 'Хадгалах')
                : t('Save correction', 'Залруулга хадгалах'),
          ),
        ),
      ],
    );
  }
}
