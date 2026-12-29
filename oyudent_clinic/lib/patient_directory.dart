import 'package:flutter/material.dart';
import 'clinic.dart';
import 'design.dart';
import 'forms.dart';
import 'hospital/hub.dart';
import 'l10n/language.dart';
import 'hospital/chairside.dart';
import 'tooth_chart.dart';

/// Use a separate search state for the front desk and the clinical directory.
class PatientDirectory extends StatefulWidget {
  const PatientDirectory.reception({
    super.key,
    required this.store,
    required ValueChanged<Patient> onSelected,
  }) : onReceptionSelect = onSelected;
  const PatientDirectory.charts({super.key, required this.store})
    : onReceptionSelect = null;
  final ClinicStore store;
  final ValueChanged<Patient>? onReceptionSelect;
  @override
  State<PatientDirectory> createState() => _PatientDirectoryState();
}

class _PatientDirectoryState extends State<PatientDirectory> {
  final search = TextEditingController();
  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> profile(Patient patient) async {
    if (widget.onReceptionSelect case final select?) {
      select(patient);
      return;
    }
    final schedule = await showDialog<bool>(
      context: context,
      builder: (_) => PatientProfile(store: widget.store, patient: patient),
    );
    if (schedule == true &&
        mounted &&
        widget.store.frontDesk &&
        widget.store.can('schedule')) {
      await showDialog<DateTime>(
        context: context,
        builder: (_) => BookingForm(
          store: widget.store,
          patient: patient,
          day: dayOf(DateTime.now()),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final clinic = widget.store.clinic;
    final canRead =
        widget.onReceptionSelect == null && widget.store.can('records');
    if (widget.onReceptionSelect == null && !canRead) {
      return const SizedBox.shrink();
    }
    final filtered = clinic.searchPatients(search.text);
    final recent = <int, Visit>{};
    for (final v in clinic.visits) {
      if (v.stage != Stage.finished) continue;
      final prior = recent[v.patient];
      if (prior == null || prior.start.isBefore(v.start)) recent[v.patient] = v;
    }
    return panel(
      LayoutBuilder(
        builder: (context, c) {
          final wide = c.maxWidth >= 810;
          final scans = MediaQuery.sizeOf(context).width >= 700;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: EdgeInsets.all(wide ? 18 : 12),
                child: Row(
                  children: [
                    Expanded(
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 480),
                          child: TextField(
                            controller: search,
                            onChanged: (_) => setState(() {}),
                            decoration: InputDecoration(
                              isDense: true,
                              fillColor: subtle,
                              prefixIcon: const Icon(
                                Icons.search_rounded,
                                size: 20,
                              ),
                              hintText: tr(
                                'Search by name, phone or chart number',
                              ),
                              suffixIcon: search.text.isEmpty
                                  ? null
                                  : IconButton(
                                      tooltip: tr('Clear search'),
                                      icon: const Icon(
                                        Icons.close_rounded,
                                        size: 18,
                                      ),
                                      onPressed: () => setState(search.clear),
                                    ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (wide && search.text.isNotEmpty)
                      Text(
                        isMongolian
                            ? '${clinic.patients.length} үйлчлүүлэгчээс ${filtered.length} олдлоо'
                            : '${filtered.length} of ${clinic.patients.length} patients',
                        style: caption,
                      ),
                  ],
                ),
              ),
              const Divider(height: 1),
              if (filtered.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(
                    vertical: 50,
                    horizontal: 16,
                  ),
                  child: Column(
                    children: [
                      const Icon(
                        Icons.person_search_outlined,
                        color: muted,
                        size: 30,
                      ),
                      const SizedBox(height: 12),
                      Text(tr('No matching patients.'), style: title(16)),
                      if (search.text.isNotEmpty)
                        TextButton(
                          onPressed: () => setState(search.clear),
                          child: Text(tr('Clear search')),
                        ),
                    ],
                  ),
                ),
              for (final (i, p) in filtered.indexed) ...[
                if (i > 0) const Divider(height: 1),
                ListTile(
                  contentPadding: EdgeInsets.fromLTRB(
                    wide ? 20 : 12,
                    6,
                    wide ? 16 : 8,
                    6,
                  ),
                  horizontalTitleGap: wide ? 14 : 10,
                  leading: ClinicAvatar(p.name, size: wide ? 40 : 34),
                  title: Text(p.name, style: title(15)),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text(
                      wide ? p.chart : '${p.chart}  ·  ${p.phone}',
                      style: caption,
                    ),
                  ),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (wide) ...[
                        SizedBox(
                          width: 154,
                          child: Row(
                            children: [
                              const Icon(
                                Icons.phone_outlined,
                                size: 15,
                                color: muted,
                              ),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  p.phone,
                                  style: caption.copyWith(
                                    color: ink,
                                    fontFeatures: tabular,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        SizedBox(
                          width: 158,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(tr('Last visit'), style: smallLabel),
                              Text(
                                recent.containsKey(p.id)
                                    ? displayDate(recent[p.id]!.start)
                                    : tr('No visits yet'),
                                style: caption.copyWith(color: ink),
                              ),
                            ],
                          ),
                        ),
                      ],
                      if (canRead && scans)
                        ChairsideTools(store: widget.store, patientId: p.id),
                      if (canRead)
                        IconButton(
                          tooltip: isMongolian
                              ? '${p.name} · Шүдний 3D карт нээх'
                              : 'Open 3D tooth chart for ${p.name}',
                          icon: const Icon(
                            Icons.view_in_ar_outlined,
                            color: actionColor,
                          ),
                          onPressed: () => Navigator.push(
                            context,
                            MaterialPageRoute<void>(
                              builder: (_) =>
                                  ToothChart(store: widget.store, patient: p),
                            ),
                          ),
                        ),
                      if (wide && canRead)
                        IconButton(
                          tooltip: isMongolian
                              ? '${p.name} · Үйлчлүүлэгчийн карт'
                              : 'Patient records for ${p.name}',
                          icon: const Icon(
                            Icons.folder_shared_outlined,
                            color: actionColor,
                          ),
                          onPressed: () => openModule(
                            context,
                            widget.store,
                            Module.records,
                            patientId: p.id,
                          ),
                        ),
                      if (wide) const SizedBox(width: 12),
                      const Icon(
                        Icons.chevron_right_rounded,
                        color: muted,
                        size: 20,
                      ),
                    ],
                  ),
                  onTap: () => profile(p),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}
