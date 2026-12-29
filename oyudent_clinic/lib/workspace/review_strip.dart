part of 'app_home.dart';

/// Show work awaiting attention without putting names on the landing screen.
class _ReviewStrip extends StatelessWidget {
  const _ReviewStrip({
    required this.store,
    required this.now,
    required this.visits,
    required this.onSchedule,
  });
  final ClinicStore store;
  final DateTime now;
  final List<Visit> visits;
  final VoidCallback onSchedule;

  @override
  Widget build(BuildContext context) {
    final hr = Module.workforce.allowed(store);
    final tasks = ClinicPriorities(
      store.clinic,
      now,
      doctor: store.signedInDoctor?.id,
      includeHR: hr,
    );
    final next = visits
        .where((v) => v.stage == Stage.booked && !v.start.isBefore(now))
        .firstOrNull;
    final overdue = visits
        .where((v) => v.stage == Stage.booked && v.start.isBefore(now))
        .length;
    final items = <Widget>[
      if (store.frontDesk && store.can('schedule'))
        _ReviewItem(
          Icons.schedule_outlined,
          _Group.care.color,
          next == null
              ? _t('View the calendar', 'Хуанли харах')
              : _t(
                  'Next at ${displayDate(next.start, 'HH:mm')}',
                  'Дараагийн цаг ${displayDate(next.start, 'HH:mm')}',
                ),
          overdue == 0
              ? _t('Booking & check-in', 'Захиалга ба ирц')
              : _t('$overdue past start time', '$overdue цаг нь өнгөрсөн'),
          overdue > 0,
          onSchedule,
        ),
      if (Module.coordination.allowed(store))
        _ReviewItem(
          Icons.route_outlined,
          _Group.office.color,
          _t('Open tasks · ${tasks.open}', 'Нээлттэй ажил · ${tasks.open}'),
          _t(
            '${tasks.lateCount} overdue  ·  ${tasks.dueToday} due today',
            'Хоцорсон ${tasks.lateCount}  ·  Өнөөдөр ${tasks.dueToday}',
          ),
          tasks.lateCount > 0,
          () => openModule(context, store, Module.coordination),
        ),
      if (hr)
        _ReviewItem(
          Icons.badge_outlined,
          _Group.team.color,
          _t(
            'Leave requests · ${tasks.leave}',
            'Чөлөөний хүсэлт · ${tasks.leave}',
          ),
          _t(
            'Renewals to review · ${tasks.renewals}',
            'Сунгалт шалгах · ${tasks.renewals}',
          ),
          tasks.renewals > 0,
          () => openModule(
            context,
            store,
            Module.workforce,
            reviewLeave: tasks.leave > 0,
          ),
        ),
    ];
    if (items.isEmpty) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, b) {
        final wide = b.maxWidth > items.length * 236;
        return Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: line),
          ),
          clipBehavior: Clip.antiAlias,
          child: wide
              ? Row(
                  children: [
                    for (final (i, item) in items.indexed) ...[
                      if (i > 0)
                        const SizedBox(
                          height: 36,
                          child: VerticalDivider(color: line, width: 1),
                        ),
                      Expanded(child: item),
                    ],
                  ],
                )
              : Column(
                  children: [
                    for (final (i, item) in items.indexed) ...[
                      if (i > 0)
                        const Divider(
                          height: 1,
                          indent: 15,
                          endIndent: 15,
                          color: line,
                        ),
                      item,
                    ],
                  ],
                ),
        );
      },
    );
  }
}

class _ReviewItem extends StatelessWidget {
  const _ReviewItem(
    this.icon,
    this.color,
    this.heading,
    this.detail,
    this.alert,
    this.open,
  );
  final IconData icon;
  final Color color;
  final String heading, detail;
  final bool alert;
  final VoidCallback open;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: open,
    hoverColor: color.withValues(alpha: .055),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Row(
        children: [
          CircleAvatar(
            radius: 18,
            backgroundColor: color.withValues(alpha: .09),
            child: Icon(icon, size: 19, color: color),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(heading, style: title(14).copyWith(fontFeatures: tabular)),
                const SizedBox(height: 3),
                Text(
                  detail,
                  style: caption.copyWith(
                    color: alert ? const Color(0xffa24612) : muted,
                    fontSize: 12,
                    fontFeatures: tabular,
                  ),
                ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded, size: 17, color: muted),
        ],
      ),
    ),
  );
}
