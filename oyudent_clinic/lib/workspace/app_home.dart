import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'priorities.dart';
import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../hospital/hub.dart';
import '../scan/scan.dart';
import '../smile/smile_page.dart';
import '../handcue/handcue.dart';
import '../studios/studios.dart';
import 'project_chats.dart';
import '../tailan/report.dart' show ReportPeriod;

part 'workspace_art.dart';
part 'review_strip.dart';

String _t(String en, String mn) => isMongolian ? mn : en;

enum _Group {
  care('Patient care', 'Эмчилгээ', Color(0xff2461cb)),
  office('Operations', 'Үйл ажиллагаа', Color(0xff087866)),
  team('People & HR', 'Хүний нөөц', Color(0xff7748b5));

  const _Group(this.en, this.mn, this.color);
  final String en, mn;
  final Color color;
  String get label => _t(en, mn);
}

class _Entry {
  const _Entry(
    this.name,
    this.sub,
    this.icon,
    this.color,
    this.open, {
    this.group,
    this.keywords = '',
  });
  final String name, sub, keywords;
  final IconData icon;
  final Color color;
  final VoidCallback open;
  final _Group? group;
  bool matches(String q) => '$name $sub $keywords'.toLowerCase().contains(q);
}

/// Permission checks here control discoverability. The store and each
/// destination repeat them when data is loaded or changed.
class AppHome extends StatefulWidget {
  const AppHome({
    super.key,
    required this.store,
    required this.onBook,
    required this.onRegister,
    required this.onSchedule,
    required this.onPatients,
    required this.onSettings,
  });
  final ClinicStore store;
  final VoidCallback onBook, onRegister, onSchedule, onPatients, onSettings;
  static bool allowed(ClinicStore s) =>
      clinicalAccess(s) && (s.frontDesk || s.signedInDoctor != null);
  @override
  State<AppHome> createState() => _AppHomeState();
}

class _AppHomeState extends State<AppHome> {
  final _search = TextEditingController();
  final _searchFocus = FocusNode();
  @override
  void initState() {
    super.initState();
    HardwareKeyboard.instance.addHandler(_shortcut);
  }

  bool _shortcut(KeyEvent event) {
    if (event is! KeyDownEvent ||
        !mounted ||
        ModalRoute.of(context)?.isCurrent != true) {
      return false;
    }
    final keyboard = HardwareKeyboard.instance;
    if ((keyboard.isControlPressed || keyboard.isMetaPressed) &&
        event.logicalKey == LogicalKeyboardKey.keyK) {
      _searchFocus.requestFocus();
      _search.selection = TextSelection(
        baseOffset: 0,
        extentOffset: _search.text.length,
      );
      final target = _searchFocus.context;
      if (target != null) Scrollable.ensureVisible(target);
      return true;
    }
    if (event.logicalKey == LogicalKeyboardKey.escape &&
        _searchFocus.hasFocus) {
      _clear();
      _searchFocus.unfocus();
      return true;
    }
    return false;
  }

  void _clear() => setState(() {
    _search.clear();
    query = '';
    group = null;
  });
  String query = '';
  _Group? group;
  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(_shortcut);
    _searchFocus.dispose();
    _search.dispose();
    super.dispose();
  }

  void _page(Widget page) {
    if (clinicalAccess(widget.store)) {
      Navigator.push(context, MaterialPageRoute<void>(builder: (_) => page));
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    if (!AppHome.allowed(store)) return const SizedBox.shrink();
    final now = DateTime.now();
    final clinic = store.clinic;
    final front = store.frontDesk;
    final visits = clinic
        .on(now)
        .where(
          (v) =>
              v.stage != Stage.cancelled &&
              (!store.isDoctor || v.dentist == store.signedInDoctor!.id),
        )
        .toList();
    final entries = <_Entry>[];
    void module(Module m, _Group g, String en, String mn, {String? name}) {
      if (m.allowed(store)) {
        entries.add(
          _Entry(
            name ?? tr(m.label),
            _t(en, mn),
            m.icon,
            g.color,
            () => openModule(context, store, m),
            group: g,
            keywords: '${m.label} $en $mn',
          ),
        );
      }
    }

    final studios = [
      _Entry(
        'Smile AI',
        _t('Photo & smile preview', 'Зураг, инээмсэглэл'),
        Icons.auto_awesome_rounded,
        const Color(0xff9743ad),
        () => _page(SmilePage(store: store)),
        keywords: 'photo teeth зураг инээмсэглэл',
      ),
      _Entry(
        'Auto Splint',
        _t('Design a night guard', 'Чиг загварчлах'),
        Icons.shield_outlined,
        const Color(0xff007c71),
        () => openStudio(context, store, Studio.splint),
        keywords: 'cad чиг splint stl',
      ),
      _Entry(
        'Oyudent Ortho',
        _t('CBCT & alignment', 'CBCT, гажиг засал'),
        Icons.view_in_ar_rounded,
        const Color(0xff2558bf),
        () => openStudio(context, store, Studio.ortho),
        keywords: 'orthodontics dicom гажиг засал',
      ),
      _Entry(
        'HandCue',
        _t('Touch-free chart', 'Дохио таних'),
        Icons.back_hand_outlined,
        const Color(0xffb65a1b),
        () => _page(const HandCuePage()),
        keywords: 'gesture camera камер дохио',
      ),
    ].where((a) => a.matches(query)).toList();
    if (front && store.can('schedule')) {
      entries.add(
        _Entry(
          _t('Bookings', 'Цаг захиалга'),
          _t('Calendar & check-in', 'Хуваарь, бүртгэл'),
          Icons.date_range_rounded,
          _Group.care.color,
          widget.onSchedule,
          group: _Group.care,
          keywords: 'calendar booking цаг хуваарь',
        ),
      );
    }
    if (Module.tailan.allowed(store)) {
      final due = ReportPeriod(now).due;
      module(
        Module.tailan,
        _Group.office,
        'Monthly due ${displayDate(due, "d MMM")}',
        'Тайлан өгөх өдөр • ${displayDate(due, "d MMM")}',
        name: _t('Clinic reports', 'Эмнэлгийн тайлан'),
      );
    }
    module(
      Module.coordination,
      _Group.care,
      'Referrals, recalls & handoffs',
      'Илгээх, давтан дуудах, шилжүүлэх',
    );
    module(
      Module.workforce,
      _Group.team,
      'Employees, leave & payroll',
      'Ажилтан, чөлөө, цалин',
    );
    module(
      Module.exchange,
      _Group.office,
      'FHIR R4 patient export',
      'FHIR R4 өвчтөний мэдээлэл',
    );
    module(Module.attendance, _Group.team, 'Hours & overtime', 'Ирц, илүү цаг');
    module(Module.staffing, _Group.team, 'Shifts & time off', 'Ээлж, чөлөө');
    if (front && store.can('patients')) {
      entries.add(
        _Entry(
          tr('Patient directory'),
          _t('Search & register', 'Хайх, бүртгэх'),
          Icons.people_alt_outlined,
          _Group.care.color,
          widget.onPatients,
          group: _Group.care,
          keywords: 'patients үйлчлүүлэгч',
        ),
      );
    }
    module(
      Module.visits,
      _Group.care,
      'Treat & chart teeth',
      'Эмчилгээ, шүдний карт',
    );
    module(
      Module.twin,
      _Group.care,
      'Case scans & photos',
      'Скан, гэрэл зураг',
    );
    module(
      Module.charts,
      _Group.care,
      'History & tooth chart',
      'Түүх, шүдний карт',
    );
    module(Module.plans, _Group.care, 'Phases & approval', 'Үе шат, зөвшөөрөл');
    module(Module.records, _Group.care, 'Files & history', 'Файл, түүх');
    module(Module.drafts, _Group.care, 'Notes for review', 'Тэмдэглэл хянах');
    if (supportsScans) {
      entries.add(
        _Entry(
          'Jaw Studio',
          _t('CBCT & jaw motion', 'CBCT, эрүүний хөдөлгөөн'),
          Icons.document_scanner_outlined,
          _Group.care.color,
          () => openScan(context),
          group: _Group.care,
          keywords: 'jaw scan cbct',
        ),
      );
    }
    if (supportsScans) {
      entries.add(
        _Entry(
          tr('Scan folders'),
          _t('Connect a scanner folder', 'Сканы хавтас холбох'),
          Icons.folder_open_outlined,
          _Group.care.color,
          () => openScanFolders(context),
          group: _Group.care,
        ),
      );
    }
    module(
      Module.portal,
      _Group.care,
      'Patient view',
      'Үйлчлүүлэгчийн харагдац',
    );
    module(
      Module.laboratory,
      _Group.office,
      'Orders & delivery',
      'Захиалга, хүлээн авалт',
    );
    module(
      Module.billing,
      _Group.office,
      'Invoices & payments',
      'Нэхэмжлэх, төлбөр',
    );
    module(Module.inventory, _Group.office, 'Lots & expiry', 'Цуврал, хугацаа');
    module(Module.services, _Group.office, 'Fees & procedures', 'Ажилбар, үнэ');
    module(Module.assistant, _Group.office, 'Find a free slot', 'Сул цаг олох');
    module(Module.doctors, _Group.team, 'Profiles & rooms', 'Эмч, кабинет');
    module(
      Module.dashboard,
      _Group.team,
      'Clinical activity',
      'Эмчийн гүйцэтгэл',
    );
    module(Module.directory, _Group.team, 'Invite a doctor', 'Эмч урих');
    module(Module.team, _Group.team, 'Roles & permissions', 'Эрхийн тохиргоо');
    if (front) {
      entries.add(
        _Entry(
          _t('Clinic settings', 'Эмнэлгийн тохиргоо'),
          _t('Sign-in & branches', 'Нэвтрэх, салбарууд'),
          Icons.business_outlined,
          _Group.office.color,
          widget.onSettings,
          group: _Group.office,
        ),
      );
    }
    if (front && (store.session == null || store.session!.admin)) {
      entries.add(
        _Entry(
          _t('Project chats', 'Төслийн чатууд'),
          _t('Local change requests', 'Өөрчлөлтийн хүсэлтүүд'),
          Icons.forum_outlined,
          _Group.office.color,
          () => _page(ProjectChats(store: store)),
          group: _Group.office,
          keywords: 'change project chat төсөл чат',
        ),
      );
    }
    final visible = entries
        .where((e) => (group == null || group == e.group) && e.matches(query))
        .toList();
    final groups = entries.map((e) => e.group!).toSet();
    return LayoutBuilder(
      builder: (context, box) {
        final w = box.maxWidth;
        final compact = w < 600;
        final search = TextField(
          key: const ValueKey('app-search'),
          focusNode: _searchFocus,
          textInputAction: TextInputAction.search,
          onSubmitted: (_) {
            final matches = [...studios, ...visible];
            if (query.isNotEmpty && matches.length == 1) matches.first.open();
          },
          controller: _search,
          onChanged: (s) => setState(() {
            query = s.trim().toLowerCase();
            group = null;
          }),
          decoration: InputDecoration(
            isDense: true,
            hintText: _t('Find an app', 'Апп хайх'),
            prefixIcon: const Icon(Icons.search_rounded, size: 21),
            suffixIcon: query.isEmpty
                ? (w < 705
                      ? null
                      : Center(
                          widthFactor: 1,
                          child: Text(
                            Theme.of(context).platform == TargetPlatform.macOS
                                ? '⌘ K'
                                : 'Ctrl K',
                            style: caption.copyWith(fontSize: 11),
                          ),
                        ))
                : IconButton(
                    tooltip: tr('Clear'),
                    onPressed: _clear,
                    icon: const Icon(Icons.close, size: 18),
                  ),
            filled: true,
            fillColor: Colors.white,
          ),
        );
        final heading = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _t('Hospital workspace', 'Эмнэлгийн ажлын талбар'),
              style: title(compact ? 23 : 28),
            ),
            const SizedBox(height: 4),
            Text(
              '${store.session == null ? tr("Demo clinic") : store.branchName}   ·   ${displayDate(now, "EEEE, d MMMM yyyy")}',
              style: caption,
            ),
          ],
        );
        Widget blockLabel(String s) => Padding(
          padding: const EdgeInsets.only(top: 22, bottom: 12),
          child: Text(s, style: title(18)),
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (w < 705) ...[
              heading,
              const SizedBox(height: 12),
              search,
            ] else
              Row(
                children: [
                  Expanded(child: heading),
                  const SizedBox(width: 18),
                  SizedBox(width: w > 980 ? 307 : 233, child: search),
                ],
              ),
            if (query.isEmpty) ...[
              const SizedBox(height: 18),
              _Today(
                visits: visits,
                book: front && store.can('schedule') ? widget.onBook : null,
                register: front && store.can('patients')
                    ? widget.onRegister
                    : null,
                doctor: store.signedInDoctor?.name,
              ),
              const SizedBox(height: 12),
              _ReviewStrip(
                store: store,
                now: now,
                visits: visits,
                onSchedule: widget.onSchedule,
              ),
            ],
            if (studios.isNotEmpty) ...[
              blockLabel(_t('Dental studios', 'Дижитал хэрэгслүүд')),
              _tiles(
                studios,
                w,
                w >= 855
                    ? 4
                    : w >= 322
                    ? 2
                    : 1,
                true,
              ),
            ],
            const SizedBox(height: 22),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 14,
              runSpacing: 10,
              children: [
                Text(_t('Clinic apps', 'Эмнэлгийн аппууд'), style: title(18)),
                Wrap(
                  spacing: 4,
                  runSpacing: 6,
                  children: [
                    for (final g in <_Group?>[null, ...groups])
                      TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(42, 36),
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          backgroundColor: g == group
                              ? const Color(0xffdfe9ff)
                              : Colors.transparent,
                          foregroundColor: g == group ? actionColor : muted,
                        ),
                        onPressed: () => setState(() => group = g),
                        child: Text(
                          g?.label ?? _t('All', 'Бүгд'),
                          style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (visible.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 22),
                child: Text(
                  _t('No matching clinic apps.', 'Тохирох апп олдсонгүй.'),
                  style: caption,
                  textAlign: TextAlign.center,
                ),
              )
            else
              _tiles(
                visible,
                w,
                w >= 1140
                    ? 4
                    : w >= 780
                    ? 3
                    : w >= 500
                    ? 2
                    : 1,
                false,
              ),
            const SizedBox(height: 20),
            Text(
              _t(
                'Preview  •  Use fictional records and de-identified training scans only.',
                'Туршилтын хувилбар  •  Зөвхөн жишээ бүртгэл, таних мэдээлэлгүй сургалтын скан ашиглана уу.',
              ),
              style: caption,
            ),
          ],
        );
      },
    );
  }

  Widget _tiles(List<_Entry> entries, double width, int n, bool studio) {
    final gap = width < 600 ? 9.0 : 14.0;
    return Wrap(
      spacing: gap,
      runSpacing: gap,
      children: [
        for (final e in entries)
          SizedBox(
            width: (width - gap * (n - 1)) / n - .1,
            child: _Tile(e, studio),
          ),
      ],
    );
  }
}

class _Tile extends StatefulWidget {
  const _Tile(this.entry, this.studio);
  final _Entry entry;
  final bool studio;
  @override
  State<_Tile> createState() => _TileState();
}

class _TileState extends State<_Tile> {
  bool hover = false;
  @override
  Widget build(BuildContext context) {
    final e = widget.entry;
    final studio = widget.studio;
    final icon = Container(
      width: studio ? 43 : 38,
      height: studio ? 43 : 38,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        color: studio ? e.color : e.color.withValues(alpha: .09),
      ),
      alignment: Alignment.center,
      child: Icon(
        e.icon,
        color: studio ? Colors.white : e.color,
        size: studio ? 24 : 21,
      ),
    );
    final text = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          e.name,
          style: title(studio ? 16 : 14),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
        const SizedBox(height: 4),
        Text(
          e.sub,
          style: caption.copyWith(fontSize: 12.5),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
    return AnimatedContainer(
      duration: const Duration(milliseconds: 150),
      decoration: BoxDecoration(
        color: Colors.white,
        gradient: studio
            ? LinearGradient(
                begin: Alignment.topRight,
                end: Alignment.bottomLeft,
                colors: [
                  Color.alphaBlend(
                    e.color.withValues(alpha: .095),
                    Colors.white,
                  ),
                  Colors.white,
                ],
                stops: const [0, .87],
              )
            : null,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: hover
              ? e.color
              : studio
              ? Color.alphaBlend(e.color.withValues(alpha: .16), Colors.white)
              : line,
        ),
        boxShadow: [
          BoxShadow(
            color: ink.withValues(alpha: hover ? .085 : .025),
            offset: Offset(0, hover ? 4 : 2),
            blurRadius: hover ? 12 : 5,
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: e.open,
          onHover: (b) => setState(() => hover = b),
          onFocusChange: (b) => setState(() => hover = b),
          child: Padding(
            padding: EdgeInsets.all(studio ? 16 : 13),
            child: studio
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          icon,
                          Icon(
                            Icons.north_east_rounded,
                            size: 18,
                            color: hover ? e.color : muted,
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      text,
                    ],
                  )
                : Row(
                    children: [
                      icon,
                      const SizedBox(width: 12),
                      Expanded(child: text),
                      const SizedBox(width: 4),
                      Icon(
                        Icons.chevron_right_rounded,
                        color: hover ? e.color : stroke,
                        size: 19,
                      ),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}
