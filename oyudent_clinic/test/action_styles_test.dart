import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/design.dart';

void main() {
  testWidgets('Booking button responds to pointer input without moving', (
    t,
  ) async {
    var clicks = 0;
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: Center(
            child: FilledButton.icon(
              onPressed: () => clicks++,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Book appointment'),
            ),
          ),
        ),
      ),
    );
    final button = find.text('Book appointment');
    final surface = find
        .ancestor(of: button, matching: find.byType(Material))
        .first;
    Color? color() => t.widget<Material>(surface).color;
    final bounds = t.getRect(surface);
    expect(color(), actionColor);
    final mouse = await t.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: Offset.zero);
    addTearDown(mouse.removePointer);
    await mouse.moveTo(bounds.center);
    await t.pumpAndSettle();
    final hovered = color();
    expect(hovered, isNot(actionColor));
    expect(t.getRect(surface), bounds);
    expect(clicks, 0);
    await mouse.down(bounds.center);
    await t.pumpAndSettle();
    expect(color(), isNot(hovered));
    expect(t.getRect(surface), bounds);
    await mouse.up();
    await t.pumpAndSettle();
    expect(clicks, 1);
    await mouse.moveTo(Offset.zero);
    await t.pumpAndSettle();
    expect(color(), actionColor);
  });

  test('Focus, hover and disabled treatments remain distinct', () {
    final theme = clinicTheme();
    final primary = theme.filledButtonTheme.style!;
    final outline = theme.outlinedButtonTheme.style!;
    for (final style in [primary, outline]) {
      expect(style.side!.resolve({WidgetState.focused})!.width, 2);
      expect(style.side!.resolve({WidgetState.hovered})!.width, lessThan(2));
    }
    expect(
      primary.backgroundColor!.resolve({
        WidgetState.disabled,
        WidgetState.hovered,
      }),
      line,
    );
    expect(
      primary.elevation!.resolve({WidgetState.disabled, WidgetState.hovered}),
      0,
    );
    for (final style in [
      outline,
      theme.textButtonTheme.style!,
      theme.iconButtonTheme.style!,
    ]) {
      final ink = style.overlayColor!;
      expect(ink.resolve({WidgetState.hovered}), isNot(ink.resolve({})));
      expect(
        ink.resolve({WidgetState.pressed}),
        isNot(ink.resolve({WidgetState.hovered})),
      );
      expect(
        ink.resolve({WidgetState.disabled, WidgetState.hovered}),
        Colors.transparent,
      );
    }
  });
}
