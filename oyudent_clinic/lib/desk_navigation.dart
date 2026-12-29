part of 'main.dart';

class _Sidebar extends StatelessWidget {
  const _Sidebar({
    required this.section,
    required this.sections,
    required this.store,
    required this.navigate,
    required this.collapsed,
    required this.toggle,
  });
  final _Section section;
  final List<_Section> sections;
  final ClinicStore store;
  final ValueChanged<_Section> navigate;
  final bool collapsed;
  final VoidCallback toggle;

  @override
  Widget build(BuildContext context) {
    const sidebar = Color(0xff122441);
    const light = Color(0xffced9ed);
    const dim = Color(0xff9fb4d4);
    final dense = MediaQuery.sizeOf(context).height < 814;
    final shared = store.session;
    final footer = sections.last;
    final primary = sections.where(
      (s) => s != footer && s != _Section.management,
    );
    final groupLabel = store.frontDesk
        ? tr('Reception')
        : roleLabel(shared!.role);
    Widget item(
      String label,
      IconData icon,
      VoidCallback action, {
      bool selected = false,
    }) {
      label = tr(label);
      final color = selected ? Colors.white : light;
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 1),
        child: Semantics(
          selected: selected,
          button: true,
          child: Tooltip(
            message: collapsed ? label : '',
            child: Material(
              color: selected ? const Color(0xff2d60cf) : Colors.transparent,
              animationDuration: const Duration(milliseconds: 140),
              borderRadius: corner,
              child: InkWell(
                onTap: action,
                overlayColor: actionOverlay(Colors.white),
                mouseCursor: SystemMouseCursors.click,
                borderRadius: corner,
                child: Container(
                  constraints: BoxConstraints(minHeight: dense ? 37 : 42),
                  padding: EdgeInsets.symmetric(
                    horizontal: collapsed ? 0 : 13,
                    vertical: 7,
                  ),
                  child: Row(
                    mainAxisAlignment: collapsed
                        ? MainAxisAlignment.center
                        : MainAxisAlignment.start,
                    children: [
                      Icon(
                        icon,
                        color: color,
                        size: 20,
                        semanticLabel: collapsed ? label : null,
                      ),
                      if (!collapsed) ...[
                        const SizedBox(width: 13),
                        Expanded(
                          child: Text(
                            label,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: selected
                                  ? FontWeight.w600
                                  : FontWeight.w500,
                              letterSpacing: -.16,
                              color: color,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    Widget link(_Section s) =>
        item(s.label, s.icon, () => navigate(s), selected: section == s);
    final divider = Divider(
      color: Colors.white.withValues(alpha: .14),
      height: 32,
      indent: 8,
      endIndent: 8,
    );
    final expand = IconButton(
      onPressed: toggle,
      tooltip: collapsed ? tr('Expand sidebar') : tr('Collapse sidebar'),
      icon: Icon(
        collapsed
            ? Icons.keyboard_double_arrow_right_rounded
            : Icons.keyboard_double_arrow_left_rounded,
        color: dim,
        size: 19,
      ),
      style: IconButton.styleFrom(
        foregroundColor: light,
        overlayColor: Colors.white,
        padding: EdgeInsets.zero,
        minimumSize: const Size.square(30),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
    );
    final clinic = shared?.branchName ?? tr('Demo clinic');
    return Container(
      width: collapsed
          ? 74
          : MediaQuery.sizeOf(context).width >= 1150
          ? 220
          : 200,
      color: sidebar,
      child: Material(
        color: Colors.transparent,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: dense ? 72 : 84,
              child: collapsed
                  ? Center(child: expand)
                  : Padding(
                      padding: const EdgeInsets.only(left: 21, right: 12),
                      child: Row(
                        children: [
                          const Expanded(child: Brand(onDark: true)),
                          const SizedBox(width: 8),
                          expand,
                        ],
                      ),
                    ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: EdgeInsets.fromLTRB(
                  collapsed ? 12 : 14,
                  0,
                  collapsed ? 12 : 14,
                  12,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (primary.isNotEmpty) ...[
                      if (!collapsed)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(13, 10, 8, 10),
                          child: Text(
                            groupLabel.toUpperCase(),
                            style: const TextStyle(
                              fontSize: 11,
                              letterSpacing: 1.15,
                              fontWeight: FontWeight.w700,
                              color: dim,
                            ),
                          ),
                        ),
                      for (final s in primary) link(s),
                    ],
                    if (sections.contains(_Section.management)) ...[
                      if (primary.isNotEmpty) divider,
                      link(_Section.management),
                    ],
                  ],
                ),
              ),
            ),
            if (shared != null && section != footer)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: item(
                  'Refresh records',
                  Icons.refresh,
                  () => refreshRecords(context, store),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 6),
              child: Align(
                alignment: collapsed ? Alignment.center : Alignment.centerLeft,
                child: LanguageMenu(compact: collapsed, onDark: true),
              ),
            ),
            const Divider(height: 1, color: Colors.white12),
            Padding(
              padding: EdgeInsets.symmetric(
                horizontal: collapsed ? 10 : 12,
                vertical: dense ? 10 : 15,
              ),
              child: Tooltip(
                message: tr(
                  footer == _Section.account
                      ? 'My account'
                      : 'Hospital settings',
                ),
                child: InkWell(
                  borderRadius: corner,
                  onTap: () => navigate(footer),
                  overlayColor: actionOverlay(Colors.white),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      vertical: 7,
                      horizontal: 6,
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            border: Border.all(color: Colors.white12),
                            color: const Color(0xff213b62),
                            borderRadius: corner,
                          ),
                          child: Icon(
                            footer.icon,
                            size: 20,
                            color: section == footer
                                ? Colors.white
                                : const Color(0xffa8cdff),
                          ),
                        ),
                        if (!collapsed) ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  tr(footer.label),
                                  style: title(
                                    13.5,
                                  ).copyWith(color: Colors.white),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  shared == null
                                      ? clinic
                                      : '$clinic · ${shared.user}',
                                  style: smallLabel.copyWith(
                                    color: dim,
                                    fontWeight: FontWeight.w400,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ),
                          ),
                          const Icon(
                            Icons.chevron_right_rounded,
                            size: 17,
                            color: dim,
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
