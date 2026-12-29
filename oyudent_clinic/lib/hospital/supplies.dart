import '../l10n/language.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../clinic.dart';
import '../design.dart';
import '../scan/scan_folders.dart';
import '../forms.dart'
    show PatientPicker, dialogBody, dialogPair, errorLine, gap, message;
import 'care.dart' show permanentToothSelector;
import 'files.dart';
import 'lab_segmentation.dart';
import 'supplies_model.dart';
import 'supplies_transfer.dart';

part 'supplies_lab.dart';
part 'lab_picker.dart';

String _date(String date) => displayDate(DateTime.parse(date));
const _amber = Color(0xff93581a), _red = Color(0xffa63e34);
const _space = SizedBox(height: 8);

String _unit(String value) => value == 'unit' && isMongolian ? 'нэгж' : value;

Widget _chip(String text, [Color color = actionColor]) => Container(
  decoration: BoxDecoration(
    color: color.withValues(alpha: .09),
    borderRadius: BorderRadius.circular(8),
  ),
  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
  child: Text(
    tr(text),
    style: TextStyle(color: color, fontSize: 13, fontWeight: FontWeight.w600),
  ),
);

Widget _heading(
  String name,
  String subtitle,
  String action,
  VoidCallback? onTap,
) => Wrap(
  spacing: 16,
  runSpacing: 12,
  alignment: WrapAlignment.spaceBetween,
  crossAxisAlignment: WrapCrossAlignment.center,
  children: [
    Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(tr(name), style: title(32)),
        const SizedBox(height: 4),
        Text(tr(subtitle), style: caption),
      ],
    ),
    if (onTap != null)
      FilledButton.icon(
        onPressed: onTap,
        icon: const Icon(Icons.add),
        label: Text(tr(action)),
      ),
  ],
);

Widget _card(Widget body) =>
    panel(Padding(padding: const EdgeInsets.all(18), child: body));

Widget _field(
  String label,
  ValueChanged<String> change, {
  String? initial,
  bool number = false,
  int lines = 1,
}) => TextFormField(
  initialValue: initial,
  onChanged: change,
  maxLines: lines,
  keyboardType: number ? TextInputType.number : null,
  decoration: InputDecoration(labelText: tr(label)),
);

Widget _dateButton(
  BuildContext context,
  String label,
  DateTime? value,
  ValueChanged<DateTime> change, {
  bool futureOnly = false,
}) => OutlinedButton.icon(
  icon: const Icon(Icons.calendar_today_outlined, size: 18),
  label: Text(
    value == null ? tr(label) : '${tr(label)} · ${_date(supplyDate(value))}',
  ),
  onPressed: () async {
    final date = await showDatePicker(
      context: context,
      initialDate: value ?? DateTime.now(),
      firstDate: futureOnly ? dayOf(DateTime.now()) : DateTime(2000),
      lastDate: DateTime(2150),
    );
    if (context.mounted && date != null) change(date);
  },
);

class _Editor extends StatefulWidget {
  const _Editor(
    this.heading,
    this.action,
    this.fields,
    this.save, {
    this.width = 430,
  });
  final String heading, action;
  final double width;
  final List<Widget> Function(BuildContext context, StateSetter edit) fields;
  final Future<void> Function() save;
  @override
  State<_Editor> createState() => _EditorState();
}

class _EditorState extends State<_Editor> {
  String? error;
  bool busy = false;
  Future<void> save() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.save();
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = message(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      title: Text(tr(widget.heading)),
      content: AbsorbPointer(
        absorbing: busy,
        child: dialogBody([
          ...widget.fields(context, setState),
          errorLine(error),
        ], width: widget.width),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(tr('Cancel')),
        ),
        FilledButton(
          onPressed: busy ? null : save,
          child: Text(tr(busy ? 'Saving…' : widget.action)),
        ),
      ],
    ),
  );
}

class Inventory extends StatefulWidget {
  const Inventory({super.key, required this.store});
  final ClinicStore store;
  @override
  State<Inventory> createState() => _InventoryState();
}

class _InventoryState extends State<Inventory> {
  String filter = 'All', query = '';
  ClinicStore get store => widget.store;
  void addLot() {
    String name = '', lot = '', unit = 'unit', balance = '', minimum = '0';
    DateTime? expiry;
    showDialog<bool>(
      context: context,
      builder: (_) => _Editor(
        'Add material lot',
        'Save lot',
        (context, edit) => [
          _field('Material or product', (s) => name = s),
          gap,
          _field('Lot / batch', (s) => lot = s),
          gap,
          _dateButton(
            context,
            'Expiry date',
            expiry,
            (d) => edit(() => expiry = d),
          ),
          gap,
          _field(
            'Unit (e.g. vial, kit)',
            (s) => unit = s,
            initial: _unit(unit),
          ),
          gap,
          _field('Opening quantity', (s) => balance = s, number: true),
          gap,
          _field(
            'Reorder at or below',
            (s) => minimum = s,
            number: true,
            initial: minimum,
          ),
          if (expiry != null && expiry!.isBefore(dayOf(DateTime.now())))
            Text(
              tr('Expired lots can only be discarded.'),
              style: TextStyle(color: _red),
            ),
        ],
        () async {
          if (expiry == null) {
            throw const FormatException('Choose an expiry date.');
          }
          await store.update(
            (c) => addStockLot(
              c,
              material: name,
              lot: lot,
              unit: unit,
              quantity: int.tryParse(balance) ?? 0,
              minimum: int.tryParse(minimum) ?? -1,
              expiry: expiry!,
            ),
          );
        },
      ),
    );
  }

  void move(SupplyRow item, String kind) {
    String quantity = '', note = '';
    showDialog<bool>(
      context: context,
      builder: (_) => _Editor(
        '$kind stock',
        'Confirm',
        (context, edit) => [
          Text("${item['material']} · ${item['lot']}", style: title(17)),
          _space,
          Text(
            isMongolian
                ? "Үлдэгдэл · ${item['quantity']} ${_unit(item['unit'])}"
                : "${item['quantity']} ${_unit(item['unit'])} on hand",
            style: caption,
          ),
          gap,
          _field('Quantity', (s) => quantity = s, number: true),
          gap,
          _field(
            kind == 'Receive' ? 'Reference (optional)' : 'Reason',
            (s) => note = s,
          ),
        ],
        () => store.update(
          (c) => changeStock(
            c,
            item['id'],
            int.tryParse(quantity) ?? 0,
            kind: kind,
            note: note,
          ),
        ),
      ),
    );
  }

  void history(SupplyRow item) {
    final movements =
        store.clinic
            .rows('usage')
            .where((s) => s['stock'] == item['id'])
            .toList()
          ..sort((a, b) => (b['id'] as int).compareTo(a['id']));
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text("${item['material']} · ${item['lot']}"),
        content: dialogBody([
          for (final row in movements) ...[
            Text(
              "${tr(row['kind'])} · ${row['delta'] > 0 ? '+' : ''}${row['delta']} ${_unit(item['unit'])}",
              style: title(16),
            ),
            Text(
              "${_date(row['on'])} · ${row['actor']} · ${tr('Balance')} ${row['balance']}",
              style: caption,
            ),
            if (row['entry'] != null &&
                store.can('records') &&
                store.clinic.patients.any((p) => p.id == row['patient']))
              Text(
                "${store.clinic.person(row['patient']).chart} · ${tr('Tooth')} ${row['tooth']} · ${tr('Entry')} ${row['entry']}",
              ),
            if (row['note'] is String &&
                row['note'] != '' &&
                (row['kind'] != 'Treatment' || store.can('records')))
              Text(
                row['kind'] == 'Treatment'
                    ? serviceName(row['note'])
                    : row['note'],
              ),
            const Divider(height: 24),
          ],
        ]),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(tr('Close')),
          ),
        ],
      ),
    );
  }

  Widget lotCard(SupplyRow item, DateTime today) {
    final expired = expiredLot(item, today), empty = item['quantity'] == 0;
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 10,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item['material'], style: title(19)),
                  Text(
                    "${tr('Lot')} ${item['lot']} · ${tr('Expires')} ${_date(item['expiry'])}",
                    style: caption,
                  ),
                ],
              ),
              Text(
                "${item['quantity']} ${_unit(item['unit'])}",
                style: title(20),
              ),
            ],
          ),
          gap,
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (expired)
                _chip('Expired', _red)
              else if (expiresSoon(item, today))
                _chip('Expires soon', _amber)
              else if (!lowLot(item))
                _chip('In stock'),
              if (lowLot(item))
                _chip(empty ? 'Out of stock' : 'Low stock', _amber),
              Text(
                isMongolian
                    ? "Дахин захиалах доод хэмжээ · ${item['minimum']}"
                    : "Reorder at ${item['minimum']}",
                style: caption,
              ),
            ],
          ),
          const Divider(height: 20, color: line),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              if (store.can('stock')) ...[
                if (!expired)
                  OutlinedButton(
                    onPressed: () => move(item, 'Receive'),
                    child: Text(tr('Receive')),
                  ),
                if (!expired && !empty)
                  OutlinedButton(
                    onPressed: () => move(item, 'Use'),
                    child: Text(tr('Use')),
                  ),
                if (!empty)
                  TextButton(
                    onPressed: () => move(item, 'Discard'),
                    child: Text(tr('Discard')),
                  ),
              ],
              TextButton.icon(
                onPressed: () => history(item),
                icon: const Icon(Icons.history, size: 18),
                label: Text(tr('History')),
              ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final all = store.clinic.rows('stock').toList()
        ..sort((a, b) => (a['expiry'] as String).compareTo(b['expiry']));
      final now = DateTime.now();
      final filters = <String, bool Function(SupplyRow)>{
        'All': (_) => true,
        'Low stock': lowLot,
        'Next 30 days': (s) => expiresSoon(s, now),
        'Expired': (s) => expiredLot(s, now),
      };
      final rows = all
          .where(filters[filter]!)
          .where(
            (s) => "${s['material']} ${s['lot']}".toLowerCase().contains(query),
          );
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _heading(
            'Inventory',
            'Materials by lot and expiry date',
            'Add lot',
            store.can('stock') ? addLot : null,
          ),
          const SizedBox(height: 20),
          TextField(
            decoration: InputDecoration(
              labelText: tr('Find material or lot'),
              prefixIcon: Icon(Icons.search),
              filled: true,
              fillColor: Colors.white,
            ),
            onChanged: (v) => setState(() => query = v.toLowerCase().trim()),
          ),
          gap,
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final f in filters.entries)
                ChoiceChip(
                  showCheckmark: false,
                  label: Text('${tr(f.key)}  ${all.where(f.value).length}'),
                  selected: f.key == filter,
                  onSelected: (_) => setState(() => filter = f.key),
                ),
            ],
          ),
          gap,
          if (rows.isEmpty)
            _card(
              Text(
                tr(
                  all.isEmpty
                      ? 'Add your first lot. Choosing it when recording treatment deducts the units used.'
                      : 'No lots match these filters.',
                ),
                style: caption,
              ),
            ),
          for (final item in rows) ...[lotCard(item, now), _space],
        ],
      );
    },
  );
}

/// Keeps free text available for products that the clinic does not track.
class TreatmentMaterials extends StatefulWidget {
  const TreatmentMaterials({
    super.key,
    required this.clinic,
    required this.onChanged,
  });
  final Clinic clinic;
  final void Function(String material, String lot, int units) onChanged;
  @override
  State<TreatmentMaterials> createState() => _TreatmentMaterialsState();
}

class _TreatmentMaterialsState extends State<TreatmentMaterials> {
  SupplyRow? selected;
  String material = '', lot = '';
  int units = 1;
  void emit() => widget.onChanged(
    selected?['material'] ?? material,
    selected?['lot'] ?? lot,
    units,
  );
  @override
  Widget build(BuildContext context) {
    final stock = widget.clinic.rows('stock').toList()
      ..sort((a, b) => (a['expiry'] as String).compareTo(b['expiry']));
    final pick = selected;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (stock.isNotEmpty) ...[
          DropdownButtonFormField<int>(
            initialValue: pick?['id'] ?? 0,
            isExpanded: true,
            decoration: InputDecoration(labelText: tr('Stock lot')),
            items: [
              DropdownMenuItem(value: 0, child: Text(tr('Manual entry'))),
              for (final s in stock)
                DropdownMenuItem<int>(
                  value: s['id'],
                  enabled: s['quantity'] > 0 && !expiredLot(s, DateTime.now()),
                  child: Text(
                    "${s['material']} · ${s['lot']} · ${expiredLot(s, DateTime.now()) ? tr('Expired') : s['quantity']}",
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: (id) => setState(() {
              selected = stock.where((s) => s['id'] == id).firstOrNull;
              units = 1;
              emit();
            }),
          ),
          gap,
        ],
        if (pick == null) ...[
          TextFormField(
            initialValue: material,
            onChanged: (v) {
              material = v;
              emit();
            },
            decoration: InputDecoration(
              labelText: tr('Materials / products used'),
              hintText: tr('e.g. Composite A2, bonding agent'),
            ),
          ),
          gap,
          TextFormField(
            initialValue: lot,
            onChanged: (v) {
              lot = v;
              emit();
            },
            decoration: InputDecoration(
              labelText: tr('Lot / batch (optional)'),
            ),
          ),
          if (stock.isNotEmpty)
            Text(
              tr('Matching material and lot deduct one stock unit.'),
              style: caption,
            ),
        ] else ...[
          TextFormField(
            key: ValueKey(pick['id']),
            initialValue: '1',
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: tr('Units used')),
            onChanged: (s) {
              units = int.tryParse(s) ?? 0;
              emit();
            },
          ),
          _space,
          Text(
            "${pick['quantity']} ${_unit(pick['unit'])} ${isMongolian ? 'үлдсэн' : 'available'} · ${tr('Expires')} ${_date(pick['expiry'])}",
            style: caption,
          ),
          Text(tr('Saving treatment deducts the units above.'), style: caption),
        ],
      ],
    );
  }
}
