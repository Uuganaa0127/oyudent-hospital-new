import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'clinic.dart';
import 'l10n/language.dart';
import 'design.dart';
import 'forms.dart' show dialogBody, dialogPair, gap, message, errorLine;
import 'records.dart';

String actualTime(Duration? d) {
  if (d == null) return tr('Not timed');
  if (d.inMinutes == 0 && d.inSeconds > 0) return '<1 ${tr('min')}';
  return '${d.inMinutes} ${tr('min')}';
}

String _specialtyLabel(String value) =>
    starterDoctors.any((d) => d.specialty == value) ? tr(value) : value;

class DoctorTeam extends StatelessWidget {
  const DoctorTeam({super.key, required this.store});
  final ClinicStore store;
  @override
  Widget build(BuildContext context) {
    final clinic = store.clinic;
    final today = DateTime.now();
    return LayoutBuilder(
      builder: (context, c) {
        const spacing = 16.0;
        final columns = c.maxWidth >= 970
            ? 3
            : c.maxWidth >= 635
            ? 2
            : 1;
        final width = (c.maxWidth - spacing * (columns - 1)) / columns;
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final doc in clinic.doctors)
              SizedBox(
                width: width,
                child: panel(
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(18, 18, 10, 18),
                        child: Row(
                          children: [
                            ClinicAvatar(doc.name, size: 44),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(doc.name, style: title(17)),
                                  if (doc.specialty.isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      _specialtyLabel(doc.specialty),
                                      style: caption,
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            IconButton(
                              tooltip: tr('Edit doctor'),
                              icon: const Icon(
                                Icons.edit_outlined,
                                size: 18,
                                color: muted,
                              ),
                              onPressed: () => showDialog<void>(
                                context: context,
                                builder: (_) =>
                                    DoctorEditor(store: store, doctor: doc),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const Divider(height: 1, color: line),
                      Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          children: [
                            _info(
                              Icons.meeting_room_outlined,
                              roomName(doc.room),
                              'Chair unassigned',
                            ),
                            const SizedBox(height: 10),
                            _info(
                              Icons.phone_outlined,
                              doc.phone,
                              'Phone pending',
                            ),
                            const SizedBox(height: 10),
                            _info(
                              Icons.mail_outline,
                              doc.email,
                              'Email pending',
                            ),
                          ],
                        ),
                      ),
                      ColoredBox(
                        color: paper,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 18,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.schedule,
                                color: actionColor,
                                size: 17,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  '${tr('Completed treatment time today')} · ${actualTime(clinic.completedTime(doc.id, today))}',
                                  style: caption.copyWith(
                                    color: ink,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _info(IconData icon, String value, String placeholder) => Row(
    children: [
      Icon(icon, size: 17, color: muted),
      const SizedBox(width: 10),
      Expanded(
        child: Text(
          value.isEmpty ? tr(placeholder) : value,
          style: value.isEmpty
              ? caption
              : caption.copyWith(color: ink, fontWeight: FontWeight.w500),
        ),
      ),
    ],
  );
}

class DoctorEditor extends StatefulWidget {
  const DoctorEditor({super.key, required this.store, this.doctor});
  final ClinicStore store;
  final Doctor? doctor;
  @override
  State<DoctorEditor> createState() => _DoctorEditorState();
}

class _DoctorEditorState extends State<DoctorEditor> {
  late String name = widget.doctor?.name ?? '',
      specialty = widget.doctor?.specialty ?? '',
      room = widget.doctor?.room ?? '',
      phone = widget.doctor?.phone ?? '',
      email = widget.doctor?.email ?? '';
  bool saving = false;
  String? error;
  Future<void> save() async {
    setState(() => saving = true);
    try {
      await widget.store.update(
        (c) => c.saveDoctor(
          id: widget.doctor?.id,
          name: name,
          specialty: specialty,
          room: room,
          phone: phone,
          email: email,
        ),
      );
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr(widget.doctor == null ? 'Add doctor' : 'Edit doctor')),
    content: dialogBody([
      TextFormField(
        initialValue: name,
        decoration: InputDecoration(labelText: tr('Doctor name')),
        onChanged: (v) => name = v,
      ),
      gap,
      dialogPair(
        TextFormField(
          initialValue: _specialtyLabel(specialty),
          decoration: InputDecoration(labelText: tr('Specialty')),
          onChanged: (v) => specialty = v,
        ),
        TextFormField(
          initialValue: roomName(room),
          decoration: InputDecoration(labelText: tr('Room / chair')),
          onChanged: (v) => room = v,
        ),
      ),
      gap,
      dialogPair(
        TextFormField(
          initialValue: phone,
          decoration: InputDecoration(labelText: tr('Contact phone')),
          keyboardType: TextInputType.phone,
          onChanged: (v) => phone = v,
        ),
        TextFormField(
          initialValue: email,
          decoration: InputDecoration(labelText: tr('Email')),
          keyboardType: TextInputType.emailAddress,
          onChanged: (v) => email = v,
        ),
      ),
      errorLine(error),
    ], width: 510),
    actions: [
      TextButton(
        onPressed: saving ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: saving ? null : save,
        child: Text(tr('Save doctor')),
      ),
    ],
  );
}

class PatientFacts extends StatelessWidget {
  const PatientFacts({super.key, required this.patient, required this.edit});
  final Patient patient;
  final VoidCallback edit;
  @override
  Widget build(BuildContext context) {
    final p = patient, age = p.ageOn(DateTime.now());
    final fields = [
      (
        'Age',
        age == null
            ? ''
            : isMongolian
            ? '$age настай'
            : '$age years',
      ),
      ('Gender', tr(p.gender)),
      (
        'Date of birth',
        p.birthDate == null
            ? ''
            : isMongolian
            ? displayDate(p.birthDate!)
            : DateFormat.yMMMd().format(p.birthDate!),
      ),
      ('Phone', p.phone),
      ('Address', p.address),
      ('Emergency contact', p.emergency),
      ('Allergies', p.allergies),
      ('Medical notes', p.medicalNotes),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text(tr('Patient information'), style: title(17))),
            TextButton.icon(
              onPressed: edit,
              icon: const Icon(Icons.edit_outlined, size: 16),
              label: Text(tr('Edit')),
            ),
          ],
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, c) {
            final columns = c.maxWidth >= 520
                ? 4
                : c.maxWidth >= 230
                ? 2
                : 1;
            final width = (c.maxWidth - 12 * (columns - 1)) / columns;
            return Wrap(
              spacing: 12,
              runSpacing: 14,
              children: [
                for (final (index, field) in fields.indexed)
                  SizedBox(
                    width: columns == 4 && index >= 4 ? width * 2 + 12 : width,
                    child: _fact(field.$1, field.$2),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }

  Widget _fact(String label, String value) {
    final alert = label == 'Allergies' && value.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          tr(label),
          style: caption.copyWith(
            fontSize: 12,
            fontWeight: FontWeight.w500,
            color: alert ? const Color(0xff984522) : muted,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          value.isEmpty ? tr('Not recorded') : value,
          style: TextStyle(
            fontSize: 14,
            color: value.isEmpty
                ? muted
                : alert
                ? const Color(0xff984522)
                : ink,
            fontWeight: value.isEmpty ? FontWeight.normal : FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
