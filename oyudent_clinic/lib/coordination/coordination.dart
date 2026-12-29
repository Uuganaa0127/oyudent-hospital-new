import 'package:flutter/material.dart';
import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import 'tasks.dart';

export 'tasks.dart' show canCoordinate;
part 'editor.dart';

const _gap = SizedBox(height: 14);
Widget _pair(Widget a, Widget b) => LayoutBuilder(
  builder: (context, box) {
    if (box.maxWidth < 455 || MediaQuery.textScalerOf(context).scale(14) > 18) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [a, _gap, b],
      );
    }
    return Row(
      children: [
        Expanded(child: a),
        const SizedBox(width: 12),
        Expanded(child: b),
      ],
    );
  },
);

String _t(String en, String mn) => isMongolian ? mn : en;
String _kind(String key) => switch (key) {
  'referral' => _t('Referral', 'Илгээх бичиг'),
  'recall' => _t('Recall / follow-up', 'Давтан хяналт'),
  'lab' => _t('Lab follow-up', 'Лабораторийн хяналт'),
  _ => _t('Clinical handover', 'Өвчтөн хүлээлцэх'),
};
String _status(String key) => switch (key) {
  'open' => _t('Open', 'Шинэ'),
  'active' => _t('In progress', 'Хийгдэж буй'),
  'waiting' => _t('Waiting', 'Хүлээгдэж буй'),
  'done' => _t('Completed', 'Дууссан'),
  _ => _t('Cancelled', 'Цуцалсан'),
};
const _late = Color(0xffae3238),
    _green = Color(0xff087661),
    _amber = Color(0xff945100);
String _group(QueueView v) => switch (v) {
  QueueView.pending => _t('Open requests', 'Нээлттэй'),
  QueueView.overdue => _t('Overdue', 'Хугацаа хэтэрсэн'),
  QueueView.today => _t('Due today', 'Өнөөдөр'),
  QueueView.closed => _t('Closed', 'Хаагдсан'),
};
Color _color(QueueView v) => switch (v) {
  QueueView.pending => actionColor,
  QueueView.overdue => _late,
  QueueView.today => _amber,
  QueueView.closed => _green,
};
String _short(String day) => displayDate(DateTime.parse(day), 'd MMM y');
Widget _chip(String label, Color color) => Container(
  padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 9),
  decoration: BoxDecoration(
    borderRadius: corner,
    color: color.withValues(alpha: .085),
  ),
  child: Text(
    label,
    style: caption.copyWith(fontWeight: FontWeight.w600, color: color),
  ),
);

Widget _select(
  String label,
  String value,
  Map<String, String> options,
  ValueChanged<String> change, {
  Key? key,
}) => DropdownButtonFormField<String>(
  key: key ?? ValueKey((label, value)),
  initialValue: value,
  isExpanded: true,
  decoration: InputDecoration(labelText: label, isDense: true),
  items: [
    for (final item in options.entries)
      DropdownMenuItem(
        value: item.key,
        child: Text(item.value, overflow: TextOverflow.ellipsis),
      ),
  ],
  onChanged: (v) {
    if (v != null) change(v);
  },
);

class Coordination extends StatelessWidget {
  const Coordination({super.key, required this.store});
  final ClinicStore store;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) => canCoordinate(store)
        ? _Queue(
            key: ValueKey((
              store,
              store.clinic.branchId,
              store.session?.user,
              store.session?.doctorId,
            )),
            store: store,
          )
        : const SizedBox.shrink(),
  );
}

class _Queue extends StatefulWidget {
  const _Queue({super.key, required this.store});
  final ClinicStore store;
  @override
  State<_Queue> createState() => _QueueState();
}

class _QueueState extends State<_Queue> {
  final search = TextEditingController();
  QueueView view = QueueView.pending;
  String kind = '', owner = '';
  int shown = 20;
  ClinicStore get store => widget.store;
  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  void _change(VoidCallback change) => setState(() {
    shown = 20;
    change();
  });
  void _reset() {
    kind = '';
    owner = '';
    search.clear();
    view = QueueView.pending;
  }

  Future<void> _edit([CoordinationRow? row]) async {
    if (!canCoordinate(store) || (row != null && !canUpdateTask(store, row))) {
      return;
    }
    final snapshot = store.clinic;
    final next = await showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _Editor(store: store, snapshot: snapshot, row: row),
    );
    if (!mounted || next == null) return;
    _change(() {
      _reset();
      if (next == 'done' || next == 'cancelled') view = QueueView.closed;
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          _t(
            'Saved to the coordination queue.',
            'Зохицуулалтын жагсаалтад хадгаллаа.',
          ),
        ),
      ),
    );
  }

  Widget _summary(List<CoordinationRow> tasks, String today) => LayoutBuilder(
    builder: (context, c) {
      final cols = c.maxWidth > 750
          ? 4
          : c.maxWidth > 285
          ? 2
          : 1;
      return Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final item in QueueView.values)
            SizedBox(
              width: (c.maxWidth - 10 * (cols - 1)) / cols,
              child: Material(
                color: view == item
                    ? _color(item).withValues(alpha: .085)
                    : Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: corner,
                  side: BorderSide(color: view == item ? _color(item) : line),
                ),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  key: ValueKey('coord-${item.name}'),
                  onTap: () => _change(() => view = item),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${tasks.where((r) => inQueue(r, item, today)).length}',
                          style: title(23).copyWith(
                            color: _color(item),
                            fontFeatures: tabular,
                          ),
                        ),
                        Text(
                          _group(item),
                          style: caption.copyWith(
                            fontWeight: FontWeight.w600,
                            color: view == item ? _color(item) : ink,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );

  Widget _filters() => LayoutBuilder(
    builder: (context, c) {
      final wide = c.maxWidth >= 780;
      final searchBox = TextField(
        controller: search,
        onChanged: (_) => _change(() {}),
        decoration: InputDecoration(
          isDense: true,
          labelText: _t('Patient, chart or request', 'Өвчтөн, карт, хүсэлт'),
          prefixIcon: const Icon(Icons.search),
          suffixIcon: search.text.isEmpty
              ? null
              : IconButton(
                  onPressed: () => _change(search.clear),
                  icon: const Icon(Icons.close),
                ),
        ),
      );
      final kinds = _select(_t('Type', 'Төрөл'), kind, {
        '': _t('All types', 'Бүх төрөл'),
        for (final k in taskKinds) k: _kind(k),
      }, (v) => _change(() => kind = v));
      final owners = _select(_t('Owner', 'Хариуцагч'), owner, {
        '': _t('All doctors', 'Бүх эмч'),
        for (final d in store.clinic.doctors) d.id: d.name,
      }, (v) => _change(() => owner = v));
      if (wide) {
        return Row(
          children: [
            Expanded(flex: 4, child: searchBox),
            const SizedBox(width: 12),
            Expanded(flex: 3, child: kinds),
            const SizedBox(width: 12),
            Expanded(flex: 3, child: owners),
          ],
        );
      }
      return Column(children: [searchBox, _gap, _pair(kinds, owners)]);
    },
  );

  Widget _item(CoordinationRow r, String today) {
    final c = store.clinic;
    final p = c.person(r['patient']), d = c.doctor(r['dentist']);
    final past = inQueue(r, QueueView.overdue, today),
        now = inQueue(r, QueueView.today, today);
    final events = r['history'] as List;
    final done = inQueue(r, QueueView.closed, today);
    final canEdit = canUpdateTask(store, r);
    final icon = switch (r['kind']) {
      'referral' => Icons.forward_to_inbox_outlined,
      'lab' => Icons.science_outlined,
      'recall' => Icons.event_repeat_outlined,
      _ => Icons.handshake_outlined,
    };
    final identity = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 5,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Icon(icon, size: 16, color: muted),
            Text('#${r["id"]} · ${_kind(r["kind"])}', style: caption),
            _chip(
              _status(r['status']),
              done
                  ? _green
                  : r['status'] == 'waiting'
                  ? _amber
                  : actionColor,
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(r['subject'], style: title(16)),
        const SizedBox(height: 4),
        Text('${p.name} · ${p.chart}', style: caption.copyWith(color: ink)),
      ],
    );
    final responsible = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            ClinicAvatar(d.name, size: 25),
            const SizedBox(width: 8),
            Expanded(child: Text(d.name, style: title(14))),
          ],
        ),
        const SizedBox(height: 6),
        Text(
          '${past
              ? _group(QueueView.overdue)
              : now
              ? _group(QueueView.today)
              : _t("Due", "Хугацаа")} · ${_short(r["due"])}',
          style: caption.copyWith(
            color: past
                ? _late
                : now
                ? _amber
                : muted,
            fontWeight: past || now ? FontWeight.w700 : FontWeight.w500,
          ),
        ),
      ],
    );
    final edit = canEdit
        ? OutlinedButton(
            key: ValueKey('coord-edit-${r["id"]}'),
            onPressed: () => _edit(r),
            child: Text(
              done ? _t('Reopen', 'Дахин нээх') : _t('Update', 'Шинэчлэх'),
            ),
          )
        : Text(_t('View only', 'Зөвхөн харах'), style: caption);
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: panel(
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 2),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              LayoutBuilder(
                builder: (context, c) {
                  if (c.maxWidth < 620) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [identity, _gap, responsible, _gap, edit],
                    );
                  }
                  return Row(
                    children: [
                      Expanded(flex: 5, child: identity),
                      const SizedBox(width: 16),
                      Expanded(flex: 3, child: responsible),
                      const SizedBox(width: 12),
                      edit,
                    ],
                  );
                },
              ),
              const SizedBox(height: 8),
              Text(
                events.last['note'],
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: caption,
              ),
              ExpansionTile(
                key: ValueKey('timeline-${r["id"]}'),
                tilePadding: EdgeInsets.zero,
                childrenPadding: const EdgeInsets.only(bottom: 12),
                dense: true,
                title: Text(
                  '${_t("History", "Түүх")} · ${events.length}',
                  style: caption.copyWith(
                    color: actionColor,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                children: [
                  for (final e in events.reversed)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.fromLTRB(12, 5, 6, 12),
                      decoration: const BoxDecoration(
                        border: Border(
                          left: BorderSide(color: stroke, width: 2),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${displayDate(DateTime.parse(e["at"]).toLocal(), "d MMM y, HH:mm")} · ${e["actor"]}',
                            style: caption,
                          ),
                          Text(
                            '${_status(e["status"])} · ${c.doctor(e["dentist"]).name} · ${_short(e["due"])}',
                            style: title(14),
                          ),
                          const SizedBox(height: 4),
                          SelectableText(e['note']),
                        ],
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = store.clinic, today = taskDay(DateTime.now());
    final tasks = taskQueue(c, owner: owner, kind: kind, search: search.text);
    final list = tasks.where((r) => inQueue(r, view, today)).toList();
    if (view == QueueView.closed) {
      list.sort(
        (a, b) => DateTime.parse(
          b['history'].last['at'],
        ).compareTo(DateTime.parse(a['history'].last['at'])),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        panel(
          Padding(
            padding: const EdgeInsets.all(17),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    Text(
                      _t('Care coordination', 'Тусламжийн зохицуулалт'),
                      style: title(21),
                    ),
                    FilledButton.icon(
                      onPressed: c.patients.isEmpty || c.doctors.isEmpty
                          ? null
                          : () => _edit(),
                      icon: const Icon(Icons.add, size: 18),
                      label: Text(_t('New request', 'Шинэ хүсэлт')),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  _t(
                    'Track referrals, recalls, lab work and handovers. This queue sends no messages and creates no bookings or lab orders.',
                    'Илгээх бичиг, давтан хяналт, лабораторийн ажил, өвчтөн хүлээлцэхийг бүртгэнэ. Мессеж илгээхгүй, цаг болон лабораторийн захиалга үүсгэхгүй.',
                  ),
                  style: caption,
                ),
                _gap,
                _summary(tasks, today),
                _gap,
                _filters(),
                if (c.patients.isEmpty || c.doctors.isEmpty) ...[
                  _gap,
                  Text(
                    _t(
                      'Register a patient and a doctor first.',
                      'Эхлээд өвчтөн, эмчээ бүртгэнэ үү.',
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        if (list.isEmpty)
          Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              children: [
                const Icon(Icons.inbox_outlined, color: muted, size: 32),
                const SizedBox(height: 8),
                Text(
                  _t(
                    'No requests in this view.',
                    'Энэ жагсаалтад хүсэлт алга.',
                  ),
                  style: title(15),
                ),
                if (search.text.isNotEmpty ||
                    kind.isNotEmpty ||
                    owner.isNotEmpty ||
                    view != QueueView.pending)
                  TextButton(
                    onPressed: () => _change(_reset),
                    child: Text(_t('Reset filters', 'Шүүлтүүр арилгах')),
                  ),
              ],
            ),
          ),
        for (final row in list.take(shown)) _item(row, today),
        if (list.length > shown)
          TextButton(
            onPressed: () => setState(() => shown += 20),
            child: Text(_t('Show more', 'Цааш үзэх')),
          ),
      ],
    );
  }
}
