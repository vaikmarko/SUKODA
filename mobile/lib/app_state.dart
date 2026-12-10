import 'package:flutter/foundation.dart';

import 'api.dart';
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
  }) : lang = firstLanguage(stored: prefs.getString(langKey), browser: deviceLanguages, timeZone: deviceZone) {
    email = prefs.getString(pendingKey) ?? '';
    step = email.isEmpty ? SignStep.email : SignStep.code;
  }

  final Api api;
  final SessionStore store;
  final Prefs prefs;
  final Texts texts;

  // The web's keys (public/app.js), so the two read alike
  static const langKey = 'sukoda_lang';
  static const pendingKey = 'sukoda_login_email';

  String lang;
  Phase phase = Phase.loading;
  String failText = '';

  /// GET /api/haldus/me for the desk, GET /api/me for the home: only in memory (Marko 10.12.2026, no data on disk)
  Map<String, dynamic>? deskData;
  Map<String, dynamic>? homeData;

  SignStep step = SignStep.email;
  String email = '';
  String signError = '';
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
      }
      final me = await api.get('/api/haldus/me');
      if (me.status == 401) return _signedOut();
      if (!me.ok) return _failed(me);
      deskData = me.data;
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

  Future<void> _signedOut() async {
    await store.clear();
    api.token = null;
    deskData = null;
    homeData = null;
    step = email.isEmpty ? SignStep.email : SignStep.code;
    phase = Phase.signedOut;
    notifyListeners();
  }

  Future<void> retry() => start();

  // ---- Sign-in: e-mail → six-digit code, the flow of public/app.js ----

  Future<void> sendCode(String value) async {
    if (busy) return;
    final address = value.trim();
    signError = '';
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

  /// „Logi välja“. The desk ends this device's session on the server; the home has no such call yet (plan lõik 2),
  /// so its token leaves the phone as on the web. The token goes even when the server cannot be reached.
  Future<void> signOut() async {
    if (phase == Phase.desk && api.token != null) {
      // Not awaited: the web sends it with keepalive and does not wait either
      api.post('/api/haldus/logout').ignore();
    }
    email = '';
    await prefs.remove(pendingKey);
    await _signedOut();
  }
}
