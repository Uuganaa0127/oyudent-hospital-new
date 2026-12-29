import 'package:flutter/material.dart';
import '../catalog.dart';
import '../clinic.dart';
import '../design.dart';
import '../l10n/language.dart';
import '../team.dart';

class PracticeDoctors extends StatelessWidget {
  const PracticeDoctors({super.key, required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _Header(
        label: 'Doctor directory',
        count: store.clinic.doctors.length,
        action: store.session == null
            ? FilledButton.icon(
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (_) => DoctorEditor(store: store),
                ),
                icon: const Icon(Icons.add_rounded, size: 19),
                label: Text(tr('Add doctor')),
              )
            : null,
      ),
      DoctorTeam(store: store),
    ],
  );
}

class PracticeServices extends StatelessWidget {
  const PracticeServices({super.key, required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _Header(
        label: 'Service catalog',
        count: store.clinic.catalog.length,
        action: FilledButton.icon(
          onPressed: () => showDialog<void>(
            context: context,
            builder: (_) => ServiceEditor(store: store),
          ),
          icon: const Icon(Icons.add_rounded, size: 19),
          label: Text(tr('Add service')),
        ),
      ),
      ServiceList(store: store),
    ],
  );
}

class _Header extends StatelessWidget {
  const _Header({required this.label, required this.count, this.action});
  final String label;
  final int count;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 20),
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      runSpacing: 10,
      children: [
        Text('${tr(label)}  ·  $count', style: title(22)),
        ?action,
      ],
    ),
  );
}
