import 'hospital/supplies.dart';
import 'package:flutter/material.dart';
import 'arch_model.dart';
import 'clinic.dart';
import 'visit_header.dart';
import 'l10n/language.dart';
import 'design.dart';
import 'hospital/chairside.dart';
import 'forms.dart' show dialogBody, errorLine, gap, message;
import 'records.dart';

class ToothChart extends StatefulWidget {
  const ToothChart({
    super.key,
    required this.store,
    required this.patient,
    this.visitId,
  });
  final int? visitId;
  final ClinicStore store;
  final Patient patient;
  @override
  State<ToothChart> createState() => _ToothChartState();
}

class _ToothChartState extends State<ToothChart> {
  bool upper = true;
  int selected = 11;
  double yaw = 0, tilt = .39, zoom = 1;
  ArchProjection? cached;
  (Size, bool, double, double, double)? camera;
  void reset() {
    yaw = 0;
    tilt = .39;
    zoom = 1;
  }

  void choose(int tooth) => setState(() => selected = tooth);
  Future<void> add() => showDialog<void>(
    context: context,
    builder: (_) => _TreatmentForm(
      store: widget.store,
      patient: widget.patient,
      tooth: selected,
      visit: widget.visitId == null
          ? null
          : widget.store.clinic.visit(widget.visitId!),
    ),
  );
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.visitId == null ? tr('Patient chart') : tr('Clinical visit'),
      ),
      actions: [
        ChairsideTools(
          store: widget.store,
          patientId: widget.patient.id,
          visitId: widget.visitId,
          full: true,
        ),
        const SizedBox(width: 6),
      ],
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
    ),
    body: ListenableBuilder(
      listenable: widget.store,
      builder: (context, _) {
        final visit = widget.visitId == null
            ? null
            : widget.store.clinic.visit(widget.visitId!);
        final person = widget.store.clinic.person(widget.patient.id);
        final examined = visit?.examined.toSet() ?? <int>{};
        final entries = widget.store.clinic.entries.where(
          (e) => e.patient == widget.patient.id,
        );
        final marked = entries.map((e) => e.tooth).toSet();
        final history = entries.where((e) => e.tooth == selected).toList()
          ..sort((a, b) {
            final byDate = b.date.compareTo(a.date);
            return byDate != 0 ? byDate : b.id.compareTo(a.id);
          });
        return SingleChildScrollView(
          padding: EdgeInsets.all(
            MediaQuery.sizeOf(context).width < 600 ? 14 : 28,
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1200),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      ClinicAvatar(person.name, size: 46),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              person.name,
                              style: title(
                                MediaQuery.sizeOf(context).width < 600
                                    ? 22
                                    : 27,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${person.chart}   ·   ${person.phone}',
                              style: caption,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  if (visit != null)
                    VisitHeader(store: widget.store, visit: visit),
                  LayoutBuilder(
                    builder: (context, c) {
                      final viewer = panel(
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Padding(
                              padding: const EdgeInsets.all(16),
                              child: Wrap(
                                spacing: 12,
                                runSpacing: 8,
                                alignment: WrapAlignment.spaceBetween,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Text(tr('3D tooth chart'), style: title(22)),
                                  SegmentedButton<bool>(
                                    showSelectedIcon: false,
                                    segments: [
                                      ButtonSegment(
                                        value: true,
                                        label: Text(tr('Upper')),
                                      ),
                                      ButtonSegment(
                                        value: false,
                                        label: Text(tr('Lower')),
                                      ),
                                    ],
                                    selected: {upper},
                                    onSelectionChanged: (s) => setState(() {
                                      upper = s.first;
                                      final q = selected ~/ 10;
                                      selected = (5 - q) * 10 + selected % 10;
                                      reset();
                                    }),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              clipBehavior: Clip.hardEdge,
                              decoration: const BoxDecoration(
                                gradient: RadialGradient(
                                  colors: [
                                    Color(0xff365866),
                                    Color(0xff1d3646),
                                  ],
                                  radius: .85,
                                ),
                              ),
                              child: Column(
                                children: [
                                  SizedBox(
                                    height: c.maxWidth > 800 ? 330 : 265,
                                    child: LayoutBuilder(
                                      builder: (context, b) {
                                        final size = Size(
                                          b.maxWidth,
                                          b.maxHeight,
                                        );
                                        final key = (
                                          size,
                                          upper,
                                          yaw,
                                          tilt,
                                          zoom,
                                        );
                                        if (key != camera) {
                                          camera = key;
                                          cached = ArchProjection(
                                            size: size,
                                            upper: upper,
                                            yaw: yaw,
                                            tilt: tilt,
                                            zoom: zoom,
                                          );
                                        }
                                        return MouseRegion(
                                          cursor: SystemMouseCursors.click,
                                          child: GestureDetector(
                                            key: const ValueKey('arch-model'),
                                            behavior: HitTestBehavior.opaque,
                                            onTapUp: (e) {
                                              final id = cached!.pick(
                                                e.localPosition,
                                              );
                                              if (id != null) choose(id);
                                            },
                                            onPanUpdate: (e) => setState(() {
                                              yaw =
                                                  (yaw + e.delta.dx * .012) %
                                                  (6.2831853);
                                              tilt = (tilt + e.delta.dy * .009)
                                                  .clamp(-.12, 1.1);
                                            }),
                                            child: RepaintBoundary(
                                              child: CustomPaint(
                                                size: size,
                                                painter: ArchPainter(
                                                  cached!,
                                                  selected,
                                                  marked,
                                                  examined: examined,
                                                ),
                                              ),
                                            ),
                                          ),
                                        );
                                      },
                                    ),
                                  ),
                                  Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                      12,
                                      0,
                                      12,
                                      8,
                                    ),
                                    child: Wrap(
                                      alignment: WrapAlignment.center,
                                      spacing: 3,
                                      crossAxisAlignment:
                                          WrapCrossAlignment.center,
                                      children: [
                                        Text(
                                          tr('Drag to rotate'),
                                          style: const TextStyle(
                                            color: Colors.white70,
                                            fontSize: 12,
                                          ),
                                        ),
                                        IconButton(
                                          tooltip: tr('Zoom out'),
                                          color: Colors.white,
                                          icon: const Icon(
                                            Icons.remove_circle_outline,
                                            size: 20,
                                          ),
                                          onPressed: () => setState(
                                            () => zoom = (zoom - .15).clamp(
                                              .7,
                                              1.6,
                                            ),
                                          ),
                                        ),
                                        IconButton(
                                          tooltip: tr('Zoom in'),
                                          color: Colors.white,
                                          icon: const Icon(
                                            Icons.add_circle_outline,
                                            size: 20,
                                          ),
                                          onPressed: () => setState(
                                            () => zoom = (zoom + .15).clamp(
                                              .7,
                                              1.6,
                                            ),
                                          ),
                                        ),
                                        IconButton(
                                          tooltip: tr('Reset view'),
                                          color: Colors.white,
                                          icon: const Icon(
                                            Icons.center_focus_strong_outlined,
                                            size: 20,
                                          ),
                                          onPressed: () => setState(reset),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(
                                    tr('Select tooth · FDI'),
                                    style: title(16),
                                  ),
                                  const SizedBox(height: 8),
                                  LayoutBuilder(
                                    builder: (_, b) {
                                      final ids = [
                                        for (var i = 8; i >= 1; i--)
                                          (upper ? 10 : 40) + i,
                                        for (var i = 1; i <= 8; i++)
                                          (upper ? 20 : 30) + i,
                                      ];
                                      final perRow = b.maxWidth >= 760 ? 16 : 8;
                                      return Column(
                                        children: [
                                          for (
                                            var i = 0;
                                            i < ids.length;
                                            i += perRow
                                          )
                                            Row(
                                              children: [
                                                for (final id
                                                    in ids.skip(i).take(perRow))
                                                  Expanded(
                                                    child: Padding(
                                                      padding:
                                                          const EdgeInsets.all(
                                                            1,
                                                          ),
                                                      child: Semantics(
                                                        selected:
                                                            id == selected,
                                                        child: Tooltip(
                                                          message:
                                                              '${tr(quadrant(id))} ${tr(toothName(id)).toLowerCase()}',
                                                          child: TextButton(
                                                            key: ValueKey(
                                                              'tooth-$id',
                                                            ),
                                                            style: TextButton.styleFrom(
                                                              padding:
                                                                  EdgeInsets
                                                                      .zero,
                                                              minimumSize:
                                                                  const Size(
                                                                    28,
                                                                    40,
                                                                  ),
                                                              backgroundColor:
                                                                  id == selected
                                                                  ? actionColor
                                                                  : examined
                                                                        .contains(
                                                                          id,
                                                                        )
                                                                  ? const Color(
                                                                      0xffdce7fb,
                                                                    )
                                                                  : marked
                                                                        .contains(
                                                                          id,
                                                                        )
                                                                  ? const Color(
                                                                      0xffffecd0,
                                                                    )
                                                                  : paper,
                                                              foregroundColor:
                                                                  id == selected
                                                                  ? Colors.white
                                                                  : ink,
                                                              shape: RoundedRectangleBorder(
                                                                borderRadius:
                                                                    BorderRadius.circular(
                                                                      7,
                                                                    ),
                                                              ),
                                                            ),
                                                            onPressed: () =>
                                                                choose(id),
                                                            child: Text('$id'),
                                                          ),
                                                        ),
                                                      ),
                                                    ),
                                                  ),
                                              ],
                                            ),
                                        ],
                                      );
                                    },
                                  ),
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 16,
                                    children: [
                                      _key('Selected', actionColor),
                                      if (visit != null)
                                        _key(
                                          'Examined this visit',
                                          const Color(0xff88a4df),
                                        ),
                                      _key(
                                        'Treatment recorded',
                                        const Color(0xffd4a45a),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                      final detail = panel(
                        Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: actionTint,
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text('$selected', style: title(25)),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          tr(toothName(selected)),
                                          style: title(22),
                                        ),
                                        Text(
                                          tr(quadrant(selected)),
                                          style: caption,
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 16),
                              if (visit?.stage == Stage.arrived)
                                OutlinedButton.icon(
                                  icon: Icon(
                                    examined.contains(selected)
                                        ? Icons.check_circle
                                        : Icons.visibility_outlined,
                                  ),
                                  label: Text(
                                    examined.contains(selected)
                                        ? tr('Examined · undo')
                                        : tr('Mark examined'),
                                  ),
                                  onPressed: () async {
                                    try {
                                      await widget.store.update(
                                        (c) => c.setExamined(
                                          visit!.id,
                                          selected,
                                          !examined.contains(selected),
                                        ),
                                      );
                                    } catch (e) {
                                      if (context.mounted) {
                                        ScaffoldMessenger.of(
                                          context,
                                        ).showSnackBar(
                                          SnackBar(content: Text(message(e))),
                                        );
                                      }
                                    }
                                  },
                                ),
                              if (visit == null || visit.stage == Stage.arrived)
                                FilledButton.icon(
                                  onPressed:
                                      visit == null || visit.startedAt != null
                                      ? add
                                      : null,
                                  icon: const Icon(Icons.add, size: 18),
                                  label: Text(tr('Record treatment')),
                                ),
                              LabOrderButton(
                                store: widget.store,
                                patient: widget.patient,
                                tooth: selected,
                              ),
                              const Divider(height: 32, color: line),
                              Text(tr('Treatment history'), style: title(18)),
                              const SizedBox(height: 12),
                              if (history.isEmpty)
                                Text(
                                  isMongolian
                                      ? '$selected дугаартай шүдэнд эмчилгээ бүртгээгүй.'
                                      : 'No treatments recorded for tooth $selected.',
                                  style: caption,
                                ),
                              for (final (i, e) in history.indexed) ...[
                                if (i > 0)
                                  const Divider(height: 24, color: line),
                                Text(displayDate(e.date), style: caption),
                                const SizedBox(height: 4),
                                Text(serviceName(e.service), style: title(17)),
                                Text(
                                  '${money(e.price)} · ${widget.store.clinic.doctor(e.dentist).name}',
                                  style: caption,
                                ),
                                if (e.material.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 8),
                                    child: Text(
                                      '${tr('Material')} · ${e.material}',
                                    ),
                                  ),
                                if (e.lot.isNotEmpty)
                                  Text('${tr('Lot')} · ${e.lot}'),
                                if (e.note.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 6),
                                    child: Text(e.note),
                                  ),
                              ],
                            ],
                          ),
                        ),
                      );
                      if (c.maxWidth >= 840) {
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(flex: 7, child: viewer),
                            const SizedBox(width: 18),
                            Expanded(flex: 4, child: detail),
                          ],
                        );
                      }
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [viewer, const SizedBox(height: 14), detail],
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
  Widget _key(String label, Color color) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(Icons.circle, size: 9, color: color),
      const SizedBox(width: 5),
      Flexible(child: Text(tr(label), style: caption)),
    ],
  );
}

class _TreatmentForm extends StatefulWidget {
  const _TreatmentForm({
    required this.store,
    required this.patient,
    required this.tooth,
    this.visit,
  });
  final ClinicStore store;
  final Patient patient;
  final int tooth;
  final Visit? visit;
  @override
  State<_TreatmentForm> createState() => _TreatmentFormState();
}

class _TreatmentFormState extends State<_TreatmentForm> {
  late ClinicService service = widget.store.clinic.catalog.first;
  String material = '', lot = '', note = '';
  int units = 1;
  late String dentist =
      widget.visit?.dentist ??
      widget.store.signedInDoctor?.id ??
      widget.store.clinic.doctors.first.id;
  DateTime date = dayOf(DateTime.now());
  bool busy = false;
  String? error;
  Future<void> save() async {
    setState(() => busy = true);
    try {
      await widget.store.update(
        (c) => c.recordTooth(
          patient: widget.patient.id,
          tooth: widget.tooth,
          serviceId: service.id,
          material: material,
          units: units,
          lot: lot,
          note: note,
          dentist: dentist,
          date: date,
          visitId: widget.visit?.id,
        ),
      );
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text('${tr('Record treatment')} · ${widget.tooth}'),
    content: dialogBody([
      Text(
        '${widget.patient.name} · ${tr(quadrant(widget.tooth))} ${tr(toothName(widget.tooth)).toLowerCase()}',
        style: caption,
      ),
      gap,
      DropdownButtonFormField<ClinicService>(
        initialValue: service,
        isExpanded: true,
        decoration: InputDecoration(labelText: tr('Service')),
        items: [
          for (final s in widget.store.clinic.catalog)
            DropdownMenuItem(
              value: s,
              child: Text(serviceName(s.name), overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (v) => setState(() => service = v!),
      ),
      Padding(
        padding: const EdgeInsets.only(top: 5, bottom: 14),
        child: Text(
          '${tr('Service fee')} · ${money(service.price)}',
          style: caption,
        ),
      ),
      TreatmentMaterials(
        clinic: widget.store.clinic,
        onChanged: (m, l, n) {
          material = m;
          lot = l;
          units = n;
        },
      ),
      gap,
      TextField(
        onChanged: (v) => note = v,
        maxLines: 2,
        decoration: InputDecoration(
          labelText: tr('Treatment notes (optional)'),
        ),
      ),
      gap,
      DropdownButtonFormField<String>(
        initialValue: dentist,
        isExpanded: true,
        decoration: InputDecoration(labelText: tr('Treating dentist')),
        items: [
          for (final d in widget.store.clinic.doctors)
            DropdownMenuItem(value: d.id, child: Text(d.name)),
        ],
        onChanged: widget.visit == null && !widget.store.isDoctor
            ? (v) => setState(() => dentist = v!)
            : null,
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: TextButton.icon(
          icon: const Icon(Icons.today_outlined),
          label: Text(displayDate(date)),
          onPressed: () async {
            final d = await showDatePicker(
              context: context,
              initialDate: date,
              firstDate: DateTime(1900),
              lastDate: DateTime.now(),
            );
            if (mounted && d != null) setState(() => date = d);
          },
        ),
      ),
      errorLine(error),
    ]),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: busy ? null : save,
        child: Text(tr('Save treatment')),
      ),
    ],
  );
}
