import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'account_screen.dart' show AccountPage;
import 'confirm_screen.dart' show Labelled;
import 'desk_state.dart';

/// Konto → Kustuta konto (haldus.html 864–883, plan osa 5d): a code to the e-mail, the code, and the account is gone.
/// The steps are this screen's own, as the web's `del`: leaving it starts again at the first button, and the code
/// sent stays valid. After the deletion the app is on the sign-in screen at once (AppState.accountDeleted), so there
/// is no step after the code.
class DeleteScreen extends StatefulWidget {
  const DeleteScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<DeleteScreen> createState() => _DeleteScreenState();
}

class _DeleteScreenState extends State<DeleteScreen> {
  final _code = TextEditingController();

  /// The address the code went to; null before the first code
  String? _sentTo;
  String _error = '';

  /// The minute after a code, when the server sends no new one (the web's del.wait)
  Timer? _wait;

  AppState get s => widget.state;
  DeskState get desk => widget.desk;

  @override
  void dispose() {
    _wait?.cancel();
    desk.deleteUnsure = false;
    _code.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    setState(() => _error = '');
    final r = await desk.askDeleteCode();
    if (r == null || !mounted) return;
    if (!r.ok) {
      // A 401 has ended the session
      if (r.status != 401) setState(() => _error = desk.errOf(r, 'desk.deleteFail'));
      return;
    }
    // A new code replaces the old one
    _code.clear();
    _wait?.cancel();
    _wait = Timer(const Duration(minutes: 1), () {
      if (mounted) setState(() => _wait = null);
    });
    setState(() => _sentTo = '${r.data['email'] ?? ''}');
  }

  Future<void> _delete() async {
    setState(() => _error = '');
    final r = await desk.deleteAccount(_code.text);
    if (r == null) return;
    // The server could not take SUKODA off the person's Apple account: the line says where they do it
    if (r.ok) return s.accountDeleted(r.data['appleManual'] == true ? 'app.deletedApple' : 'desk.deleteDone');
    // A bare 401 has ended the session, or after a lost answer said the account is gone (AppState)
    if (!mounted || (r.status == 401 && r.data['error'] is! Map)) return;
    setState(() => _error = desk.errOf(r, 'desk.deleteFail'));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: desk,
        builder: (context, _) {
          final t = s.t;
          final free = desk.busyId.isEmpty;
          final sending = desk.busyId == 'delete code';
          final to = _sentTo;
          return AccountPage(state: s, desk: desk, title: t('desk.deleteTitle'), children: [
            const SizedBox(height: 8),
            Text(t('desk.deleteDeskBody'), style: sans(16, color: C.muted)),
            if (to == null) ...[
              const SizedBox(height: 24),
              PGo(label: sending ? t('desk.sending') : t('desk.deleteSendCode'), onPressed: free ? _ask : null),
            ] else ...[
              const SizedBox(height: 20),
              // The button the reader pressed is gone: this line says what happened
              Semantics(liveRegion: true, child: Text(t('desk.deleteCodeSent', {'email': to}), style: sans(16))),
              const SizedBox(height: 20),
              // The sixth digit sends nothing, even when the phone fills the code in from the e-mail: a deletion that
              // cannot be undone waits for „Kustuta lõplikult“ (the sign-in sends on it)
              Labelled(
                label: t('desk.deleteCodeLabel'),
                child: PField(
                  controller: _code,
                  label: t('desk.deleteCodeLabel'),
                  maxLength: 6,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                  spacing: 16 * 0.3,
                  // „Kustuta lõplikult“ and the gap above it
                  scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 24 + 56 + 20),
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(height: 24),
              PGo(
                label: desk.busyId == 'delete' ? t('desk.deleting') : t('desk.deleteGo'),
                onPressed: free && _code.text.length == 6 ? _delete : null,
              ),
              const SizedBox(height: 8),
              PLink(label: sending ? t('desk.sending') : t('desk.resendCode'), onPressed: free && _wait == null ? _ask : null),
            ],
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 12),
              ErrLine(_error),
            ],
          ]);
        },
      );
}
