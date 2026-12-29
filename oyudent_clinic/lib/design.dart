import 'l10n/language.dart';
import 'package:flutter/material.dart';
import 'clinic.dart';

const ink = Color(0xff14233e);
const actionColor = Color(0xff2658c8);
const muted = Color(0xff54657d);
const paper = Color(0xfff2f5fa);
const line = Color(0xffdfe5ef);
const actionTint = Color(0xffe9f0ff);
const stroke = Color(0xffc7d1e1);
const subtle = Color(0xfff7f9fd);
const corner = BorderRadius.all(Radius.circular(8));
const buttonShape = RoundedRectangleBorder(borderRadius: corner);
const tabular = [FontFeature.tabularFigures()];

const _motion = Duration(milliseconds: 140);
const _deepBlue = Color(0xff173d90);

WidgetStateProperty<Color?> actionOverlay([
  Color color = actionColor,
]) => WidgetStateProperty.resolveWith((states) {
  if (states.contains(WidgetState.disabled)) return Colors.transparent;
  if (states.contains(WidgetState.pressed)) return color.withValues(alpha: .20);
  if (states.contains(WidgetState.focused)) return color.withValues(alpha: .15);
  if (states.contains(WidgetState.hovered)) return color.withValues(alpha: .08);
  return null;
});

ButtonStyle _primaryAction(TextStyle label) =>
    FilledButton.styleFrom(
      minimumSize: const Size(44, 42),
      padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 12),
      foregroundColor: Colors.white,
      disabledForegroundColor: muted,
      textStyle: label,
      shape: buttonShape,
      visualDensity: VisualDensity.standard,
      animationDuration: _motion,
      shadowColor: const Color(0x66204495),
      overlayColor: Colors.transparent,
    ).copyWith(
      backgroundColor: WidgetStateProperty.fromMap({
        WidgetState.disabled: line,
        WidgetState.pressed: _deepBlue,
        WidgetState.hovered: const Color(0xff1c47ac),
        WidgetState.any: actionColor,
      }),
      elevation: WidgetStateProperty.resolveWith(
        (states) =>
            states.contains(WidgetState.hovered) &&
                !states.contains(WidgetState.pressed) &&
                !states.contains(WidgetState.disabled)
            ? 3
            : 0,
      ),
      side: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.focused)
            ? const BorderSide(color: Color(0xff94bcff), width: 2)
            : BorderSide.none,
      ),
    );

ButtonStyle _secondaryAction(TextStyle label) =>
    OutlinedButton.styleFrom(
      minimumSize: const Size(42, 40),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      shape: buttonShape,
      textStyle: label,
      animationDuration: _motion,
    ).copyWith(
      foregroundColor: WidgetStateProperty.fromMap({
        WidgetState.disabled: const Color(0xff8693a9),
        WidgetState.pressed: _deepBlue,
        WidgetState.hovered: actionColor,
        WidgetState.focused: actionColor,
        WidgetState.any: const Color(0xff304464),
      }),
      side: WidgetStateProperty.fromMap({
        WidgetState.disabled: const BorderSide(color: line),
        WidgetState.focused: const BorderSide(color: actionColor, width: 2),
        WidgetState.pressed: const BorderSide(color: _deepBlue),
        WidgetState.hovered: const BorderSide(color: Color(0xff7899de)),
        WidgetState.any: const BorderSide(color: stroke),
      }),
      overlayColor: actionOverlay(),
    );

ThemeData clinicTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: actionColor).copyWith(
    primary: actionColor,
    onPrimary: Colors.white,
    secondary: actionColor,
    secondaryContainer: actionTint,
    onSecondaryContainer: actionColor,
    primaryContainer: actionTint,
    onPrimaryContainer: _deepBlue,
    surface: Colors.white,
    surfaceContainerLow: subtle,
    surfaceContainer: paper,
    surfaceContainerHighest: const Color(0xffeef2f6),
    onSurface: ink,
    onSurfaceVariant: muted,
    outline: stroke,
    outlineVariant: line,
    surfaceTint: Colors.transparent,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    fontFamily: 'Inter',
    scaffoldBackgroundColor: paper,
    hoverColor: actionColor.withValues(alpha: .07),
    focusColor: actionColor.withValues(alpha: .15),
    highlightColor: actionColor.withValues(alpha: .12),
    splashFactory: InkRipple.splashFactory,
    dividerTheme: const DividerThemeData(color: line, thickness: 1),
    appBarTheme: const AppBarTheme(
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: ink,
      backgroundColor: Colors.white,
      centerTitle: false,
      shape: Border(bottom: BorderSide(color: line)),
    ),
  );
  const field = OutlineInputBorder(
    borderRadius: corner,
    borderSide: BorderSide(color: stroke),
  );
  const strong = TextStyle(
    fontFamily: 'Inter',
    fontSize: 13.5,
    fontWeight: FontWeight.w600,
    letterSpacing: -.15,
  );
  return base.copyWith(
    textTheme: base.textTheme
        .copyWith(
          bodyMedium: const TextStyle(
            fontSize: 14,
            height: 1.43,
            letterSpacing: -.12,
          ),
          bodyLarge: const TextStyle(
            fontSize: 15,
            height: 1.45,
            letterSpacing: -.15,
          ),
          bodySmall: caption,
          titleLarge: title(20),
          titleMedium: title(
            15,
          ).copyWith(fontWeight: FontWeight.w600, height: 1.4),
          labelLarge: strong,
        )
        .apply(fontFamily: 'Inter', bodyColor: ink, displayColor: ink),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 8,
      shadowColor: const Color(0x35172b42),
      shape: const RoundedRectangleBorder(borderRadius: panelRadius),
      titleTextStyle: title(21).copyWith(fontFamily: 'Inter'),
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 22),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: field,
      enabledBorder: field,
      focusedBorder: field.copyWith(
        borderSide: const BorderSide(color: actionColor, width: 1.6),
      ),
      filled: true,
      fillColor: Colors.white,
      hoverColor: const Color(0xfff1f5ff),
      contentPadding: const EdgeInsets.symmetric(horizontal: 15, vertical: 15),
      labelStyle: const TextStyle(color: muted, fontSize: 14),
      hintStyle: caption.copyWith(fontSize: 14),
      prefixIconColor: muted,
      suffixIconColor: muted,
    ),
    filledButtonTheme: FilledButtonThemeData(style: _primaryAction(strong)),
    elevatedButtonTheme: ElevatedButtonThemeData(style: _primaryAction(strong)),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: _secondaryAction(strong),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        shape: buttonShape,
        textStyle: strong,
        animationDuration: _motion,
      ).copyWith(overlayColor: actionOverlay()),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: ButtonStyle(
        shape: const WidgetStatePropertyAll(buttonShape),
        iconSize: const WidgetStatePropertyAll(20),
        animationDuration: _motion,
        overlayColor: actionOverlay(),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: actionTint,
      side: const BorderSide(color: line),
      shape: buttonShape,
      labelStyle: strong.copyWith(
        color: ink,
        fontFamily: 'Inter',
        fontSize: 13,
      ),
      checkmarkColor: actionColor,
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: muted,
        selectedBackgroundColor: actionTint,
        selectedForegroundColor: actionColor,
        side: const BorderSide(color: stroke),
        shape: buttonShape,
      ).copyWith(overlayColor: actionOverlay()),
    ),
    navigationBarTheme: NavigationBarThemeData(
      height: 66,
      indicatorColor: actionTint,
      backgroundColor: Colors.white,
      elevation: 0,
      iconTheme: WidgetStateProperty.resolveWith(
        (s) => IconThemeData(
          size: 21,
          color: s.contains(WidgetState.selected) ? actionColor : muted,
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (s) => TextStyle(
          fontFamily: 'Inter',
          fontWeight: s.contains(WidgetState.selected)
              ? FontWeight.w600
              : FontWeight.w500,
          fontSize: 10.5,
          color: s.contains(WidgetState.selected) ? actionColor : muted,
        ),
      ),
    ),
    popupMenuTheme: const PopupMenuThemeData(
      color: Colors.white,
      shape: buttonShape,
      elevation: 5,
      shadowColor: Color(0x30172b42),
    ),
    snackBarTheme: const SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: ink,
      shape: buttonShape,
    ),
    tooltipTheme: TooltipThemeData(
      waitDuration: const Duration(milliseconds: 450),
      decoration: BoxDecoration(
        color: ink,
        borderRadius: BorderRadius.circular(7),
      ),
      textStyle: const TextStyle(
        fontFamily: 'Inter',
        color: Colors.white,
        fontSize: 12,
      ),
    ),
  );
}

TextStyle title(double size) => TextStyle(
  fontSize: size,
  height: 1.24,
  fontWeight: size < 19 ? FontWeight.w600 : FontWeight.w700,
  letterSpacing: -size * (size >= 24 ? .036 : .02),
  color: ink,
);
const caption = TextStyle(
  fontSize: 13,
  height: 1.42,
  color: muted,
  letterSpacing: -.08,
);
const smallLabel = TextStyle(
  fontSize: 12,
  height: 1.35,
  fontWeight: FontWeight.w500,
  color: muted,
);
const panelRadius = BorderRadius.all(Radius.circular(12));
Widget panel(Widget child) => DecoratedBox(
  decoration: const BoxDecoration(
    borderRadius: panelRadius,
    boxShadow: [
      BoxShadow(color: Color(0x06172b42), blurRadius: 4, offset: Offset(0, 2)),
    ],
  ),
  child: Material(
    clipBehavior: Clip.antiAlias,
    color: Colors.white,
    shape: const RoundedRectangleBorder(
      side: BorderSide(color: line),
      borderRadius: panelRadius,
    ),
    child: child,
  ),
);

class Brand extends StatelessWidget {
  const Brand({super.key, this.onDark = false});
  final bool onDark;
  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CustomPaint(size: const Size.square(36), painter: _Tooth(onDark)),
        const SizedBox(width: 9),
        Text(
          'Oyudent',
          style: TextStyle(
            color: onDark ? Colors.white : ink,
            fontSize: 23,
            letterSpacing: -1.05,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    ),
  );
}

class _Tooth extends CustomPainter {
  const _Tooth(this.dark);
  final bool dark;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 40, size.height / 40);
    final a = Path()
      ..moveTo(19.9, 5.2)
      ..cubicTo(28, -.2, 39, 3.5, 37.2, 15)
      ..cubicTo(36.1, 22.7, 32.6, 37.7, 27, 37.7)
      ..cubicTo(23.4, 37.7, 25.3, 22.8, 20.5, 22.4)
      ..cubicTo(15.9, 22.1, 17.1, 37.6, 12.8, 37.6)
      ..cubicTo(8.4, 37.6, 4.7, 25, 3, 16.2)
      ..cubicTo(.7, 5.8, 9.7, -.5, 19.9, 5.2)
      ..close();
    canvas.drawPath(
      a,
      Paint()..color = dark ? const Color(0xff79b4ff) : actionColor,
    );
    final b = Path()
      ..moveTo(3, 16.2)
      ..cubicTo(.7, 5.8, 9.7, -.5, 19.9, 5.2)
      ..cubicTo(23.6, 7.4, 26.5, 9.8, 31.6, 9)
      ..cubicTo(20.2, 19.3, 14.8, 4.9, 3, 16.2)
      ..close();
    canvas.drawPath(
      b,
      Paint()..color = dark ? Colors.white : const Color(0xff78b2ff),
    );
  }

  @override
  bool shouldRepaint(_Tooth oldDelegate) => dark != oldDelegate.dark;
}

class ClinicAvatar extends StatelessWidget {
  const ClinicAvatar(this.name, {super.key, this.size = 36});
  final String name;
  final double size;
  static const _colors = [
    (Color(0xffdff4ef), Color(0xff0a7067)),
    (Color(0xffeae6fe), Color(0xff6952ac)),
    (Color(0xfffeeadd), Color(0xffa65029)),
    (Color(0xffdeefff), Color(0xff326899)),
    (Color(0xfffbe4ee), Color(0xffa74470)),
    (Color(0xffe5f1d9), Color(0xff4e7030)),
  ];
  @override
  Widget build(BuildContext context) {
    final clean = name
        .replaceFirst(RegExp(r'^Dr\.?\s+', caseSensitive: false), '')
        .trim();
    final parts = clean.split(RegExp(r'\s+'));
    final chars = clean.isEmpty
        ? '?'
        : (parts.first.characters.first +
                  (parts.length > 1 ? parts.last.characters.first : ''))
              .toUpperCase();
    final (bg, fg) =
        _colors[clean.runes.fold<int>(0, (n, r) => n * 31 + r) %
            _colors.length];
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(shape: BoxShape.circle, color: bg),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            chars,
            style: TextStyle(
              fontSize: size * .355,
              color: fg,
              fontWeight: FontWeight.w600,
              letterSpacing: -.3,
            ),
          ),
        ),
      ),
    );
  }
}

class StatusTag extends StatelessWidget {
  const StatusTag(this.stage, {super.key, this.active = false});
  final Stage stage;
  final bool active;
  @override
  Widget build(BuildContext context) {
    final (bg, fg, dot) = switch (stage) {
      Stage.booked => (
        const Color(0xffeaf2ff),
        const Color(0xff275caa),
        const Color(0xff4889eb),
      ),
      Stage.arrived when active => (
        const Color(0xfff1ecfe),
        const Color(0xff6844ad),
        const Color(0xff9264dd),
      ),
      Stage.arrived => (
        const Color(0xfffff3da),
        const Color(0xff91500b),
        const Color(0xffe69521),
      ),
      Stage.finished => (
        const Color(0xffe1f6ee),
        const Color(0xff097055),
        const Color(0xff13a977),
      ),
      Stage.cancelled => (const Color(0xfff0f2f5), muted, muted),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              tr(
                stage == Stage.arrived && active ? 'In treatment' : stage.label,
              ),
              style: TextStyle(
                color: fg,
                fontSize: 11.8,
                height: 1.4,
                fontWeight: FontWeight.w600,
                letterSpacing: -.04,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
