import 'package:flutter/material.dart';

import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../forms.dart' show errorLine, gap, message;
import 'session.dart';

const _roles = {
  'doctor': (
    'Doctor',
    'Personal schedule and clinical tools after invitation approval.',
  ),
  'reception': (
    'Reception',
    'Registration, appointments, check-in and scheduling assistance.',
  ),
  'billing': ('Billing', 'Invoices, payments and the patient portal.'),
  'lab': ('Laboratory', 'Laboratory cases and their attachments.'),
  'stock': ('Inventory', 'Inventory, stock movements and supplies.'),
  'patient': (
    'Patient',
    'Read-only portal for the selected patient in this branch.',
  ),
  'admin': (
    'Administrator',
    'Full access across all branches, including account administration.',
  ),
};

String roleLabel(String role) => tr(_roles[role]?.$1 ?? role);

// Audit entries remain unchanged in storage. Translate the server's event
// names and table identifiers without touching usernames or branch names.
String _activity(String event) {
  if (!isMongolian) return event;
  const prefixes = {
    'Invited doctor ': 'Эмч урьсан',
    'Doctor invitation approved · ': 'Эмчийн урилгыг зөвшөөрсөн',
    'Doctor invitation declined · ': 'Эмчийн урилгаас татгалзсан',
    'Doctor invitation cancelled · ': 'Эмчийн урилгыг цуцалсан',
    'Created branch ': 'Салбар үүсгэсэн',
    'Added account ': 'Хэрэглэгч нэмсэн',
    'Enabled ': 'Бүртгэл идэвхжүүлсэн',
    'Disabled ': 'Бүртгэл идэвхгүй болгосон',
  };
  for (final prefix in prefixes.entries) {
    if (event.startsWith(prefix.key)) {
      return '${prefix.value} · ${event.substring(prefix.key.length)}';
    }
  }
  const tables = {
    'patients': 'үйлчлүүлэгчид',
    'doctors': 'эмч нар',
    'visits': 'үзлэг',
    'entries': 'эмчилгээ',
    'catalog': 'үйлчилгээ',
    'history': 'өвчний түүх',
    'files': 'файл',
    'plans': 'төлөвлөгөө',
    'invoices': 'нэхэмжлэх',
    'payments': 'төлбөр',
    'reminders': 'сануулга',
    'stock': 'нөөц',
    'usage': 'зарцуулалт',
    'lab': 'лаборатори',
    'attendance': 'эмчийн ирц',
  };
  if (event.startsWith('Saved ')) {
    final changes = event
        .substring(6)
        .split(', ')
        .map((table) => tables[table] ?? table);
    return 'Хадгаллаа · ${changes.join(', ')}';
  }
  return tr(event);
}

String _localDate(String raw) {
  final stamp = DateTime.tryParse('${raw}Z') ?? DateTime.tryParse(raw);
  return stamp == null ? raw : displayDate(stamp.toLocal(), 'd MMM y, HH:mm');
}

class TeamAdmin extends StatelessWidget {
  const TeamAdmin({super.key, required this.store});
  final ClinicStore store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final session = store.session;
      if (session == null || !session.admin || !store.can('team')) {
        return Text(tr('Sign in as an administrator to manage accounts.'));
      }
      final branches = {
        for (final row in session.branches)
          row['id'] as int: row['name'] as String,
      };
      final patients = {
        for (final p in store.clinic.searchPatients(''))
          p.id: '${p.name} · ${p.chart}',
      };
      final active = session.accounts.where((r) => r['active'] == 1).length;

      Widget section(String label, List<Widget> children, {Widget? action}) =>
          panel(
            Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 10,
                    runSpacing: 8,
                    children: [
                      Text(label, style: title(20)),
                      ?action,
                    ],
                  ),
                  gap,
                  ...children,
                ],
              ),
            ),
          );

      Widget account(RowData row) {
        final user = row['user'] as String;
        final enabled = row['active'] == 1;
        final own = user.toLowerCase() == session.user.toLowerCase();
        final role = roleLabel(row['role']);
        final assignment = [
          role,
          branches[row['branch']],
          if (row['patient'] != null) patients[row['patient']],
        ].join(' · ');
        return Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10,
          runSpacing: 6,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(own ? '$user · ${tr('You')}' : user, style: title(16)),
                Text(assignment, style: caption),
              ],
            ),
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              children: [
                Text(
                  enabled ? tr('Active') : tr('Disabled'),
                  style: TextStyle(
                    color: enabled ? actionColor : muted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                if (!own)
                  OutlinedButton(
                    onPressed: () => _change(
                      context,
                      store,
                      session,
                      'active',
                      heading: enabled
                          ? tr('Disable account')
                          : tr('Enable account'),
                      action: enabled
                          ? tr('Confirm disable')
                          : tr('Confirm enable'),
                      fields: (_) => [
                        Text(user, style: title(18)),
                        Text(assignment, style: caption),
                        gap,
                        Text(
                          enabled
                              ? tr(
                                  'This signs the user out and blocks future sign-ins. Their records stay in the clinic.',
                                )
                              : tr(
                                  'The user can sign in again with their existing role and password.',
                                ),
                        ),
                      ],
                      data: () => {'user': user, 'active': !enabled},
                    ),
                    child: Text(enabled ? tr('Disable') : tr('Enable')),
                  ),
              ],
            ),
          ],
        );
      }

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          section(
            tr('Accounts'),
            [
              Text(
                isMongolian
                    ? 'Идэвхтэй $active · Нийт ${session.accounts.length} хэрэглэгч'
                    : '$active active · ${session.accounts.length} total across all branches',
                style: caption,
              ),
              for (final row in session.accounts) ...[
                const Divider(height: 24, color: line),
                account(row),
              ],
            ],
            action: FilledButton.icon(
              onPressed: () =>
                  _newAccount(context, session, branches, patients),
              icon: const Icon(Icons.person_add_alt, size: 18),
              label: Text(tr('New account')),
            ),
          ),
          gap,
          section(
            tr('Branches'),
            [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final b in branches.entries)
                    Chip(
                      backgroundColor: b.key == session.branch
                          ? actionTint
                          : paper,
                      avatar: Icon(
                        b.key == session.branch
                            ? Icons.check
                            : Icons.local_hospital_outlined,
                        size: 17,
                        color: actionColor,
                      ),
                      label: Text(b.value),
                    ),
                ],
              ),
              gap,
              Text(
                tr(
                  'Branches share patient profiles. Schedules, billing and stock stay with each branch.',
                ),
                style: caption,
              ),
            ],
            action: OutlinedButton.icon(
              onPressed: () {
                String name = '';
                _change(
                  context,
                  store,
                  session,
                  'branch',
                  heading: tr('New branch'),
                  action: tr('Create branch'),
                  fields: (_) => [
                    Text(
                      isMongolian
                          ? '«${session.branchName}» салбарын эмч, үйлчилгээний жагсаалтыг хуулна. Шинэ салбарын хуваарь хоосон байна.'
                          : 'Start with the doctors and service catalog from ${session.branchName}. The new schedule will be empty.',
                      style: caption,
                    ),
                    gap,
                    TextFormField(
                      autofocus: true,
                      decoration: InputDecoration(labelText: tr('Branch name')),
                      onChanged: (s) => name = s,
                    ),
                  ],
                  data: () {
                    if (name.trim().isEmpty || name.trim().runes.length > 80) {
                      throw const FormatException(
                        'Enter a branch name of 1–80 characters.',
                      );
                    }
                    return {'name': name.trim()};
                  },
                );
              },
              icon: const Icon(Icons.add, size: 18),
              label: Text(tr('New branch')),
            ),
          ),
          gap,
          section(tr('Audit history'), [
            Text(
              isMongolian
                  ? '${session.branchName} · Сүүлийн ${session.events.length} үйлдэл · Орон нутгийн цаг'
                  : '${session.branchName} · Latest ${session.events.length} events · Local time',
              style: caption,
            ),
            for (final e in session.events) ...[
              const Divider(height: 20, color: line),
              Text(_activity(e['action'])),
              Text("${e['user']} · ${_localDate(e['date'])}", style: caption),
            ],
          ]),
        ],
      );
    },
  );

  void _newAccount(
    BuildContext context,
    HospitalSession session,
    Map<int, String> branches,
    Map<int, String> patients,
  ) {
    String name = '', password = '', confirm = '';
    int branch = session.branch;
    int? patient;
    String? role;
    Widget choice<T>(
      String label,
      T? initial,
      Map<T, String> items,
      ValueChanged<T> onChange,
    ) => DropdownButtonFormField<T>(
      decoration: InputDecoration(labelText: label),
      initialValue: initial,
      isExpanded: true,
      items: [
        for (final i in items.entries)
          DropdownMenuItem(
            value: i.key,
            child: Text(i.value, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (v) {
        if (v != null) onChange(v);
      },
    );
    _change(
      context,
      store,
      session,
      'account',
      heading: tr('New account'),
      action: tr('Create account'),
      fields: (set) => [
        TextFormField(
          autofocus: true,
          decoration: InputDecoration(labelText: tr('Username')),
          onChanged: (s) => name = s,
        ),
        gap,
        choice<String>(
          tr('Role'),
          role,
          {for (final r in _roles.entries) r.key: tr(r.value.$1)},
          (v) => set(() {
            role = v;
            patient = null;
          }),
        ),
        if (role != null) ...[
          const SizedBox(height: 6),
          Text(tr(_roles[role]!.$2), style: caption),
        ],
        gap,
        choice<int>(
          tr('Branch'),
          branch,
          branches,
          (v) => set(() {
            branch = v;
            patient = null;
          }),
        ),
        if (role == 'patient') ...[
          gap,
          if (patients.isEmpty)
            Text(tr('Register a patient before creating a patient account.'))
          else
            KeyedSubtree(
              key: ValueKey(branch),
              child: choice<int>(
                tr('Patient chart'),
                patient,
                patients,
                (v) => patient = v,
              ),
            ),
        ],
        gap,
        TextFormField(
          key: const ValueKey('password'),
          obscureText: true,
          autocorrect: false,
          enableSuggestions: false,
          onChanged: (s) => password = s,
          decoration: InputDecoration(
            labelText: tr('Password'),
            helperText: tr('12–256 characters'),
          ),
        ),
        gap,
        TextFormField(
          key: const ValueKey('confirmation'),
          obscureText: true,
          autocorrect: false,
          enableSuggestions: false,
          onChanged: (s) => confirm = s,
          decoration: InputDecoration(labelText: tr('Confirm password')),
        ),
      ],
      data: () {
        if (name.trim().runes.length < 2 || name.trim().runes.length > 64) {
          throw const FormatException('Enter a username of 2–64 characters.');
        }
        if (role == null) throw const FormatException('Choose a role.');
        if (role == 'patient' && patient == null) {
          throw const FormatException('Choose the patient chart.');
        }
        if (password.runes.length < 12 ||
            password.runes.length > 256 ||
            password.trim().isEmpty) {
          throw const FormatException('Enter a password of 12–256 characters.');
        }
        if (password != confirm) {
          throw const FormatException('Passwords do not match.');
        }
        return {
          'user': name.trim(),
          'password': password,
          'role': role,
          'branch': branch,
          if (role == 'patient') 'patient': patient,
        };
      },
    );
  }
}

Future<void> _change(
  BuildContext context,
  ClinicStore store,
  HospitalSession session,
  String route, {
  required String heading,
  required String action,
  required List<Widget> Function(StateSetter) fields,
  required RowData Function() data,
}) async {
  bool busy = false, committed = false;
  String? error;
  final branch = session.branch;
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (_) => StatefulBuilder(
      builder: (ctx, set) {
        Future<void> submit() async {
          if (busy || committed) return;
          set(() {
            busy = true;
            error = null;
          });
          try {
            if (session.branch != branch ||
                !session.admin ||
                !store.can('team')) {
              throw const FormatException(
                'Access changed. Refresh and reopen the form.',
              );
            }
            await session.call(route, data());
            committed = true;
            await store.refresh();
            if (ctx.mounted) Navigator.pop(ctx);
          } catch (e) {
            if (ctx.mounted) {
              set(() {
                busy = false;
                error = committed
                    ? tr('Saved. Refresh the hospital to see the changes.')
                    : message(e);
              });
            }
          }
        }

        return PopScope(
          canPop: !busy,
          child: AlertDialog(
            insetPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 24,
            ),
            scrollable: true,
            title: Text(heading),
            content: SizedBox(
              width: 420,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [if (!committed) ...fields(set), errorLine(error)],
              ),
            ),
            actions: [
              TextButton(
                onPressed: busy ? null : () => Navigator.pop(ctx),
                child: Text(committed ? tr('Close') : tr('Cancel')),
              ),
              if (!committed)
                FilledButton(
                  onPressed: busy ? null : submit,
                  child: Text(busy ? tr('Saving…') : action),
                ),
            ],
          ),
        );
      },
    ),
  );
}
