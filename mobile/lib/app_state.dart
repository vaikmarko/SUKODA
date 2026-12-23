import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'desk/desk_state.dart';
import 'home/home_state.dart';
import 'identity.dart';
import 'languages.dart';
import 'push.dart';
import 'session.dart';
import 'texts.dart';

enum Phase { loading, signedOut, desk, home, failed }

/// `who`: an Apple or Google account with no home and no desk yet says who it is
enum SignStep { email, code, who }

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
    Messaging? messaging,
    this.identity,
  })  : clock = clock ?? DateTime.now,
        zone = deviceZone,
        lang = firstLanguage(stored: prefs.getString(langKey), browser: deviceLanguages, timeZone: deviceZone) {
    email = prefs.getString(pendingKey) ?? '';
    step = email.isEmpty ? SignStep.email : SignStep.code;
    if (messaging != null) connect(messaging);
    // Only the session in use: a late 401 for an earlier token (the logout's own) leaves a new sign-in alone
    api.onUnauthorized = (bearer) {
      if (bearer != api.token) return;
      // After a deletion whose answer was lost, the session the server ended is the account it deleted (plan osa 5d),
      // whichever call heard it: the load after it, the next press, a return from the background
      if (desk?.deleteUnsure ?? false) {
        accountDeleted();
      } else if (home?.endNote.isNotEmpty ?? false) {
        // The same for the home's handover and deletion, also while the request runs (HomeState.endNote, osa 7h1)
        accountDeleted(home!.endNote);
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

  /// „Jätka Apple'iga“ and „Jätka Google'iga“; null in a test that has none
  final Identity? identity;

  /// Null in a build without Firebase's values: no card and no notices
  Push? push;

  /// The view a tapped notice leads to; the shell of that view takes it once it is drawn
  final link = ValueNotifier<LinkTarget?>(null);

  /// Before [start], which registers the phone
  void connect(Messaging messaging) {
    push = Push(messaging: messaging, api: api, prefs: prefs);
    unawaited(messaging.firstTap().then((url) => url == null ? null : _tapped(url)).catchError((Object _) {}));
    messaging.onTap.listen(_tapped);
    // No banner over an open app (plan osa 8c, decision 8): the screen loads what the notice tells
    messaging.onNotice.listen((_) => unawaited(_reload()));
  }

  void _tapped(String url) => link.value = linkTarget(url);

  Future<void> _reload() async {
    await desk?.reload();
    await home?.reload();
  }

  // The web's keys (public/app.js), so the two read alike
  static const langKey = 'sukoda_lang';
  static const pendingKey = 'sukoda_login_email';

  /// The address of a signup that gets the price step after its code (haldus.html sukoda_signup_step, plan osa 5e)
  static const signupKey = 'sukoda_signup_step';

  /// The phone's time zone: a new desk shows its days and clocks in it, and in Estonia the signup offers the trades
  final String? zone;

  String lang;
  Phase phase = Phase.loading;
  String failText = '';

  /// The desk's GET /api/haldus/me and the home's GET /api/me with its extras: only in memory (Marko 10.12.2026, no
  /// data on disk)
  DeskState? desk;
  HomeState? home;

  /// The last auth/validate: a return from the background renews the session at most once a day, because every call
  /// writes the session and lastLoginAt
  DateTime? _validatedAt;

  SignStep step = SignStep.email;

  /// Ava oma töölaud in place of the e-mail step (plan osa 5e)
  bool signup = false;
  String email = '';
  String get signError => _signError;
  String _signError = '';
  set signError(String line) {
    _signError = line;
    errorAtButtons = false;
  }

  /// The error is of „Jätka Apple'iga“ or Google's and stands under them: under the form's fields nobody would see it
  bool errorAtButtons = false;

  /// A text key for a grey line over the sign-in field („Konto on kustutatud.“), until the next code is sent. A key,
  /// so a language chosen there turns it too
  String signNote = '';
  bool busy = false;

  /// The button at work, from its press until the server's answer
  IdProvider? pressed;

  /// What the phone's sheet gave, while its account still waits for a code, a name or „kes sa oled“. The code step sends
  /// it along (login/verify) and from then on the button alone opens the same place. Leaving these steps forgets it.
  Proof? _proof;
  bool get linking => _proof != null;

  /// The server takes the account's address without a code: the desk needs only a name
  bool proven = false;

  /// The account's own address, empty when Apple hides it, and its name
  String idEmail = '';
  String idName = '';

  /// The desk's or the home's country, for its words; none before the sign-in
  String? get _country => ((desk?.me['provider'] ?? home?.me['order']) as Map?)?['country'] as String?;

  String t(String key, [Map<String, String> vars = const {}]) => texts.get(key, lang, vars, _country);

  /// The error line of a failed call: the server's own sentence in the reader's language, a 429 as errMany, a
  /// dropped connection as netFail, anything else as the screen's own sentence. A plain server string is never shown.
  String errorText(ApiResult r, String fallback) {
    if (r.offline) return t('shell.netFail');
    final own = pickLang(r.data['error'], lang, _country);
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
      // A sign-out without a connection left its token to be deleted
      unawaited(push?.signedOut());
      return;
    }
    api.token = session.token;
    await _open(session.desk, validate: true);
  }

  /// The desk renews this device's session once per start (auth/validate, 90 days): the web desk never does, so a
  /// housekeeper who opens the app no longer has to sign in again every 90 days. Behind her day, not before it: two
  /// requests in a row kept a slow phone on the logo twice as long. The home renews on GET /api/me.
  Future<void> _open(bool desk, {required bool validate}) async {
    if (desk) {
      final d = DeskState(api: api, lang: () => lang, t: t, clock: clock);
      final me = await d.load();
      if (me.status == 401) return _signedOut();
      if (!me.ok) return _failed(me);
      // A signup's note, read once by the first desk that loads after it (haldus.html afterEntry after loadData): a
      // failed load keeps it for „Proovi uuesti“. Set before the desk is drawn, so DeskShell opens the step over Tööd.
      final signedUp = prefs.getString(signupKey);
      if (signedUp != null) {
        await prefs.remove(signupKey);
        d.pricingStep = signedUp == '${d.view.provider?['email'] ?? ''}'.toLowerCase() && d.view.isCleaningProvider;
      }
      this.desk?.pause();
      this.desk = d;
      phase = Phase.desk;
    } else {
      final me = await api.get('/api/me');
      if (me.status == 401) return _signedOut();
      if (!me.ok) return _failed(me);
      final h = HomeState(api: api, lang: () => lang, t: t, me: me.data, clock: clock);
      home = h;
      phase = Phase.home;
      // loadProfile starts loadExtras without waiting for it: the title and the next visit show before the extras come
      unawaited(h.loadExtras());
    }
    notifyListeners();
    unawaited(push?.signedIn(desk: desk));
    // After the desk is drawn: the renewal is not waited for on the screen
    if (desk && validate) await _renew();
  }

  /// A 401 has already signed out through Api.onUnauthorized; 400 is a token the server cannot read, as gone as a 401.
  /// Any other failure waits for the next return: the session still opens the desk.
  Future<void> _renew() async {
    final of = api.token;
    final v = await api.post('/api/haldus/auth/validate', {'token': of});
    if (api.token != of) return;
    if (v.status == 400) return _signedOut();
    if (v.ok) _validatedAt = clock();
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
    home = null;
    unawaited(push?.signedOut());
    _proof = null;
    unawaited(identity?.signOut().catchError((Object e) => debugPrint('sign-in sheet: $e')));
    // verify removed the pending code, so a code step here would wait for a code that was never sent
    step = SignStep.email;
    phase = Phase.signedOut;
    notifyListeners();
    await store.clear();
  }

  // ---- Back from the background (AppLifecycleListener in main.dart) ----

  /// The desk counts its clock at once and reloads at most once a minute; the session is renewed at most once a day,
  /// as a cold start does. The home loads again at most once a minute, and its GET /api/me renews its session.
  Future<void> resumed() async {
    // A registration or, after a sign-out without a connection, a deletion that has not gone through
    if (phase == Phase.desk || phase == Phase.home) unawaited(push?.signedIn(desk: phase == Phase.desk));
    if (phase == Phase.signedOut) unawaited(push?.signedOut());
    // „Proovi uuesti“ without the press: the connection is often back with the person
    if (phase == Phase.failed) return start();
    final h = home;
    if (phase == Phase.home && h != null) return h.resumed();
    final d = desk;
    if (phase != Phase.desk || d == null) return;
    final at = _validatedAt;
    // During a deletion the server ends the sessions before it answers: the check is left to the next return, so
    // their 401 is heard only as the deletion (plan osa 5d)
    if ((at == null || clock().difference(at) >= const Duration(days: 1)) && d.busyId != 'delete') unawaited(_renew());
    // Not after it: yesterday's list stood on the screen as today's until the renewal answered
    await d.resumed();
  }

  void paused() {
    desk?.pause();
  }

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
    busy = true;
    notifyListeners();
    try {
      await _mailCode(address);
    } finally {
      // Whatever fails, the button comes back
      busy = false;
      notifyListeners();
    }
  }

  Future<void> _mailCode(String address) async {
    email = address;
    step = SignStep.email;
    final r = await api.post('/api/haldus/login/code', {'email': address});
    if (!r.ok) {
      signError = errorText(r, t('shell.mailFail'));
      return;
    }
    await prefs.setString(pendingKey, address);
    step = SignStep.code;
  }

  /// One verify at a time: the code filled in by the phone and a tap on „Sisene“ share this call. The server deletes
  /// a code when it is used, so a second request would only answer „Kood ei sobi“ over a sign-in that worked.
  /// True: the server refused this code, so the cells empty for another; a lost connection keeps it for the next press.
  Future<bool> verify(String value) async {
    if (busy) return false;
    final code = value.trim();
    signError = '';
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      signError = t('shell.codeFail');
      notifyListeners();
      return false;
    }
    busy = true;
    notifyListeners();
    try {
      // No `app` field: one app opens the desk or the home by the answer's `desk` (haldus.js login/verify)
      final r = await api.post('/api/haldus/login/verify', {'email': email, 'code': code, 'identity': ?_proof?.body});
      final token = r.data['token'];
      if (!r.ok || token is! String || token.isEmpty) {
        signError = errorText(r, t('shell.codeFail'));
        return r.status == 401;
      }
      await _enter(token, desk: r.data['desk'] == true);
      return false;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> _enter(String token, {required bool desk}) async {
    try {
      await store.write(Session(token, desk: desk));
    } on Exception {
      // The server has spent the code: keep the session for this run, the next start asks to sign in again
    }
    await prefs.remove(pendingKey);
    api.token = token;
    // In: the signup is over, and a deleted account's line has had its turn
    signup = false;
    signNote = '';
    _proof = null;
    // A notice tapped while signed out was another session's
    link.value = null;
    phase = Phase.loading;
    notifyListeners();
    await _open(desk, validate: false);
  }

  // ---- „Jätka Apple'iga“ and „Jätka Google'iga“ (docs/plaanid/2026-12-23-apple-google-sisenemine.md) ----

  /// The phone's sheet, then the server's answer. `form`: what Ava oma töölaud holds, sent along to open the desk
  Future<void> continueWith(IdProvider provider, {Map<String, Object?>? form}) async {
    final id = identity;
    if (busy || id == null) return;
    signError = '';
    idEmail = idName = '';
    busy = true;
    pressed = provider;
    notifyListeners();
    try {
      final Proof? proof;
      try {
        proof = await id.ask(provider);
      } on Exception catch (e) {
        debugPrint('sign-in sheet: $e');
        signError = t('app.idFail');
        return;
      }
      // Closed by the person: the screen stays as it was, with no error
      if (proof != null) await _present(proof, form: form);
    } finally {
      errorAtButtons = signError.isNotEmpty && !linking && step == SignStep.email;
      busy = false;
      pressed = null;
      notifyListeners();
    }
  }

  Future<void> _present(Proof proof, {Map<String, Object?>? form}) async {
    final own = form == null || '${form['name'] ?? ''}'.trim().isNotEmpty ? form : {...form, 'name': proof.name};
    final r = await api.post('/api/haldus/login/identity', {
      ...proof.body,
      if (own != null) 'signup': {...own, 'lang': lang, 'timeZone': ?zone},
    });
    final token = r.data['token'];
    final address = '${r.data['email'] ?? ''}';
    if (r.ok && token is String && token.isNotEmpty) {
      if (own != null) await _notePrices(address.toLowerCase(), own['services'], existing: r.data['existing'] == true);
      email = '';
      return _enter(token, desk: r.data['desk'] == true);
    }
    if (r.ok && r.data['needCode'] == true) {
      _proof = proof;
      signup = false;
      return _mailCode(address);
    }
    // 400: a desk needs a name, and Apple tells it only the first time. The address itself was good
    final nameless = r.status == 400 && own != null;
    if (nameless || (r.ok && r.data['unknown'] == true)) {
      _proof = proof;
      proven = nameless || r.data['trusted'] == true;
      idEmail = r.data['hidden'] == true ? '' : address;
      final told = '${r.data['name'] ?? ''}'.trim();
      idName = told.isEmpty ? proof.name : told;
      email = '';
      if (nameless) signError = errorText(r, t('app.idFail'));
      step = own == null ? SignStep.who : SignStep.email;
      return;
    }
    signError = errorText(r, t('app.idFail'));
    // Refused, as one that has lapsed on „kes sa oled“: back to the buttons. A lost connection there keeps it.
    if (r.status == 401) {
      _proof = null;
      step = SignStep.email;
    }
  }

  /// „Olen koduhoidja“: the desk opens at once. Without a name, or with an address only a code can prove, the form asks
  Future<void> openNewDesk() async {
    final proof = _proof;
    if (busy || proof == null) return;
    signError = '';
    if (!proven || idName.isEmpty) {
      signup = true;
      step = SignStep.email;
      notifyListeners();
      return;
    }
    await _openDeskWith(proof, {'name': idName, 'services': const ['cleaning']});
  }

  Future<void> _openDeskWith(Proof proof, Map<String, Object?> form) async {
    busy = true;
    notifyListeners();
    try {
      await _present(proof, form: form);
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// „Mul on juba kodu või töölaud“: its e-mail and one code, which links the account to it
  void linkExisting() {
    if (busy) return;
    signError = '';
    step = SignStep.email;
    notifyListeners();
  }

  /// „Tagasi“ from „kes sa oled“ and from its e-mail step: the buttons again, the account forgotten
  void forgetProof() {
    if (busy) return;
    _proof = null;
    signup = false;
    signError = '';
    step = SignStep.email;
    notifyListeners();
  }

  /// The price step after a cleaner's new desk. An address that already has a desk gets an ordinary sign-in, not the
  /// price step (haldus.html:2089). A desk this phone's signup made is no old desk: its resend after 45 s, answered
  /// `existing`, keeps the step.
  Future<void> _notePrices(String address, Object? services, {required bool existing}) async {
    if (services is List && services.contains('cleaning') && (!existing || prefs.getString(signupKey) == address)) {
      await prefs.setString(signupKey, address);
    } else {
      await prefs.remove(signupKey);
    }
  }

  /// „Oled koduhoidja? Ava tasuta töölaud“ and back: the fields stay, the error line goes, as the web's toggle
  void openSignup(bool on) {
    if (busy) return;
    signError = '';
    // signNote stays, hidden on the form: a new note builds the screen anew (main.dart) and would empty the fields
    signup = on;
    notifyListeners();
  }

  /// Ava oma töölaud (haldus.html signup): the server makes the desk and mails a code, the sign-in code step opens it.
  /// The form sends no plan, no price and no links' codes: the app sells nothing (3.1.3(f)) and opens no links before
  /// lõik 8.
  Future<void> signUp({required String name, required String value, required List<String> services, required String city}) async {
    // The button rests until both are there; the keyboard's key on Piirkond sends without it (haldus.html:2080)
    if (busy || name.trim().isEmpty) return;
    final proof = _proof;
    if (proof != null && proven) {
      signError = '';
      return _openDeskWith(proof, {'name': name.trim(), 'services': services, 'city': city.trim()});
    }
    if (value.trim().isEmpty) return;
    final address = value.trim().toLowerCase();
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
      final r = await api.post('/api/haldus/signup', {
        'name': name.trim(),
        'email': address,
        'services': services,
        'city': city.trim(),
        'lang': lang,
        if (zone != null) 'timeZone': zone,
      });
      if (!r.ok) {
        signError = errorText(r, t('desk.signupFailed'));
        return;
      }
      await _notePrices(address, services, existing: r.data['existing'] == true);
      await prefs.setString(pendingKey, address);
      // Still the signup: „Saada uus kood“ goes back to its form (haldus.html:46), not to login/code
      step = SignStep.code;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// „Saada uus kood“ goes back to the e-mail step with the address filled in, as on the web; after a signup, to
  /// its form with what was written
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
      // Then the extras again, so the services and their names come in the new language
      await home?.loadExtras();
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
  /// logout(false)). The address goes before the screen changes: the sign-in screen reads it only when it opens. The
  /// home's handover and deletion come the same way with their own line (`note`, osa 7h1).
  Future<void> accountDeleted([String note = 'desk.deleteDone']) async {
    email = '';
    signNote = note;
    final out = _signedOut();
    // Also when a 401 elsewhere signed out first
    notifyListeners();
    await Future.wait([out, prefs.remove(pendingKey)]);
  }

  /// „Ava see kodu“ (osa 7h2): the new home's session takes this one's place and the home opens on Kodu, as the web's
  /// location.reload(). Only while `from` is the open home: a sign-out or a 401 during the request keeps its screen.
  /// The old session stays valid on the server until it lapses, as on the web (Otsus 1 of osa 7h2)
  Future<void> openHome(HomeState from, String id) async {
    final token = await from.openHome(id);
    if (token == null || !identical(home, from)) return;
    from.close();
    push?.leaveHome();
    api.token = token;
    phase = Phase.loading;
    notifyListeners();
    try {
      await store.write(Session(token, desk: false));
    } on Exception {
      // This run keeps the new home; the next start opens the one stored before
    }
    await _open(false, validate: false);
  }

  /// The end a home's own screen heard from its answer (osa 7h1): only while that home is open, or the sign-in screen
  /// waits for an address, so a session opened in the meantime stays and the line follows the server's last word
  Future<void> homeEnded(HomeState from, String note) async {
    if (identical(home, from) || (home == null && phase == Phase.signedOut && step == SignStep.email)) await accountDeleted(note);
  }

  /// „Logi välja“ ends this device's session on the server, desk or home (plan lõik 2); the other devices stay
  /// signed in. The token leaves the phone even when the server cannot be reached.
  Future<void> signOut() async {
    if (api.token != null) {
      // Not awaited: the web sends it with keepalive and does not wait either
      final phone = push?.token;
      api.post('/api/haldus/logout', {'pushToken': ?phone}).ignore();
    }
    email = '';
    await prefs.remove(pendingKey);
    await _signedOut();
  }
}
