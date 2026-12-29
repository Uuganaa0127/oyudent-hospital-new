import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../records.dart' show money;
import '../scan/scan.dart';
import 'hub.dart';
import 'supplies_model.dart' show labOpen, lowLot;

class ManagementDashboard extends StatelessWidget {
  const ManagementDashboard({super.key, required this.store});
  final ClinicStore store;

  static bool allowed(ClinicStore store) =>
      store.portalPatient == null &&
      (store.session == null || store.session!.admin) &&
      Module.values.any(
        (m) => m != Module.directory && m != Module.team && m.allowed(store),
      );

  @override
  Widget build(BuildContext context) {
    final clinical = store.signedInDoctor != null;
    if (!clinical && !allowed(store)) return const SizedBox.shrink();
    final c = store.clinic;
    final api = store.session;
    final links = <Widget>[];

    // Build the links and their summaries from the same branch and permissions.
    void group(
      String name,
      IconData icon,
      Color color,
      List<Module> modules,
      List<String> Function() metrics, {
      bool imaging = false,
    }) {
      final visible = modules.where((m) => m.allowed(store));
      if (visible.isEmpty) return;
      final actions = <_Action>[
        if (imaging && supportsScans)
          _Action(
            'CBCT',
            Icons.document_scanner_outlined,
            () => openScan(context),
          ),
        for (final m in visible)
          _Action(
            switch (m) {
              Module.laboratory => 'Dental lab',
              Module.dashboard when clinical => 'My activity',
              _ => m.label,
            },
            m.icon,
            () => openModule(context, store, m),
          ),
        if (imaging && supportsScans)
          _Action(
            'Scan folders',
            Icons.folder_open_outlined,
            () => openScanFolders(context),
          ),
      ];
      links.add(
        _WorkflowCard(
          titleText: tr(name),
          icon: icon,
          color: color,
          summary: metrics().join('   ·   '),
          actions: actions,
        ),
      );
    }

    int total(String table) =>
        c.rows(table).fold<int>(0, (sum, row) => sum + (row['amount'] as int));
    String metric(String label, Object value) => '${tr(label)}  $value';

    group(
      'Patient care',
      Icons.medical_services_outlined,
      const Color(0xff08775d),
      [Module.visits, Module.plans, Module.coordination, Module.drafts],
      () => [
        if (Module.visits.allowed(store)) ...[
          metric(
            'Waiting',
            c.visits
                .where((v) => v.stage == Stage.arrived && v.startedAt == null)
                .length,
          ),
          metric(
            'In treatment',
            c.visits
                .where((v) => v.stage == Stage.arrived && v.startedAt != null)
                .length,
          ),
        ] else if (store.can('care'))
          metric(
            'Treatment plans',
            c
                .rows('plans')
                .where((p) => !clinical || p['dentist'] == api?.doctorId)
                .length,
          ),
      ],
    );
    group(
      'Patient files',
      Icons.folder_shared_outlined,
      actionColor,
      [Module.charts, Module.records, Module.portal, Module.exchange],
      () => [
        if (store.can('patients'))
          metric('Registered patients', c.patients.length)
        else if (store.can('portal'))
          metric('Reminders', c.rows('reminders').length),
      ],
    );
    group(
      'Imaging',
      Icons.view_in_ar_outlined,
      const Color(0xff4561a3),
      [Module.twin],
      () => [
        metric(
          'Linked scans',
          c
              .rows('files')
              .where(
                (file) =>
                    const {'cbct', 'upper', 'lower'}.contains(file['kind']),
              )
              .length,
        ),
      ],
      imaging: true,
    );
    group(
      store.can('stock') && store.can('lab')
          ? 'Lab & supplies'
          : store.can('lab')
          ? 'Lab orders'
          : 'Stock control',
      Icons.inventory_2_outlined,
      const Color(0xff9e591b),
      [Module.laboratory, Module.inventory],
      () => [
        if (store.can('lab'))
          metric('Open cases', c.rows('lab').where(labOpen).length),
        if (store.can('stock'))
          metric('Low stock', c.rows('stock').where(lowLot).length),
      ],
    );
    group(
      store.can('billing')
          ? store.can('dashboard')
                ? 'Finance & reports'
                : 'Payments'
          : 'Reports',
      Icons.insights_rounded,
      const Color(0xff216d72),
      [Module.billing, Module.dashboard, Module.services, Module.tailan],
      () => [
        if (store.can('billing'))
          metric('Outstanding', money(total('invoices') - total('payments')))
        else if (store.can('schedule'))
          metric(
            'Completed today',
            c
                .on(DateTime.now())
                .where(
                  (v) =>
                      v.stage == Stage.finished &&
                      (!clinical || v.dentist == api?.doctorId),
                )
                .length,
          ),
      ],
    );
    group(
      'Team & scheduling',
      Icons.groups_outlined,
      const Color(0xff526091),
      [
        Module.doctors,
        Module.workforce,
        Module.attendance,
        Module.staffing,
        Module.assistant,
      ],
      () => [
        if (store.can('hr'))
          metric(
            'Clocked in',
            c.rows('attendance').where((r) => r['outAt'] == null).length,
          )
        else if (store.can('schedule'))
          metric(
            'Scheduled today',
            c
                .on(DateTime.now())
                .where((v) => v.stage != Stage.cancelled)
                .length,
          ),
      ],
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          tr(clinical ? 'Clinical tools' : 'Management dashboard'),
          style: title(MediaQuery.sizeOf(context).width < 600 ? 24 : 29),
        ),
        const SizedBox(height: 6),
        Text(
          '${api == null ? tr("Demo clinic") : store.branchName}  ·  ${displayDate(DateTime.now(), "EEEE, d MMMM yyyy")}',
          style: caption,
        ),
        const SizedBox(height: 22),
        LayoutBuilder(
          builder: (context, size) {
            const gap = 16.0;
            final cols = size.maxWidth >= 930 && links.length >= 3
                ? 3
                : size.maxWidth >= 580 && links.length >= 2
                ? 2
                : 1;
            if (cols == 1) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: gap,
                children: links,
              );
            }
            return Column(
              spacing: gap,
              children: [
                for (int start = 0; start < links.length; start += cols)
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: gap,
                      children: [
                        for (var i = start; i < start + cols; i++)
                          Expanded(
                            child: i < links.length
                                ? links[i]
                                : const SizedBox.shrink(),
                          ),
                      ],
                    ),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _Action {
  const _Action(this.name, this.icon, this.open);
  final String name;
  final IconData icon;
  final VoidCallback open;
}

class _WorkflowCard extends StatelessWidget {
  const _WorkflowCard({
    required this.titleText,
    required this.icon,
    required this.color,
    required this.summary,
    required this.actions,
  });
  final String titleText;
  final IconData icon;
  final Color color;
  final String summary;
  final List<_Action> actions;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: panelRadius,
      side: BorderSide(color: line),
    ),
    clipBehavior: Clip.antiAlias,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: .09),
                  borderRadius: corner,
                ),
                child: Icon(icon, size: 23, color: color),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(titleText, style: title(17)),
                    if (summary.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        summary,
                        style: caption.copyWith(fontFeatures: tabular),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: line),
        for (final action in actions)
          InkWell(
            onTap: action.open,
            overlayColor: actionOverlay(color),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 17,
                  vertical: 11,
                ),
                child: Row(
                  children: [
                    Icon(action.icon, color: muted, size: 19),
                    const SizedBox(width: 12),
                    Expanded(child: Text(tr(action.name), style: title(14))),
                    const SizedBox(width: 6),
                    const Icon(
                      Icons.chevron_right_rounded,
                      color: muted,
                      size: 19,
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    ),
  );
}
