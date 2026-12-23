import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart' show AppleLogoPainter;

import 'app_state.dart';
import 'desk/account.dart' show editableServices;
import 'identity.dart';
import 'languages.dart';
import 'signup.dart';
import 'theme.dart';
import 'widgets.dart';

/// Sisene: e-mail, then the six-digit code, as public/app.html and public/app.js. The view (desk or home) follows
/// the server's answer, so one screen serves both. „Oled koduhoidja?“ turns the e-mail step into Ava oma töölaud
/// (haldus.html:60–111, plan osa 5e), whose code step is this one. „Jätka Apple'iga“ and Google's stand over both; an
/// account neither a home nor a desk knows is asked who it is.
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

  /// The account's own address needs no field: the desk waits only for a name
  bool get _onlyName => s.linking && s.proven;
  bool get _filled => _name.text.trim().isNotEmpty && (_onlyName || _email.text.trim().isNotEmpty);

  Map<String, Object?> get _form => {'name': _name.text.trim(), 'services': [..._services], 'city': _city.text.trim()};

  Future<void> _continueWith(IdProvider provider) async {
    _unfill();
    await s.continueWith(provider, form: s.signup ? _form : null);
    _fill();
  }

  /// What the account told goes into the fields; what the person wrote stays
  void _fill() {
    if (!mounted || !s.linking) return;
    _email.text = s.email.isNotEmpty || !s.signup ? s.email : s.idEmail;
    if (_name.text.trim().isEmpty) _name.text = s.idName;
  }

  /// An account pressed by mistake leaves nothing behind: its name would open the next one's desk
  void _unfill() {
    if (_name.text == s.idName) _name.clear();
    if (_email.text == s.idEmail) _email.clear();
  }

  Future<void> _newDesk() async {
    await s.openNewDesk();
    _fill();
  }

  void _linkExisting() {
    _email.clear();
    s.linkExisting();
  }

  void _haveAccess() {
    // The account's own address has no desk: a code asked for it would never come
    if (s.linking) _unfill();
    s.openSignup(false);
  }

  void _forget() {
    _unfill();
    _email.clear();
    s.forgetProof();
  }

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
    if (s.step == SignStep.who) return _who();
    final code = s.step == SignStep.code;
    final signup = s.signup && !code;
    final t = s.t;
    // The buttons stand over the e-mail until one of them has an account waiting for its code or its name
    final buttons = code || s.linking ? const <Widget>[] : _identityButtons();
    // Over the buttons no title: they say it themselves (Marko 23.12.2026)
    final title = code
        ? t('shell.codeTitle')
        : signup
            ? t('desk.signupTitle')
            : (buttons.isEmpty ? t('shell.signTitle') : '');
    final lead = code
        ? t('shell.codeWhere', {'email': s.email})
        : signup
            // The web's signup has no lead under its title
            ? (s.linking ? t(s.proven ? 'app.idName' : 'app.idCheck') : '')
            : s.linking
                ? t('app.idLink')
                // With the buttons the lead would stand over them and speak of the field below
                : buttons.isNotEmpty
                    ? ''
                    : (s.email.isEmpty ? t('shell.signLead') : t('shell.signReady', {'email': s.email}));
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(pageSide, 24, pageSide, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Semantics(header: title.isEmpty, child: const WLogo()),
                const SizedBox(height: 24),
                if (title.isNotEmpty) Semantics(header: true, child: PTitle(title, Txt.homeTitle)),
                if (lead.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(lead, style: Txt.lead),
                ],
                if (!code && !signup && !s.linking && s.signNote.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Semantics(liveRegion: true, child: Text(t(s.signNote), style: Txt.small.copyWith(color: C.muted))),
                ],
                if (signup)
                  ..._signupFields(buttons)
                else ...[
                  ...buttons,
                  const SizedBox(height: 18),
                  Eyebrow(t(code ? 'shell.codeLabel' : 'shell.emailLabel')),
                  // .field-wrap 8 px, and the cells 16 px more (app-shell.css)
                  SizedBox(height: code ? 24 : 8),
                  if (code) _cells() else Semantics(label: t('shell.emailLabel'), child: _emailField()),
                ],
                // .err right under the field, then the line under it (app.html)
                if (!s.errorAtButtons) ..._error(),
                if (code) ...[
                  const SizedBox(height: 16),
                  Text(t('app.codeHelp'), style: Txt.small.copyWith(color: C.muted)),
                  const SizedBox(height: 4),
                  PLink(label: t('shell.newCode'), onPressed: s.busy ? null : _backToEmail),
                ] else if (signup) ...[
                  // haldus.html:109–111: the way back, the fields kept
                  const SizedBox(height: 12),
                  PLink(label: t('desk.haveAccess'), onPressed: s.busy ? null : _haveAccess),
                ] else if (s.linking) ...[
                  const SizedBox(height: 4),
                  PLink(label: t('app.back'), onPressed: s.busy ? null : _forget),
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
                // While a button over the e-mail works, this one only rests
                label: s.busy && s.pressed == null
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

  List<Widget> _error() => [
        if (s.signError.isNotEmpty) ...[
          const SizedBox(height: 12),
          Semantics(liveRegion: true, child: Text(s.signError, style: Txt.small.copyWith(color: C.err))),
        ],
      ];

  /// „Jätka Apple'iga“, „Jätka Google'iga“ and „või e-postiga“. Two equal buttons, against portal-html.mdc: neither Apple
  /// nor Google lets its own be the smaller one. The black button stays the screen's only one.
  List<Widget> _identityButtons() {
    final providers = s.identity?.providers ?? const [];
    if (providers.isEmpty) return const [];
    return [
      for (final (i, p) in providers.indexed) ...[
        SizedBox(height: i == 0 ? 18 : 10),
        _IdentityButton(
          provider: p,
          label: s.t(s.pressed == p ? 'shell.checking' : (p == IdProvider.apple ? 'app.withApple' : 'app.withGoogle')),
          onPressed: s.busy ? null : () => _continueWith(p),
        ),
      ],
      if (s.errorAtButtons) ..._error(),
      const SizedBox(height: 18),
      Center(child: Text(s.t('app.orEmail'), style: Txt.small.copyWith(color: C.muted))),
    ];
  }

  /// An Apple or Google account with no home and no desk yet: who is this? Two rows, a tap each, and no black button
  Widget _who() {
    final t = s.t;
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(pageSide, 24, pageSide, 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const WLogo(),
            const SizedBox(height: 24),
            Semantics(header: true, child: PTitle(t('app.whoTitle'), Txt.homeTitle)),
            const SizedBox(height: 10),
            Text(s.idEmail.isEmpty ? t('app.whoLeadHidden') : t('app.whoLead', {'email': s.idEmail}), style: Txt.lead),
            const SizedBox(height: 18),
            PRows(children: [
              PRow(
                name: t('app.whoNew'),
                meta: [t(s.busy ? 'desk.opening' : 'app.whoNewMeta')],
                trailing: const Icon24(Icons24.chevRight),
                onTap: s.busy ? null : _newDesk,
              ),
              PRow(
                name: t('app.whoHave'),
                meta: [t('app.whoHaveMeta')],
                trailing: const Icon24(Icons24.chevRight),
                onTap: s.busy ? null : _linkExisting,
              ),
            ]),
            ..._error(),
            const SizedBox(height: 12),
            PLink(label: t('app.back'), onPressed: s.busy ? null : _forget),
            // The first row makes an account
            const SizedBox(height: 16),
            PLegal(t: t),
          ]),
        ),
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
  /// The trades come first: „Jätka Apple'iga“ under them sends the choice along.
  List<Widget> _signupFields(List<Widget> buttons) {
    final t = s.t;
    return [
      // Outside Estonia the desk is a housekeeper's desk (lõik 5.1): no trade to pick
      if (zoneInEstonia(s.zone)) ...[
        const SizedBox(height: 18),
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
      ...buttons,
      const SizedBox(height: 18),
      Eyebrow(t('desk.nameLabel')),
      const SizedBox(height: 8),
      Semantics(
        label: t('desk.nameLabel'),
        child: _field(_name, keyboard: TextInputType.name, autofill: const [AutofillHints.name], hint: t('desk.namePh')),
      ),
      if (!_onlyName) ...[
        const SizedBox(height: 20),
        Eyebrow(t('desk.emailLabel')),
        const SizedBox(height: 8),
        Semantics(label: t('desk.emailLabel'), child: _emailField(action: TextInputAction.next, next: _cityFocus)),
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

/// White with a border, the maker's own mark unchanged, as high as the black button: the look Apple and Google allow
/// beside each other
class _IdentityButton extends StatelessWidget {
  const _IdentityButton({required this.provider, required this.label, this.onPressed});
  final IdProvider provider;
  final String label;
  final VoidCallback? onPressed;

  // Google's „G“ in its own colours (developers.google.com/identity/branding-guidelines)
  static const _google = '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">'
      '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
      '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
      '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
      '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
      '</svg>';

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: onPressed != null,
        child: Opacity(
          opacity: onPressed == null ? 0.4 : 1,
          child: Material(
            color: C.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.lineStrong)),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: onPressed,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 56, minWidth: double.infinity),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    if (provider == IdProvider.apple)
                      // Apple's mark sits a little high in its box, as in its own button
                      const Padding(
                        padding: EdgeInsets.only(bottom: 2),
                        child: SizedBox(width: 17, height: 21, child: CustomPaint(painter: AppleLogoPainter(color: C.black))),
                      )
                    else
                      SvgPicture.string(_google, width: 19, height: 19, excludeFromSemantics: true),
                    const SizedBox(width: 10),
                    Flexible(child: Text(label, style: Txt.go2, textAlign: TextAlign.center)),
                  ]),
                ),
              ),
            ),
          ),
        ),
      );
}
