import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../hospital/files.dart';
import '../l10n/language.dart';
import '../records.dart';
import 'model.dart';

part 'forms.dart';

const _amber = Color(0xffa04b12);
const _green = Color(0xff007360);

class Workforce extends StatelessWidget {
  const Workforce({super.key, required this.store, this.reviewLeave = false});
  final bool reviewLeave;
  final ClinicStore store;

  static bool allowed(ClinicStore store) {
    final api = store.session;
    return store.portalPatient == null &&
        (api == null ||
            (api.admin &&
                api.branch == store.clinic.branchId &&
                store.can('hr')));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (_, _) => allowed(store)
        ? _Board(
            reviewLeave: reviewLeave,
            key: ValueKey((store, store.session?.user, store.clinic.branchId)),
            store: store,
          )
        : const SizedBox.shrink(),
  );
}

class _Board extends StatefulWidget {
  const _Board({super.key, required this.store, required this.reviewLeave});
  final bool reviewLeave;
  final ClinicStore store;
  @override
  State<_Board> createState() => _BoardState();
}

Widget _tag(String label, [Color color = actionColor]) => DecoratedBox(
  decoration: BoxDecoration(
    color: color.withValues(alpha: .08),
    borderRadius: corner,
  ),
  child: Padding(
    padding: const EdgeInsets.symmetric(vertical: 5, horizontal: 9),
    child: Text(
      label,
      style: smallLabel.copyWith(color: color, fontWeight: FontWeight.w600),
    ),
  ),
);

Widget _box(List<Widget> children) => panel(
  Padding(
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: children,
    ),
  ),
);

Widget _line(Widget content, Widget action) => LayoutBuilder(
  builder: (_, box) => box.maxWidth < 440
      ? Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 8,
          children: [content, action],
        )
      : Row(
          children: [
            Expanded(child: content),
            const SizedBox(width: 16),
            Flexible(
              fit: FlexFit.loose,
              child: Align(alignment: Alignment.centerRight, child: action),
            ),
          ],
        ),
);

class _BoardState extends State<_Board> {
  ClinicStore get store => widget.store;
  late int section = widget.reviewLeave ? 1 : 0;
  String query = '';
  late DateTime month = _initialDay();
  DateTime _initialDay() {
    if (widget.reviewLeave) {
      final pending = [
        for (final r in store.clinic.rows('leaveRequests'))
          if (r['status'] == 'pending') r['start'] as String,
      ]..sort();
      if (pending.isNotEmpty) return DateTime.parse(pending.first);
    }
    return dayOf(DateTime.now());
  }

  final manual = <int, PayHours>{};

  void _notice(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  bool _current(Clinic c) {
    if (!mounted || !Workforce.allowed(store)) return false;
    if (!identical(store.clinic, c) ||
        (store.session != null && store.session!.user != c.actor)) {
      _notice(
        hrText(
          'Branch data changed. Reopen the form.',
          'Салбарын мэдээлэл өөрчлөгдлөө. Маягтыг дахин нээнэ үү.',
        ),
      );
      return false;
    }
    return true;
  }

  Future<void> _commit(Clinic c, Future<Clinic?> form) async {
    final result = await form;
    if (result == null || !_current(c)) return;
    try {
      await store.update((_) => result);
    } catch (_) {
      _notice(
        hrText(
          'Save not confirmed. Refresh and review this branch.',
          'Хадгалалт баталгаажаагүй. Салбарын мэдээллийг шинэчилж шалгана уу.',
        ),
      );
    }
  }

  Future<bool> _confirm(String heading, String text, String action) async =>
      await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          scrollable: true,
          title: Text(heading),
          content: Text(text),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(hrText('Cancel', 'Болих')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(action),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> _decide(
    Clinic c,
    HrRow p,
    HrRow r,
    bool approve,
    int bookings,
  ) async {
    final action = approve
        ? hrText('Approve leave', 'Амралт зөвшөөрөх')
        : hrText('Reject request', 'Хүсэлт татгалзах');
    if (!await _confirm(
          action,
          '${p['name']} • ${r['start']} – ${r['end']}\n\n$bookings ${hrText('bookings. This decision is final. Adjust schedules separately.', 'захиалга. Шийдвэрийг буцаах боломжгүй. Хуваарийг тусад нь тохируулна уу.')}',
          hrText('Confirm', 'Батлах'),
        ) ||
        !_current(c)) {
      return;
    }
    try {
      await _commit(c, Future.value(decideLeave(c, r['id'], approve: approve)));
    } on FormatException catch (e) {
      _notice(e.message);
    }
  }

  Future<void> _export(Clinic c, List<PayEstimate> data) async {
    if (!await _confirm(
          hrText('Private pay estimates', 'Цалингийн нууц мэдээлэл'),
          hrText(
            'The CSV includes names, hours and current rates. Use a private location.',
            'CSV файлд нэр, цаг, цалин орно. Хамгаалалттай байршилд хадгална уу.',
          ),
          hrText('Export CSV', 'CSV татах'),
        ) ||
        !_current(c)) {
      return;
    }
    try {
      await exportFile(
        'oyudent-estimate-${c.branchId}-${hrDay(month).substring(0, 7)}.csv',
        payCsv(store.branchName, month, data),
      );
    } catch (_) {
      _notice(hrText('Could not save CSV.', 'CSV хадгалж чадсангүй.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = store.clinic, now = DateTime.now(), people = c.rows('employees');
    final pending = c
        .rows('leaveRequests')
        .where((r) => r['status'] == 'pending')
        .length;
    final alerts = people.where((p) => hrAlerts(p, now).isNotEmpty).length;
    final labels = [
      hrText('Employees', 'Ажилтнууд'),
      hrText('Leave', 'Амралт'),
      hrText('Pay estimates', 'Цалингийн тооцоо'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        _box([
          _line(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(hrText('Workforce', 'Хүний нөөц'), style: title(22)),
                const SizedBox(height: 4),
                Text(
                  store.session == null
                      ? hrText('Local demo', 'Туршилтын горим')
                      : store.branchName,
                  style: caption,
                ),
              ],
            ),
            FilledButton.icon(
              onPressed: () async {
                await _commit(c, _editProfile(context, c, null));
                if (mounted && !identical(c, store.clinic)) {
                  setState(() {
                    section = 0;
                    query = '';
                  });
                }
              },
              icon: const Icon(Icons.person_add_alt_1_outlined, size: 18),
              label: Text(hrText('Add employee', 'Ажилтан нэмэх')),
            ),
          ),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _tag('${people.length} ${hrText('profiles', 'ажилтан')}'),
              _tag(
                '$alerts ${hrText('with alerts', 'сануулгатай')}',
                alerts > 0 ? _amber : muted,
              ),
              _tag(
                '$pending ${hrText('pending', 'хүлээгдэж буй')}',
                pending > 0 ? _amber : muted,
              ),
            ],
          ),
          const Divider(),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (int i = 0; i < 3; i++)
                ChoiceChip(
                  label: Text(labels[i]),
                  showCheckmark: false,
                  selected: section == i,
                  onSelected: (_) => setState(() => section = i),
                  avatar: Icon(
                    [
                      Icons.badge_outlined,
                      Icons.beach_access_outlined,
                      Icons.calculate_outlined,
                    ][i],
                    size: 18,
                    color: i == section ? actionColor : muted,
                  ),
                ),
            ],
          ),
        ]),
        if (people.isEmpty)
          _box([
            const Icon(Icons.groups_2_outlined, color: actionColor, size: 38),
            Text(
              hrText(
                'Build your branch directory',
                'Салбарын ажилтнаа бүртгэх',
              ),
              textAlign: TextAlign.center,
              style: title(17),
            ),
            Text(
              hrText(
                'Add staff from any department. Link a doctor to use completed attendance in pay estimates.',
                'Бүх албан тушаалын ажилтныг бүртгэнэ. Эмчтэй холбовол хаасан ирцээр цалинг тооцно.',
              ),
              textAlign: TextAlign.center,
              style: caption,
            ),
          ])
        else
          ...switch (section) {
            0 => _profiles(c, people, now),
            1 => _leave(c, people, now),
            _ => _pay(c),
          },
      ],
    );
  }

  List<Widget> _profiles(Clinic c, List<HrRow> people, DateTime now) {
    final roles = staffRoles;
    final matches = people
        .where(
          (p) =>
              '${p['name']} ${roles[p['role']]}'.toLowerCase().contains(query),
        )
        .toList();
    return [
      TextFormField(
        initialValue: query,
        onChanged: (v) => setState(() => query = v.trim().toLowerCase()),
        decoration: InputDecoration(
          prefixIcon: const Icon(Icons.search),
          hintText: hrText(
            'Search name or position',
            'Нэр, албан тушаалаар хайх',
          ),
        ),
      ),
      if (matches.isEmpty)
        Text(
          hrText('No matching employees.', 'Ажилтан олдсонгүй.'),
          style: caption,
        ),
      for (final p in matches)
        _box([
          _line(
            _name(p),
            OutlinedButton.icon(
              onPressed: () => _commit(c, _editProfile(context, c, p)),
              icon: const Icon(Icons.edit_outlined, size: 16),
              label: Text(hrText('Edit profile', 'Засах')),
            ),
          ),
          Wrap(
            spacing: 12,
            runSpacing: 6,
            children: [
              Text(
                '${hrText('Contract', 'Гэрээ')}  ${p['start']} – ${p['end'] ?? hrText('Open', 'Хугацаагүй')}',
                style: caption,
              ),
              if (p['licenseExpiry'] != null)
                Text(
                  '${hrText('License', 'Лиценз')}  ${p['licenseExpiry']}',
                  style: caption,
                ),
              if (p['doctorId'] != null)
                Text(
                  '${hrText('Linked', 'Холбоос')}  ${c.doctors.firstWhere((d) => d.id == p['doctorId']).name}',
                  style: caption,
                ),
            ],
          ),
          if (hrAlerts(p, now).isNotEmpty)
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [for (final a in hrAlerts(p, now)) _tag(a, _amber)],
            ),
        ]),
    ];
  }

  Widget _name(HrRow p) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(p['name'], style: title(16)),
      Text('${staffRoles[p['role']]}  ·  #${p['id']}', style: caption),
    ],
  );

  Widget _period() {
    void move(int delta) => setState(() {
      month = DateTime(month.year, month.month + delta);
      manual.clear();
    });
    return Row(
      children: [
        IconButton(
          onPressed: month.year == 1900 && month.month == 1
              ? null
              : () => move(-1),
          icon: const Icon(Icons.chevron_left),
          tooltip: hrText('Previous', 'Өмнөх'),
        ),
        Expanded(
          child: Text(
            displayDate(month, 'MMMM yyyy'),
            textAlign: TextAlign.center,
            style: title(16),
          ),
        ),
        IconButton(
          onPressed: month.year == 2100 && month.month == 12
              ? null
              : () => move(1),
          icon: const Icon(Icons.chevron_right),
          tooltip: hrText('Next', 'Дараах'),
        ),
      ],
    );
  }

  List<Widget> _leave(Clinic c, List<HrRow> people, DateTime today) {
    final requests =
        c
            .rows('leaveRequests')
            .where((r) => r['start'].startsWith('${month.year}-'))
            .toList()
          ..sort(
            (a, b) => a['status'] == b['status']
                ? b['start'].compareTo(a['start'])
                : a['status'] == 'pending'
                ? -1
                : b['status'] == 'pending'
                ? 1
                : a['status'].compareTo(b['status']),
          );
    final dates = {for (final p in people) p['id'] as int: p};
    final calendar = _box([_period(), _calendar(requests, dates, today)]);
    final balances = _box([
      Text(
        '${hrText('Annual leave balances', 'Жилийн амралтын үлдэгдэл')} · ${month.year}',
        style: title(17),
      ),
      Text(
        hrText(
          'Approved leave reduces balances and updates shift coverage. Reschedule affected bookings separately.',
          'Баталсан чөлөөг үлдэгдлээс хасаж, ээлжийн хуваарьт харуулна. Давхардсан цаг захиалгыг тусад нь өөрчилнө үү.',
        ),
        style: caption,
      ),
      for (final p in people) ...[const Divider(), _balance(c, p, month)],
    ]);
    final decisions = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        Text(
          '${hrText('Leave requests', 'Амралтын хүсэлтүүд')} · ${month.year}',
          style: title(17),
        ),
        if (requests.isEmpty)
          Text(
            hrText('No requests for this year.', 'Энэ жилийн хүсэлт байхгүй.'),
            style: caption,
          ),
        for (final r in requests) _review(c, dates[r['employee']]!, r),
      ],
    );
    return [
      LayoutBuilder(
        builder: (context, b) {
          if (b.maxWidth < 900 ||
              MediaQuery.textScalerOf(context).scale(14) > 18) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 16,
              children: [calendar, balances, decisions],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 18,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 14,
                  children: [calendar, balances],
                ),
              ),
              Expanded(child: decisions),
            ],
          );
        },
      ),
    ];
  }

  Widget _calendar(
    List<HrRow> requests,
    Map<int, HrRow> people,
    DateTime today,
  ) {
    final first = DateTime(month.year, month.month);
    final days = DateTime(month.year, month.month + 1, 0).day;
    final offset = first.weekday - 1;
    final labels = isMongolian
        ? ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня']
        : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
    final active = requests.where((r) => r['status'] != 'rejected').toList();
    List<HrRow> covering(DateTime date) {
      final key = hrDay(date);
      return active
          .where(
            (r) =>
                key.compareTo(r['start']) >= 0 && key.compareTo(r['end']) <= 0,
          )
          .toList();
    }

    final selected = covering(month);
    Widget cell(int day) {
      if (day < 1 || day > days) return const SizedBox.shrink();
      final date = DateTime(month.year, month.month, day);
      final onDay = covering(date);
      final statuses = onDay.map((r) => r['status']).toSet();
      final chosen = month.day == day;
      return Semantics(
        selected: chosen,
        button: true,
        label:
            '${displayDate(date)} · ${onDay.length} ${hrText('requests', 'хүсэлт')}',
        child: Padding(
          padding: const EdgeInsets.all(1),
          child: Material(
            shape: RoundedRectangleBorder(
              borderRadius: corner,
              side:
                  today.day == day &&
                      today.month == date.month &&
                      today.year == date.year
                  ? const BorderSide(color: actionColor)
                  : BorderSide.none,
            ),
            color: chosen
                ? actionTint
                : onDay.isEmpty
                ? Colors.white
                : subtle,
            child: InkWell(
              borderRadius: corner,
              onTap: () => setState(() => month = date),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 7),
                child: Column(
                  children: [
                    Text(
                      '$day',
                      style: caption.copyWith(
                        color: chosen ? actionColor : ink,
                        fontWeight: chosen ? FontWeight.bold : FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: 3),
                    SizedBox(
                      height: 5,
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        spacing: 3,
                        children: [
                          for (final status in statuses)
                            DecoratedBox(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: status == 'approved' ? _green : _amber,
                              ),
                              child: const SizedBox.square(dimension: 5),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 4,
      children: [
        Row(
          children: [
            for (final day in labels)
              Expanded(
                child: Center(child: Text(day, style: smallLabel)),
              ),
          ],
        ),
        for (int i = 0; i < days + offset; i += 7)
          Row(
            children: [
              for (int j = 1; j <= 7; j++)
                Expanded(child: cell(i + j - offset)),
            ],
          ),
        const Divider(),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(displayDate(month), style: title(14)),
            _tag('● ${hrText('Approved', 'Зөвшөөрсөн')}', _green),
            _tag('● ${hrText('Pending', 'Хүлээгдэж буй')}', _amber),
          ],
        ),
        if (selected.isEmpty)
          Text(
            hrText('No leave on this day.', 'Энэ өдөр амрах ажилтан байхгүй.'),
            style: caption,
          ),
        for (final r in selected)
          Text(
            '● ${people[r['employee']]!['name']} · ${r['status'] == 'approved' ? hrText('Approved', 'Зөвшөөрсөн') : hrText('Pending', 'Хүлээгдэж буй')}',
            style: caption.copyWith(
              color: r['status'] == 'approved' ? _green : _amber,
            ),
          ),
      ],
    );
  }

  Widget _balance(Clinic c, HrRow p, DateTime initial) {
    final remaining = p['leaveDays'] - leaveUsed(c, p['id'], month.year);
    final absent = c
        .rows('leaveRequests')
        .any(
          (r) =>
              r['employee'] == p['id'] &&
              r['status'] == 'approved' &&
              _today(r),
        );
    return _line(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _name(p),
          Text(
            '$remaining / ${p['leaveDays']} ${hrText('days left', 'хоног үлдсэн')}',
            style: caption.copyWith(color: _green),
          ),
          if (absent)
            _tag(hrText('On leave today', 'Өнөөдөр амарч байна'), _green),
        ],
      ),
      OutlinedButton(
        onPressed: () async {
          final result = await _newLeave(context, c, p, initial);
          if (result == null || !mounted) return;
          await _commit(c, Future.value(result));
          if (mounted && identical(store.clinic, result)) {
            setState(() {
              final selected = DateTime.parse(
                result.rows('leaveRequests').last['start'],
              );
              if (selected.year != month.year ||
                  selected.month != month.month) {
                manual.clear();
              }
              month = selected;
            });
          }
        },
        child: Text(hrText('Request leave', 'Амралт хүсэх')),
      ),
    );
  }

  bool _today(HrRow r) {
    final today = hrDay(DateTime.now());
    return today.compareTo(r['start']) >= 0 && today.compareTo(r['end']) <= 0;
  }

  Widget _review(Clinic c, HrRow p, HrRow r) {
    final n = _visits(c, p, r['start'], r['end']);
    final pending = r['status'] == 'pending',
        approved = r['status'] == 'approved';
    return _box([
      _line(
        _name(p),
        _tag(
          pending
              ? hrText('Pending', 'Хүлээгдэж буй')
              : approved
              ? hrText('Approved', 'Зөвшөөрсөн')
              : hrText('Rejected', 'Татгалзсан'),
          pending
              ? _amber
              : approved
              ? _green
              : muted,
        ),
      ),
      Text(
        '${r['start']} – ${r['end']}   ·   ${leaveLength(r)} ${hrText(leaveLength(r) == 1 ? 'day' : 'days', 'хоног')}   ·   ${r['actor']}',
        style: caption,
      ),
      if (n > 0 && (pending || approved))
        Text(
          '$n ${hrText(n == 1 ? 'booking needs review' : 'bookings need review', 'захиалгыг шалгана уу')}',
          style: caption.copyWith(color: _amber),
        ),
      if (pending)
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            FilledButton(
              onPressed: () => _decide(c, p, r, true, n),
              child: Text(hrText('Approve', 'Зөвшөөрөх')),
            ),
            OutlinedButton(
              onPressed: () => _decide(c, p, r, false, n),
              child: Text(hrText('Reject', 'Татгалзах')),
            ),
          ],
        ),
    ]);
  }

  List<Widget> _pay(Clinic c) {
    final data = estimates(c, month, manual);
    final sum = data.fold<int>(0, (sum, e) => sum + e.gross);
    return [
      _box([
        _period(),
        _line(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                hrText('Estimated gross', 'Урьдчилсан нийт цалин'),
                style: caption,
              ),
              Text(
                money(sum),
                style: title(
                  23,
                ).copyWith(color: actionColor, fontFeatures: tabular),
              ),
            ],
          ),
          OutlinedButton.icon(
            onPressed: data.isEmpty ? null : () => _export(c, data),
            icon: const Icon(Icons.download_outlined, size: 17),
            label: Text(hrText('Export CSV', 'CSV татах')),
          ),
        ),
        Text(
          hrText(
            'Current rates × hours. Monthly rates are divided by standard hours. Closed shifts only. Defaults are 160 h/month and 150% after 8 h/day.',
            'Одоогийн үнэлгээг цагаар үржүүлнэ. Сарын цалинг норм цагт хуваана. Хаасан ирцийг тооцно. Анхны тохиргоо сард 160 цаг, өдөрт 8 цагаас хойш 150%.',
          ),
          style: caption,
        ),
        Text(
          hrText(
            'Planning only. Excludes deductions and paid leave. Manual changes clear when you change period or leave this page.',
            'Зөвхөн төлөвлөлтөд. Суутгал болон цалинтай амралт ороогүй. Хугацаа солих эсвэл хуудаснаас гарахад гараар оруулсан утга арилна.',
          ),
          style: caption,
        ),
      ]),
      if (data.isEmpty)
        Text(
          hrText('No contracts this month.', 'Энэ сард хүчинтэй гэрээ алга.'),
          style: caption,
        ),
      for (final e in data) _estimate(c, e),
    ];
  }

  Widget _estimate(Clinic c, PayEstimate e) {
    final p = e.person, h = e.hours;
    final monthly = p['payType'] == 'monthly';
    final source = h.manual
        ? hrText('Manual', 'Гараар')
        : p['doctorId'] == null
        ? hrText('Enter hours', 'Цаг оруулна уу')
        : hrText('Attendance', 'Ирц');
    return _box([
      _line(_name(p), Text(money(e.gross), style: title(19))),
      Wrap(
        spacing: 8,
        runSpacing: 6,
        children: [
          _tag(source, h.manual ? _green : actionColor),
          _tag(
            '${money(p['rate'])} / ${monthly ? hrText('month', 'сар') : hrText('hour', 'цаг')}',
            muted,
          ),
          if (monthly)
            _tag('${h.standard} ${hrText('standard h', 'норм цаг')}', muted),
        ],
      ),
      Text(
        '${hrText('Regular', 'Үндсэн')}  ${_clock(h.regular)}    ·    ${hrText('Overtime', 'Илүү цаг')}  ${_clock(h.overtime)} × ${h.factor}%',
        style: caption.copyWith(fontFeatures: tabular),
      ),
      Wrap(
        spacing: 8,
        runSpacing: 6,
        children: [
          OutlinedButton(
            onPressed: () async {
              final next = await _editHours(context, e);
              if (next != null && _current(c)) {
                setState(() => manual[p['id']] = next);
              }
            },
            child: Text(hrText('Adjust hours', 'Цаг өөрчлөх')),
          ),
          if (h.manual)
            TextButton(
              onPressed: () => setState(() => manual.remove(p['id'])),
              child: Text(hrText('Reset', 'Сэргээх')),
            ),
        ],
      ),
    ]);
  }
}
