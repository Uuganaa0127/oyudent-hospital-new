import 'l10n/language.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'hospital/hub.dart';
import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'clinic.dart';
import 'design.dart';
import 'forms.dart';
import 'calendar.dart';
import 'assistant_page.dart';
import 'patient_directory.dart';
import 'hospital/management.dart';
import 'hospital/doctor_home.dart';
import 'hospital/operations_home.dart';
import 'hospital/team_admin.dart' show roleLabel;
import 'workspace/app_home.dart';
import 'workspace/management_overview.dart';

part 'desk_navigation.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await clinicLanguage.restore();
  runApp(const ClinicApp());
}

class ClinicApp extends StatelessWidget {
  const ClinicApp({super.key, this.store});
  final ClinicStore? store;
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Locale>(
    valueListenable: clinicLanguage,
    builder: (context, locale, _) => MaterialApp(
      locale: locale,
      supportedLocales: ClinicLanguage.supported,
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      title: tr('Oyudent Clinic'),
      theme: clinicTheme(),
      debugShowCheckedModeBanner: false,
      home: store?.session != null
          ? HospitalHub(store: store!)
          : store != null
          ? FrontDesk(store: store!)
          : Uri.base.queryParameters['portal'] == '1'
          ? const PortalLanding()
          : Uri.base.queryParameters['chair'] == '1' ||
                Uri.base.queryParameters.containsKey('station') ||
                Uri.base.scheme == 'https'
          ? const PortalLanding(chair: true)
          : const _Load(),
    ),
  );
}

class _Load extends StatefulWidget {
  const _Load();
  @override
  State<_Load> createState() => _LoadState();
}

class _LoadState extends State<_Load> {
  late Future<ClinicStore> future = ClinicStore.open();
  @override
  Widget build(BuildContext context) => FutureBuilder<ClinicStore>(
    future: future,
    builder: (context, s) {
      if (s.hasData) return FrontDesk(store: s.requireData, startInApps: true);
      return Scaffold(
        body: Center(
          child: s.hasError
              ? Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(tr('The clinic workspace could not be opened.')),
                    TextButton(
                      onPressed: () =>
                          setState(() => future = ClinicStore.open()),
                      child: Text(tr('Retry')),
                    ),
                  ],
                )
              : const CircularProgressIndicator(),
        ),
      );
    },
  );
}

class FrontDesk extends StatefulWidget {
  const FrontDesk({
    super.key,
    required this.store,
    this.hospitalSettings,
    this.startInApps = false,
  });
  final bool startInApps;
  final ClinicStore store;
  // The signed-in workspace owns the session and supplies its settings page.
  final Widget? hospitalSettings;
  @override
  State<FrontDesk> createState() => _FrontDeskState();
}

enum _Section {
  apps('Apps', Icons.grid_view_rounded),
  schedule('Schedule', Icons.calendar_month_outlined),
  patients('Patients', Icons.people_outline),
  assistant('Assistant', Icons.forum_outlined),
  doctorDay('My day', Icons.today_outlined),
  tools('Clinical tools', Icons.medical_services_outlined),
  operations('Overview', Icons.space_dashboard_outlined),
  management('Management', Icons.space_dashboard_outlined),
  account('Account', Icons.account_circle_outlined),
  hospital('Hospital', Icons.settings_outlined);

  const _Section(this.label, this.icon);
  final String label;
  final IconData icon;
}

class _FrontDeskState extends State<FrontDesk> {
  // Approval and refresh can change the available tools during a session.
  List<_Section> get sections {
    final store = widget.store;
    final api = store.session;
    return [
      if (AppHome.allowed(store)) _Section.apps,
      if (store.frontDesk) ...[
        if (store.can('schedule')) _Section.schedule,
        if (store.can('patients')) _Section.patients,
        if (api?.role == 'reception' && store.can('assistant'))
          _Section.assistant,
      ],
      if (store.isDoctor) ...[
        _Section.doctorDay,
        if (store.signedInDoctor != null) _Section.tools,
      ],
      if (const {'lab', 'billing', 'stock'}.contains(api?.role))
        _Section.operations,
      if (ManagementOverview.allowed(store)) _Section.management,
      if (api == null || api.admin) _Section.hospital else _Section.account,
    ];
  }

  late _Section? selected = widget.startInApps ? _Section.apps : null;
  _Section get section {
    final available = sections;
    if (available.contains(selected)) return selected!;
    if (available.contains(_Section.apps) &&
        widget.store.session?.admin != true) {
      return available.firstWhere((s) => s != _Section.apps);
    }
    return widget.store.session?.admin == true &&
            available.contains(_Section.management)
        ? _Section.management
        : available.first;
  }

  bool get atReception =>
      section == _Section.schedule ||
      section == _Section.patients ||
      section == _Section.assistant;

  int bookingRevision = 0;
  DateTime day = dayOf(DateTime.now());

  Clinic get clinic => widget.store.clinic;
  void page(_Section item) {
    if (!sections.contains(item)) return;
    if (item == _Section.hospital && widget.hospitalSettings == null) {
      Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => HospitalHub(store: widget.store),
        ),
      );
      return;
    }
    setState(() => selected = item);
  }

  void book([Patient? patient]) async {
    final date = await showDialog<DateTime>(
      context: context,
      builder: (_) => BookingForm(
        store: widget.store,
        day: day,
        patient: patient,
        receptionOnly: true,
      ),
    );
    if (date != null && mounted) {
      setState(() {
        day = dayOf(date);
        bookingRevision++;
        selected = _Section.schedule;
      });
    }
  }

  void register() async {
    final patient = await showDialog<Patient>(
      context: context,
      builder: (_) => PatientForm(store: widget.store, receptionOnly: true),
    );
    if (patient != null && mounted) profile(patient);
  }

  void profile(Patient patient) async {
    final schedule = await showDialog<bool>(
      context: context,
      builder: (_) => PatientProfile(
        store: widget.store,
        patient: patient,
        receptionOnly: true,
      ),
    );
    if (schedule == true && mounted) book(patient);
  }

  bool collapsed = false;

  Future<void> quickFind() async {
    if (!atReception ||
        !widget.store.can('patients') ||
        ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    final person = await showDialog<Patient>(
      context: context,
      builder: (_) => PatientPicker(store: widget.store, receptionOnly: true),
    );
    if (mounted && person != null) profile(person);
  }

  @override
  Widget build(BuildContext context) => CallbackShortcuts(
    bindings: {
      const SingleActivator(LogicalKeyboardKey.keyK, meta: true): quickFind,
      const SingleActivator(LogicalKeyboardKey.keyK, control: true): quickFind,
    },
    child: Focus(
      autofocus: true,
      child: ListenableBuilder(
        listenable: widget.store,
        builder: (context, _) {
          final english = Localizations.localeOf(context).languageCode == 'en';
          final width = MediaQuery.sizeOf(context).width;
          final wide = width >= 900;
          final sections = this.sections;
          final section = this.section;
          return Scaffold(
            appBar: wide
                ? null
                : AppBar(
                    automaticallyImplyLeading: false,
                    toolbarHeight: 58,
                    title: const SizedBox(width: 132, child: Brand()),
                    actions: [
                      LanguageMenu(compact: width < 490),
                      if (widget.store.session != null &&
                          section != _Section.account &&
                          section != _Section.hospital)
                        IconButton(
                          tooltip: tr('Refresh records'),
                          onPressed: () =>
                              refreshRecords(context, widget.store),
                          icon: const Icon(Icons.refresh),
                        ),
                      if (widget.store.can('patients') && atReception)
                        IconButton(
                          tooltip: tr('Find patient'),
                          onPressed: quickFind,
                          icon: const Icon(Icons.search_rounded),
                        ),
                      const SizedBox(width: 8),
                    ],
                  ),
            bottomNavigationBar: wide || sections.length < 2
                ? null
                : DecoratedBox(
                    position: DecorationPosition.foreground,
                    decoration: const BoxDecoration(
                      border: Border(top: BorderSide(color: line)),
                    ),
                    child: NavigationBar(
                      selectedIndex: sections.indexOf(section),
                      onDestinationSelected: (i) => page(sections[i]),
                      destinations: [
                        for (final item in sections)
                          NavigationDestination(
                            icon: Icon(item.icon),
                            label:
                                !english &&
                                    width < 482 &&
                                    item == _Section.patients
                                ? 'Бүртгэл'
                                : tr(item.label),
                          ),
                      ],
                    ),
                  ),
            body: SafeArea(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (wide)
                    _Sidebar(
                      section: section,
                      sections: sections,
                      store: widget.store,
                      navigate: page,
                      collapsed: collapsed,
                      toggle: () => setState(() => collapsed = !collapsed),
                    ),
                  Expanded(
                    child: SingleChildScrollView(
                      key: ValueKey(section),
                      padding: EdgeInsets.symmetric(
                        horizontal: width >= 1200
                            ? 32
                            : wide
                            ? 24
                            : 16,
                        vertical: wide ? 28 : 19,
                      ),
                      child: Align(
                        alignment: Alignment.topCenter,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 1440),
                          child: switch (section) {
                            _Section.hospital ||
                            _Section.account => widget.hospitalSettings!,
                            _Section.apps => AppHome(
                              store: widget.store,
                              onBook: () => book(),
                              onRegister: register,
                              onSchedule: () => page(_Section.schedule),
                              onPatients: () => page(_Section.patients),
                              onSettings: () => page(_Section.hospital),
                            ),
                            _Section.patients => patients(),
                            _Section.doctorDay => DoctorHome(
                              store: widget.store,
                            ),
                            _Section.operations => OperationsHome(
                              store: widget.store,
                            ),
                            _Section.tools => ManagementDashboard(
                              store: widget.store,
                            ),
                            _Section.management => ManagementOverview(
                              store: widget.store,
                            ),
                            _Section.assistant => ClinicAssistant(
                              store: widget.store,
                            ),
                            _Section.schedule => schedule(),
                          },
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    ),
  );

  Widget heading(
    String name,
    String sub,
    String action,
    VoidCallback tap, {
    bool find = false,
  }) => LayoutBuilder(
    builder: (context, c) {
      final compact = c.maxWidth < 580;
      final label = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(tr(name), style: title(compact ? 24 : 29)),
          const SizedBox(height: 5),
          Text(sub, style: caption.copyWith(fontSize: 13.5)),
        ],
      );
      final button = FilledButton.icon(
        onPressed: tap,
        icon: const Icon(Icons.add_rounded, size: 20),
        label: Text(tr(action)),
      );
      final showSearch = find && MediaQuery.sizeOf(context).width >= 900;
      final mac = Theme.of(context).platform == TargetPlatform.macOS;
      final full = c.maxWidth >= 800;
      if (compact && c.maxWidth < 434) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [label, const SizedBox(height: 14), button],
        );
      }
      return Row(
        children: [
          Expanded(child: label),
          if (showSearch) ...[
            if (full)
              Material(
                color: Colors.white,
                shape: const RoundedRectangleBorder(
                  borderRadius: corner,
                  side: BorderSide(color: line),
                ),
                child: InkWell(
                  borderRadius: corner,
                  onTap: quickFind,
                  overlayColor: actionOverlay(),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 13),
                    height: 42,
                    width: c.maxWidth > 1040 ? 270 : 230,
                    child: Row(
                      children: [
                        const Icon(
                          Icons.search_rounded,
                          size: 19,
                          color: muted,
                        ),
                        const SizedBox(width: 9),
                        Expanded(
                          child: Text(tr('Search patients'), style: caption),
                        ),
                        Container(
                          decoration: BoxDecoration(
                            color: subtle,
                            borderRadius: BorderRadius.circular(5),
                            border: Border.all(color: line),
                          ),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          child: Text(
                            mac ? '⌘ K' : 'Ctrl K',
                            style: smallLabel.copyWith(fontSize: 11),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              )
            else
              IconButton.outlined(
                tooltip: tr('Search patients'),
                onPressed: quickFind,
                icon: const Icon(Icons.search_rounded),
                style: IconButton.styleFrom(
                  backgroundColor: Colors.white,
                  side: const BorderSide(color: line),
                ),
              ),
            const SizedBox(width: 12),
          ],
          button,
        ],
      );
    },
  );

  Widget schedule() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      heading(
        'Clinic calendar',
        displayDate(day, 'EEEE, d MMMM yyyy'),
        'Book appointment',
        () => book(),
        find: true,
      ),
      const SizedBox(height: 23),
      ClinicCalendar(
        key: ValueKey(bookingRevision),
        clinic: clinic,
        day: day,
        selectDay: (d) => setState(() => day = d),
        openVisit: (v) => showDialog<void>(
          context: context,
          builder: (_) =>
              VisitDetail(store: widget.store, visit: v, receptionOnly: true),
        ),
        book: () => book(),
      ),
    ],
  );

  Widget patients() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      heading(
        'Patient directory',
        isMongolian
            ? '${clinic.patients.length} үйлчлүүлэгч бүртгэлтэй'
            : '${clinic.patients.length} registered patients',
        'Register patient',
        register,
      ),
      const SizedBox(height: 22),
      PatientDirectory.reception(store: widget.store, onSelected: profile),
    ],
  );
}
