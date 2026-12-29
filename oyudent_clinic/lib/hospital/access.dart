import 'package:flutter/material.dart';
import '../clinic.dart';
import '../l10n/language.dart';
import '../design.dart';
import '../forms.dart' show gap, errorLine, message;
import 'session.dart';
import 'doctor_requests.dart';

/// Bootstrap a separate shared database. The first user chooses their own
/// administrator password. Never upload the existing local workspace.
class ConnectHospital extends StatefulWidget {
  const ConnectHospital({
    super.key,
    this.patientOnly = false,
    this.chair = false,
  });
  final bool patientOnly, chair;
  @override
  State<ConnectHospital> createState() => _ConnectHospitalState();
}

class _ConnectHospitalState extends State<ConnectHospital> {
  final api = HospitalSession();
  String name = '', password = '', confirm = '';
  bool? setup;
  bool busy = false;
  bool reveal = false;
  String? error;
  @override
  void initState() {
    super.initState();
    check();
  }

  Future<void> check() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final data = await api.call('status');
      if ((widget.patientOnly || widget.chair) && data['setup'] == true) {
        throw const FormatException(
          'Ask the clinic to finish setting up your account.',
        );
      }
      if (mounted) setup = data['setup'];
    } catch (e) {
      if (mounted) error = message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> submit() async {
    if (busy || setup == null) return;
    if (password.isEmpty ||
        name.trim().isEmpty ||
        setup! && (password.length < 12 || password != confirm)) {
      setState(
        () => error = setup!
            ? tr(
                'Enter a username and matching passwords of at least 12 characters.',
              )
            : tr('Enter your username and password.'),
      );
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await api.signIn(
        name,
        password,
        seed: setup!
            ? (Uri.base.queryParameters.containsKey('station')
                      ? const Clinic([], [])
                      : Clinic.demo(DateTime.now()))
                  .encode()
            : null,
      );
      if (widget.patientOnly && api.patient == null) {
        await api.logout();
        throw const FormatException(
          'Use the patient account linked to your chart.',
        );
      }
      if (widget.chair && api.patient != null) {
        await api.logout();
        throw const FormatException('Use your clinic staff account.');
      }
      final store = await ClinicStore.shared(api);
      if (mounted) {
        Navigator.pop(context, store);
      } else {
        await api.logout();
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = message(e);
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 22),
      backgroundColor: Colors.white,
      titlePadding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
      contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 20),
      actionsPadding: const EdgeInsets.fromLTRB(24, 0, 24, 22),
      title: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: actionTint,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              setup == true
                  ? Icons.admin_panel_settings_outlined
                  : Icons.lock_outline_rounded,
              size: 21,
              color: actionColor,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              widget.patientOnly
                  ? tr('Patient sign in')
                  : setup == true
                  ? tr('Set up shared hospital')
                  : tr('Hospital sign in'),
              style: title(21),
            ),
          ),
        ],
      ),
      content: SizedBox(
        width: 410,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (setup != null) ...[
                Text(
                  widget.patientOnly
                      ? tr(
                          'Use the username and password provided by the clinic.',
                        )
                      : widget.chair
                      ? tr('Use your clinic staff account.')
                      : setup!
                      ? tr(
                          Uri.base.queryParameters.containsKey('station')
                              ? 'Create the first administrator. This clinic starts without patient records.'
                              : 'Create the first administrator. The shared workspace starts with fictional patients. Your local demo stays separate.',
                        )
                      : tr(
                          'Use the account your administrator created for you. Staff and patients sign in here.',
                        ),
                  style: caption.copyWith(height: 1.45, fontSize: 14),
                ),
                const SizedBox(height: 22),
                TextFormField(
                  autofocus: MediaQuery.sizeOf(context).width >= 700,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: tr('Username'),
                    prefixIcon: Icon(Icons.person_outline_rounded, size: 19),
                  ),
                  onChanged: (v) => name = v,
                  autocorrect: false,
                  enabled: !busy,
                ),
                gap,
                TextFormField(
                  decoration: InputDecoration(
                    labelText: setup!
                        ? tr('Password · 12+ characters')
                        : tr('Password'),
                    floatingLabelBehavior: setup!
                        ? FloatingLabelBehavior.always
                        : FloatingLabelBehavior.auto,
                    prefixIcon: const Icon(
                      Icons.lock_outline_rounded,
                      size: 19,
                    ),
                    suffixIcon: IconButton(
                      tooltip: reveal
                          ? tr('Hide password')
                          : tr('Show password'),
                      icon: Icon(
                        reveal
                            ? Icons.visibility_off_outlined
                            : Icons.visibility_outlined,
                        size: 19,
                      ),
                      onPressed: busy
                          ? null
                          : () => setState(() => reveal = !reveal),
                    ),
                  ),
                  autocorrect: false,
                  enableSuggestions: false,
                  textInputAction: setup!
                      ? TextInputAction.next
                      : TextInputAction.done,
                  obscureText: !reveal,
                  onChanged: (v) => password = v,
                  enabled: !busy,
                  onFieldSubmitted: (_) {
                    if (!setup!) submit();
                  },
                ),
                if (!setup! && !widget.patientOnly) ...[
                  gap,
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: busy
                          ? null
                          : () => redeemDoctorInvitation(context, api),
                      icon: const Icon(
                        Icons.mark_email_read_outlined,
                        size: 18,
                      ),
                      label: Text(tr('Use invitation code')),
                    ),
                  ),
                ],
                if (setup!) ...[
                  gap,
                  TextFormField(
                    decoration: InputDecoration(
                      labelText: tr('Confirm password'),
                      prefixIcon: Icon(Icons.lock_outline_rounded, size: 19),
                    ),
                    autocorrect: false,
                    enableSuggestions: false,
                    textInputAction: TextInputAction.done,
                    obscureText: true,
                    onChanged: (v) => confirm = v,
                    enabled: !busy,
                    onFieldSubmitted: (_) => submit(),
                  ),
                ],
              ],
              if (busy)
                const Padding(
                  padding: EdgeInsets.only(top: 16),
                  child: LinearProgressIndicator(),
                ),
              errorLine(error),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(tr('Cancel')),
        ),
        if (!busy || setup != null)
          FilledButton(
            onPressed: busy
                ? null
                : setup == null
                ? check
                : submit,
            child: Text(
              setup == null
                  ? tr('Retry')
                  : setup!
                  ? tr('Create administrator')
                  : tr('Sign in'),
            ),
          ),
      ],
    ),
  );
}
