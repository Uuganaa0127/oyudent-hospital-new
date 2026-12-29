import 'dart:async';

import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';

/// Only the foreground shared screen polls. Opening a form or switching
/// routes pauses the timer and invalidates any response already in flight.
class SharedSyncView extends StatefulWidget {
  const SharedSyncView({super.key, required this.store, required this.child});
  final ClinicStore store;
  final Widget child;

  @override
  State<SharedSyncView> createState() => _SharedSyncViewState();
}

class _SharedSyncViewState extends State<SharedSyncView>
    with WidgetsBindingObserver {
  Timer? _timer;
  int _generation = 0;
  bool _current = false;
  bool _visible = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final life = WidgetsBinding.instance.lifecycleState;
    _visible = life == null || life == AppLifecycleState.resumed;
    widget.store.autoSync.addListener(_schedule);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final current = ModalRoute.isCurrentOf(context) ?? true;
    if (_current != current) {
      _current = current;
      _schedule();
    }
  }

  @override
  void didUpdateWidget(SharedSyncView old) {
    super.didUpdateWidget(old);
    if (old.store != widget.store) {
      old.store.autoSync.removeListener(_schedule);
      widget.store.autoSync.addListener(_schedule);
      _schedule();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _visible = state == AppLifecycleState.resumed;
    _schedule();
  }

  void _schedule() {
    _timer?.cancel();
    final version = ++_generation;
    final store = widget.store;
    if (!_current ||
        !_visible ||
        !store.autoSync.value ||
        store.session == null ||
        store.portalPatient != null) {
      return;
    }
    bool safe() {
      if (!mounted || version != _generation) return false;
      final focus = FocusManager.instance.primaryFocus?.context;
      return focus == null ||
          (focus.widget is! EditableText &&
              focus.findAncestorWidgetOfExactType<EditableText>() == null);
    }

    void check() => unawaited(store.pollChanges(canApply: safe));
    WidgetsBinding.instance.addPostFrameCallback((_) => check());
    _timer = Timer.periodic(
      Duration(
        seconds: Uri.base.queryParameters.containsKey('station') ? 5 : 20,
      ),
      (_) => check(),
    );
  }

  @override
  void dispose() {
    _generation++;
    _timer?.cancel();
    widget.store.autoSync.removeListener(_schedule);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class SharedSyncPanel extends StatelessWidget {
  const SharedSyncPanel({super.key, required this.store});
  final ClinicStore store;
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
    valueListenable: store.autoSync,
    builder: (context, enabled, _) => ValueListenableBuilder(
      valueListenable: store.syncStatus,
      builder: (context, status, _) {
        final at = status.checked;
        final issue = status.issue;
        final time = at == null
            ? ''
            : TimeOfDay.fromDateTime(at).format(context);
        return panel(
          SwitchListTile.adaptive(
            value: enabled,
            activeTrackColor: const Color(0xff08775d),
            secondary: Icon(
              issue != null ? Icons.sync_problem_outlined : Icons.sync,
              color: issue != null
                  ? const Color(0xffad5916)
                  : enabled
                  ? const Color(0xff08775d)
                  : muted,
            ),
            title: Text(tr('Auto sync'), style: title(16)),
            subtitle: Text(
              [
                tr(
                  Uri.base.queryParameters.containsKey('station')
                      ? 'Check for shared changes every 5 seconds on this device. Pauses while editing.'
                      : 'Check for shared changes every 20 seconds on this device. Pauses while editing.',
                ),
                if (enabled && at != null) '${tr("Last checked")} $time',
                if (enabled && issue != null) tr(issue),
              ].join('  ·  '),
              style: caption.copyWith(
                color: issue != null ? const Color(0xff995013) : muted,
              ),
            ),
            onChanged: (value) async {
              final remembered = await store.setAutoSync(value);
              if (!remembered && context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      tr('This sync setting applies to this session only.'),
                    ),
                  ),
                );
              }
            },
          ),
        );
      },
    ),
  );
}
