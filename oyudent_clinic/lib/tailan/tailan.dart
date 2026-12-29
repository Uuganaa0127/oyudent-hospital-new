import 'dart:math' show min;

import 'package:flutter/material.dart';
import '../clinic.dart';
import '../design.dart';
import '../hospital/files.dart';
import '../l10n/language.dart';
import 'editor.dart';
import 'census.dart';
import 'register.dart';
import 'report.dart';

bool _allowed(ClinicStore store) =>
    store.can('team') && (store.session == null || store.session!.admin);

/// Content for the hospital's scrollable module page.
class Tailan extends StatefulWidget {
  const Tailan({super.key, required this.store});
  final ClinicStore store;
  @override
  State<Tailan> createState() => _TailanState();
}

class _TailanState extends State<Tailan> {
  final t = reportText;
  // Never switch the host workspace, especially while a patient chart is open.
  ClinicStore? other;
  ClinicStore get active => other ?? widget.store;
  var period = ReportPeriod(DateTime.now());
  var busy = false, flaggedOnly = false;
  int limit = 10;
  String? problem;

  void resetList() {
    flaggedOnly = false;
    limit = 10;
    problem = null;
  }

  @override
  void dispose() {
    other?.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(Tailan oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.store, widget.store)) {
      other?.dispose();
      other = null;
      busy = false;
      resetList();
    }
  }

  Future<void> select(int? id) async {
    final host = widget.store;
    if (id == null || busy || !_allowed(host) || host.session == null) return;
    setState(() {
      busy = true;
      problem = null;
    });
    try {
      ClinicStore? next;
      if (id == host.clinic.branchId) {
        await host.refresh();
      } else {
        next = await ClinicStore.shared(host.session!.atBranch(id));
      }
      if (!mounted || host != widget.store || !_allowed(host)) {
        next?.dispose();
        return;
      }
      other?.dispose();
      setState(() {
        other = next;
        resetList();
      });
    } catch (_) {
      if (mounted && host == widget.store) {
        setState(
          () => problem = t(
            'Could not load that branch. Showing the previous snapshot.',
            'Салбарыг ачаалж чадсангүй. Өмнөх мэдээллийг харуулж байна.',
          ),
        );
      }
    } finally {
      if (mounted && host == widget.store) setState(() => busy = false);
    }
  }

  Future<void> edit(Encounter entry) => save<Classification>(
    ReviewVisit(entry: entry, branch: active.branchName),
    (clinic, answer) => answer.append(clinic, entry.visit),
  );

  Future<void> census(ClinicReport report) => save<LedgerRow>(
    CensusEditor(report: report, branch: active.branchName),
    (clinic, answer) => clinic.putRow('annualResources', {
      ...answer,
      'actor': clinic.actor,
      'at': DateTime.now().toUtc().toIso8601String(),
    }),
  );

  Future<void> save<T extends Object>(
    Widget dialog,
    Clinic Function(Clinic, T) write,
  ) async {
    final store = active;
    final snapshot = store.clinic;
    final answer = await showDialog<T>(
      context: context,
      builder: (_) => dialog,
    );
    if (!mounted ||
        answer == null ||
        active != store ||
        !_allowed(widget.store) ||
        !_allowed(store)) {
      return;
    }
    setState(() {
      busy = true;
      problem = null;
    });
    try {
      await store.update((clinic) {
        if (!identical(clinic, snapshot)) {
          throw const FormatException('Refresh');
        }
        return write(clinic, answer);
      });
      if (mounted && store == active) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              t(
                'Saved to the clinic register.',
                'Эмнэлгийн бүртгэлд хадгаллаа.',
              ),
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted && store == active) {
        setState(
          () => problem = t(
            'Save failed. Refresh the selected branch, then review the entry again.',
            'Хадгалж чадсангүй. Салбарын мэдээллээ шинэчилж, бүртгэлийг дахин шалгана уу.',
          ),
        );
      }
    } finally {
      if (mounted && store == active) setState(() => busy = false);
    }
  }

  Future<void> export(ClinicReport report) async {
    if (!_allowed(widget.store) ||
        !_allowed(active) ||
        active.clinic.branchId != report.branchId) {
      return;
    }
    try {
      await exportFile(
        'Oyudent-Tailan-${report.branchId}-${report.period.key}-draft.csv',
        report.csv(active.branchName),
      );
    } catch (_) {
      if (mounted) {
        setState(
          () => problem = t(
            'Could not save the CSV file.',
            'CSV файлыг хадгалж чадсангүй.',
          ),
        );
      }
    }
  }

  Widget toolbar(ClinicReport report) {
    final session = widget.store.session;
    final now = DateTime.now();
    final next = period.move(1);
    void change(ReportPeriod value) => setState(() {
      period = value;
      resetList();
    });
    return panel(
      Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 12,
              runSpacing: 12,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (session != null)
                  SizedBox(
                    width: 234,
                    child: DropdownButtonFormField<int>(
                      key: ValueKey((report.branchId, busy)),
                      initialValue: report.branchId,
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: t('Clinic', 'Эмнэлэг'),
                        isDense: true,
                      ),
                      items: [
                        for (final branch in session.branches)
                          DropdownMenuItem(
                            value: branch['id'] as int,
                            child: Text(
                              branch['name'] as String,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                      ],
                      onChanged: busy ? null : select,
                    ),
                  )
                else
                  Text(t('Local demo', 'Туршилтын эмнэлэг'), style: title(15)),
                if (session != null)
                  IconButton(
                    tooltip: t('Reload selected branch', 'Салбарыг шинэчлэх'),
                    icon: const Icon(Icons.refresh),
                    onPressed: busy ? null : () => select(report.branchId),
                  ),
                SegmentedButton<bool>(
                  showSelectedIcon: false,
                  segments: [
                    ButtonSegment(
                      value: false,
                      label: Text(t('Monthly', 'Сараар')),
                    ),
                    ButtonSegment(
                      value: true,
                      label: Text(t('Annual', 'Жилээр')),
                    ),
                  ],
                  selected: {period.annual},
                  onSelectionChanged: (values) {
                    final year = period.start.year;
                    final month = year == now.year ? now.month : 12;
                    change(
                      ReportPeriod(
                        DateTime(year, month),
                        annual: values.single,
                      ),
                    );
                  },
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      onPressed: period.start.year <= 1900
                          ? null
                          : () => change(period.move(-1)),
                      tooltip: t('Previous period', 'Өмнөх хугацаа'),
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Text(
                      period.key,
                      style: title(17).copyWith(fontFeatures: tabular),
                    ),
                    IconButton(
                      onPressed: next.start.isAfter(now)
                          ? null
                          : () => change(next),
                      tooltip: t('Next period', 'Дараах хугацаа'),
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
                FilledButton.icon(
                  onPressed: busy ? null : () => export(report),
                  icon: const Icon(Icons.download_rounded, size: 18),
                  label: Text(t('Export draft CSV', 'Ноорог CSV татах')),
                ),
              ],
            ),
            if (busy) const LinearProgressIndicator(),
            if (problem != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(
                  problem!,
                  style: const TextStyle(color: Color(0xffa53b20)),
                ),
              ),
            const Divider(height: 26, color: line),
            Wrap(
              spacing: 14,
              runSpacing: 6,
              children: [
                Text(
                  t('PRIVATE CLINIC  /  DRAFT', 'ХУВИЙН ЭМНЭЛЭГ  /  НООРОГ'),
                  style: smallLabel.copyWith(color: actionColor),
                ),
                Text(
                  '${isoDay(period.start)} – ${isoDay(DateTime(period.stop.year, period.stop.month, 0))}',
                  style: caption,
                ),
                Text(
                  '${t("Due", "Хүргүүлэх өдөр")}  ${isoDay(period.due)}',
                  style: title(14),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              period.annual
                  ? t(
                      'Confirm the annual activity report with the provincial or capital health department by 10 January. Check staff, equipment and capacity separately.',
                      'Жилийн үйл ажиллагааны тайланг 1 сарын 10-ны дотор аймаг, нийслэлийн ЭМГ-т баталгаажуулан хүргүүлнэ. Хүний нөөц, тоног төхөөрөмж, хүчин чадлыг тусад нь тулгана.',
                    )
                  : t(
                      'Verify the approved monthly figures and report to the next level by the 2nd of the following month.',
                      'Сарын мэдээг батлагдсан маягттай тулгаж дараа сарын 2-ны дотор дараагийн шатанд мэдээлнэ.',
                    ),
              style: caption,
            ),
          ],
        ),
      ),
    );
  }

  Widget metrics(ClinicReport report) => LayoutBuilder(
    builder: (context, box) {
      final values = [
        (report.visits.length, t('Completed visits', 'Дууссан үзлэг')),
        (report.unique.length, t('Unique patients', 'Үйлчлүүлэгч')),
        (report.examined, t('Teeth examined', 'Үзсэн шүд')),
        (report.pending, t('Visits to review', 'Шалгах үзлэг')),
      ];
      final count = box.maxWidth > 690 ? 4 : 2;
      return Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final (value, label) in values)
            SizedBox(
              width: (box.maxWidth - (count - 1) * 10) / count,
              child: panel(
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 16,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '$value',
                        style: title(26).copyWith(
                          color: label == values.last.$2 && value > 0
                              ? const Color(0xffa04a07)
                              : ink,
                        ),
                      ),
                      Text(label, style: caption),
                    ],
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );

  Widget breakdown(ClinicReport report) => panel(
    Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            t(
              'ЭММ-18  /  Oral treatment register',
              'ЭММ-18  /  Амны хөндийн эмчилгээний бүртгэл',
            ),
            style: title(17),
          ),
          const SizedBox(height: 6),
          Text(
            '${report.classified} / ${report.visits.length}  ${t("visits classified", "үзлэгийн төрөл бүртгэсэн")}',
            style: caption,
          ),
          const SizedBox(height: 12),
          LayoutBuilder(
            builder: (context, box) {
              final count = box.maxWidth > 740
                  ? 3
                  : box.maxWidth > 460
                  ? 2
                  : 1;
              return Wrap(
                spacing: 22,
                runSpacing: 14,
                children: [
                  for (final k in DentalKind.values)
                    SizedBox(
                      width: (box.maxWidth - 22 * (count - 1)) / count,
                      child: Column(
                        children: [
                          Row(
                            children: [
                              Expanded(child: Text(k.label, style: caption)),
                              Text('${report.countKind(k)}', style: title(14)),
                            ],
                          ),
                          const SizedBox(height: 5),
                          LinearProgressIndicator(
                            value: report.visits.isEmpty
                                ? 0
                                : report.countKind(k) / report.visits.length,
                            backgroundColor: paper,
                            color: actionColor,
                            borderRadius: corner,
                            minHeight: 6,
                          ),
                        ],
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    ),
  );

  Widget register(ClinicReport report) {
    final entries = flaggedOnly
        ? report.visits.where((e) => e.review).toList()
        : report.visits;
    return panel(
      Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 16,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(t('Visit review', 'Үзлэгийн хяналт'), style: title(17)),
                FilterChip(
                  label: Text(t('Needs review', 'Шалгах үзлэг')),
                  selected: flaggedOnly,
                  onSelected: (v) => setState(() {
                    flaggedOnly = v;
                    limit = 10;
                  }),
                ),
              ],
            ),
            Text(
              t(
                'Use the signed chart. Check demographic gaps in Patient charts. Visits use the treatment date, then check-in or the scheduled date.',
                'Баталгаажсан бүртгэлтэй тулгана. Нас, хүйсийг үйлчлүүлэгчийн картаас шалгана. Эмчилгээ эхэлсэн, ирсэн, эсвэл захиалсан огноогоор дараалан тооцно.',
              ),
              style: caption,
            ),
            if (entries.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 26),
                child: Text(
                  flaggedOnly
                      ? t('No flagged visits.', 'Шалгах үзлэг алга.')
                      : t(
                          'No completed visits in this period.',
                          'Энэ хугацаанд дууссан үзлэг алга.',
                        ),
                  textAlign: TextAlign.center,
                  style: title(15),
                ),
              ),
            for (final entry in entries.take(limit)) ...[
              const Divider(height: 20, color: line),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${isoDay(visitDate(entry.visit))}   /   #${entry.visit.id}   /   ${entry.person?.chart ?? "—"}',
                          style: caption,
                        ),
                        Text(
                          entry.info?.kind.label ??
                              serviceName(entry.visit.service),
                          style: title(14),
                        ),
                        Text(
                          [
                            if (entry.info == null)
                              t('Classify', 'Төрөл сонгох'),
                            if (entry.fallback) t('Check date', 'Огноо шалгах'),
                            if (entry.age == Group.unknown)
                              t('Missing age', 'Нас дутуу'),
                            if (entry.sex == 'Unclassified')
                              t('Review gender', 'Хүйс шалгах'),
                            if (entry.info != null) ...[
                              if (entry.noCode)
                                t('No ICD code', 'ӨОУА дутуу')
                              else
                                entry.info!.icd,
                              if (entry.info!.actions.isEmpty)
                                t('No tags', 'Ажилбар дутуу'),
                              if (entry.info!.rehabilitated == null)
                                t('Check status', 'Төлөв шалгах'),
                            ],
                          ].join(' · '),
                          style: caption.copyWith(
                            color: entry.review
                                ? const Color(0xff954800)
                                : const Color(0xff087260),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  OutlinedButton(
                    onPressed: busy ? null : () => edit(entry),
                    child: Text(
                      entry.info == null
                          ? t('Classify', 'Бүртгэх')
                          : t('Review', 'Хянах'),
                    ),
                  ),
                ],
              ),
            ],
            if (entries.length > limit)
              TextButton(
                onPressed: () => setState(() => limit += 20),
                child: Text(
                  '${t("Show more", "Нэмж харах")}  ·  ${min(entries.length, limit)} / ${entries.length}',
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget details(ClinicReport report) => panel(
    ExpansionTile(
      title: Text(
        t('View export totals', 'Экспортын нэгтгэл'),
        style: title(16),
      ),
      subtitle: Text(
        t(
          'Age, gender, diagnosis, procedures, shifts and data gaps',
          'Нас, хүйс, онош, ажилбар, ээлж, дутуу мэдээлэл',
        ),
        style: caption,
      ),
      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
      children: [
        for (final lineItem in report.lines)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(
              children: [
                Expanded(
                  flex: 4,
                  child: Text(lineItem.section, style: caption),
                ),
                const SizedBox(width: 8),
                Expanded(flex: 6, child: Text(lineItem.label)),
                Text('${lineItem.count}', style: title(14)),
              ],
            ),
          ),
      ],
    ),
  );

  Widget instructions() => panel(
    ExpansionTile(
      title: Text(
        t('Reporting checklist  ·  A/123', 'Тайлангийн хяналт  ·  А/123'),
        style: title(16),
      ),
      subtitle: Text(
        t(
          'Internal draft only. Nothing is filed automatically.',
          'Дотоод ноорог. Тайланг автоматаар илгээхгүй.',
        ),
        style: caption,
      ),
      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          t(
            '1. Verify the reporting entity and licensed services. Reconcile other registers, including daily and holiday reports where applicable.',
            '1. Тайлагнагч байгууллага, тусгай зөвшөөрлийн хүрээг нягтална. Холбогдох хоногийн болон баярын өдрийн мэдээг тусад нь тулгана.',
          ),
          style: caption,
        ),
        const SizedBox(height: 8),
        Text(
          t(
            '2. Check every gap and the source ЭММ-18. The summary groups completed visits, not disease incidence. Each procedure flag counts once per visit.',
            '2. Дутуу мэдээлэл бүрийг ЭММ-18 бүртгэлтэй тулгана. Дууссан үзлэгийг нэгтгэнэ. Өвчлөлийн шинэ тохиолдлыг тогтоохгүй. Ажилбарын төрөл бүрийг үзлэгт нэг удаа тооцно.',
          ),
          style: caption,
        ),
        const SizedBox(height: 8),
        Text(
          t(
            '3. The responsible officer must verify, sign and submit the approved forms via the assigned channel. Keep even small aggregate counts confidential.',
            '3. Хариуцсан ажилтан батлагдсан маягтыг хянаж, баталгаажуулан, заасан сувгаар хүргүүлнэ. Нэгтгэсэн тоон мэдээллийг нууцална.',
          ),
          style: caption,
        ),
        const SizedBox(height: 12),
        const SelectableText(
          'ЭМС A/123  ·  2026-03-25  ·  §7, ЭММ-18\nhttps://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7\nhttps://hdc.gov.mn/post/2034',
          style: caption,
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    if (!_allowed(widget.store) || !_allowed(active)) {
      return const SizedBox.shrink();
    }
    return ListenableBuilder(
      listenable: active,
      builder: (context, _) {
        final report = ClinicReport(active.clinic, period);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            toolbar(report),
            const SizedBox(height: 14),
            metrics(report),
            const SizedBox(height: 14),
            if (period.annual) ...[
              panel(
                ListTile(
                  title: Text(
                    t(
                      '31 December  /  Resources',
                      '12 сарын 31  /  Нөөц, хүчин чадал',
                    ),
                    style: title(16),
                  ),
                  subtitle: Text(
                    '${t("Reviewed", "Хянасан")}  ${censusChecks.keys.where((key) => report.census?[key] == true).length} / 4  ·  ${t("Missing counts", "Дутуу тоо")}  ${censusCounts.keys.where((key) => report.census?[key] == null).length}',
                    style: caption,
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: busy ? null : () => census(report),
                ),
              ),
              const SizedBox(height: 14),
            ],
            breakdown(report),
            const SizedBox(height: 14),
            register(report),
            const SizedBox(height: 14),
            details(report),
            const SizedBox(height: 14),
            instructions(),
          ],
        );
      },
    );
  }
}
