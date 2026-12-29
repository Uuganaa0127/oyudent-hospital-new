import '../l10n/language.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../clinic.dart';
import '../design.dart';
import '../forms.dart' show dialogBody, errorLine, gap;
import '../records.dart';
import 'drafts_stub.dart' if (dart.library.io) 'drafts_io.dart';

String _date(DateTime value) => isMongolian
    ? displayDate(value.toLocal())
    : DateFormat.yMMMd().format(value.toLocal());

String _treatment(Clinic clinic, ToothEntry entry) => [
  '${tr('Tooth')} ${entry.tooth} · ${serviceName(entry.service)}',
  clinic.doctor(entry.dentist).name,
  if (entry.material.isNotEmpty) entry.material,
  if (entry.lot.isNotEmpty) '${tr('Lot')} ${entry.lot}',
  if (entry.note.isNotEmpty) entry.note,
].join(' · ');

String _visit(Clinic clinic, Visit visit) =>
    '${serviceName(visit.service)} · ${clinic.doctor(visit.dentist).name} · ${tr(visit.stage.label)}'
    '${visit.examined.isEmpty ? '' : '\n${tr('Examined teeth')} · ${visit.examined.join(', ')}'}';

// Only visit-linked treatments qualify. Co-occurring dates do not establish
// that a treatment was performed during this encounter.
String encounterSource(Clinic clinic, int patientId, int visitId) {
  final visit = clinic.visits
      .where((v) => v.id == visitId && v.patient == patientId)
      .firstOrNull;
  if (visit == null) {
    throw const FormatException('This encounter is unavailable.');
  }
  return [
    '${tr('Appointment')} · ${displayDate(visit.start.toLocal(), 'd MMM yyyy, HH:mm')}',
    _visit(clinic, visit),
    for (final entry in clinic.entries)
      if (entry.patient == patientId && entry.visitId == visitId)
        '${tr('Treatment')} · ${_date(entry.date)} · ${_treatment(clinic, entry)}',
  ].join('\n');
}

class DocumentationDrafts extends StatefulWidget {
  const DocumentationDrafts({
    super.key,
    required this.store,
    required this.patientId,
  });
  final ClinicStore store;
  final int patientId;

  @override
  State<DocumentationDrafts> createState() => _DocumentationDraftsState();
}

class _DocumentationDraftsState extends State<DocumentationDrafts> {
  String term = '';
  int limit = 10;
  @override
  void didUpdateWidget(DocumentationDrafts old) {
    super.didUpdateWidget(old);
    if (old.patientId != widget.patientId || old.store != widget.store) {
      term = '';
      limit = 10;
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (context, _) {
      final c = widget.store.clinic;
      final p = c.person(widget.patientId);
      final entries =
          <({DateTime when, String label, String text, Visit? visit})>[
            for (final v in c.visits.where((item) => item.patient == p.id))
              (when: v.start, label: 'Visit', text: _visit(c, v), visit: v),
            for (final e in c.entries.where((item) => item.patient == p.id))
              (
                when: e.date,
                label: 'Treatment',
                text: _treatment(c, e),
                visit: null,
              ),
            for (final note
                in c.rows('history').where((item) => item['patient'] == p.id))
              (
                when: DateTime.parse(note['date']),
                label: note['category'] as String,
                text: [
                  if (note['tooth'] != null) '${tr('Tooth')} ${note['tooth']}',
                  if (note['case'] != null) note['case'],
                  note['author'],
                  note['text'],
                ].join(' · '),
                visit: null,
              ),
          ]..sort((a, b) => b.when.compareTo(a.when));
      final matches = entries
          .where(
            (e) =>
                term.isEmpty ||
                '${e.label} ${tr(e.label)} ${e.text} ${_date(e.when)} ${e.when.toLocal().toIso8601String().split('T').first}'
                    .toLowerCase()
                    .contains(term),
          )
          .toList();
      return panel(
        Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(tr('Encounter notes'), style: title(20)),
              const SizedBox(height: 6),
              Text(
                '${p.name} · ${p.chart} · ${tr('Select a visit to draft a note from its recorded details.')}',
                style: caption,
              ),
              gap,
              TextField(
                key: ValueKey((widget.store, p.id)),
                decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  labelText: tr('Search notes, treatments and visits'),
                ),
                onChanged: (v) => setState(() {
                  term = v.toLowerCase().trim();
                  limit = 10;
                }),
              ),
              if (matches.isEmpty) ...[
                gap,
                Text(tr('No matching records.'), style: caption),
              ],
              for (final entry in matches.take(limit)) ...[
                const Divider(height: 24, color: line),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${tr(entry.label)} · ${entry.visit == null ? _date(entry.when) : displayDate(entry.when.toLocal(), 'd MMM yyyy, HH:mm')}',
                            style: caption,
                          ),
                          const SizedBox(height: 4),
                          SelectableText(entry.text),
                        ],
                      ),
                    ),
                    if (entry.visit != null && widget.store.can('records'))
                      TextButton.icon(
                        onPressed: () => showDialog<void>(
                          context: context,
                          barrierDismissible: false,
                          builder: (_) => _Draft(widget.store, p, entry.visit!),
                        ),
                        icon: const Icon(Icons.edit_note),
                        label: Text(tr('Draft note')),
                      ),
                  ],
                ),
              ],
              if (matches.length > limit)
                TextButton(
                  onPressed: () => setState(() => limit += 10),
                  child: Text(tr('Show more')),
                ),
            ],
          ),
        ),
      );
    },
  );
}

class _Draft extends StatefulWidget {
  const _Draft(this.store, this.patient, this.visit);
  final ClinicStore store;
  final Patient patient;
  final Visit visit;
  @override
  State<_Draft> createState() => _DraftState();
}

class _DraftState extends State<_Draft> {
  late final source = encounterSource(
    widget.store.clinic,
    widget.patient.id,
    widget.visit.id,
  );
  late final text = TextEditingController(text: source);
  String model = '', error = '';
  bool reviewed = false, busy = false;
  String? original;
  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> _submit({required bool rewrite}) async {
    final draft = text.text.trim();
    if (busy || draft.isEmpty || (!rewrite && !reviewed)) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      if (rewrite) {
        final result = await rewriteDraft(model, draft);
        if (!mounted) return;
        setState(() {
          original ??= draft;
          text.text = result;
          reviewed = false;
        });
      } else {
        final patient = widget.patient;
        final visit = widget.visit;
        await widget.store.update((c) {
          if (!widget.store.can('records') ||
              encounterSource(c, patient.id, visit.id) != source) {
            throw const FormatException(
              'The encounter changed. Reopen it and review the updated details.',
            );
          }
          return c.putRow('history', {
            'patient': patient.id,
            'visit': visit.id,
            'date': visit.start.toUtc().toIso8601String(),
            'createdAt': DateTime.now().toUtc().toIso8601String(),
            'category': 'Encounter summary',
            'text': draft,
            'author': c.actor,
            'reviewed': true,
            'localRewrite': original != null,
          });
        });
        if (mounted) Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FormatException
              ? e.message
              : 'The action failed. Your draft is still here.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('Review encounter note')),
    content: dialogBody([
      Text(
        '${widget.patient.name} · ${widget.patient.chart}',
        style: title(17),
      ),
      gap,
      Text(tr('Recorded details'), style: caption),
      SelectableText(source),
      gap,
      TextField(
        controller: text,
        enabled: !busy,
        minLines: 4,
        maxLines: 10,
        decoration: InputDecoration(
          labelText: tr('Editable draft'),
          alignLabelWithHint: true,
        ),
        onChanged: (_) => setState(() => reviewed = false),
      ),
      if (supportsDraftRewrite)
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: Text(
            tr('Optional local rewrite'),
            style: TextStyle(fontSize: 14),
          ),
          children: [
            Text(
              tr(
                'Rewrite sends this draft to Ollama on this computer. Compare its wording with the recorded details before saving.',
              ),
              style: caption,
            ),
            gap,
            TextField(
              enabled: !busy,
              decoration: InputDecoration(
                labelText: tr('Installed model name'),
              ),
              onChanged: (v) => model = v,
            ),
            Wrap(
              children: [
                TextButton(
                  onPressed: busy || text.text.trim().isEmpty
                      ? null
                      : () => _submit(rewrite: true),
                  child: Text(tr('Rewrite with Ollama')),
                ),
                if (original != null)
                  TextButton(
                    onPressed: busy
                        ? null
                        : () => setState(() {
                            text.text = original!;
                            original = null;
                            reviewed = false;
                          }),
                    child: Text(tr('Restore my draft')),
                  ),
              ],
            ),
          ],
        ),
      if (busy) const LinearProgressIndicator(),
      if (error.isNotEmpty) errorLine(tr(error)),
      CheckboxListTile(
        contentPadding: EdgeInsets.zero,
        value: reviewed,
        title: Text(tr('I reviewed this note against the record.')),
        onChanged: busy || text.text.trim().isEmpty
            ? null
            : (v) => setState(() => reviewed = v == true),
      ),
    ]),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context),
        child: Text(tr('Discard draft')),
      ),
      FilledButton(
        onPressed: busy || !reviewed || text.text.trim().isEmpty
            ? null
            : () => _submit(rewrite: false),
        child: Text(tr('Save to history')),
      ),
    ],
  );
}
