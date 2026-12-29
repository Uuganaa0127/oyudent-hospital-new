import 'dart:async';
import 'package:flutter/material.dart';
import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../forms.dart' show PatientPicker, message, gap;
import '../main.dart' show FrontDesk;
import '../assistant_page.dart';
import '../patient_directory.dart';
import '../tailan/tailan.dart';
import '../staffing/staffing.dart';
import '../staffing/plan.dart' show canPlan;
import '../workforce/workforce.dart';
import '../coordination/coordination.dart';
import '../exchange/exchange.dart';
import 'attendance.dart';
import 'clinical_visits.dart';
import 'practice.dart';
import 'doctor_requests.dart';
import 'shared_sync.dart';
import 'access.dart';
import 'care.dart';
import 'dashboard.dart';
import 'drafts.dart';
import 'supplies.dart';
import 'team_admin.dart';
import 'twin.dart';

enum Module {
  visits(
    'Clinical visits',
    'records',
    Icons.medical_information_outlined,
    false,
  ),
  charts('Patient charts', 'records', Icons.fact_check_outlined, false),
  coordination(
    'Care coordination',
    'records',
    Icons.assignment_ind_outlined,
    false,
  ),
  exchange('Record exchange', 'records', Icons.swap_horiz_rounded, true),
  records('Patient records', 'records', Icons.folder_shared_outlined, true),
  twin('Digital dental twin', 'records', Icons.view_in_ar_outlined, true),
  plans('Treatment plans', 'care', Icons.fact_check_outlined, true),
  billing('Billing', 'billing', Icons.receipt_long_outlined, true),
  portal('Patient portal', 'portal', Icons.person_outline, true),
  drafts('Documentation', 'records', Icons.edit_note_outlined, true),
  dashboard('Doctor dashboard', 'dashboard', Icons.insights_outlined, false),
  inventory('Inventory', 'stock', Icons.inventory_2_outlined, false),
  laboratory('Dental laboratory', 'lab', Icons.biotech_outlined, false),
  attendance('HR attendance', 'hr', Icons.punch_clock_outlined, false),
  workforce('Workforce', 'hr', Icons.badge_outlined, false),
  staffing('Shift planner', 'hr', Icons.event_available_outlined, false),
  tailan('Clinic reports', 'team', Icons.assignment_turned_in_outlined, false),
  doctors('Doctors', 'catalog', Icons.badge_outlined, false),
  services('Services', 'catalog', Icons.medical_services_outlined, false),
  assistant('Assistant', 'assistant', Icons.forum_outlined, false),
  directory(
    'Doctor invitations',
    'team',
    Icons.mark_email_unread_outlined,
    false,
  ),
  team('Staff & branches', 'team', Icons.groups_outlined, false);

  const Module(this.label, this.scope, this.icon, this.needsPatient);
  final String label, scope;
  final IconData icon;
  final bool needsPatient;
  bool allowed(ClinicStore store) =>
      store.can(scope) &&
      switch (this) {
        Module.visits => store.frontDesk && store.can('schedule'),
        Module.assistant => store.frontDesk,
        Module.charts => store.can('patients'),
        Module.team || Module.directory => store.session?.admin == true,
        Module.staffing => canPlan(store),
        Module.workforce => Workforce.allowed(store),
        Module.coordination => canCoordinate(store),
        Module.exchange => canCoordinate(store),
        Module.tailan =>
          store.portalPatient == null &&
              (store.session == null || store.session!.admin),
        _ => true,
      };

  Widget content(ClinicStore s, int? id, {bool reviewLeave = false}) =>
      switch (this) {
        visits => ClinicalVisits(store: s),
        workforce => Workforce(store: s, reviewLeave: reviewLeave),
        coordination => Coordination(store: s),
        exchange => RecordExchange(store: s, patientId: id!),
        charts => PatientDirectory.charts(store: s),
        doctors => PracticeDoctors(store: s),
        services => PracticeServices(store: s),
        assistant => ClinicAssistant(store: s),
        records => PatientRecords(store: s, patientId: id!),
        twin => DentalTwin(store: s, patientId: id!),
        plans => TreatmentPlans(store: s, patientId: id!),
        billing => Billing(store: s, patientId: id!),
        portal => PatientPortal(store: s, patientId: id!),
        drafts => DocumentationDrafts(store: s, patientId: id!),
        dashboard => DoctorDashboard(store: s),
        inventory => Inventory(store: s),
        laboratory => Laboratory(store: s, patientId: id),
        team => TeamAdmin(store: s),
        attendance => DoctorAttendance(store: s),
        tailan => Tailan(store: s),
        staffing => Staffing(store: s),
        directory => _DoctorInvitations(store: s),
      };
}

// Keep the focus ring visible even when the pointer is also over the control.
BorderSide _moduleOutline(Set<WidgetState> states) {
  if (states.contains(WidgetState.focused)) {
    return const BorderSide(color: actionColor, width: 2);
  }
  if (states.contains(WidgetState.pressed)) {
    return const BorderSide(color: actionColor);
  }
  if (states.contains(WidgetState.hovered)) {
    return BorderSide(color: actionColor.withValues(alpha: .55));
  }
  if (states.contains(WidgetState.selected)) {
    return BorderSide(color: actionColor.withValues(alpha: .25));
  }
  return const BorderSide(color: line);
}

Color _moduleFill(Set<WidgetState> states) {
  if (states.contains(WidgetState.pressed)) {
    return Color.alphaBlend(actionColor.withValues(alpha: .08), actionTint);
  }
  if (states.contains(WidgetState.selected) ||
      states.contains(WidgetState.focused)) {
    return actionTint;
  }
  if (states.contains(WidgetState.hovered)) {
    return Color.alphaBlend(actionColor.withValues(alpha: .045), Colors.white);
  }
  return Colors.white;
}

AppBar _bar(BuildContext context, String label, {List<Widget>? actions}) {
  final roomy = MediaQuery.sizeOf(context).width >= 680;
  return AppBar(
    toolbarHeight: roomy ? 64 : 56,
    titleSpacing: Navigator.canPop(context) ? 0 : 18,
    backgroundColor: Colors.white,
    foregroundColor: ink,
    surfaceTintColor: Colors.transparent,
    elevation: 0,
    scrolledUnderElevation: 0,
    shape: const Border(bottom: BorderSide(color: line)),
    centerTitle: false,
    title: Row(
      children: [
        if (roomy) ...[
          const SizedBox(height: 32, child: Brand()),
          const SizedBox(width: 18),
          const SizedBox(
            height: 22,
            child: VerticalDivider(width: 1, color: line),
          ),
          const SizedBox(width: 18),
        ],
        Expanded(
          child: Text(
            tr(label),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: title(18),
          ),
        ),
      ],
    ),
    actions: [
      LanguageMenu(compact: !roomy),
      ...?actions,
      SizedBox(width: roomy ? 18 : 6),
    ],
  );
}

Widget _layout(BuildContext context, Widget child, {Key? key}) => SafeArea(
  child: SingleChildScrollView(
    key: key,
    padding: EdgeInsets.all(MediaQuery.sizeOf(context).width < 700 ? 16 : 28),
    child: Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1170),
        child: SizedBox(width: double.infinity, child: child),
      ),
    ),
  ),
);

void _toast(BuildContext context, String text) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(text)));
Future<void> refreshRecords(BuildContext context, ClinicStore store) async {
  try {
    await store.refresh();
    if (context.mounted) _toast(context, tr('Shared records refreshed.'));
  } catch (e) {
    if (context.mounted) _toast(context, message(e));
  }
}

Future<void> openSharedHospital(BuildContext context) async {
  final shared = await showDialog<ClinicStore>(
    context: context,
    barrierDismissible: false,
    builder: (_) => const ConnectHospital(),
  );
  if (shared == null) return;
  if (!context.mounted) {
    await shared.session?.logout();
    return;
  }
  await Navigator.push(
    context,
    MaterialPageRoute<void>(builder: (_) => HospitalHub(store: shared)),
  );
}

class _DoctorInvitations extends StatelessWidget {
  const _DoctorInvitations({required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) {
    if (!Module.directory.allowed(store)) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: () => inviteDoctor(context, store),
            icon: const Icon(Icons.person_add_alt_outlined, size: 19),
            label: Text(tr('Invite doctor')),
          ),
        ),
        const SizedBox(height: 16),
        DoctorRequests(store: store),
      ],
    );
  }
}

Future<void> openModule(
  BuildContext context,
  ClinicStore store,
  Module module, {
  int? patientId,
  bool reviewLeave = false,
}) async {
  if (!module.allowed(store)) return;
  if (module.needsPatient && patientId == null) {
    final p = await showDialog<Patient>(
      context: context,
      builder: (_) => PatientPicker(store: store),
    );
    if (!context.mounted || p == null) return;
    patientId = p.id;
  }
  if (store.portalPatient != null && store.portalPatient != patientId) return;
  await Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => SharedSyncView(
        store: store,
        child: _ModuleScreen(
          store: store,
          initial: module,
          person: patientId,
          reviewLeave: reviewLeave,
        ),
      ),
    ),
  );
}

class _ModuleScreen extends StatefulWidget {
  const _ModuleScreen({
    required this.store,
    required this.initial,
    this.person,
    required this.reviewLeave,
  });
  final ClinicStore store;
  final Module initial;
  final int? person;
  final bool reviewLeave;
  @override
  State<_ModuleScreen> createState() => _ModuleScreenState();
}

class _ModuleScreenState extends State<_ModuleScreen> {
  late Module module = widget.initial;
  late int? id = widget.person;
  Future<void> choose() async {
    final p = await showDialog<Patient>(
      context: context,
      builder: (_) => PatientPicker(store: widget.store),
    );
    if (mounted && p != null) setState(() => id = p.id);
  }

  @override
  Widget build(BuildContext context) {
    Localizations.localeOf(context);
    final store = widget.store;
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final patient = id == null ? null : store.clinic.person(id!);
        return Scaffold(
          appBar: _bar(
            context,
            module.label,
            actions: [
              if (store.session != null)
                IconButton(
                  tooltip: tr('Refresh records'),
                  onPressed: () => refreshRecords(context, store),
                  icon: const Icon(Icons.refresh),
                ),
            ],
          ),
          body: _layout(
            context,
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (patient != null) ...[
                  panel(
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        vertical: 15,
                        horizontal: 16,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              ClinicAvatar(patient.name, size: 44),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(patient.name, style: title(20)),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${patient.chart}  ·  ${store.session == null ? tr('Local demo') : store.branchName}',
                                      style: caption,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              if (MediaQuery.sizeOf(context).width >= 650)
                                OutlinedButton.icon(
                                  onPressed: choose,
                                  icon: const Icon(
                                    Icons.person_search_outlined,
                                    size: 18,
                                  ),
                                  label: Text(tr('Change patient')),
                                )
                              else
                                IconButton(
                                  icon: const Icon(
                                    Icons.person_search_outlined,
                                  ),
                                  onPressed: choose,
                                  color: actionColor,
                                  tooltip: tr('Change patient'),
                                ),
                            ],
                          ),
                          if (patient.allergies.trim().isNotEmpty &&
                              store.can('records')) ...[
                            const SizedBox(height: 12),
                            DecoratedBox(
                              decoration: BoxDecoration(
                                color: const Color(0xfffff1e9),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(10),
                                child: Row(
                                  children: [
                                    const Icon(
                                      Icons.warning_amber_rounded,
                                      size: 19,
                                      color: Color(0xffa64322),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        '${tr('Allergies')} · ${patient.allergies}',
                                        style: const TextStyle(
                                          color: Color(0xff923818),
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                          const Divider(height: 24, color: line),
                          Wrap(
                            spacing: 4,
                            runSpacing: 4,
                            children: [
                              for (final m in Module.values)
                                if (m.needsPatient && m.allowed(store))
                                  ChoiceChip(
                                    label: Text(tr(m.label)),
                                    selected: module == m,
                                    showCheckmark: false,
                                    shape: buttonShape,
                                    side:
                                        const WidgetStateBorderSide.resolveWith(
                                          _moduleOutline,
                                        ),
                                    color: WidgetStateProperty.resolveWith(
                                      _moduleFill,
                                    ),
                                    labelStyle: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                      color: module == m ? actionColor : muted,
                                    ),
                                    materialTapTargetSize:
                                        MaterialTapTargetSize.shrinkWrap,
                                    onSelected: (_) =>
                                        setState(() => module = m),
                                  ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                ],
                KeyedSubtree(
                  key: ValueKey((module, id)),
                  child: module.content(
                    store,
                    id,
                    reviewLeave: widget.reviewLeave,
                  ),
                ),
              ],
            ),
            key: ValueKey((module, id)),
          ),
        );
      },
    );
  }
}

class HospitalHub extends StatefulWidget {
  const HospitalHub({super.key, required this.store});
  final ClinicStore store;
  @override
  State<HospitalHub> createState() => _HospitalHubState();
}

class _HospitalHubState extends State<HospitalHub> {
  late ClinicStore store = widget.store;
  bool busy = false;
  @override
  void dispose() {
    final session = store.session;
    if (session != null) unawaited(session.logout().catchError((Object _) {}));
    super.dispose();
  }

  Future<void> connect() => openSharedHospital(context);

  Future<void> switchBranch(int id) async {
    if (busy || store.clinic.branchId == id) return;
    setState(() => busy = true);
    try {
      final next = await ClinicStore.shared(store.session!.atBranch(id));
      if (mounted) setState(() => store = next);
    } catch (e) {
      if (mounted) _toast(context, message(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget workspaceHeader() {
    final api = store.session;
    return _EntryBanner(
      child: Padding(
        padding: EdgeInsets.all(
          MediaQuery.sizeOf(context).width < 600 ? 18 : 24,
        ),
        child: LayoutBuilder(
          builder: (context, c) {
            final heading = Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr(
                    api == null || api.admin
                        ? 'Hospital settings'
                        : 'My account',
                  ),
                  style: title(c.maxWidth < 570 ? 24 : 28),
                ),
                const SizedBox(height: 7),
                Text(
                  api == null
                      ? tr('Local demo  ·  Fictional records only')
                      : '${store.branchName}  ·  ${api.user}  ·  ${roleLabel(api.role)}  ·  ${tr('Shared test records')}',
                  style: caption,
                ),
              ],
            );
            final Widget? action = api == null
                ? FilledButton.icon(
                    onPressed: connect,
                    icon: const Icon(Icons.login_rounded, size: 18),
                    label: Text(tr('Shared hospital sign in')),
                  )
                : api.admin && api.branches.length > 1
                ? Material(
                    color: Colors.white,
                    shape: buttonShape.copyWith(
                      side: const BorderSide(color: stroke),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: PopupMenuButton<int>(
                      tooltip: tr('Change branch'),
                      borderRadius: corner,
                      onSelected: switchBranch,
                      itemBuilder: (_) => [
                        for (final b in api.branches)
                          CheckedPopupMenuItem<int>(
                            value: b['id'],
                            checked: api.branch == b['id'],
                            child: Text(b['name']),
                          ),
                      ],
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.business_outlined,
                              color: actionColor,
                              size: 18,
                            ),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Text(
                                tr('Change branch'),
                                style: title(14),
                              ),
                            ),
                            const SizedBox(width: 8),
                            const Icon(
                              Icons.expand_more_rounded,
                              color: muted,
                              size: 18,
                            ),
                          ],
                        ),
                      ),
                    ),
                  )
                : null;
            if (action == null) {
              return SizedBox(width: double.infinity, child: heading);
            }
            if (c.maxWidth < 590) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [heading, gap, action],
              );
            }
            return Row(
              children: [
                Expanded(child: heading),
                const SizedBox(width: 16),
                action,
              ],
            );
          },
        ),
      ),
    );
  }

  Widget settings() {
    final api = store.session;
    final demo = api == null;
    Widget setting(
      IconData icon,
      String name,
      String description, {
      Module? module,
    }) {
      final enabled = module != null && module.allowed(store);
      return ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
        leading: Icon(icon, color: actionColor),
        title: Text(tr(name), style: title(16)),
        subtitle: Text(tr(description), style: caption),
        trailing: enabled
            ? const Icon(Icons.chevron_right_rounded, color: muted)
            : const Icon(Icons.lock_outline, size: 18, color: muted),
        onTap: enabled ? () => openModule(context, store, module) : null,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        workspaceHeader(),
        if (demo) ...[
          const SizedBox(height: 20),
          Text(
            tr(
              'Sign in to manage the shared hospital. Your demo records stay on this device.',
            ),
            style: caption,
          ),
        ],
        if (demo || Module.team.allowed(store)) ...[
          const SizedBox(height: 16),
          panel(
            Column(
              children: [
                setting(
                  Module.team.icon,
                  Module.team.label,
                  'Accounts, roles and activity log',
                  module: Module.team,
                ),
                const Divider(height: 1, color: line),
                setting(
                  Module.directory.icon,
                  Module.directory.label,
                  'Invite doctors and review their responses.',
                  module: Module.directory,
                ),
                if (demo) ...[
                  const Divider(height: 1, color: line),
                  setting(
                    Icons.sync,
                    'API sync',
                    'Check for changes on the shared server.',
                  ),
                ],
              ],
            ),
          ),
        ],
        if (store.signedInDoctor != null) ...[
          const SizedBox(height: 16),
          DoctorRequests(store: store),
        ],
        if (!demo) ...[
          const SizedBox(height: 22),
          Row(
            children: [
              Expanded(child: Text(tr('API sync'), style: title(18))),
              IconButton(
                onPressed: () => refreshRecords(context, store),
                tooltip: tr('Refresh records'),
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          const SizedBox(height: 6),
          SharedSyncPanel(store: store),
          const SizedBox(height: 16),
          Align(
            alignment: Alignment.centerRight,
            child: OutlinedButton.icon(
              onPressed: () => Navigator.pop(context),
              icon: const Icon(Icons.logout, size: 18),
              label: Text(tr('Sign out')),
            ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      Localizations.localeOf(context);
      final patient = store.portalPatient;
      // Patients never enter the staff navigation, even on the regular login.
      if (patient != null) {
        return Scaffold(
          appBar: _bar(
            context,
            'Patient portal',
            actions: [
              IconButton(
                onPressed: () => refreshRecords(context, store),
                tooltip: tr('Refresh records'),
                icon: const Icon(Icons.refresh),
              ),
              IconButton(
                onPressed: () => Navigator.pop(context),
                tooltip: tr('Sign out'),
                icon: const Icon(Icons.logout),
              ),
            ],
          ),
          body: _layout(
            context,
            PatientPortal(store: store, patientId: patient),
          ),
        );
      }
      if (store.session == null) {
        return Scaffold(
          appBar: _bar(context, 'Hospital'),
          body: _layout(context, settings()),
        );
      }
      if (busy) {
        return const Scaffold(body: Center(child: CircularProgressIndicator()));
      }
      // Keep one session (and one foreground sync timer) while moving
      // between settings and the branch's role-filtered sidebar.
      return SharedSyncView(
        store: store,
        child: FrontDesk(
          key: ValueKey(store),
          store: store,
          startInApps:
              Uri.base.queryParameters.containsKey('station') &&
              store.session?.admin == true,
          hospitalSettings: settings(),
        ),
      );
    },
  );
}

/// Reuse the contour motif on both the staff and patient entry points.
class _EntryBanner extends StatelessWidget {
  const _EntryBanner({required this.child, this.portal = false});
  final Widget child;
  final bool portal;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: portal ? null : panelRadius,
      border: portal ? null : Border.all(color: line),
      gradient: const LinearGradient(colors: [Colors.white, actionTint]),
    ),
    child: ClipRRect(
      borderRadius: portal ? BorderRadius.zero : panelRadius,
      child: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: CustomPaint(painter: _EnamelLines(portal)),
            ),
          ),
          child,
        ],
      ),
    ),
  );
}

class _EnamelLines extends CustomPainter {
  const _EnamelLines(this.portal);
  final bool portal;

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.15;
    final w = size.width, h = size.height;
    // Keep the most detailed area between the heading and the sign-in button.
    final width = (w * .46).clamp(120.0, 580.0);
    canvas
      ..save()
      ..translate(w - width, 0);
    final color = actionColor.withValues(alpha: portal || w >= 960 ? .21 : .09);
    stroke.shader = LinearGradient(
      colors: [actionColor.withValues(alpha: 0), color],
    ).createShader(Rect.fromLTWH(0, 0, width * .78, h));
    for (var i = 0; i < 17; i++) {
      final t = i / 16;
      final path = Path()
        ..moveTo(0, h * (.94 + .46 * t))
        ..cubicTo(
          width * .37,
          h * (.9 - t),
          width * .55,
          h * (1.7 - t),
          width * 1.08,
          h * (.71 - t),
        );
      canvas.drawPath(path, stroke);
    }
    canvas.restore();
    if (w < (portal ? 315 : 960)) return;
    final tooth = Path()
      ..moveTo(0, -32)
      ..cubicTo(-30, -51, -49, -27, -36, 0)
      ..cubicTo(-30, 14, -31, 46, -20, 46)
      ..cubicTo(-9, 46, -12, 11, 0, 11)
      ..cubicTo(12, 11, 9, 46, 20, 46)
      ..cubicTo(31, 46, 30, 14, 36, 0)
      ..cubicTo(49, -27, 30, -51, 0, -32)
      ..close();
    canvas
      ..save()
      ..translate(w - (portal ? 76 : 332), h / 2)
      ..rotate(.16);
    stroke.shader = null;
    for (var i = 0; i < 8; i++) {
      final k = h.clamp(84.0, 148.0) / 140 + i * .17;
      canvas
        ..save()
        ..scale(k);
      stroke
        ..color = actionColor.withValues(
          alpha: (portal ? .36 : .21) * (1 - i / 8),
        )
        ..strokeWidth = 1.24 / k;
      canvas
        ..drawPath(tooth, stroke)
        ..restore();
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_EnamelLines oldDelegate) => oldDelegate.portal != portal;
}

/// Dedicated web entry for patients. Never opens local demo records.
class PortalLanding extends StatelessWidget {
  const PortalLanding({super.key, this.chair = false});
  final bool chair;
  Future<void> _enter(BuildContext context) async {
    final signedIn = await showDialog<ClinicStore>(
      context: context,
      barrierDismissible: false,
      builder: (_) => ConnectHospital(
        patientOnly: !chair,
        chair: chair && Uri.base.queryParameters['station'] != 'local',
      ),
    );
    if (signedIn == null) return;
    if (!context.mounted || chair != (signedIn.portalPatient == null)) {
      await signedIn.session?.logout();
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => HospitalHub(store: signedIn)),
    );
  }

  @override
  Widget build(BuildContext context) {
    Localizations.localeOf(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 454),
              child: panel(
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const _EntryBanner(
                      portal: true,
                      child: Padding(
                        padding: EdgeInsets.all(28),
                        child: SizedBox(height: 40, child: Brand()),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(28),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          LayoutBuilder(
                            builder: (context, limits) => Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    tr(
                                      !chair
                                          ? 'Patient portal'
                                          : switch (Uri
                                                .base
                                                .queryParameters['station']) {
                                              'local' => 'This computer',
                                              'main' => 'Main server',
                                              'join' => 'Workstation',
                                              _ => 'Dental chair',
                                            },
                                    ),
                                    style: title(
                                      limits.maxWidth < 300 ? 21 : 24,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                LanguageMenu(compact: limits.maxWidth < 345),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            tr(
                              Uri.base.queryParameters['station'] == 'local'
                                  ? 'Create the first administrator or sign in to this clinic.'
                                  : chair
                                  ? 'Sign in to the shared clinic. Open a visit to show scans and photos or start the camera.'
                                  : 'View your appointments, approved plans, payment history and reminders.',
                            ),
                            style: TextStyle(
                              fontSize: 15,
                              height: 1.5,
                              color: muted,
                            ),
                          ),
                          const SizedBox(height: 24),
                          FilledButton.icon(
                            onPressed: () => _enter(context),
                            icon: const Icon(Icons.login_rounded, size: 18),
                            label: Text(
                              tr(chair ? 'Staff sign in' : 'Patient sign in'),
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            tr('Test workspace · Fictional records only'),
                            style: caption,
                            textAlign: TextAlign.center,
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
      ),
    );
  }
}
