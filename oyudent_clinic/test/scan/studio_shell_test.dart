import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/studio_shell.dart';

// A new State would represent a platform view losing its loaded study.
class _Viewer extends StatefulWidget {
  const _Viewer();

  @override
  State<_Viewer> createState() => _ViewerState();
}

class _ViewerState extends State<_Viewer> {
  int slice = 0;

  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTap: () => setState(() => slice++),
    child: const SizedBox.expand(),
  );
}

Finder _tool(StudioTool tool) => find.byKey(ValueKey('studio-${tool.name}'));
final _viewer = find.byType(_Viewer, skipOffstage: false);
final _fold = find.byKey(const ValueKey('fold-studio'));

Future<List<StudioTool>> _open(
  WidgetTester tester,
  Size size, {
  bool mongolian = false,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final calls = <StudioTool>[];
  var active = StudioTool.viewer;
  await tester.pumpWidget(
    MaterialApp(
      home: StatefulBuilder(
        builder: (context, update) => StudioShell(
          viewer: const _Viewer(),
          active: active,
          mongolian: mongolian,
          onSelect: (tool) {
            calls.add(tool);
            update(() => active = tool);
          },
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return calls;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  test('AI design labels use the original restoration command keys', () {
    const labels = {
      'veneer': ('AI Veneer', 'AI нүүрэвч'),
      'crown': ('AI Crown', 'AI бүрээс'),
      'bridge': ('AI Bridge', 'AI гүүр'),
      'rpd': ('AI RPD', 'AI RPD · Хэсгийн шүдэлбэр'),
    };
    for (final entry in labels.entries) {
      final link = Uri(queryParameters: {'tool': entry.key});
      final tool = StudioTool.restorationFrom(link)!;
      expect(tool.title(false), entry.value.$1);
      expect(tool.title(true), entry.value.$2);
    }
  });

  test('restoration links preserve the language and drop patient data', () {
    for (final tool in StudioTool.restorations) {
      final link = Uri.parse(
        'https://clinic.local/?tool=${tool.name}&case=private#secret',
      );
      final entry = studioEntry(link, mongolian: true);
      expect(entry, 'jaw/index.html?lang=mn&tool=${tool.name}');
      expect(StudioTool.restorationFrom(Uri.parse(entry)), tool);
      expect(
        studioEntry(link, mongolian: false, standalone: true),
        '/index.html?tool=${tool.name}',
      );
      expect(
        studioEntry(link, mongolian: false, tracking: true),
        'jaw/index.html',
      );
    }
    for (final query in [
      'tool=tracking',
      'tool=veneer&tool=rpd',
      'tool=attach',
      'tool=unknown',
      '',
    ]) {
      expect(
        studioEntry(Uri.parse('?$query'), mongolian: false),
        'jaw/index.html',
      );
    }
  });

  testWidgets('desktop groups and dispatches all tools in display order', (
    tester,
  ) async {
    final calls = await _open(tester, const Size(1440, 1000));
    final state = tester.state<_ViewerState>(_viewer);
    const groups = {
      'DESIGN': [
        StudioTool.veneer,
        StudioTool.rpd,
        StudioTool.crown,
        StudioTool.bridge,
        StudioTool.teeth,
        StudioTool.splint,
      ],
      'IMAGING': [
        StudioTool.viewer,
        StudioTool.anatomy,
        StudioTool.scans,
        StudioTool.movement,
      ],
      'REVIEW': [StudioTool.tracking, StudioTool.patient],
    };
    var lastY = 0.0;
    for (final group in groups.entries) {
      final heading = tester.getCenter(find.text(group.key)).dy;
      expect(heading, greaterThan(lastY));
      lastY = heading;
      for (final tool in group.value) {
        final item = _tool(tool);
        expect(
          find.descendant(of: item, matching: find.text(tool.en)),
          findsOneWidget,
        );
        final y = tester.getCenter(item).dy;
        expect(y, greaterThan(lastY));
        lastY = y;
        await _tap(tester, item);
        expect(calls.last, tool);
        expect(
          find.ancestor(
            of: item,
            matching: find.byWidgetPredicate(
              (widget) =>
                  widget is Semantics && widget.properties.selected == true,
            ),
          ),
          findsOneWidget,
        );
        expect(tester.state<_ViewerState>(_viewer), same(state));
      }
    }
    expect(calls, groups.values.expand((tools) => tools).toList());
    expect(calls, unorderedEquals(StudioTool.values));
  });

  testWidgets('Design gives direct access to all four tools on small screens', (
    tester,
  ) async {
    final calls = await _open(tester, const Size(320, 500), mongolian: true);
    final design = find.byKey(const ValueKey('studio-design'));
    await _tap(tester, _viewer);
    final state = tester.state<_ViewerState>(_viewer);
    for (final tool in StudioTool.restorations) {
      await _tap(tester, design);
      expect(find.text('ЗАГВАР'), findsOneWidget);
      expect(_tool(StudioTool.viewer), findsNothing);
      for (final option in StudioTool.restorations) {
        expect(_tool(option).hitTestable(), findsOneWidget);
      }
      await _tap(tester, _tool(tool));
      expect(calls.last, tool);
      expect(tester.state<_ViewerState>(_viewer), same(state));
    }
    expect(calls, StudioTool.restorations);
    await _tap(tester, find.byTooltip('Студийн цэс'));
    await tester.scrollUntilVisible(_tool(StudioTool.viewer), 120);
    await _tap(tester, _tool(StudioTool.viewer));
    expect(calls.last, StudioTool.viewer);
    expect(state.slice, 1);
  });

  testWidgets(
    'compact Design label expands the rail without changing studies',
    (tester) async {
      final calls = await _open(tester, const Size(1024, 530));
      final state = tester.state<_ViewerState>(_viewer);
      await _tap(tester, find.text('Design'));
      for (final tool in StudioTool.restorations) {
        expect(find.text(tool.en).hitTestable(), findsOneWidget);
        await _tap(tester, _tool(tool));
        expect(tester.state<_ViewerState>(_viewer), same(state));
      }
      expect(calls, StudioTool.restorations);
    },
  );

  testWidgets(
    'Mongolian phone menu switches restoration without losing the case',
    (tester) async {
      final calls = await _open(tester, const Size(355, 560), mongolian: true);
      await _tap(tester, _viewer);
      final state = tester.state<_ViewerState>(_viewer);
      for (final tool in StudioTool.restorations) {
        await _tap(tester, find.byTooltip('Студийн цэс'));
        final item = _tool(tool);
        await tester.scrollUntilVisible(item, 140);
        await tester.pumpAndSettle();
        expect(
          find.descendant(of: item, matching: find.text(tool.mn)),
          findsOneWidget,
        );
        await _tap(tester, item);
        expect(find.text(tool.mn), findsOneWidget);
        expect(find.text(tool.en), findsNothing);
        expect(tester.state<_ViewerState>(_viewer), same(state));
        expect(state.slice, 1);
      }
      expect(calls, StudioTool.restorations);
    },
  );

  testWidgets('desktop menu folds to labelled icons and expands again', (
    tester,
  ) async {
    final calls = await _open(tester, const Size(1366, 900));
    final initialWidth = tester.getSize(_viewer).width;
    expect(find.text('Collapse menu'), findsOneWidget);
    await _tap(tester, _fold);
    expect(tester.getSize(_viewer).width, greaterThan(initialWidth));
    expect(find.text('DESIGN'), findsNothing);
    expect(find.byTooltip('Expand menu'), findsOneWidget);
    for (final tool in StudioTool.values) {
      expect(find.text(tool.en), findsNothing);
      expect(find.byTooltip(tool.en), findsOneWidget);
    }
    await _tap(tester, _tool(StudioTool.splint));
    await _tap(tester, _fold);
    expect(find.text('DESIGN'), findsOneWidget);
    expect(tester.getSize(_viewer).width, initialWidth);
    expect(calls, [StudioTool.splint]);
  });

  testWidgets(
    'phone menu scrolls, closes on selection and preserves the study',
    (tester) async {
      final calls = await _open(tester, const Size(390, 640));
      final menu = find.byTooltip('Studio menu');
      await _tap(tester, _viewer);
      final state = tester.state<_ViewerState>(_viewer);
      expect(state.slice, 1);
      expect(find.text('CBCT viewer'), findsOneWidget);
      expect(_fold, findsNothing);
      await _tap(tester, menu);
      expect(find.byType(_Viewer), findsNothing);
      expect(tester.state<_ViewerState>(_viewer), same(state));
      expect(find.text('Close menu'), findsOneWidget);
      await _tap(tester, _fold);
      expect(calls, isEmpty);
      await _tap(tester, menu);
      final patient = _tool(StudioTool.patient);
      await tester.scrollUntilVisible(patient, 150);
      await _tap(tester, patient);
      expect(calls, [StudioTool.patient]);
      expect(_fold, findsNothing);
      expect(find.text('Patient view'), findsOneWidget);
      expect(find.byType(_Viewer), findsOneWidget);
      expect(tester.state<_ViewerState>(_viewer), same(state));
      expect(state.slice, 1);
    },
  );

  testWidgets('resizing across both breakpoints keeps viewer and active tool', (
    tester,
  ) async {
    final calls = await _open(tester, const Size(1210, 900));
    await _tap(tester, _viewer);
    final state = tester.state<_ViewerState>(_viewer);
    await _tap(tester, _tool(StudioTool.anatomy));
    for (final width in [1209.0, 760.0, 759.0, 375.0, 900.0, 1210.0]) {
      tester.view.physicalSize = Size(width, 900);
      await tester.pumpAndSettle();
      expect(tester.state<_ViewerState>(_viewer), same(state));
      expect(state.slice, 1);
      if (width < 760) {
        expect(find.byTooltip('Studio menu'), findsOneWidget);
        expect(find.text('Anatomy'), findsOneWidget);
        expect(tester.getSize(_viewer).width, width);
      } else if (width < 1210) {
        expect(find.byTooltip('Anatomy'), findsOneWidget);
      } else {
        expect(find.text('IMAGING'), findsOneWidget);
      }
    }
    expect(calls, [StudioTool.anatomy]);
  });
}
