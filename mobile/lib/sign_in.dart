import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'app_state.dart';
import 'languages.dart';
import 'theme.dart';
import 'widgets.dart';

/// Sisene: e-mail, then the six-digit code, as public/app.html and public/app.js. The view (desk or home) follows
/// the server's answer, so one screen serves both.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.state});
  final AppState state;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  late final _email = TextEditingController(text: widget.state.email);
  final _code = TextEditingController();
  final _codeFocus = FocusNode();
  final _langRows = GlobalKey();
  bool _langsOpen = false;

  AppState get s => widget.state;

  @override
  void initState() {
    super.initState();
    _codeFocus.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

  void _primary() => s.step == SignStep.email ? s.sendCode(_email.text) : s.verify(_code.text);

  void _backToEmail() {
    _code.clear();
    s.backToEmail();
  }

  /// The sixth digit sends the code: the code the phone fills in from the e-mail signs in without another tap
  void _codeChanged(String value) {
    setState(() {});
    if (value.length == 6) s.verify(value);
  }

  @override
  Widget build(BuildContext context) {
    final code = s.step == SignStep.code;
    final t = s.t;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const WLogo(),
                const SizedBox(height: 24),
                Semantics(header: true, child: Text(t(code ? 'shell.codeTitle' : 'shell.signTitle'), style: Txt.shellTitle)),
                const SizedBox(height: 10),
                Text(
                  code
                      ? t('shell.codeWhere', {'email': s.email})
                      : (s.email.isEmpty ? t('shell.signLead') : t('shell.signReady', {'email': s.email})),
                  style: Txt.lead,
                ),
                if (!code && s.signNote.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Semantics(liveRegion: true, child: Text(t(s.signNote), style: Txt.small.copyWith(color: C.muted))),
                ],
                const SizedBox(height: 18),
                Eyebrow(t(code ? 'shell.codeLabel' : 'shell.emailLabel')),
                // .field-wrap 8 px, and the cells 16 px more (app-shell.css)
                SizedBox(height: code ? 24 : 8),
                if (code) _cells() else Semantics(label: t('shell.emailLabel'), child: _emailField()),
                // .err right under the field, then the line under it (app.html)
                if (s.signError.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Semantics(liveRegion: true, child: Text(s.signError, style: Txt.small.copyWith(color: C.err))),
                ],
                if (code) ...[
                  const SizedBox(height: 12),
                  PLink(label: t('shell.newCode'), onPressed: s.busy ? null : _backToEmail),
                ],
                const SizedBox(height: 16),
                _languages(),
              ]),
            ),
          ),
          // .actions on a phone: a white bar fixed at the bottom, above the keyboard
          Container(
            width: double.infinity,
            decoration: const BoxDecoration(color: C.white, border: Border(top: BorderSide(color: C.line))),
            padding: EdgeInsets.fromLTRB(24, 16, 24, bottom > 24 ? bottom : 24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              PGo(
                label: s.busy
                    ? t(code ? 'shell.checking' : 'shell.sending')
                    : t(code ? 'shell.enter' : 'shell.sendCode'),
                onPressed: s.busy ? null : _primary,
              ),
              if (code) ...[
                const SizedBox(height: 10),
                Text(t('shell.stay'), style: Txt.small.copyWith(color: C.muted), textAlign: TextAlign.center),
              ],
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _emailField() => TextField(
        controller: _email,
        keyboardType: TextInputType.emailAddress,
        autofillHints: const [AutofillHints.email, AutofillHints.username],
        autocorrect: false,
        enableSuggestions: false,
        textCapitalization: TextCapitalization.none,
        textInputAction: TextInputAction.send,
        maxLength: 120,
        onSubmitted: (_) => _primary(),
        style: sans(16, height: 1.5),
        decoration: InputDecoration(
          counterText: '',
          filled: true,
          fillColor: C.white,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.lineStrong)),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.accent)),
        ),
      );

  /// Six drawn cells over one transparent field, as the web: the phone's one-time-code autofill and a paste need a
  /// single field. A pasted „123 456“ keeps its six digits.
  Widget _cells() {
    final digits = _code.text;
    final on = digits.length < 6 ? digits.length : 5;
    return Semantics(
      label: s.t('shell.codeLabel'),
      child: Stack(children: [
        Row(children: [
          for (var i = 0; i < 6; i++) ...[
            if (i > 0) const SizedBox(width: 8),
            Expanded(
              child: Container(
                height: 64,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: C.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: _codeFocus.hasFocus && i == on ? C.accent : C.lineStrong),
                ),
                child: Text(i < digits.length ? digits[i] : '', style: Txt.codeCell),
              ),
            ),
          ],
        ]),
        Positioned.fill(
          child: TextField(
            controller: _code,
            focusNode: _codeFocus,
            autofocus: true,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            onChanged: _codeChanged,
            onSubmitted: (_) => _primary(),
            textInputAction: TextInputAction.done,
            showCursor: false,
            style: const TextStyle(color: Colors.transparent, fontSize: 1),
            decoration: const InputDecoration(border: InputBorder.none, counterText: ''),
          ),
        ),
      ]),
    );
  }

  /// The rows open below the field, behind the keyboard and the bar with the black button: close the keyboard and
  /// bring them into view, as app.js does
  void _toggleLangs() {
    setState(() => _langsOpen = !_langsOpen);
    if (!_langsOpen) return;
    FocusScope.of(context).unfocus();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final rows = _langRows.currentContext;
      if (rows != null && rows.mounted) {
        Scrollable.ensureVisible(rows, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
      }
    });
  }

  /// One control that names the language in its own name and opens the three as rows (app.html .lang)
  Widget _languages() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          button: true,
          expanded: _langsOpen,
          label: s.t('shell.langLabel'),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _toggleLangs,
            child: SizedBox(
              height: 44,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon24(Icons24.globe, size: 18),
                const SizedBox(width: 6),
                Text(languageName(s.lang), style: sans(15)),
              ]),
            ),
          ),
        ),
        if (_langsOpen) ...[
          const SizedBox(height: 8),
          PRows(key: _langRows, children: [
            for (final l in languages)
              PRow(
                name: l.name,
                selected: s.lang == l.code,
                trailing: s.lang == l.code ? const Icon24(Icons24.tick) : null,
                onTap: () {
                  setState(() => _langsOpen = false);
                  s.setSignInLang(l.code);
                },
              ),
          ]),
        ],
      ]);
}
