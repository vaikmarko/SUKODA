import 'package:flutter/foundation.dart';

import 'api.dart';
import 'desk/desk_state.dart';
import 'languages.dart';
import 'session.dart';
import 'texts.dart';

enum Phase { loading, signedOut, desk, home, failed }

enum SignStep { email, code }

/// The app's one state: who is signed in, in which language, and the sign-in in progress.
/// Every decision is the server's; this only carries its answers to the screens, as the web pages do.
class AppState extends ChangeNotifier {
  AppState({
    required this.api,
    required this.store,
    required this.prefs,
    required this.texts,
    String? deviceZone,
    List<String> deviceLanguages = const [],
    DateTime Function()? clock,
  })  : clock = clock ?? DateTime.now,
        lang = firstLanguage(stored: prefs.getString(langKey), browser: deviceLanguages, timeZone: deviceZone) {
    email = prefs.getString(pendingKey) ?? '';
    step = email.isEmpty ? SignStep.email : SignStep.code;
    // Only the session in use: a late 401 for an earlier token (the logout's own) leaves a new sign-in alone
    api.onUnauthorized = (bearer) {
      if (bearer != api.token) return;
      // After a deletion whose answer was lost, the session the server ended is the account it deleted (plan osa 5d),
      // whichever call heard it: the load after it, the next press, a return from the background
      if (desk?.deleteUnsure ?? false) {
        accountDeleted();
      } else {
        _signedOut();
      }
    };
  }

  final Api api;
  final SessionStore store;
  final Prefs prefs;
  final Texts texts;
  final DateTime Function() clock;

  // The web's keys (public/app.js), so the two read alike
  static const langKey = 'sukoda_lang';
  static const pendingKey = 'sukoda_login_email';

  String lang;
  Phase phase = Phase.loading;
  String failText = '';

  /// The desk's GET /api/haldus/me and the home's GET /api/me: only in memory (Marko 10.12.2026, no data on disk)
  DeskState? desk;
  Map<String, dynamic>? homeData;

  /// The last auth/validate: a return from the background renews the session at most once a day, because every call
  /// writes the session and lastLoginAt
  DateTime? _validatedAt;

  SignStep step = SignStep.email;
  String email = '';
  String signError = '';

  /// A text key for a grey line over the sign-in field („Konto on kustutatud.“), until the next code is sent. A key,
  /// so a language chosen there turns it too
  String signNote = '';
  bool busy = false;

  String t(String key, [Map<String, String> vars = const {}]) => texts.get(key, lang, vars);

  /// The error line of a failed call: the server's own sentence in the reader's language, a 429 as errMany, a
  /// dropped connection as netFail, anything else as the screen's own sentence. A plain server string is never shown.
  String errorText(ApiResult r, String fallback) {
    if (r.offline) return t('shell.netFail');
    final own = pickLang(r.data['error'], lang);
    if (own != null) return own;
    return r.status == 429 ? t('shell.errMany') : fallback;
  }

  Future<void> start() async {
    phase = Phase.loading;
    notifyListeners();
    Session? session;
    try {
      session = await store.read();
    } on Exception {
      // A Keychain or Keystore the app cannot read holds no session it can use: sign in again
    }
    if (session == null) {
      phase = Phase.signedOut;
      notifyListeners();
      return;
    }
    api.token = session.token;
    await _open(session.desk, validate: true);
  }

  /// The desk renews this device's session once per start (auth/validate, 90 days): the web desk never does, so a
  /// housekeeper who opens the app no longer has to sign in again every 90 days. The home renews on GET /api/me.
  Future<void> _open(bool desk, {required bool validate}) async {
    if (desk) {
      if (validate) {
        final v = await api.post('/api/haldus/auth/validate', {'token': api.token});
        // 400 is a token the server cannot read: as gone as a 401
        if (v.status == 401 || v.status == 400) return _signedOut();
        if (!v.ok) return _failed(v);
        _validatedAt = clock();
      }
      final d = DeskState(api: api, lang: () => lang, t: t, clock: clock);
      final me = await d.load();
      if (me.status == 401) return _signedOut();
      if (!me.ok) return _failed(me);
      this.desk?.pause();
      this.desk = d;
      phase = Phase.desk;
    } else {
      final me = await api.get('/api/me');
      if (me.status == 401) return _signedOut();
      if (!me.ok) return _failed(me);
      homeData = me.data;
      phase = Phase.home;
    }
    notifyListeners();
  }

  /// Only a 401 ends the session. A timeout, a 429 or a server error keeps it and offers to try again.
  void _failed(ApiResult r) {
    failText = errorText(r, t('app.loadFail'));
    phase = Phase.failed;
    notifyListeners();
  }

  /// The screen changes at once, before the store is cleared: a 401 from any call ends the session in the same frame
  Future<void> _signedOut() async {
    if (phase == Phase.signedOut && api.token == null) return;
    api.token = null;
    desk?.pause();
    desk = null;
    _validatedAt = null;
    homeData = null;
    // verify removed the pending code, so a code step here would wait for a code that was never sent
    step = SignStep.email;
    phase = Phase.signedOut;
    notifyListeners();
    await store.clear();
  }

  // ---- Back from the background (AppLifecycleListener in main.dart) ----

  /// The desk counts its clock at once and reloads at most once a minute; the session is renewed at most once a day,
  /// as a cold start does. The home gets this in slice 6.
  Future<void> resumed() async {
    final d = desk;
    if (phase != Phase.desk || d == null) return;
    final at = _validatedAt;
    // During a deletion the server ends the sessions before it answers: the check is left to the next return, so
    // their 401 is heard only as the deletion (plan osa 5d)
    if ((at == null || clock().difference(at) >= const Duration(days: 1)) && d.busyId != 'delete') {
      final v = await api.post('/api/haldus/auth/validate', {'token': api.token});
      // A 401 has already signed out through Api.onUnauthorized
      if (v.status == 400) return _signedOut();
      if (v.ok) _validatedAt = clock();
      if (desk != d) return;
    }
    await d.resumed();
  }

  void paused() => desk?.pause();

  Future<void> retry() => start();

  // ---- Sign-in: e-mail → six-digit code, the flow of public/app.js ----

  Future<void> sendCode(String value) async {
    if (busy) return;
    final address = value.trim();
    signError = '';
    signNote = '';
    if (address.indexOf('@') < 1) {
      signError = t('shell.emailFail');
      notifyListeners();
      return;
    }
    email = address;
    busy = true;
    notifyListeners();
    try {
      final r = await api.post('/api/haldus/login/code', {'email': address});
      if (!r.ok) {
        signError = errorText(r, t('shell.mailFail'));
        return;
      }
      await prefs.setString(pendingKey, address);
      step = SignStep.code;
    } finally {
      // Whatever fails, the button comes back
      busy = false;
      notifyListeners();
    }
  }

  /// One verify at a time: the code filled in by the phone and a tap on „Sisene“ share this call. The server deletes
  /// a code when it is used, so a second request would only answer „Kood ei sobi“ over a sign-in that worked.
  Future<void> verify(String value) async {
    if (busy) return;
    final code = value.trim();
    signError = '';
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      signError = t('shell.codeFail');
      notifyListeners();
      return;
    }
    busy = true;
    notifyListeners();
    try {
      // No `app` field: one app opens the desk or the home by the answer's `desk` (haldus.js login/verify)
      final r = await api.post('/api/haldus/login/verify', {'email': email, 'code': code});
      final token = r.data['token'];
      if (!r.ok || token is! String || token.isEmpty) {
        signError = errorText(r, t('shell.codeFail'));
        return;
      }
      final desk = r.data['desk'] == true;
      try {
        await store.write(Session(token, desk: desk));
      } on Exception {
        // The server has spent the code: keep the session for this run, the next start asks to sign in again
      }
      await prefs.remove(pendingKey);
      api.token = token;
      phase = Phase.loading;
      notifyListeners();
      await _open(desk, validate: false);
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// „Saada uus kood“ goes back to the e-mail step with the address filled in, as on the web
  void backToEmail() {
    if (busy) return;
    signError = '';
    step = SignStep.email;
    notifyListeners();
  }

  // ---- Signed in ----

  /// Konto → Keel. The choice is the person's, so it goes to the server too and decides the language of their
  /// e-mails and pushes, as on the web. It stays on the phone when the call fails. The first guess is never sent.
  Future<void> setLang(String code) async {
    if (!languageCodes.contains(code)) return;
    lang = code;
    notifyListeners();
    await prefs.setString(langKey, code);
    if (phase == Phase.desk) {
      await api.post('/api/haldus/profile', {'lang': code});
    } else if (phase == Phase.home) {
      // A household member's choice changes the e-mail language of the whole home, as on the web (minu.html setPortalLang)
      await api.post('/api/me/lang', {'lang': code});
    }
  }

  /// The language picker of the sign-in screen: only this phone
  Future<void> setSignInLang(String code) async {
    if (!languageCodes.contains(code)) return;
    lang = code;
    notifyListeners();
    await prefs.setString(langKey, code);
  }

  /// Konto → Kustuta konto has deleted the account (plan osa 5d): the sign-in screen at once, with an empty address and
  /// „Konto on kustutatud.“ over the field. The server has ended every session, so no logout is sent (the web's
  /// logout(false)). The address goes before the screen changes: the sign-in screen reads it only when it opens.
  Future<void> accountDeleted() async {
    email = '';
    signNote = 'desk.deleteDone';
    final out = _signedOut();
    // Also when a 401 elsewhere signed out first
    notifyListeners();
    await Future.wait([out, prefs.remove(pendingKey)]);
  }

  /// „Logi välja“ ends this device's session on the server, desk or home (plan lõik 2); the other devices stay
  /// signed in. The token leaves the phone even when the server cannot be reached.
  Future<void> signOut() async {
    if (api.token != null) {
      // Not awaited: the web sends it with keepalive and does not wait either
      api.post('/api/haldus/logout').ignore();
    }
    email = '';
    await prefs.remove(pendingKey);
    await _signedOut();
  }
}
