import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'app_state.dart';
import 'desk/account.dart' show editableServices;
import 'languages.dart';
import 'signup.dart';
import 'theme.dart';
import 'widgets.dart';

/// Sisene: e-mail, then the six-digit code, as public/app.html and public/app.js. The view (desk or home) follows
/// the server's answer, so one screen serves both. „Oled koduhoidja?“ turns the e-mail step into Ava oma töölaud
/// (haldus.html:60–111, plan osa 5e), whose code step is this one.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.state});
  final AppState state;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  late final _email = TextEditingController(text: widget.state.email);
  final _code = TextEditingController();
  final _name = TextEditingController();
  final _city = TextEditingController();

  /// The signup's trades (haldus.html signupForm.services): Koristus to start with
  final _services = ['cleaning'];
  final _codeFocus = FocusNode();
  final _cityFocus = FocusNode();
  final _langRows = GlobalKey();
  bool _langsOpen = false;

  AppState get s => widget.state;

  @override
  void initState() {
    super.initState();
    _codeFocus.addListener(() => setState(() {}));
    // The signup's button rests until the name and the address are there
    _name.addListener(_changed);
    _email.addListener(_changed);
  }

  void _changed() => setState(() {});

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _name.dispose();
    _city.dispose();
    _codeFocus.dispose();
    _cityFocus.dispose();
    super.dispose();
  }

  void _primary() => s.step == SignStep.code
      ? _verify(_code.text)
      : s.signup
          ? s.signUp(name: _name.text, value: _email.text, services: [..._services], city: _city.text)
          : s.sendCode(_email.text);

  bool get _filled => _name.text.trim().isNotEmpty && _email.text.trim().isNotEmpty;

  void _backToEmail() {
    _code.clear();
    s.backToEmail();
  }

  /// The sixth digit sends the code: the code the phone fills in from the e-mail signs in without another tap
  void _codeChanged(String value) {
    setState(() {});
    if (value.length == 6) _verify(value);
  }

  Future<void> _verify(String value) async {
    if (!await s.verify(value) || !mounted) return;
    setState(_code.clear);
    _codeFocus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final code = s.step == SignStep.code;
    final signup = s.signup && !code;
    final t = s.t;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(pageSide, 24, pageSide, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const WLogo(),
                const SizedBox(height: 24),
                Semantics(
                  header: true,
                  child: PTitle(t(code ? 'shell.codeTitle' : (signup ? 'desk.signupTitle' : 'shell.signTitle')), Txt.homeTitle),
                ),
                // The web's signup has no lead under its title
                if (!signup) ...[
                  const SizedBox(height: 10),
                  Text(
                    code
                        ? t('shell.codeWhere', {'email': s.email})
                        : (s.email.isEmpty ? t('shell.signLead') : t('shell.signReady', {'email': s.email})),
                    style: Txt.lead,
                  ),
                ],
                if (!code && !signup && s.signNote.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Semantics(liveRegion: true, child: Text(t(s.signNote), style: Txt.small.copyWith(color: C.muted))),
                ],
                if (signup)
                  ..._signupFields()
                else ...[
                  const SizedBox(height: 18),
                  Eyebrow(t(code ? 'shell.codeLabel' : 'shell.emailLabel')),
                  // .field-wrap 8 px, and the cells 16 px more (app-shell.css)
                  SizedBox(height: code ? 24 : 8),
                  if (code) _cells() else Semantics(label: t('shell.emailLabel'), child: _emailField()),
                ],
                // .err right under the field, then the line under it (app.html)
                if (s.signError.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Semantics(liveRegion: true, child: Text(s.signError, style: Txt.small.copyWith(color: C.err))),
                ],
                if (code) ...[
                  const SizedBox(height: 16),
                  Text(t('app.codeHelp'), style: Txt.small.copyWith(color: C.muted)),
                  const SizedBox(height: 4),
                  PLink(label: t('shell.newCode'), onPressed: s.busy ? null : _backToEmail),
                ] else if (signup) ...[
                  // haldus.html:109–111: the way back, the fields kept
                  const SizedBox(height: 12),
                  PLink(label: t('desk.haveAccess'), onPressed: s.busy ? null : () => s.openSignup(false)),
                ] else ...[
                  const SizedBox(height: 4),
                  _signupLine(),
                ],
                const SizedBox(height: 16),
                _languages(),
                if (!code) PLegal(t: t),
              ]),
            ),
          ),
          // .actions on a phone: a white bar fixed at the bottom, above the keyboard
          Container(
            width: double.infinity,
            decoration: const BoxDecoration(color: C.white, border: Border(top: BorderSide(color: C.line))),
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, bottom > 24 ? bottom : 24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              PGo(
                label: s.busy
                    ? t(code ? 'shell.checking' : (signup ? 'desk.opening' : 'shell.sending'))
                    : t(code
                        ? 'shell.enter'
                        : signup
                            // Koristus goes on to its prices after the code (haldus.html:105)
                            ? (_services.contains('cleaning') ? 'desk.nextPrices' : 'desk.openDesk')
                            : 'shell.sendCode'),
                onPressed: s.busy || (signup && !_filled) ? null : _primary,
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

  /// The signup's e-mail is the middle field: the keyboard's key goes on to Piirkond
  Widget _emailField({TextInputAction action = TextInputAction.send, FocusNode? next}) => _field(
        _email,
        keyboard: TextInputType.emailAddress,
        autofill: const [AutofillHints.email, AutofillHints.username],
        action: action,
        next: next,
        plain: true,
      );

  /// The shell's .field (app-shell.css): a name or a place gets its capital letters and the phone's suggestions, an
  /// address none
  Widget _field(
    TextEditingController controller, {
    required TextInputType keyboard,
    required List<String> autofill,
    TextInputAction action = TextInputAction.next,
    int maxLength = 120,
    String? hint,
    bool plain = false,
    FocusNode? focus,
    FocusNode? next,
  }) =>
      TextField(
        controller: controller,
        focusNode: focus,
        keyboardType: keyboard,
        autofillHints: autofill,
        autocorrect: !plain,
        enableSuggestions: !plain,
        textCapitalization: plain ? TextCapitalization.none : TextCapitalization.words,
        textInputAction: action,
        maxLength: maxLength,
        // The open keyboard lifts the bottom button above Piirkond, and the order on screen would take the key there
        onEditingComplete: next == null
            ? null
            : () {
                controller.clearComposing();
                next.requestFocus();
              },
        onSubmitted: action == TextInputAction.next ? null : (_) => _primary(),
        style: sans(16, height: 1.5),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: sans(16, color: C.muted),
          counterText: '',
          filled: true,
          fillColor: C.white,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.lineStrong)),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.accent)),
        ),
      );

  /// Ava oma töölaud's fields (haldus.html:60–80): name, e-mail, in Estonia the trades, the area. No plan, no price
  /// and no currency: the app sells nothing (3.1.3(f)). Its own service is added on the price step that follows.
  List<Widget> _signupFields() {
    final t = s.t;
    return [
      const SizedBox(height: 18),
      Eyebrow(t('desk.nameLabel')),
      const SizedBox(height: 8),
      Semantics(
        label: t('desk.nameLabel'),
        child: _field(_name, keyboard: TextInputType.name, autofill: const [AutofillHints.name], hint: t('desk.namePh')),
      ),
      const SizedBox(height: 20),
      Eyebrow(t('desk.emailLabel')),
      const SizedBox(height: 8),
      Semantics(label: t('desk.emailLabel'), child: _emailField(action: TextInputAction.next, next: _cityFocus)),
      // Outside Estonia the desk is a housekeeper's desk (lõik 5.1): no trade to pick
      if (zoneInEstonia(s.zone)) ...[
        const SizedBox(height: 20),
        Eyebrow(t('desk.offerLabel')),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final (id, key) in editableServices)
            PPill(
              label: t(key),
              on: _services.contains(id),
              onTap: s.busy ? null : () => setState(() => toggleTrade(_services, id)),
            ),
        ]),
      ],
      const SizedBox(height: 20),
      Eyebrow(t('desk.areaLabel')),
      const SizedBox(height: 8),
      Semantics(
        label: t('desk.areaLabel'),
        child: _field(
          _city,
          focus: _cityFocus,
          keyboard: TextInputType.text,
          autofill: const [AutofillHints.addressCity],
          action: TextInputAction.send,
          maxLength: 80,
          hint: t('desk.areaPh'),
        ),
      ),
    ];
  }

  /// .card-line (app.html): „Oled koduhoidja? Ava tasuta töölaud“, the whole line one place to tap
  Widget _signupLine() {
    final line = s.t('shell.deskSignupLine');
    final link = s.t('shell.deskSignupLink');
    final open = s.busy ? null : () => s.openSignup(true);
    return Semantics(
      link: true,
      label: '$line $link',
      excludeSemantics: true,
      onTap: open,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: open,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Text.rich(
              TextSpan(children: [
                TextSpan(text: '$line '),
                TextSpan(text: link, style: const TextStyle(color: C.black, decoration: TextDecoration.underline)),
              ]),
              style: sans(14, height: 1.45),
            ),
          ),
        ),
      ),
    );
  }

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
