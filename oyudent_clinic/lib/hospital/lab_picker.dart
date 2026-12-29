part of 'supplies.dart';

// Illustrative swatches only. The prescription stores and exports the code.
const _shades = <String, Color>{
  'A1': Color(0xfff4e9d1),
  'A2': Color(0xffecdbbc),
  'A3': Color(0xffe2caa6),
  'A3.5': Color(0xffd7ba92),
  'A4': Color(0xffc5a37e),
  'B1': Color(0xfff8f2df),
  'B2': Color(0xfff2e3bc),
  'B3': Color(0xffe7ce98),
  'B4': Color(0xffd7b779),
  'C1': Color(0xffe8e1d0),
  'C2': Color(0xffd8cfb7),
  'C3': Color(0xffc7ba9e),
  'C4': Color(0xffb7a88d),
  'D2': Color(0xffe7d8c5),
  'D3': Color(0xffd9c4ad),
  'D4': Color(0xffcdb89a),
};

Widget _shadeDot(String code) => Container(
  width: 20,
  height: 20,
  decoration: BoxDecoration(
    shape: BoxShape.circle,
    border: Border.all(color: const Color(0x30000000)),
    color: _shades[code.toUpperCase()],
  ),
);

Widget _pickerField(
  String label,
  String value,
  VoidCallback onTap, {
  bool shade = false,
}) => Semantics(
  button: true,
  child: InkWell(
    onTap: onTap,
    borderRadius: corner,
    child: InputDecorator(
      isEmpty: value.isEmpty,
      decoration: InputDecoration(
        labelText: tr(label),
        suffixIcon: const Icon(Icons.arrow_drop_down),
        filled: false,
      ),
      child: Row(
        children: [
          if (shade && _shades.containsKey(value.toUpperCase())) ...[
            _shadeDot(value),
            const SizedBox(width: 8),
          ],
          Expanded(
            child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
        ],
      ),
    ),
  ),
);

// Only previous orders at the active branch supply lab names. The current
// draft may also contain a name not yet used on a saved prescription.
List<String> _labNames(Clinic clinic, String current) {
  final names = <String, String>{};
  for (final order in clinic.rows('lab')) {
    final name = (order['lab'] as String).trim();
    names[name.toLowerCase()] = name;
  }
  if (current.isNotEmpty) names[current.toLowerCase()] = current;
  return (names.keys.toList()..sort()).map((key) => names[key]!).toList();
}

Future<String?> _pickLabValue(
  BuildContext context, {
  required String current,
  required List<String> options,
  bool shade = false,
}) {
  String query = '';
  return showDialog<String>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, edit) {
        final search = query.toLowerCase();
        final matches = options
            .where((v) => v.toLowerCase().contains(search))
            .toList();
        final custom =
            query.isNotEmpty && !matches.any((v) => v.toLowerCase() == search);
        void select(String v) => Navigator.pop(ctx, v);
        return AlertDialog(
          title: Text(tr(shade ? 'Shade' : 'Laboratory')),
          content: SizedBox(
            width: 452,
            height: 360,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _space,
                TextField(
                  autofocus: true,
                  onChanged: (s) => edit(() => query = s.trim()),
                  decoration: InputDecoration(
                    labelText: tr(
                      shade
                          ? 'Search or enter a shade code'
                          : 'Search or enter a lab name',
                    ),
                    prefixIcon: const Icon(Icons.search, size: 20),
                  ),
                ),
                _space,
                Expanded(
                  child: ListView(
                    key: ValueKey(search),
                    children: [
                      if (custom)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(
                            Icons.add_circle_outline,
                            color: actionColor,
                          ),
                          title: Text(
                            isMongolian ? '“$query” сонгох' : 'Use “$query”',
                            style: title(15),
                          ),
                          onTap: () => select(query),
                        ),
                      if (shade) ...[
                        Text(
                          tr(
                            'Preview colors are approximate. Confirm the code with the lab.',
                          ),
                          style: caption,
                        ),
                        gap,
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final code in matches)
                              ChoiceChip(
                                label: Text(code),
                                avatar: _shadeDot(code),
                                showCheckmark: false,
                                selected: current.toUpperCase() == code,
                                onSelected: (_) => select(code),
                              ),
                          ],
                        ),
                      ] else if (options.isEmpty && !custom)
                        Text(
                          tr(
                            'Enter the first lab name. Saved labs appear here for future orders.',
                          ),
                          style: caption,
                        )
                      else
                        for (final name in matches)
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(Icons.science_outlined),
                            title: Text(name),
                            selected: current == name,
                            trailing: current == name
                                ? const Icon(Icons.check)
                                : null,
                            onTap: () => select(name),
                          ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          actions: [
            if (shade && current.isNotEmpty)
              TextButton(
                onPressed: () => select(''),
                child: Text(tr('Clear shade')),
              ),
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(tr('Cancel')),
            ),
          ],
        );
      },
    ),
  );
}

Widget _labTeeth(Set<int> teeth, StateSetter edit) {
  Widget arch(String label, int right, int left) {
    final ids = [
      for (var i = 8; i >= 1; i--) right * 10 + i,
      for (var i = 1; i <= 8; i++) left * 10 + i,
    ];
    return FilterChip(
      label: Text(tr(label)),
      selected: ids.every(teeth.contains),
      onSelected: (select) => edit(() {
        if (select) {
          teeth.addAll(ids);
        } else {
          teeth.removeAll(ids);
        }
      }),
    );
  }

  return Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Wrap(
        spacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(tr('Select teeth'), style: title(16)),
          arch('All upper', 1, 2),
          arch('All lower', 4, 3),
          TextButton(
            onPressed: teeth.isEmpty ? null : () => edit(teeth.clear),
            child: Text(tr('Clear selection')),
          ),
        ],
      ),
      permanentToothSelector(
        teeth,
        (id) => edit(() {
          if (!teeth.remove(id)) teeth.add(id);
        }),
      ),
      _space,
      Text(
        teeth.isEmpty
            ? tr('Select one or more teeth for this order.')
            : "${tr('Selected')} (${teeth.length}) · ${teeth.join(', ')}",
        style: caption,
      ),
    ],
  );
}
