import 'package:flutter/material.dart';
import 'clinic.dart';
import 'l10n/language.dart';
import 'design.dart';
import 'forms.dart' show dialogBody, dialogPair, errorLine, gap, message;
import 'records.dart';

String _categoryLabel(String value) =>
    starterCatalog.any((s) => s.category == value) ? tr(value) : value;

class ServiceList extends StatelessWidget {
  const ServiceList({super.key, required this.store});
  final ClinicStore store;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, c) {
      final wide =
          c.maxWidth >= 660 && MediaQuery.textScalerOf(context).scale(14) <= 17;
      return panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (wide) _row(null),
            for (final (i, s) in store.clinic.catalog.indexed) ...[
              if (wide || i > 0) const Divider(height: 1, color: line),
              ListTile(
                contentPadding: EdgeInsets.symmetric(
                  horizontal: wide ? 20 : 14,
                  vertical: 4,
                ),
                title: wide
                    ? _row(s)
                    : Text(serviceName(s.name), style: title(15)),
                subtitle: wide
                    ? null
                    : Text(
                        '${_categoryLabel(s.category)} · ${s.minutes} ${tr('min')}',
                        style: caption,
                      ),
                trailing: wide ? null : Text(money(s.price), style: title(14)),
                onTap: () => showDialog<void>(
                  context: context,
                  builder: (_) => ServiceEditor(store: store, service: s),
                ),
              ),
            ],
          ],
        ),
      );
    },
  );

  /// The header and service rows use the same flexible columns.
  Widget _row(ClinicService? service) {
    final label = caption.copyWith(fontSize: 12, fontWeight: FontWeight.w600);
    final row = Row(
      children: [
        Expanded(
          flex: 6,
          child: Padding(
            padding: const EdgeInsets.only(right: 12),
            child: service == null
                ? Text(tr('Service'), style: label)
                : Text(serviceName(service.name), style: title(15)),
          ),
        ),
        Expanded(
          flex: 5,
          child: Align(
            alignment: Alignment.centerLeft,
            child: service == null
                ? Text(tr('Category'), style: label)
                : _category(service.category),
          ),
        ),
        Expanded(
          flex: 3,
          child: service == null
              ? Text(tr('Duration'), style: label)
              : Row(
                  children: [
                    const Icon(Icons.schedule, size: 16, color: muted),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${service.minutes} ${tr('min')}',
                        style: caption,
                      ),
                    ),
                  ],
                ),
        ),
        SizedBox(
          width: 135,
          child: Text(
            service == null ? tr('Price') : money(service.price),
            textAlign: TextAlign.end,
            style: service == null
                ? label
                : title(15).copyWith(fontFeatures: tabular),
          ),
        ),
        const SizedBox(width: 20),
        SizedBox(
          width: 20,
          child: service == null
              ? null
              : const Icon(Icons.edit_outlined, size: 17, color: muted),
        ),
      ],
    );
    return service != null
        ? row
        : Container(
            color: paper,
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
            child: row,
          );
  }

  Widget _category(String category) {
    final (background, foreground) = switch (category.toLowerCase()) {
      'preventive' => (actionTint, actionColor),
      'restorative' => (const Color(0xffeef0ff), const Color(0xff555b9e)),
      'prosthodontics' => (const Color(0xfffff2e4), const Color(0xff8b5328)),
      _ => (const Color(0xffeff3f7), muted),
    };
    return Container(
      margin: const EdgeInsets.only(right: 10),
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(7),
      ),
      child: Text(
        _categoryLabel(category),
        style: caption.copyWith(color: foreground, fontWeight: FontWeight.w500),
      ),
    );
  }
}

class ServiceEditor extends StatefulWidget {
  const ServiceEditor({super.key, required this.store, this.service});
  final ClinicStore store;
  final ClinicService? service;
  @override
  State<ServiceEditor> createState() => _ServiceEditorState();
}

class _ServiceEditorState extends State<ServiceEditor> {
  late String name = widget.service?.name ?? '',
      price = widget.service?.price.toString() ?? '',
      category = widget.service?.category ?? 'General';
  late int duration = widget.service?.minutes ?? 30;
  String? error;
  bool saving = false;
  Future<void> save() async {
    setState(() => saving = true);
    try {
      final amount = int.tryParse(price.trim());
      if (amount == null) {
        throw const FormatException('Enter a whole-number price in ₮.');
      }
      await widget.store.update(
        (c) => c.saveService(
          id: widget.service?.id,
          name: name,
          price: amount,
          minutes: duration,
          category: category,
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
    title: Text(
      widget.service == null ? tr('Add service') : tr('Edit service'),
    ),
    content: dialogBody([
      TextFormField(
        initialValue: serviceName(name),
        autofocus: true,
        decoration: InputDecoration(labelText: tr('Service name')),
        onChanged: (v) => name = v,
      ),
      gap,
      dialogPair(
        TextFormField(
          initialValue: price,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: tr('Price (₮)')),
          onChanged: (v) => price = v,
        ),
        TextFormField(
          initialValue: _categoryLabel(category),
          decoration: InputDecoration(labelText: tr('Category')),
          onChanged: (v) => category = v,
        ),
      ),
      gap,
      DropdownButtonFormField<int>(
        initialValue: duration,
        isExpanded: true,
        decoration: InputDecoration(labelText: tr('Default duration')),
        items: [
          for (final d in durations)
            DropdownMenuItem(value: d, child: Text('$d ${tr('minutes')}')),
        ],
        onChanged: (v) => setState(() => duration = v!),
      ),
      errorLine(error),
    ]),
    actions: [
      TextButton(
        onPressed: saving ? null : () => Navigator.pop(context),
        child: Text(tr('Cancel')),
      ),
      FilledButton(
        onPressed: saving ? null : save,
        child: Text(tr('Save service')),
      ),
    ],
  );
}
