part of 'scan_folders.dart';

/// Called from the patient file confirmation flow and the lab STL form.
/// Browsing the folder never writes files to a patient or order.
Future<List<XFile>> pickSavedScan(
  BuildContext context,
  ScanSlot slot, {
  ScanFolderStore? store,
}) async =>
    await showDialog<List<XFile>>(
      context: context,
      builder: (_) => _ScanPicker(store: store ?? _device, slot: slot),
    ) ??
    const [];

class _ScanPicker extends StatefulWidget {
  const _ScanPicker({required this.store, required this.slot, this.location});
  final ScanFolderStore store;
  final ScanSlot slot;
  // In the settings preview return the selection and defer reading until Open.
  final ScanLocation? location;

  @override
  State<_ScanPicker> createState() => _ScanPickerState();
}

class _ScanPickerState extends State<_ScanPicker> {
  ScanKind get kind => widget.slot.kind;
  ScanLocation? location;
  List<ScanBatch> batches = [];
  ScanBatch? selected;
  String query = '';
  String? error;
  bool busy = false;
  final search = TextEditingController();

  @override
  void initState() {
    super.initState();
    location = widget.location;
    if (widget.store.supported) _load();
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> _load({bool choose = false}) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (choose) {
        final picked = await widget.store.choose(kind);
        if (picked == null) return;
        location = picked;
        if (!mounted) return;
        search.clear();
        query = '';
      } else {
        location ??= await widget.store.saved(kind);
      }
      selected = null;
      batches = [];
      if (location == null || !mounted) return;
      final files = await widget.store.files(kind);
      if (mounted) batches = scanBatches(widget.slot, files);
    } catch (e) {
      error = _errorText(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _confirm() async {
    final batch = selected;
    if (batch == null || busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      batch.validate(widget.slot);
      if (widget.location != null) {
        Navigator.pop(context, batch);
      } else {
        final files = await batch.open(widget.slot);
        if (mounted) Navigator.pop(context, files);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = _errorText(e);
        });
      }
    }
  }

  Widget _list(List<ScanBatch> results) {
    if (busy) return const Center(child: CircularProgressIndicator());
    if (error != null && batches.isEmpty) return const SizedBox.shrink();
    if (location == null) {
      return Center(child: Text(tr('No folder selected'), style: caption));
    }
    if (results.isEmpty) {
      return Center(child: Text(tr('No matching scans'), style: caption));
    }
    return ListView.separated(
      key: ValueKey(query),
      itemCount: results.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final batch = results[i];
        final active = selected == batch;
        return ListTile(
          contentPadding: const EdgeInsets.symmetric(horizontal: 10),
          shape: buttonShape,
          selected: active,
          selectedTileColor: actionTint,
          leading: Icon(
            active
                ? Icons.check_circle
                : (batch.entries.length > 1
                      ? Icons.folder_copy_outlined
                      : Icons.insert_drive_file_outlined),
            size: 21,
          ),
          title: Text(
            _name(batch),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: Text(_detail(batch), style: caption),
          onTap: () => setState(() {
            selected = batch;
            error = null;
          }),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final results = query.isEmpty
        ? batches
        : batches.where((b) => b.matches(query)).toList();
    final supported = widget.store.supported;
    final label = kind == ScanKind.cbct ? 'CBCT' : tr(widget.slot.label);
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text('${_label(kind)}  ·  $label', style: title(18)),
            ),
            if (location != null)
              IconButton(
                icon: const Icon(Icons.refresh),
                tooltip: tr('Refresh folder'),
                onPressed: busy ? null : _load,
              ),
            IconButton(
              icon: const Icon(Icons.close),
              tooltip: tr('Cancel'),
              onPressed: () => Navigator.pop(context),
            ),
          ],
        ),
        if (!supported)
          Text(tr(_unavailable))
        else ...[
          if (location != null)
            Text(
              location!.label,
              style: caption,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          if (widget.location == null &&
              (location == null || error != null) &&
              !busy)
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                onPressed: () => _load(choose: true),
                icon: const Icon(Icons.folder_open_outlined, size: 18),
                label: Text(tr('Choose folder')),
              ),
            ),
          const SizedBox(height: 10),
          if (location != null)
            TextField(
              controller: search,
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search),
                hintText: tr('Search files or folders'),
              ),
              onChanged: (value) => setState(() {
                query = value.trim().toLowerCase();
                selected = null;
              }),
            ),
          if (kind == ScanKind.cbct)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                tr(
                  'DICOM files are grouped by folder. Select one folder containing only one series, or one ZIP.',
                ),
                style: caption,
              ),
            ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
          const SizedBox(height: 6),
          Expanded(child: _list(results)),
          const Divider(height: 14),
          Row(
            children: [
              Expanded(
                child: Text(
                  widget.slot == ScanSlot.lab ? 'STL · 100 MiB' : _types(kind),
                  style: caption,
                ),
              ),
              FilledButton(
                onPressed: busy || selected == null ? null : _confirm,
                child: Text(tr('Use scan')),
              ),
            ],
          ),
        ],
      ],
    );
    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16),
      child: SizedBox(
        width: 600,
        height: 570,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: LayoutBuilder(
            builder: (_, box) => box.maxHeight < 420
                ? SingleChildScrollView(
                    child: SizedBox(height: 500, child: content),
                  )
                : content,
          ),
        ),
      ),
    );
  }
}
