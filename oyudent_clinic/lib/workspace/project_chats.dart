import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../clinic.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../design.dart';
import '../l10n/language.dart';

const projects = {
  'Hospital home': 'project-chats/01-Hospital-home.md',
  'Booking': 'project-chats/02-Booking.md',
  'Patient charts': 'project-chats/03-Patient-charts.md',
  'HR': 'project-chats/04-HR.md',
  'Tailan': 'project-chats/05-Tailan.md',
  'Auto Splint': 'project-chats/06-Auto-Splint.md',
  'HandCue': 'project-chats/07-HandCue.md',
  'Smile AI': 'project-chats/08-Smile-AI.md',
  'Oyudent Ortho': 'project-chats/09-Oyudent-Ortho.md',
  'Jaw Studio': 'project-chats/10-Jaw-Studio.md',
  'Billing': 'project-chats/11-Billing.md',
  'Lab and supplies': 'project-chats/12-Lab-and-supplies.md',
  'Clinic server': 'project-chats/13-Clinic-server.md',
  'Care coordination': 'project-chats/14-Care-coordination.md',
  'Record exchange': 'project-chats/15-Record-exchange.md',
};

String _t(String en, String mn) => isMongolian ? mn : en;

String _name(String app) => !isMongolian
    ? app
    : const {
            'Care coordination': 'Тусламжийн зохицуулалт',
            'Record exchange': 'Мэдээлэл солилцоо',
            'Hospital home': 'Эмнэлгийн нүүр',
            'Booking': 'Цаг захиалга',
            'Patient charts': 'Өвчтөний карт',
            'HR': 'Хүний нөөц',
            'Tailan': 'Тайлан',
            'Billing': 'Төлбөр тооцоо',
            'Lab and supplies': 'Лаборатори, хангамж',
            'Clinic server': 'Эмнэлгийн сервер',
          }[app] ??
          app;

// This partitions local preferences without putting a username in the key.
// It does not encrypt the data. Never include clinical or account data.
String? _scope(ClinicStore store) {
  final s = store.session;
  if (s != null &&
      (!s.admin ||
          s.patient != null ||
          s.user.trim().isEmpty ||
          s.branch != store.clinic.branchId)) {
    return null;
  }
  final id = jsonEncode([
    s?.base,
    store.clinic.branchId,
    s?.user ?? store.clinic.actor,
  ]);
  return 'oyudent.projectChats.v1.${sha256.convert(utf8.encode(id))}';
}

class ProjectChats extends StatelessWidget {
  const ProjectChats({super.key, required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final scope = _scope(store);
      return Scaffold(
        appBar: AppBar(title: Text(_t('Project chats', 'Төслийн чатууд'))),
        body: SafeArea(
          child: scope == null
              ? Center(
                  child: Text(
                    _t(
                      'Administrator access required.',
                      'Админы эрх шаардлагатай.',
                    ),
                  ),
                )
              : _Threads(key: ValueKey(scope), scope: scope, store: store),
        ),
      );
    },
  );
}

class _Entry {
  const _Entry(this.text, this.time, this.followUp);
  final String text;
  final DateTime time;
  final bool followUp;
  Map<String, dynamic> toJson() => {
    'text': text,
    'time': time.toUtc().toIso8601String(),
    'followUp': followUp,
  };
  factory _Entry.read(dynamic data) => _Entry(
    data['text'] as String,
    DateTime.parse(data['time'] as String),
    data['followUp'] as bool,
  );
}

class _Threads extends StatefulWidget {
  const _Threads({super.key, required this.store, required this.scope});
  final String scope;
  final ClinicStore store;
  @override
  State<_Threads> createState() => _ThreadsState();
}

class _ThreadsState extends State<_Threads> {
  final _controller = TextEditingController();
  final _drafts = <String, ({String text, bool followUp})>{};
  String _project = projects.keys.first;
  String? _raw, _brief;
  List<_Entry> _history = [];
  bool _loading = true, _saving = false, _error = false, _followUp = false;
  int _revision = 0;

  String get _key =>
      '${widget.scope}.${projects[_project]!.split('/').last.substring(0, 2)}';
  bool get _current => mounted && _scope(widget.store) == widget.scope;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _switch(String? next) {
    if (next == null || next == _project || _saving) return;
    _drafts[_project] = (text: _controller.text, followUp: _followUp);
    setState(() {
      _project = next;
      _controller.text = _drafts[next]?.text ?? '';
    });
    _load();
  }

  Future<void> _load() async {
    final revision = ++_revision;
    final key = _key;
    setState(() {
      _loading = true;
      _error = false;
      _history = [];
      _raw = null;
      _brief = null;
    });
    final brief = rootBundle
        .loadString(projects[_project]!)
        .then((text) => text.split('## Project chat starter').last.trim())
        .catchError((_) => '');
    try {
      final raw = await SharedPreferencesAsync().getString(key);
      final entries = raw == null
          ? <_Entry>[]
          : (jsonDecode(raw) as List).map(_Entry.read).toList();
      if (!_current || revision != _revision) return;
      setState(() {
        _raw = raw;
        _history = entries;
        _followUp = entries.isNotEmpty && (_drafts[_project]?.followUp ?? true);
        _loading = false;
      });
    } catch (_) {
      if (_current && revision == _revision) {
        setState(() {
          _loading = false;
          _error = true;
        });
      }
    }
    final loaded = await brief;
    if (_current && revision == _revision) setState(() => _brief = loaded);
  }

  void _notify(String text) {
    if (!_current) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _copy(String body) async {
    if (!_current || _brief == null || _brief!.isEmpty) return;
    final label = _name(_project);
    try {
      await Clipboard.setData(
        ClipboardData(text: '$_brief ${body.trim()}'.trim()),
      );
      _notify(
        _t(
          'Copied. Paste into your $label project chat.',
          'Хууллаа. $label төслийн чатад оруулна уу.',
        ),
      );
    } catch (_) {
      _notify(
        _t(
          'Clipboard unavailable. Select and copy the text manually.',
          'Текстийг сонгож гараар хуулна уу.',
        ),
      );
    }
  }

  Future<void> _write(List<_Entry> next, {bool adding = false}) async {
    if (!_current || _saving || _loading || _error) return;
    final key = _key;
    setState(() => _saving = true);
    try {
      final prefs = SharedPreferencesAsync();
      final current = await prefs.getString(key);
      if (!_current || key != _key) return;
      // A second open window may have appended an entry since this view loaded.
      if (current != _raw) {
        _notify(
          _t(
            'History changed. Review the current entries and try again.',
            'Түүх өөрчлөгдсөн байна. Шалгаад дахин оролдоно уу.',
          ),
        );
        await _load();
        return;
      }
      final encoded = next.isEmpty ? null : jsonEncode(next);
      if (encoded == null) {
        await prefs.remove(key);
      } else {
        await prefs.setString(key, encoded);
      }
      if (!_current) return;
      setState(() {
        _history = next;
        _raw = encoded;
        if (adding) {
          _controller.clear();
          _drafts.remove(_project);
          _followUp = true;
        } else if (next.isEmpty) {
          _followUp = false;
        }
      });
    } catch (_) {
      _notify(
        _t(
          'Could not save this change on the device. Your text is still here.',
          'Төхөөрөмжид хадгалж чадсангүй. Таны бичсэн зүйл хэвээр байна.',
        ),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _remove([_Entry? entry]) async {
    final all = entry == null;
    final name = _name(_project);
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          all
              ? _t('Clear local history?', 'Төхөөрөмжийн түүхийг цэвэрлэх үү?')
              : _t('Remove this entry?', 'Энэ бичвэрийг устгах уу?'),
        ),
        content: Text(
          all
              ? _t(
                  'Delete all saved $name entries on this device for this account and branch?',
                  'Энэ төхөөрөмж дээрх тухайн хэрэглэгч, салбарын $name төслийн бүх бичвэрийг устгах уу?',
                )
              : _t(
                  'Only this saved $name entry will be deleted.',
                  'Зөвхөн $name төслийн сонгосон бичвэр устана.',
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(tr('Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(
              all
                  ? _t('Clear history', 'Түүх цэвэрлэх')
                  : _t('Remove', 'Устгах'),
            ),
          ),
        ],
      ),
    );
    if (confirm == true && _current) {
      await _write(all ? [] : ([..._history]..remove(entry)));
    }
  }

  Widget _picker(bool wide) => wide
      ? panel(
          Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        _t('Mini-apps', 'Мини аппууд'),
                        style: title(16),
                      ),
                    ),
                    Text('${projects.length}', style: caption),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ListView(
                  children: [
                    for (final app in projects.keys)
                      ListTile(
                        key: ValueKey('project-$app'),
                        selected: app == _project,
                        selectedTileColor: actionTint,
                        title: Text(
                          _name(app),
                          style: TextStyle(
                            fontWeight: app == _project
                                ? FontWeight.w700
                                : FontWeight.w500,
                            fontSize: 14,
                          ),
                        ),
                        enabled: !_saving,
                        onTap: () => _switch(app),
                        trailing: app == _project
                            ? const Icon(Icons.chevron_right, size: 18)
                            : null,
                      ),
                  ],
                ),
              ),
            ],
          ),
        )
      : DropdownButtonFormField<String>(
          initialValue: _project,
          isExpanded: true,
          decoration: InputDecoration(labelText: _t('Mini-app', 'Мини апп')),
          items: [
            for (final app in projects.keys)
              DropdownMenuItem(value: app, child: Text(_name(app))),
          ],
          onChanged: _saving ? null : _switch,
        );

  Widget _composer() {
    final draft = _controller.text.trim();
    final ready = !_loading && !_saving && !_error;
    return panel(
      Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_history.isNotEmpty)
              Wrap(
                spacing: 8,
                children: [
                  for (final follow in [false, true])
                    ChoiceChip(
                      showCheckmark: false,
                      selected: follow == _followUp,
                      label: Text(
                        follow
                            ? _t('Follow-up', 'Нэмэлт')
                            : _t('New request', 'Шинэ хүсэлт'),
                      ),
                      onSelected: _saving
                          ? null
                          : (_) => setState(() => _followUp = follow),
                    ),
                ],
              ),
            if (_history.isNotEmpty) const SizedBox(height: 10),
            TextField(
              key: const ValueKey('project-draft'),
              controller: _controller,
              readOnly: _saving,
              onChanged: (_) => setState(() {}),
              minLines: 2,
              maxLines: 5,
              maxLength: 3000,
              decoration: InputDecoration(
                alignLabelWithHint: true,
                labelText: _followUp
                    ? _t('Add a detail or update', 'Нэмэлт мэдээлэл оруулах')
                    : _t('What should change?', 'Юуг өөрчлөх вэ?'),
                helperMaxLines: 4,
                helperText: _t(
                  'Use fictional examples only. Leave out patient, staff and account details.',
                  'Зөвхөн зохиомол жишээ ашиглана уу. Үйлчлүүлэгч, ажилтан, дансны мэдээлэл бүү оруул.',
                ),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  icon: const Icon(Icons.save_outlined, size: 18),
                  onPressed: ready && draft.isNotEmpty
                      ? () => _write([
                          ..._history,
                          _Entry(draft, DateTime.now().toUtc(), _followUp),
                        ], adding: true)
                      : null,
                  label: Text(
                    _followUp
                        ? _t('Save follow-up', 'Нэмэлт хадгалах')
                        : _t('Save request', 'Хүсэлт хадгалах'),
                  ),
                ),
                OutlinedButton.icon(
                  icon: const Icon(Icons.copy_outlined, size: 18),
                  onPressed: _brief?.isNotEmpty == true && !_saving
                      ? () => _copy(
                          draft.isNotEmpty
                              ? draft
                              : (_history.lastOrNull?.text ?? ''),
                        )
                      : null,
                  label: Text(_t('Copy for ChatGPT', 'ChatGPT-д хуулах')),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              draft.isNotEmpty
                  ? _t(
                      'Copies the project brief and this draft.',
                      'Төслийн товч болон энэ нооргийг хуулна.',
                    )
                  : _history.isNotEmpty
                  ? _t(
                      'Copies the project brief and latest saved entry.',
                      'Төслийн товч болон хамгийн сүүлийн бичвэрийг хуулна.',
                    )
                  : _t('Copies the project brief.', 'Төслийн товчийг хуулна.'),
              style: caption,
            ),
            if (_brief?.isEmpty == true)
              Text(
                _t(
                  'Could not read the brief.',
                  'Төслийн товчийг уншиж чадсангүй.',
                ),
                style: caption,
              )
            else if (_brief != null)
              ExpansionTile(
                key: ValueKey('brief-$_project'),
                tilePadding: EdgeInsets.zero,
                title: Text(
                  _t('Project brief', 'Төслийн товч'),
                  style: title(14),
                ),
                children: [SelectableText(_brief!, style: caption)],
              ),
          ],
        ),
      ),
    );
  }

  Widget _entry(_Entry e) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: panel(
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        e.followUp
                            ? _t('Follow-up', 'Нэмэлт')
                            : _t('Change request', 'Өөрчлөлтийн хүсэлт'),
                        style: title(14),
                      ),
                      Text(
                        displayDate(e.time.toLocal(), 'd MMM y, HH:mm'),
                        style: caption,
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: _t('Copy with brief', 'Товчтой хамт хуулах'),
                  icon: const Icon(Icons.copy_outlined),
                  onPressed: _brief?.isNotEmpty == true
                      ? () => _copy(e.text)
                      : null,
                ),
                IconButton(
                  tooltip: _t('Remove entry', 'Бичвэр устгах'),
                  icon: const Icon(Icons.delete_outline),
                  onPressed: _saving ? null : () => _remove(e),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SelectableText(e.text),
          ],
        ),
      ),
    ),
  );

  Widget _content(bool wide) => ListView.builder(
    key: ValueKey(_project),
    itemCount: _history.length + 1,
    itemBuilder: (context, i) {
      if (i > 0) return _entry(_history[_history.length - i]);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!wide) ...[_picker(false), const SizedBox(height: 14)],
          Text(_name(_project), style: title(23)),
          const SizedBox(height: 7),
          Text(
            _t(
              'Saved only on this device for this account and branch. No messages are sent and there are no ChatGPT replies. Unsaved drafts close with this page.',
              'Энэ хэрэглэгч, салбарын бичвэр зөвхөн энэ төхөөрөмжид хадгалагдана. Мессеж илгээхгүй, ChatGPT хариу өгөхгүй. Хуудсыг хаахад ноорог арилна.',
            ),
            style: caption,
          ),
          const SizedBox(height: 14),
          _composer(),
          if (_loading || _saving) const LinearProgressIndicator(),
          const SizedBox(height: 15),
          Row(
            children: [
              Expanded(
                child: Text(
                  '${_t("Local history", "Түүх")}  ·  ${_history.length}',
                  style: title(16),
                ),
              ),
              if (_history.isNotEmpty)
                TextButton(
                  onPressed: _saving ? null : () => _remove(),
                  child: Text(_t('Clear history', 'Түүх цэвэрлэх')),
                ),
            ],
          ),
          const SizedBox(height: 8),
          if (_error) ...[
            Text(
              _t(
                'Cannot read this project’s history. Existing entries were left untouched.',
                'Төслийн түүхийг уншиж чадсангүй. Өмнөх бичвэрүүдийг өөрчлөөгүй.',
              ),
            ),
            TextButton(
              onPressed: _load,
              child: Text(_t('Retry', 'Дахин оролдох')),
            ),
          ] else if (!_loading && _history.isEmpty)
            Text(
              _t(
                'No saved requests in this project.',
                'Энэ төсөлд хадгалсан хүсэлт алга.',
              ),
              style: caption,
            ),
        ],
      );
    },
  );

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final wide = box.maxWidth >= 890;
      return Align(
        alignment: Alignment.topCenter,
        child: Container(
          constraints: const BoxConstraints(maxWidth: 1100),
          padding: EdgeInsets.all(wide ? 22 : 12),
          child: wide
              ? Row(
                  children: [
                    SizedBox(width: 236, child: _picker(true)),
                    const SizedBox(width: 24),
                    Expanded(child: _content(true)),
                  ],
                )
              : _content(false),
        ),
      );
    },
  );
}
