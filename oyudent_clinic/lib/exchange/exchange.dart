import 'dart:convert';

import 'package:flutter/material.dart';
import '../clinic.dart';
import '../coordination/tasks.dart';
import '../design.dart';
import '../hospital/files.dart';
import '../l10n/language.dart';
import 'bundle.dart';

String _t(String en, String mn) => isMongolian ? mn : en;

class RecordExchange extends StatefulWidget {
  const RecordExchange({
    super.key,
    required this.store,
    required this.patientId,
  });
  final ClinicStore store;
  final int patientId;
  @override
  State<RecordExchange> createState() => _RecordExchangeState();
}

class _RecordExchangeState extends State<RecordExchange> {
  bool contact = false, appointments = false;
  ClinicStore get store => widget.store;
  bool busy = false;

  Future<void> review() async {
    if (busy || !canCoordinate(store)) return;
    final clinic = store.clinic;
    final id = widget.patientId;
    final revision = store.session?.revision;
    final includeVisits = appointments && store.can('schedule');
    final file = patientBundle(
      store,
      id,
      contact: contact,
      appointments: includeVisits,
    );
    final name = clinic.person(id).name;
    final branch = store.branchName;
    setState(() => busy = true);
    void notify(String text) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(text)));
      }
    }

    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          scrollable: true,
          title: Text(_t('Review the export', 'Экспортын мэдээлэл шалгах')),
          content: SizedBox(
            width: 580,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('$name  ·  $branch', style: title(16)),
                const SizedBox(height: 8),
                Text(
                  _t(
                    'This file contains identifiable test data. It will be saved without encryption.',
                    'Хувийн мэдээлэл бүхий туршилтын файл шифрлэлтгүй хадгалагдана.',
                  ),
                  style: caption,
                ),
                const SizedBox(height: 14),
                Container(
                  height: MediaQuery.sizeOf(context).height * .35,
                  color: subtle,
                  padding: const EdgeInsets.all(12),
                  child: SingleChildScrollView(
                    primary: false,
                    child: SelectableText(
                      file,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 12.5,
                        color: ink,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(tr('Cancel')),
            ),
            FilledButton.icon(
              onPressed: () => Navigator.pop(context, true),
              icon: const Icon(Icons.download_rounded),
              label: Text(_t('Save JSON', 'JSON хадгалах')),
            ),
          ],
        ),
      );
      if (!mounted || ok != true) return;
      if (!identical(clinic, store.clinic) ||
          revision != store.session?.revision ||
          id != widget.patientId ||
          !canCoordinate(store) ||
          store.branchName != branch ||
          (includeVisits && !store.can('schedule'))) {
        notify(
          _t(
            'Records changed. Review the export again.',
            'Мэдээлэл өөрчлөгдлөө. Экспортыг дахин шалгана уу.',
          ),
        );
        return;
      }
      await exportFile(
        'Oyudent-Test-R4-${DateTime.now().millisecondsSinceEpoch}.json',
        utf8.encode(file),
      );
    } catch (_) {
      notify(
        _t('Could not save the export.', 'Файл хадгалах боломжгүй байна.'),
      );
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!canCoordinate(store)) return const SizedBox.shrink();
    final count = exchangeVisits(store, widget.patientId).length;
    return panel(
      Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const CircleAvatar(
                  radius: 22,
                  backgroundColor: actionTint,
                  child: Icon(Icons.swap_horiz_rounded, color: actionColor),
                ),
                const SizedBox(width: 13),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('HL7 FHIR R4', style: title(20)),
                      Text(
                        _t(
                          'One patient  ·  Local JSON file',
                          'Нэг өвчтөн  ·  Дотоод JSON файл',
                        ),
                        style: caption,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            Text(
              _t(
                'Patient name and selected clinic are always included. Choose the other fields to share.',
                'Өвчтөний нэр, сонгосон эмнэлэг үргэлж орно. Нэмж оруулах мэдээллээ сонгоно уу.',
              ),
            ),
            const SizedBox(height: 12),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text(_t('Phone and birth date', 'Утас ба төрсөн огноо')),
              subtitle: Text(
                _t('Only when recorded', 'Зөвхөн бүртгэсэн бол'),
                style: caption,
              ),
              value: contact,
              onChanged: busy ? null : (v) => setState(() => contact = v),
            ),
            const Divider(),
            if (store.can('schedule'))
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text(
                  _t('Appointments ($count)', 'Цаг захиалга ($count)'),
                ),
                subtitle: Text(
                  _t(
                    'Visible bookings, start and end times, service and doctor. Excludes cancellations. Check the workstation time zone first.',
                    'Харах эрхтэй захиалгын цаг, үйлчилгээ, эмчийн нэр. Цуцалсан цаг орохгүй. Компьютерийн цагийн бүсийг шалгана уу.',
                  ),
                  style: caption,
                ),
                value: appointments && count > 0,
                onChanged: busy || count == 0
                    ? null
                    : (v) => setState(() => appointments = v),
              ),
            const SizedBox(height: 12),
            DecoratedBox(
              decoration: const BoxDecoration(
                color: subtle,
                borderRadius: corner,
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Text(
                  _t(
                    'Test data only. Notes, images, payments and HR data are excluded. Nothing is sent automatically.',
                    'Зөвхөн туршилтын өгөгдөл ашиглана уу. Тэмдэглэл, зураг, төлбөр, ажилтны мэдээлэл орохгүй. Файлыг автоматаар илгээхгүй.',
                  ),
                  style: caption,
                ),
              ),
            ),
            const SizedBox(height: 18),
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton.icon(
                onPressed: busy ? null : review,
                icon: const Icon(Icons.preview_outlined),
                label: Text(_t('Preview JSON', 'JSON шалгах')),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
