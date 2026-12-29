import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../clinic.dart';
import '../design.dart';
import '../forms.dart' show dialogBody, dialogPair, errorLine, gap, message;
import '../l10n/language.dart';
import 'session.dart';

const _unauthorized = 'Only an administrator can invite doctors.';
const _unavailable = 'This invitation is unavailable or has expired.';
const _stale = 'The record or access changed. Close and reopen this form.';
const _refreshNeeded = 'Saved. Refresh the hospital to see the changes.';
const _usernameHint = 'Enter a doctor name and a username of 2–64 characters.';

bool _admin(ClinicStore store) =>
    store.session?.admin == true && store.can('team');

bool _mine(HospitalSession api, RowData row) =>
    row['branch'] == api.branch &&
    api.role == 'doctor' &&
    row['mode'] == 'inbox' &&
    row['user'].toString().toLowerCase() == api.user.toLowerCase();

String _date(Object? value) {
  final date = DateTime.tryParse('$value');
  return date == null ? '' : displayDate(date.toLocal(), 'd MMM y, HH:mm');
}

String _status(RowData row) => tr(switch (row['status']) {
  'approved' => 'Approved',
  'declined' => 'Declined',
  'cancelled' => 'Cancelled',
  'pending' => 'Awaiting approval',
  _ => 'Expired',
});

Widget _details(RowData row) {
  final info = [
    for (final key in ['specialty', 'room', 'phone', 'email'])
      if (row[key] is String && (row[key] as String).isNotEmpty) row[key],
  ];
  return Container(
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: subtle,
      borderRadius: corner,
      border: Border.all(color: line),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(row['branchName'], style: caption),
        const SizedBox(height: 4),
        Text(row['name'], style: title(18)),
        Text("${tr('Username')} · ${row['user']}"),
        if (info.isNotEmpty) Text(info.join(' · '), style: caption),
        const SizedBox(height: 6),
        Text("${tr('Expires')} · ${_date(row['expires'])}", style: caption),
      ],
    ),
  );
}

// One modal per API operation keeps double taps and dismissal during a write
// from hiding the result or submitting a second decision.
Future<bool?> _prompt(
  BuildContext context, {
  required String heading,
  required String action,
  required List<Widget> Function(StateSetter edit) fields,
  required Future<void> Function(bool accept) submit,
  bool allowDecline = false,
}) {
  var busy = false;
  String? error;
  return showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, edit) {
        Future<void> run(bool accept) async {
          if (busy) return;
          FocusScope.of(ctx).unfocus();
          edit(() {
            busy = true;
            error = null;
          });
          try {
            await submit(accept);
            if (ctx.mounted) Navigator.pop(ctx, accept);
          } catch (e) {
            if (ctx.mounted) {
              edit(() {
                busy = false;
                error = message(e);
              });
            }
          }
        }

        return PopScope(
          canPop: !busy,
          child: AlertDialog(
            insetPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 20,
            ),
            title: Text(tr(heading), style: title(21)),
            content: AbsorbPointer(
              absorbing: busy,
              child: dialogBody([
                ...fields(edit),
                if (busy) ...[gap, const LinearProgressIndicator()],
                errorLine(error),
              ], width: 510),
            ),
            actions: [
              TextButton(
                onPressed: busy ? null : () => Navigator.pop(ctx),
                child: Text(tr('Cancel')),
              ),
              if (allowDecline)
                OutlinedButton(
                  onPressed: busy ? null : () => run(false),
                  child: Text(tr('Decline')),
                ),
              FilledButton(
                onPressed: busy ? null : () => run(true),
                child: Text(tr(action)),
              ),
            ],
          ),
        );
      },
    ),
  );
}

Future<void> _result(
  BuildContext context,
  String heading,
  List<Widget> children,
) => showDialog<void>(
  context: context,
  barrierDismissible: false,
  builder: (ctx) => AlertDialog(
    insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
    title: Text(tr(heading), style: title(21)),
    content: dialogBody(children),
    actions: [
      FilledButton(
        onPressed: () => Navigator.pop(ctx),
        child: Text(tr('Close')),
      ),
    ],
  ),
);

/// A successful write must never become a retry just because reloading failed.
Future<String?> _reload(ClinicStore store) async {
  try {
    await store.refresh();
    return null;
  } catch (_) {
    return tr(_refreshNeeded);
  }
}

Future<void> inviteDoctor(BuildContext context, ClinicStore store) async {
  final api = store.session;
  if (api == null || !_admin(store)) return;
  final actor = api.user, branch = api.branch;
  final users =
      api.accounts
          .where(
            (r) =>
                r['role'] == 'doctor' &&
                r['branch'] == branch &&
                (r['active'] == 1 || r['active'] == true),
          )
          .map((r) => r['user'] as String)
          .toSet()
          .toList()
        ..sort();
  String account = '';
  final fields = <String, String>{
    'user': '',
    'name': '',
    'specialty': '',
    'room': '',
    'phone': '',
    'email': '',
  };
  Widget field(String key, String label, {TextInputType? type}) =>
      TextFormField(
        key: ValueKey('invite-$key'),
        initialValue: fields[key],
        decoration: InputDecoration(labelText: tr(label)),
        textInputAction: TextInputAction.next,
        keyboardType: type,
        autocorrect: false,
        onChanged: (v) => fields[key] = v,
      );
  late RowData response;
  final sent = await _prompt(
    context,
    heading: 'Invite doctor',
    action: 'Send invitation',
    fields: (edit) => [
      Text(api.branchName, style: title(16)),
      const SizedBox(height: 6),
      Text(
        tr('The doctor joins this branch after approving the invitation.'),
        style: caption,
      ),
      gap,
      if (users.isNotEmpty) ...[
        DropdownButtonFormField<String>(
          isExpanded: true,
          initialValue: account,
          decoration: InputDecoration(labelText: tr('Doctor account')),
          items: [
            DropdownMenuItem(value: '', child: Text(tr('New username'))),
            for (final user in users)
              DropdownMenuItem(
                value: user,
                child: Text(user, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (value) => edit(() => account = value ?? ''),
        ),
        gap,
      ],
      if (account.isEmpty) ...[field('user', 'Username'), gap],
      field('name', 'Doctor name'),
      gap,
      dialogPair(
        field('specialty', 'Specialty'),
        field('room', 'Room / chair'),
      ),
      gap,
      dialogPair(
        field('phone', 'Contact phone', type: TextInputType.phone),
        field('email', 'Email', type: TextInputType.emailAddress),
      ),
      gap,
      Text(
        tr(
          account.isEmpty
              ? 'You will receive a private code to give to the doctor. Email is for contact details only.'
              : 'The doctor will see the request in their hospital account.',
        ),
        style: caption,
      ),
    ],
    submit: (_) async {
      if (!_admin(store)) throw const FormatException(_unauthorized);
      if (api.branch != branch || api.user != actor) {
        throw const FormatException(_stale);
      }
      final user = account.isEmpty ? fields['user']!.trim() : account;
      if (user.runes.length < 2 ||
          user.runes.length > 64 ||
          fields['name']!.trim().isEmpty) {
        throw const FormatException(_usernameHint);
      }
      if (account.isEmpty &&
          users.any((v) => v.toLowerCase() == user.toLowerCase())) {
        throw const FormatException(
          'Select this existing login under Doctor account.',
        );
      }
      response = await api.call('doctor-requests', {
        for (final e in fields.entries) e.key: e.value.trim(),
        'user': user,
      });
    },
  );
  if (sent != true ||
      !context.mounted ||
      api.branch != branch ||
      api.user != actor ||
      !_admin(store)) {
    return;
  }
  final code = response['code'] as String?;
  final request = response['request'] as RowData;
  // Display a new one-time code immediately, even when the state refresh stalls.
  final refreshed = _reload(store);
  await _result(
    context,
    code == null ? 'Invitation sent' : 'Private invitation code',
    [
      _details(request),
      gap,
      if (code != null) ...[
        Text(
          tr(
            'Copy this code now and give it privately to the invited doctor. Anyone with the code can claim this account.',
          ),
        ),
        gap,
        Container(
          padding: const EdgeInsets.all(14),
          decoration: const BoxDecoration(
            color: actionTint,
            borderRadius: corner,
          ),
          child: SelectableText(
            code,
            style: const TextStyle(
              fontFamily: 'monospace',
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        const SizedBox(height: 6),
        Align(alignment: Alignment.centerLeft, child: _CopyCode(code)),
        gap,
        Text(
          tr(
            'At Hospital sign in, the doctor selects Use invitation code and sets a password to approve.',
          ),
          style: caption,
        ),
      ] else
        Text(tr('The doctor will see the request in their hospital account.')),
      FutureBuilder<String?>(
        future: refreshed,
        builder: (_, s) => errorLine(s.data),
      ),
    ],
  );
}

class _CopyCode extends StatefulWidget {
  const _CopyCode(this.value);
  final String value;
  @override
  State<_CopyCode> createState() => _CopyCodeState();
}

class _CopyCodeState extends State<_CopyCode> {
  bool copied = false, failed = false;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      OutlinedButton.icon(
        onPressed: () async {
          try {
            await Clipboard.setData(ClipboardData(text: widget.value));
            if (mounted) {
              setState(() {
                copied = true;
                failed = false;
              });
            }
          } catch (_) {
            if (mounted) {
              setState(() {
                failed = true;
                copied = false;
              });
            }
          }
        },
        icon: Icon(copied ? Icons.check : Icons.copy_outlined, size: 17),
        label: Text(tr(copied ? 'Code copied' : 'Copy code')),
      ),
      if (failed)
        Text(tr('Select the code and copy it manually.'), style: caption),
    ],
  );
}

Future<bool?> _review(
  BuildContext context,
  RowData row,
  Future<void> Function(RowData data) send, {
  bool create = false,
}) {
  String password = '', confirm = '';
  Widget secret(String label, ValueChanged<String> update) => TextField(
    obscureText: true,
    enableSuggestions: false,
    autocorrect: false,
    decoration: InputDecoration(labelText: tr(label)),
    onChanged: update,
  );
  return _prompt(
    context,
    heading: 'Review doctor invitation',
    action: 'Approve and join',
    allowDecline: true,
    fields: (_) => [
      _details(row),
      gap,
      Text(
        tr(
          'Approval adds your profile to this branch. Check the details before joining.',
        ),
        style: caption,
      ),
      if (create) ...[
        gap,
        secret('Password · 12+ characters', (v) => password = v),
        gap,
        secret('Confirm password', (v) => confirm = v),
      ],
    ],
    submit: (accept) async {
      if (create &&
          accept &&
          (password != confirm ||
              password.runes.length < 12 ||
              password.runes.length > 256 ||
              password.trim().isEmpty)) {
        throw const FormatException(
          'Enter matching passwords of 12–256 characters.',
        );
      }
      await send({
        'decision': accept ? 'approved' : 'declined',
        if (create && accept) 'password': password,
      });
    },
  );
}

Future<void> redeemDoctorInvitation(
  BuildContext context,
  HospitalSession api,
) async {
  String code = '';
  late RowData row;
  final reviewed = await _prompt(
    context,
    heading: 'Use invitation code',
    action: 'Review invitation',
    fields: (_) => [
      Text(
        tr('Enter the private code you received from your clinic.'),
        style: caption,
      ),
      gap,
      TextField(
        decoration: InputDecoration(labelText: tr('Invitation code')),
        obscureText: true,
        autocorrect: false,
        enableSuggestions: false,
        onChanged: (v) => code = v.trim(),
      ),
    ],
    submit: (_) async {
      if (code.isEmpty) {
        throw const FormatException('Enter your invitation code.');
      }
      final data = await api.call('doctor-invitation/preview', {'code': code});
      row = data['request'] as RowData;
      if (row['status'] != 'pending' || row['mode'] != 'code') {
        throw const FormatException(_unavailable);
      }
    },
  );
  if (reviewed != true || !context.mounted) return;
  final accepted = await _review(context, row, (data) async {
    await api.call('doctor-invitation/respond', {'code': code, ...data});
  }, create: true);
  if (accepted == null || !context.mounted) return;
  await _result(
    context,
    accepted ? 'You joined the clinic' : 'Invitation declined',
    [
      Text(row['branchName'], style: title(17)),
      if (accepted) ...[
        gap,
        Text("${tr('Username')} · ${row['user']}"),
        Text(tr('Sign in with your new password.'), style: caption),
      ],
    ],
  );
}

class DoctorRequests extends StatefulWidget {
  const DoctorRequests({super.key, required this.store});
  final ClinicStore store;
  @override
  State<DoctorRequests> createState() => _DoctorRequestsState();
}

class _DoctorRequestsState extends State<DoctorRequests> {
  bool busy = false, refreshing = false;
  String? error;
  Future<void> _run([RowData? row]) async {
    final store = widget.store;
    final api = store.session;
    if (busy || api == null) return;
    final actor = api.user, branch = api.branch;
    setState(() {
      busy = true;
      refreshing = row == null;
      error = null;
    });
    try {
      if (row == null) {
        await store.refresh();
        return;
      }
      final admin = _admin(store);
      Future<void> send(RowData data) async {
        if (!mounted ||
            widget.store != store ||
            api.user != actor ||
            api.branch != branch ||
            _admin(store) != admin) {
          throw const FormatException(_stale);
        }
        if (!api.doctorRequests.any(
          (r) =>
              r['id'] == row['id'] &&
              r['branch'] == branch &&
              r['status'] == 'pending' &&
              (admin || _mine(api, r)),
        )) {
          throw const FormatException(_unavailable);
        }
        await api.call(
          admin ? 'doctor-requests/cancel' : 'doctor-requests/respond',
          {'id': row['id'], ...data},
        );
      }

      final decision = admin
          ? await _prompt(
              context,
              heading: 'Cancel invitation?',
              action: 'Cancel invitation',
              fields: (_) => [_details(row)],
              submit: (_) => send({}),
            )
          : await _review(context, row, send);
      if (decision != null && mounted) {
        setState(() => refreshing = true);
        error = await _reload(store);
      }
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _item(RowData row, bool admin) {
    final open = row['status'] == 'pending';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        runSpacing: 8,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text("${row['name']} · ${row['user']}", style: title(15)),
              if (open)
                Text(
                  "${tr(row['mode'] == 'code' ? 'Invitation code' : 'Hospital inbox')} · ${tr('Expires')} ${_date(row['expires'])}",
                  style: caption,
                )
              else
                Text(_status(row), style: caption),
            ],
          ),
          if (open && admin)
            OutlinedButton(
              onPressed: busy ? null : () => _run(row),
              child: Text(tr('Cancel invitation')),
            )
          else if (open)
            FilledButton(
              onPressed: busy ? null : () => _run(row),
              child: Text(tr('Review invitation')),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (_, _) {
      final api = widget.store.session;
      final admin = _admin(widget.store);
      if (api == null || !admin && api.role != 'doctor') {
        return const SizedBox.shrink();
      }
      final requests = api.doctorRequests
          .where((r) => r['branch'] == api.branch && (admin || _mine(api, r)))
          .toList();
      final pending = requests.where((r) => r['status'] == 'pending').toList();
      final past = requests.where((r) => r['status'] != 'pending').toList();
      return panel(
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(
                    Icons.mark_email_unread_outlined,
                    size: 21,
                    color: actionColor,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "${tr('Doctor invitations')} · ${pending.length}",
                      style: title(17),
                    ),
                  ),
                  IconButton(
                    tooltip: tr('Refresh records'),
                    onPressed: busy ? null : _run,
                    icon: const Icon(Icons.refresh, size: 20),
                  ),
                ],
              ),
              if (busy && refreshing) const LinearProgressIndicator(),
              errorLine(error),
              if (pending.isEmpty)
                Text(tr('No pending invitations.'), style: caption),
              for (final row in pending) _item(row, admin),
              if (past.isNotEmpty)
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text(tr('Invitation history'), style: caption),
                  children: [
                    for (final row in past)
                      Align(
                        alignment: Alignment.centerLeft,
                        child: _item(row, admin),
                      ),
                  ],
                ),
            ],
          ),
        ),
      );
    },
  );
}
