part of 'smile_page.dart';

typedef _ChartDestination = ({Patient patient, String caseName});

class _ChartReview extends StatefulWidget {
  final ClinicStore store;
  final Clinic snapshot;
  final int? patientId;
  final String? initialCase;
  final ui.Image photo;
  final bool Function() current;

  const _ChartReview({
    required this.store,
    required this.snapshot,
    required this.photo,
    required this.patientId,
    required this.initialCase,
    required this.current,
  });

  @override
  State<_ChartReview> createState() => _ChartReviewState();
}

class _ChartReviewState extends State<_ChartReview> {
  late Patient? selected = widget.patientId == null
      ? null
      : widget.snapshot.person(widget.patientId!);
  late String? chosen = widget.initialCase;
  bool approved = false;
  String query = '', custom = '';

  Set<String> cases(int id) => {
    'Baseline',
    for (final table in ['files', 'history'])
      for (final row in widget.snapshot.rows(table))
        if (row['patient'] == id &&
            row['case'] is String &&
            (row['case'] as String).trim().isNotEmpty)
          row['case'] as String,
  };

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (context, _) {
      final p = selected;
      final names = p == null ? <String>{} : cases(p.id);
      final name = (chosen == '' ? custom : chosen ?? '').trim();
      final valid = widget.current();
      final ready =
          valid &&
          p != null &&
          name.isNotEmpty &&
          name.length <= 80 &&
          (chosen != '' ||
              !names.any((c) => c.toLowerCase() == name.toLowerCase()));
      final shared = widget.store.session != null;
      return AlertDialog(
        scrollable: true,
        title: Text(
          _s('Review chart attachment', 'Картад хавсаргах зургийг шалгах'),
        ),
        content: SizedBox(
          width: 540,
          child: !valid
              ? Text(
                  tr(
                    'The record or access changed. Close and reopen this form.',
                  ),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ClipRRect(
                      borderRadius: corner,
                      child: RawImage(
                        image: widget.photo,
                        height: 170,
                        fit: BoxFit.contain,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      shared
                          ? '${widget.store.branchName} · ${_s("Shared hospital record", "Эмнэлгийн нэгдсэн бүртгэл")}'
                          : _s(
                              'Local demo · Only on this device',
                              'Туршилтын горим · Зөвхөн энэ төхөөрөмж',
                            ),
                      style: caption,
                    ),
                    const SizedBox(height: 10),
                    if (p == null) ...[
                      TextField(
                        decoration: InputDecoration(
                          labelText: _s(
                            'Search by name, phone or chart',
                            'Нэр, утас эсвэл картаар хайх',
                          ),
                          prefixIcon: const Icon(Icons.search),
                        ),
                        onChanged: (v) => setState(() => query = v),
                      ),
                      if (query.trim().isNotEmpty)
                        for (final candidate
                            in widget.snapshot.searchPatients(query).take(6))
                          ListTile(
                            title: Text(
                              '${candidate.chart} · ${candidate.name}',
                            ),
                            subtitle: Text(candidate.phone),
                            onTap: () => setState(() {
                              selected = candidate;
                              chosen = null;
                              approved = false;
                              custom = '';
                            }),
                          ),
                      if (query.trim().isNotEmpty &&
                          widget.snapshot.searchPatients(query).isEmpty)
                        Text(
                          _s('No matching patients.', 'Тохирох өвчтөн алга.'),
                        ),
                    ] else ...[
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${p.chart} · ${p.name}\n${p.phone}',
                              style: title(15),
                            ),
                          ),
                          if (widget.patientId == null)
                            TextButton(
                              onPressed: () => setState(() {
                                selected = null;
                                chosen = null;
                                query = '';
                                approved = false;
                                custom = '';
                              }),
                              child: Text(_s('Change', 'Солих')),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        isExpanded: true,
                        initialValue: names.contains(chosen) || chosen == ''
                            ? chosen
                            : null,
                        decoration: InputDecoration(labelText: tr('Case')),
                        items: [
                          for (final title in names)
                            DropdownMenuItem(
                              value: title,
                              child: Text(
                                title,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          DropdownMenuItem(
                            value: '',
                            child: Text(_s('New case', 'Шинэ тохиолдол')),
                          ),
                        ],
                        onChanged: (v) => setState(() {
                          chosen = v;
                          approved = false;
                          custom = '';
                        }),
                      ),
                      if (chosen == '')
                        Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: TextField(
                            maxLength: 80,
                            decoration: InputDecoration(
                              labelText: _s('New case name', 'Тохиолдлын нэр'),
                              errorText: name.isNotEmpty && !ready
                                  ? _s(
                                      'Already exists. Choose it above.',
                                      'Дээрх жагсаалтаас сонгоно уу.',
                                    )
                                  : null,
                            ),
                            onChanged: (v) => setState(() {
                              custom = v;
                              approved = false;
                            }),
                          ),
                        ),
                      const SizedBox(height: 10),
                      if (ready) Text('${p.chart} / $name', style: title(14)),
                      CheckboxListTile(
                        value: approved,
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        onChanged: ready
                            ? (v) => setState(() => approved = v ?? false)
                            : null,
                        title: Text(
                          shared
                              ? _s(
                                  'I verified this patient and case. The client agrees to store both images for authorized hospital staff.',
                                  'Өвчтөн, тохиолдлыг шалгасан. Үйлчлүүлэгч хоёр зургийг эмнэлгийн эрх бүхий ажилтнууд үзэхээр хадгалахыг зөвшөөрсөн.',
                                )
                              : _s(
                                  'I verified this patient and case. The client agrees to store both images on this device.',
                                  'Өвчтөн, тохиолдлыг шалгасан. Үйлчлүүлэгч хоёр зургийг энэ төхөөрөмж дээр хадгалахыг зөвшөөрсөн.',
                                ),
                          style: const TextStyle(fontSize: 14),
                        ),
                      ),
                    ],
                  ],
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(tr('Cancel')),
          ),
          FilledButton(
            onPressed: ready && approved
                ? () => Navigator.pop(context, (patient: p, caseName: name))
                : null,
            child: Text(_s('Attach comparison', 'Харьцуулалт хавсаргах')),
          ),
        ],
      );
    },
  );
}
