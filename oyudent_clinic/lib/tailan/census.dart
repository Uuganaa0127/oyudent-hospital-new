import 'package:flutter/material.dart';
import '../design.dart';
import 'register.dart';
import 'report.dart';

class CensusEditor extends StatefulWidget {
  const CensusEditor({super.key, required this.report, required this.branch});
  final ClinicReport report;
  final String branch;
  @override
  State<CensusEditor> createState() => _CensusEditorState();
}

class _CensusEditorState extends State<CensusEditor> {
  final form = GlobalKey<FormState>();
  late final values = <String, dynamic>{
    'year': widget.report.period.start.year,
    for (final key in censusCounts.keys) key: widget.report.census?[key],
    for (final key in censusChecks.keys)
      key: widget.report.census?[key] == true,
  };
  @override
  Widget build(BuildContext context) {
    final t = reportText;
    return AlertDialog(
      title: Text(
        '${widget.branch}  /  ${values["year"]}-12-31',
        style: title(18),
      ),
      insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 20),
      scrollable: true,
      content: SizedBox(
        width: 480,
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t(
                  'Count each person once. Enter zero only if confirmed. Leave unknown totals blank.',
                  'Хүн бүрийг нэг удаа тоолно. Батлагдсан бол 0 оруулна. Мэдэхгүй тоог хоосон үлдээнэ.',
                ),
                style: caption,
              ),
              const SizedBox(height: 18),
              Wrap(
                spacing: 12,
                runSpacing: 16,
                children: [
                  for (final item in censusCounts.entries)
                    SizedBox(
                      width: 186,
                      child: TextFormField(
                        key: ValueKey(item.key),
                        initialValue: values[item.key]?.toString() ?? '',
                        decoration: InputDecoration(labelText: item.value),
                        keyboardType: TextInputType.number,
                        validator: (v) =>
                            v == null ||
                                v.isEmpty ||
                                RegExp(r'^[0-9]{1,6}$').hasMatch(v)
                            ? null
                            : t('Enter 0 to 999999', '0–999999 оруулна уу'),
                        onSaved: (v) =>
                            values[item.key] = int.tryParse(v ?? ''),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 20),
              Text(
                t(
                  'Compared with the year-end inventory',
                  'Жилийн эцсийн бүртгэлтэй тулгасан',
                ),
                style: title(14),
              ),
              for (final item in censusChecks.entries)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(item.value),
                  value: values[item.key],
                  onChanged: (v) =>
                      setState(() => values[item.key] = v == true),
                ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(t('Cancel', 'Цуцлах')),
        ),
        FilledButton(
          onPressed: () {
            if (!form.currentState!.validate()) return;
            form.currentState!.save();
            Navigator.pop(context, values);
          },
          child: Text(t('Save census', 'Хадгалах')),
        ),
      ],
    );
  }
}
