import 'package:flutter/material.dart';

/// Menu keys are the only commands passed between Flutter and the scan canvas.
enum StudioTool {
  viewer('CBCT viewer', 'CBCT харах', Icons.view_in_ar_rounded),
  anatomy('Anatomy', 'Анатоми', Icons.layers_outlined),
  scans('Oral scans', 'Амны скан', Icons.document_scanner_outlined),
  movement('Movement', 'Хөдөлгөөн', Icons.open_with_rounded),
  teeth('Tooth studio', 'Шүдний студи', Icons.architecture_outlined),
  splint('Auto splint', 'Автомат сплинт', Icons.shield_outlined),
  crown('AI Crown', 'AI бүрээс', Icons.auto_awesome_outlined),
  veneer('AI Veneer', 'AI нүүрэвч', Icons.filter_none_rounded),
  bridge('AI Bridge', 'AI гүүр', Icons.linear_scale_rounded),
  rpd('AI RPD', 'AI RPD · Хэсгийн шүдэлбэр', Icons.polyline_outlined),
  tracking('Jaw tracking', 'Эрүү хянах', Icons.track_changes_outlined),
  patient('Patient view', 'Үйлчлүүлэгч', Icons.person_outline_rounded);

  const StudioTool(this.en, this.mn, this.icon);
  final String en, mn;
  final IconData icon;
  String title(bool mongolian) => mongolian ? mn : en;

  /// An external shortcut can choose a restoration, never a camera or an
  /// arbitrary command. Ambiguous links open the normal viewer.
  static StudioTool? restorationFrom(Uri link) {
    final tools = link.queryParametersAll['tool'];
    if (tools == null || tools.length != 1) return null;
    for (final tool in restorations) {
      if (tool.name == tools.single) return tool;
    }
    return null;
  }

  static const restorations = [veneer, rpd, crown, bridge];
}

/// Forward only a known tool and the chosen language. The linked study is
/// transferred separately through the existing same-origin message channel.
String studioEntry(
  Uri link, {
  required bool mongolian,
  bool tracking = false,
  bool standalone = false,
}) {
  final tool = tracking ? null : StudioTool.restorationFrom(link);
  final params = {
    if (mongolian) 'lang': 'mn',
    if (tool != null) 'tool': tool.name,
  };
  return Uri(
    path: standalone ? '/index.html' : 'jaw/index.html',
    queryParameters: params.isEmpty ? null : params,
  ).toString();
}

const _ink = Color(0xff111918), _panel = Color(0xff182321);
const _raised = Color(0xff22312e), _line = Color(0xff334540);
const _text = Color(0xffebf2ef), _muted = Color(0xffa6bbb4);
const _accent = Color(0xff88d4af), _selected = Color(0xff25463a);

/// The viewer is always the last child of the same Row. In particular, never
/// recreate its platform view when changing tools or resizing the window.
class StudioShell extends StatefulWidget {
  const StudioShell({
    super.key,
    required this.viewer,
    required this.active,
    required this.onSelect,
    this.mongolian = false,
  });
  final Widget viewer;
  final StudioTool active;
  final ValueChanged<StudioTool> onSelect;
  final bool mongolian;

  @override
  State<StudioShell> createState() => _StudioShellState();
}

class _StudioShellState extends State<StudioShell> {
  bool? _collapsed;
  bool _phoneMenu = false;
  bool _designOnly = false;

  String _label(String en, String mn) => widget.mongolian ? mn : en;

  Widget _item(StudioTool tool, bool small) {
    final label = tool.title(widget.mongolian);
    final selected = widget.active == tool;
    final radius = BorderRadius.circular(6);
    return Semantics(
      selected: selected,
      button: true,
      label: small ? label : null,
      child: Tooltip(
        message: small ? label : '',
        excludeFromSemantics: true,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 3),
          child: Material(
            color: selected ? _selected : _panel,
            borderRadius: radius,
            child: InkWell(
              key: ValueKey('studio-${tool.name}'),
              borderRadius: radius,
              hoverColor: selected ? _accent.withValues(alpha: .09) : _raised,
              focusColor: _accent.withValues(alpha: .22),
              highlightColor: _accent.withValues(alpha: .13),
              splashColor: _accent.withValues(alpha: .12),
              onTap: () {
                if (_phoneMenu) setState(() => _phoneMenu = false);
                widget.onSelect(tool);
              },
              child: Stack(
                alignment: Alignment.centerLeft,
                children: [
                  if (selected)
                    const SizedBox(
                      width: 3,
                      height: 24,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: _accent,
                          borderRadius: BorderRadius.all(Radius.circular(2)),
                        ),
                      ),
                    ),
                  Container(
                    constraints: const BoxConstraints(minHeight: 44),
                    padding: EdgeInsets.symmetric(horizontal: small ? 0 : 12),
                    child: Row(
                      mainAxisAlignment: small
                          ? MainAxisAlignment.center
                          : MainAxisAlignment.start,
                      children: [
                        Icon(
                          tool.icon,
                          size: 20,
                          color: selected ? _accent : _muted,
                        ),
                        if (!small) ...[
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              label,
                              style: TextStyle(
                                fontFamily: 'Inter',
                                color: _text,
                                fontWeight: selected
                                    ? FontWeight.w600
                                    : FontWeight.w500,
                                fontSize: 14,
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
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

  List<Widget> _group(
    String name,
    List<StudioTool> tools,
    bool small, {
    bool design = false,
  }) => [
    if (small && design)
      TextButton(
        key: const ValueKey('studio-design'),
        style: TextButton.styleFrom(
          foregroundColor: _accent,
          minimumSize: const Size(48, 44),
          padding: EdgeInsets.zero,
        ),
        onPressed: () => setState(() => _collapsed = false),
        child: FittedBox(fit: BoxFit.scaleDown, child: Text(name)),
      )
    else if (small)
      const Divider(color: _line, indent: 8, endIndent: 8, height: 22)
    else
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 20, 6, 8),
        child: Text(
          name.toUpperCase(),
          style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w600,
            letterSpacing: .8,
            color: _muted,
          ),
        ),
      ),
    for (final tool in tools) _item(tool, small),
  ];

  Widget _tools(bool small, bool phone) => ListView(
    primary: false,
    padding: EdgeInsets.fromLTRB(small ? 9 : 12, 0, small ? 9 : 12, 10),
    children: [
      ..._group(
        _label('Design', 'Загвар'),
        const [...StudioTool.restorations, StudioTool.teeth, StudioTool.splint],
        small,
        design: true,
      ),
      if (!phone || !_designOnly) ...[
        ..._group(_label('Imaging', 'Дүрслэл'), const [
          StudioTool.viewer,
          StudioTool.anatomy,
          StudioTool.scans,
          StudioTool.movement,
        ], small),
        ..._group(_label('Review', 'Хяналт'), const [
          StudioTool.tracking,
          StudioTool.patient,
        ], small),
      ],
    ],
  );

  Widget _rail(bool small, bool phone) {
    final change = phone
        ? _label('Close menu', 'Цэс хаах')
        : small
        ? _label('Expand menu', 'Цэс нээх')
        : _label('Collapse menu', 'Цэс хураах');
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: _panel,
        border: Border(right: BorderSide(color: _line)),
      ),
      child: Column(
        children: [
          SizedBox(
            height: 69,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const _Mark(),
                if (!small) ...[
                  const SizedBox(width: 10),
                  const Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'OYUDENT',
                            style: TextStyle(
                              fontSize: 10,
                              letterSpacing: 1.3,
                              color: _accent,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          Text(
                            'Jaw Studio',
                            style: TextStyle(
                              fontSize: 18,
                              letterSpacing: -.25,
                              color: _text,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const Divider(height: 1, color: _line),
          Expanded(child: _tools(small, phone)),
          const Divider(height: 1, color: _line),
          Tooltip(
            message: change,
            child: TextButton(
              key: const ValueKey('fold-studio'),
              style: TextButton.styleFrom(
                foregroundColor: _muted,
                overlayColor: _accent,
                shape: const RoundedRectangleBorder(),
                minimumSize: const Size.fromHeight(54),
              ),
              onPressed: () => setState(() {
                if (phone) {
                  _phoneMenu = false;
                } else {
                  _collapsed = !small;
                }
              }),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    phone
                        ? Icons.close
                        : small
                        ? Icons.keyboard_double_arrow_right_rounded
                        : Icons.keyboard_double_arrow_left_rounded,
                    size: 20,
                  ),
                  if (!small) ...[
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(change, style: const TextStyle(fontSize: 13)),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: _ink,
      child: DefaultTextStyle(
        style: const TextStyle(
          fontFamily: 'Inter',
          color: _text,
          fontSize: 14,
          height: 1.35,
        ),
        child: LayoutBuilder(
          builder: (context, box) {
            final phone = box.maxWidth < 760;
            final small = !phone && (_collapsed ?? box.maxWidth < 1210);
            final menuOpen = phone && _phoneMenu;
            // The compact menu takes the width of the screen instead of overlaying
            // the iframe, which would intercept taps meant for Flutter.
            return Column(
              children: [
                SizedBox(
                  height: phone ? 50 : 0,
                  child: !phone
                      ? null
                      : Row(
                          children: [
                            IconButton(
                              tooltip: _label('Studio menu', 'Студийн цэс'),
                              icon: Icon(
                                menuOpen ? Icons.close : Icons.menu_rounded,
                                color: _accent,
                              ),
                              onPressed: () => setState(() {
                                _designOnly = false;
                                _phoneMenu = !_phoneMenu;
                              }),
                            ),
                            Expanded(
                              child: Text(
                                widget.active.title(widget.mongolian),
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (!menuOpen)
                              TextButton.icon(
                                key: const ValueKey('studio-design'),
                                onPressed: () => setState(() {
                                  _designOnly = true;
                                  _phoneMenu = true;
                                }),
                                style: TextButton.styleFrom(
                                  foregroundColor: _accent,
                                ),
                                icon: const Icon(
                                  Icons.design_services_outlined,
                                ),
                                label: Text(_label('Design', 'Загвар')),
                              ),
                          ],
                        ),
                ),
                Expanded(
                  child: Row(
                    children: [
                      SizedBox(
                        width: menuOpen
                            ? box.maxWidth
                            : phone
                            ? 0
                            : small
                            ? 68
                            : 208,
                        child: phone && !menuOpen ? null : _rail(small, phone),
                      ),
                      Expanded(
                        child: Offstage(
                          offstage: menuOpen,
                          child: widget.viewer,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _Mark extends StatelessWidget {
  const _Mark();
  @override
  Widget build(BuildContext context) =>
      const CustomPaint(size: Size.square(37), painter: _ToothBadge());
}

class _ToothBadge extends CustomPainter {
  const _ToothBadge();
  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeJoin = StrokeJoin.round
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 2;
    canvas.drawPath(
      Path()
        ..moveTo(7, 14)
        ..lineTo(7, 8)
        ..lineTo(18.5, 2)
        ..lineTo(31, 9)
        ..lineTo(31, 16),
      stroke..color = _accent,
    );
    canvas.drawPath(
      Path()
        ..moveTo(4, 19)
        ..lineTo(4, 27)
        ..lineTo(18, 35)
        ..lineTo(32, 27)
        ..lineTo(32, 21),
      stroke..color = _accent,
    );
    canvas.drawPath(
      Path()
        ..moveTo(18, 10)
        ..cubicTo(7, 6, 9, 17, 11, 19)
        ..cubicTo(12, 27, 15, 30, 16, 22)
        ..quadraticBezierTo(18, 15, 21, 23)
        ..cubicTo(24, 32, 25, 22, 26, 19)
        ..cubicTo(31, 10, 24, 7, 21, 10),
      stroke
        ..color = _text
        ..strokeWidth = 2.2,
    );
  }

  @override
  bool shouldRepaint(_ToothBadge oldDelegate) => false;
}
