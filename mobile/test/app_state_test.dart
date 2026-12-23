import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/home/home_state.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

const deskMe = {'provider': {'name': 'Mari Maasikas'}, 'customers': [], 'bookings': []};
const homeMe = {'order': {'id': 'o1'}};

/// Answers /api/me with 401 once set: the session ended on the server
var endedOnServer = false;

/// A home that counts its pauses (osa 7g)
class _PausedHome extends HomeState {
  _PausedHome(AppState s) : super(api: s.api, lang: () => s.lang, t: s.t, me: homeMe);
  int pauses = 0;

  @override
  void pause() {
    pauses++;
    super.pause();
  }
}
final session = 'a' * 40;

void main() {
  test('every signed-in request carries X-Sukoda-App and the bearer token', () async {
    final rig = Rig(
      session: Session(session, desk: true),
      answer: (req) async => req.url.path == '/api/haldus/me' ? json(200, deskMe) : json(200, {'token': session}),
    );
    await rig.state.start();
    await rig.state.setLang('ru');
    expect(rig.paths, ['GET /api/haldus/me', 'POST /api/haldus/auth/validate', 'POST /api/haldus/profile']);
    for (final c in rig.calls) {
      expect(c.headers['X-Sukoda-App'], 'ios', reason: c.url.path);
      expect(c.headers['Authorization'], 'Bearer $session', reason: c.url.path);
      expect(c.url.host, 'sukoda.test');
    }
    expect(rig.calls[1].headers['Content-Type'], startsWith('application/json'));
    expect(rig.body(1), {'token': session});
  });

  test('a sign-in request carries X-Sukoda-App and no bearer', () async {
    final rig = Rig(answer: (_) async => json(200, {'sent': true}));
    await rig.state.start();
    await rig.state.sendCode(' kodu@example.test ');
    expect(rig.paths, ['POST /api/haldus/login/code']);
    expect(rig.calls[0].headers['X-Sukoda-App'], 'ios');
    expect(rig.calls[0].headers.containsKey('Authorization'), isFalse);
    expect(rig.body(0), {'email': 'kodu@example.test'});
    expect(rig.state.step, SignStep.code);
    expect(rig.prefs.values[AppState.pendingKey], 'kodu@example.test', reason: 'the e-mail waits for its code across a restart');
  });

  test('verify sends no app field and opens the desk when desk is true, the home otherwise', () async {
    for (final desk in [true, false]) {
      final rig = Rig(
        prefs: {AppState.pendingKey: 'kodu@example.test'},
        answer: (req) async => switch (req.url.path) {
          '/api/haldus/login/verify' => json(200, {'token': session, 'desk': desk}),
          '/api/haldus/me' => json(200, deskMe),
          '/api/me' => json(200, homeMe),
          _ => json(404, {}),
        },
      );
      await rig.state.start();
      expect(rig.state.step, SignStep.code);
      await rig.state.verify('123456');
      expect(rig.body(0), {'email': 'kodu@example.test', 'code': '123456'});
      expect(rig.state.phase, desk ? Phase.desk : Phase.home);
      expect(rig.paths, contains(desk ? 'GET /api/haldus/me' : 'GET /api/me'));
      expect(rig.paths, isNot(contains('POST /api/haldus/auth/validate')), reason: 'a new session needs no renewal');
      expect(rig.store.session?.token, session);
      expect(rig.store.session?.desk, desk);
      expect(rig.prefs.values.containsKey(AppState.pendingKey), isFalse);
    }
  });

  test('one verify in flight: a second tap or the autofill sends nothing', () async {
    final reply = Completer<http.Response>();
    final rig = Rig(
      prefs: {AppState.pendingKey: 'kodu@example.test'},
      answer: (req) => req.url.path == '/api/haldus/login/verify' ? reply.future : Future.value(json(200, homeMe)),
    );
    await rig.state.start();
    final first = rig.state.verify('123456');
    await rig.state.verify('123456');
    await rig.state.sendCode('kodu@example.test');
    expect(rig.state.busy, isTrue);
    reply.complete(json(200, {'token': session, 'desk': false}));
    await first;
    expect(rig.paths.where((p) => p == 'POST /api/haldus/login/verify').length, 1);
    expect(rig.paths, isNot(contains('POST /api/haldus/login/code')));
    expect(rig.state.phase, Phase.home);
  });

  group('error texts follow the web table', () {
    Future<String> emailStep(http.Response Function() answer, {String lang = 'et'}) async {
      final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => answer());
      await rig.state.start();
      await rig.state.sendCode('kodu@example.test');
      expect(rig.state.step, SignStep.email, reason: 'a failed send stays on the e-mail step');
      expect(rig.state.busy, isFalse, reason: 'the person can try again');
      return rig.state.signError;
    }

    Future<String> codeStep(Future<http.Response> Function() answer, {String lang = 'et'}) async {
      final rig = Rig(prefs: {AppState.langKey: lang, AppState.pendingKey: 'kodu@example.test'}, answer: (_) => answer());
      await rig.state.start();
      await rig.state.verify('123456');
      expect(rig.state.step, SignStep.code);
      expect(rig.store.session, isNull);
      expect(rig.state.busy, isFalse, reason: 'the person can type the code again');
      return rig.state.signError;
    }

    test('429 with a plain string says too many attempts in the reader\'s language', () async {
      http.Response limited() => json(429, {'error': 'Too many requests. Please try again later.'});
      expect(await emailStep(limited), 'Liiga palju katseid. Proovi mõne minuti pärast uuesti.');
      expect(await codeStep(() async => limited(), lang: 'en'), 'Too many attempts. Try again in a few minutes.');
    });

    test('a 429 that carries the server\'s own sentence keeps it', () async {
      http.Response own() => json(429, {'error': {'et': 'Oota minut.', 'en': 'Wait a minute.', 'ru': 'Подождите минуту.'}});
      expect(await emailStep(own, lang: 'ru'), 'Подождите минуту.');
    });

    test('a lost connection or a timeout is named as one, never as a wrong code', () async {
      expect(await codeStep(() => Future.error(http.ClientException('down'))), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
      expect(await codeStep(() => Future.error(TimeoutException('45 s')), lang: 'ru'), 'Нет соединения. Проверьте сеть и попробуйте снова.');
      // package:http wraps only some socket errors: a hotel Wi-Fi login page or a wrong phone clock fails TLS
      expect(await codeStep(() => Future.error(const HandshakeException('cert'))), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
      expect(await emailStep(() => throw const SocketException('reset')), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    });

    test('the server\'s own sentence is shown, a plain refusal gets the screen\'s sentence', () async {
      http.Response own() => json(400, {'error': {'et': 'Sisesta e-posti aadress.', 'en': 'Enter your e-mail address.', 'ru': 'Введите адрес эл. почты.'}});
      expect(await emailStep(own, lang: 'en'), 'Enter your e-mail address.');
      expect(await codeStep(() async => json(400, {'error': 'Invalid code'})), 'Kood ei sobi. Kontrolli kirja või küsi uus.');
      expect(await emailStep(() => http.Response('<html>502</html>', 502)), 'Kirja ei õnnestunud saata. Proovi uuesti.');
    });

    test('a wrong e-mail or code shape is caught before any request', () async {
      final rig = Rig(answer: (_) async => json(500, {}));
      await rig.state.start();
      await rig.state.sendCode('kodu');
      expect(rig.state.signError, 'Kirjuta oma e-posti aadress.');
      rig.state.email = 'kodu@example.test';
      rig.state.step = SignStep.code;
      await rig.state.verify('12a456');
      expect(rig.state.signError, 'Kood ei sobi. Kontrolli kirja või küsi uus.');
      expect(rig.calls, isEmpty);
    });
  });

  test('a stored desk session calls auth/validate once and opens the desk', () async {
    final rig = Rig(
      session: Session(session, desk: true),
      answer: (req) async => req.url.path == '/api/haldus/me' ? json(200, deskMe) : json(200, {'token': session}),
    );
    await rig.state.start();
    expect(rig.paths, ['GET /api/haldus/me', 'POST /api/haldus/auth/validate']);
    expect(rig.state.phase, Phase.desk);
    expect(rig.state.desk?.me['provider'], {'name': 'Mari Maasikas'});
  });

  test('a stored home session opens the home, and its extras follow without holding it', () async {
    final extras = Completer<http.Response>();
    final rig = Rig(
      session: Session(session, desk: false),
      answer: (req) => req.url.path == '/api/me/extras' ? extras.future : Future.value(json(200, homeMe)),
    );
    // loadProfile does not wait for loadExtras: the title and the next visit show before the extras come
    await rig.state.start();
    expect(rig.state.phase, Phase.home);
    await settle();
    expect(rig.paths, ['GET /api/me', 'GET /api/me/extras']);
    expect(rig.calls.last.url.queryParameters['lang'], rig.state.lang);
    expect(rig.state.home?.extras, isNull);
    extras.complete(json(200, {'requests': [], 'away': []}));
    await settle();
    expect(rig.state.home?.extras, {'requests': [], 'away': []});
  });

  test('back from the background the home reads the app\'s clock and loads at most once a minute', () async {
    final clock = TestClock(DateTime.utc(2026, 12, 11, 8));
    final rig = Rig(
      session: Session(session, desk: false),
      clock: clock.call,
      answer: (req) async => json(200, req.url.path == '/api/me/extras' ? {'requests': [], 'away': []} : homeMe),
    );
    await rig.state.start();
    await settle();
    int loads() => rig.paths.where((p) => p == 'GET /api/me').length;
    expect(loads(), 1);
    clock.at = clock.at.add(const Duration(seconds: 30));
    await rig.state.resumed();
    expect(loads(), 1);
    expect(rig.state.home!.view.now, clock.at);
    clock.at = clock.at.add(const Duration(seconds: 31));
    await rig.state.resumed();
    await settle();
    expect(loads(), 2);
  });

  test('to the background or signed out, the home stops what it runs behind the person (a payment\'s retries, osa 7g)', () async {
    final rig = Rig(
      session: Session(session, desk: false),
      answer: (req) async => req.url.path == '/api/me' && endedOnServer ? json(401, {'error': 'Unauthorized'}) : json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe),
    );
    await rig.state.start();
    await settle();
    final home = _PausedHome(rig.state);
    rig.state.home = home;
    rig.state.paused();
    expect(home.pauses, 1);
    endedOnServer = true;
    await home.reload();
    await settle();
    expect(rig.state.phase, Phase.signedOut);
    expect(home.pauses, 2, reason: 'the sign-out pauses the home it drops');
  });

  test('a 401 or a validate 400 removes the token and shows sign-in', () async {
    for (final (desk, path, status) in [(true, '/api/haldus/auth/validate', 400), (true, '/api/haldus/auth/validate', 401), (true, '/api/haldus/me', 401), (false, '/api/me', 401)]) {
      final rig = Rig(
        session: Session(session, desk: desk),
        answer: (req) async => req.url.path == path ? json(status, {'error': 'Unauthorized'}) : json(200, deskMe),
      );
      await rig.state.start();
      expect(rig.state.phase, Phase.signedOut, reason: '$path $status');
      expect(rig.store.session, isNull, reason: '$path $status');
      expect(rig.api.token, isNull);
    }
  });

  // Konto → Kustuta konto (plan osa 5d): only postCode reads a 401 with a sentence as the code's answer
  test('postCode keeps the session on a 401 with a sentence; a bare 401, or post with a sentence, ends it', () async {
    const sentence = {'error': {'et': 'Kood ei kehti.', 'en': 'The code is not valid.'}};
    for (final (code, body, ends) in [(true, sentence, false), (true, {'error': 'Unauthorized'}, true), (false, sentence, true), (true, null, true)]) {
      final rig = Rig(
        session: Session(session, desk: true),
        // null: a 401 with no JSON, as a proxy in between can give
        answer: (req) async => req.url.path == '/api/haldus/account/delete' ? (body == null ? http.Response('<html>401</html>', 401) : json(401, body)) : json(200, deskMe),
      );
      await rig.state.start();
      expect(rig.state.phase, Phase.desk);
      code ? await rig.api.postCode('/api/haldus/account/delete', {'code': '111111'}) : await rig.api.post('/api/haldus/account/delete', {'code': '111111'});
      expect(rig.state.phase == Phase.signedOut, ends, reason: '$code $body');
      expect(rig.store.session == null, ends, reason: '$code $body');
    }
  });

  test('after a lost deletion a good load keeps the doubt, and a 401 is the deleted account: the line, no address, no logout', () async {
    var gone = false;
    final rig = Rig(
      session: Session(session, desk: true),
      prefs: {AppState.pendingKey: 'mari@example.com'},
      answer: (req) async => gone ? json(401, {'error': 'Unauthorized'}) : json(200, deskMe),
    );
    await rig.state.start();
    final desk = rig.state.desk!..deleteUnsure = true;
    // The server ends the sessions last: a load can find the account while it is being deleted
    await desk.load();
    expect(desk.deleteUnsure, isTrue);
    gone = true;
    await desk.load();
    await settle();
    expect(rig.state.phase, Phase.signedOut);
    expect(rig.state.signNote, 'desk.deleteDone');
    expect([rig.state.email, rig.state.step], ['', SignStep.email]);
    expect(rig.prefs.values[AppState.pendingKey], isNull);
    expect(rig.store.session, isNull);
    expect(rig.paths, isNot(contains('POST /api/haldus/logout')));
    // Without the doubt a 401 is the plain sign-out it always was
    gone = false;
    final plain = Rig(session: Session(session, desk: true), answer: (req) async => req.url.path == '/api/haldus/me' && gone ? json(401, {'error': 'Unauthorized'}) : json(200, deskMe));
    await plain.state.start();
    gone = true;
    await plain.state.desk!.load();
    expect([plain.state.phase, plain.state.signNote], [Phase.signedOut, '']);
    // Signed out by a 401 elsewhere first, then the deletion's 200: the line still reaches the screen
    var told = 0;
    plain.state.addListener(() => told++);
    await plain.state.accountDeleted();
    expect([plain.state.signNote, plain.state.email, told > 0], ['desk.deleteDone', '', true]);
  });

  test('osa 7h1: a 401 while a handover or a deletion runs, or after its lost answer, is its end: its line, no address, no logout', () async {
    for (final (path, note) in [('/api/me/handover', 'home.handoverSent'), ('/api/haldus/account/delete', 'home.deleteDone')]) {
      var gone = false;
      final held = Completer<http.Response>();
      final rig = Rig(
        session: Session(session, desk: false),
        prefs: {AppState.pendingKey: 'mari@example.com'},
        answer: (req) {
          if (req.url.path == path) return held.future;
          if (gone) return Future.value(json(401, {'error': 'Unauthorized'}));
          return Future.value(json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe));
        },
      );
      await rig.state.start();
      await settle();
      final home = rig.state.home!;
      final run = path == '/api/me/handover' ? home.handOver('Uus Omanik', 'uus@example.test') : home.deleteAccount('123456');
      await settle();
      // The server ends the sessions before it answers (haldus.js:6398, :3977): a load from the background hears it first
      gone = true;
      await home.reload();
      await settle();
      expect(rig.state.phase, Phase.signedOut, reason: path);
      expect(rig.state.signNote, note, reason: path);
      expect([rig.state.email, rig.state.step], ['', SignStep.email]);
      expect(rig.prefs.values[AppState.pendingKey], isNull);
      expect(rig.store.session, isNull);
      expect(rig.paths, isNot(contains('POST /api/haldus/logout')));
      // The POST's own 200 after it says the same
      held.complete(json(200, path == '/api/me/handover' ? {'success': true, 'mailed': true} : {'deleted': true}));
      final r = await run;
      expect(r?.end, note);
      await rig.state.accountDeleted(r!.end);
      expect([rig.state.phase, rig.state.signNote], [Phase.signedOut, note]);
    }
    // Without a handover or a deletion running a 401 is the plain sign-out
    var gone = false;
    final plain = Rig(
      session: Session(session, desk: false),
      answer: (req) async => gone ? json(401, {'error': 'Unauthorized'}) : json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe),
    );
    await plain.state.start();
    await settle();
    gone = true;
    await plain.state.home!.reload();
    await settle();
    expect([plain.state.phase, plain.state.signNote], [Phase.signedOut, '']);
    // The end from the screen's 200 pauses the home it drops: a 7g wait sends nothing after it
    final ended = Rig(session: Session(session, desk: false), answer: (req) async => json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe));
    await ended.state.start();
    await settle();
    final home = _PausedHome(ended.state);
    ended.state.home = home;
    await ended.state.accountDeleted('home.handoverSent');
    expect(home.pauses, 1);
    expect([ended.state.phase, ended.state.signNote], [Phase.signedOut, 'home.handoverSent']);
  });

  test('osa 7h1: a screen\'s late answer ends only its own home, or corrects the line while the sign-in waits for an address', () async {
    Future<Rig> signedIn() async {
      final rig = Rig(session: Session(session, desk: false), answer: (req) async => json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe));
      await rig.state.start();
      await settle();
      return rig;
    }

    // Its own home: the end
    var rig = await signedIn();
    await rig.state.homeEnded(rig.state.home!, 'home.handoverSent');
    expect([rig.state.phase, rig.state.signNote], [Phase.signedOut, 'home.handoverSent']);
    // Signed out by a 401 meanwhile: the server's last word replaces the line
    await rig.state.homeEnded(HomeState(api: rig.api, lang: () => 'et', t: rig.state.t, me: homeMe), 'home.deleteFail');
    expect(rig.state.signNote, 'home.deleteFail');
    // A code asked for meanwhile: the sign-in goes on
    rig.state.step = SignStep.code;
    await rig.state.homeEnded(HomeState(api: rig.api, lang: () => 'et', t: rig.state.t, me: homeMe), 'home.deleteDone');
    expect([rig.state.signNote, rig.state.step], ['home.deleteFail', SignStep.code]);
    // Another home opened meanwhile: it stays signed in
    rig = await signedIn();
    final old = HomeState(api: rig.api, lang: () => 'et', t: rig.state.t, me: homeMe);
    await rig.state.homeEnded(old, 'home.handoverSent');
    expect([rig.state.phase, rig.state.signNote], [Phase.home, '']);
    expect(rig.store.session, isNotNull);
  });

  test('osa 7h1: without a handover or a deletion running a home 401 keeps the address, as before', () async {
    var gone = false;
    final rig = Rig(
      session: Session(session, desk: false),
      prefs: {AppState.pendingKey: 'mari@example.com'},
      answer: (req) async => gone ? json(401, {'error': 'Unauthorized'}) : json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe),
    );
    await rig.state.start();
    await settle();
    gone = true;
    await rig.state.home!.reload();
    await settle();
    expect([rig.state.phase, rig.state.signNote, rig.state.email], [Phase.signedOut, '', 'mari@example.com']);
    expect(rig.prefs.values[AppState.pendingKey], 'mari@example.com');
  });

  test('osa 7h1: a wrong code on „Kustuta lõplikult“ keeps the home session: its 401 with a sentence is not the end', () async {
    final rig = Rig(
      session: Session(session, desk: false),
      answer: (req) async => req.url.path == '/api/haldus/account/delete'
          ? json(401, {'error': {'et': 'Kood ei kehti.', 'en': 'The code is not valid.'}})
          : json(200, req.url.path == '/api/me/extras' ? {'requests': []} : homeMe),
    );
    await rig.state.start();
    await settle();
    final r = await rig.state.home!.deleteAccount('111111');
    await settle();
    expect(r, (end: '', error: 'Kood ei kehti.'));
    expect([rig.state.phase, rig.state.signNote], [Phase.home, '']);
    expect(rig.store.session, isNotNull);
    expect(rig.state.home!.endNote, '');
  });

  test('a timeout, 429 or 5xx on start keeps the token and offers retry', () async {
    final answers = <Future<http.Response> Function()>[
      () => Future.error(TimeoutException('45 s')),
      () => Future.error(http.ClientException('down')),
      () => Future.error(const HandshakeException('cert')),
      () => Future.error(const SocketException('reset')),
      () async => json(429, {'error': 'Too many requests'}),
      () async => http.Response('<html>503</html>', 503),
    ];
    for (final (i, answer) in answers.indexed) {
      for (final desk in [true, false]) {
        final rig = Rig(session: Session(session, desk: desk), answer: (_) => answer());
        await rig.state.start();
        expect(rig.state.phase, Phase.failed, reason: 'answer $i desk $desk');
        expect(rig.store.session?.token, session, reason: 'answer $i desk $desk');
        expect(rig.state.failText, isNot(contains('Too many requests')));
      }
    }
    final rig = Rig(session: Session(session, desk: false), answer: (_) => Future.error(http.ClientException('down')));
    await rig.state.start();
    expect(rig.state.failText, 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
  });

  test('a desk whose /me fails keeps the token, asks no renewal and offers retry; the return to the app tries by itself', () async {
    final answers = <Future<http.Response> Function()>[
      () => Future.error(TimeoutException('45 s')),
      () async => json(429, {'error': 'Too many requests'}),
      () async => http.Response('', 503),
    ];
    for (final (i, answer) in answers.indexed) {
      final rig = Rig(
        session: Session(session, desk: true),
        answer: (req) => req.url.path == '/api/haldus/me' ? answer() : Future.value(json(200, {'ok': true})),
      );
      await rig.state.start();
      expect(rig.paths, ['GET /api/haldus/me'], reason: 'answer $i');
      expect(rig.state.phase, Phase.failed, reason: 'answer $i');
      expect(rig.store.session?.token, session, reason: 'answer $i');
      await rig.state.resumed();
      expect(rig.paths, ['GET /api/haldus/me', 'GET /api/haldus/me'], reason: 'answer $i');
    }
  });

  test('the desk shows before its session\'s renewal answers', () async {
    final renewal = Completer<http.Response>();
    final rig = Rig(
      session: Session(session, desk: true),
      answer: (req) => req.url.path == '/api/haldus/auth/validate' ? renewal.future : Future.value(json(200, deskMe)),
    );
    final started = rig.state.start();
    await settle();
    expect(rig.state.phase, Phase.desk);
    renewal.complete(json(400, {'error': 'x'}));
    await started;
    expect(rig.state.phase, Phase.signedOut);
  });

  testWidgets('a server that never answers is a lost connection after 45 s', (tester) async {
    final rig = Rig(session: Session(session, desk: false), answer: (_) => Completer<http.Response>().future);
    unawaited(rig.state.start());
    await tester.pump(const Duration(seconds: 44));
    expect(rig.state.phase, Phase.loading);
    await tester.pump(const Duration(seconds: 2));
    expect(rig.state.phase, Phase.failed);
    expect(rig.state.failText, 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    expect(rig.store.session?.token, session);
  });

  test('a phone store that cannot be read or written never leaves the app stuck', () async {
    final rig = Rig(
      store: BrokenStore(),
      prefs: {AppState.pendingKey: 'desk@example.test'},
      answer: (req) async => switch (req.url.path) {
        '/api/haldus/login/verify' => json(200, {'token': session, 'desk': true}),
        _ => json(200, deskMe),
      },
    );
    await rig.state.start();
    expect(rig.state.phase, Phase.signedOut, reason: 'no session it can read: sign in');
    await rig.state.verify('123456');
    expect(rig.state.phase, Phase.desk, reason: 'the code is spent: the session holds for this run');
    expect(rig.state.busy, isFalse);
  });

  test('retry after a failed start opens the view once the server answers', () async {
    var up = false;
    final rig = Rig(
      session: Session(session, desk: false),
      answer: (_) async => up ? json(200, homeMe) : http.Response('', 503),
    );
    await rig.state.start();
    expect(rig.state.phase, Phase.failed);
    expect(rig.state.failText, 'Andmeid ei õnnestunud laadida. Proovi uuesti.');
    up = true;
    await rig.state.retry();
    expect(rig.state.phase, Phase.home);
  });

  test('choosing a language signed in posts it to the role\'s endpoint', () async {
    for (final desk in [true, false]) {
      final rig = Rig(session: Session(session, desk: desk), answer: (req) async => json(200, desk ? deskMe : homeMe));
      await rig.state.start();
      await rig.state.setLang('en');
      if (desk) {
        expect(rig.paths.last, 'POST /api/haldus/profile');
        expect(rig.body(rig.calls.length - 1), {'lang': 'en'});
      } else {
        // Then the extras again in the new language, as minu.html setPortalLang (plan osa 6a)
        expect(rig.paths.sublist(rig.paths.length - 2), ['POST /api/me/lang', 'GET /api/me/extras']);
        expect(rig.body(rig.calls.length - 2), {'lang': 'en'});
        expect(rig.calls.last.url.queryParameters['lang'], 'en');
      }
      expect(rig.prefs.values[AppState.langKey], 'en');
      expect(rig.state.t('desk.logOut'), 'Sign out');
    }
  });

  test('a language the server could not save stays on the phone', () async {
    final rig = Rig(
      session: Session(session, desk: false),
      answer: (req) async => req.url.path == '/api/me/lang' ? http.Response('', 503) : json(200, homeMe),
    );
    await rig.state.start();
    await rig.state.setLang('ru');
    expect(rig.state.lang, 'ru');
    expect(rig.prefs.values[AppState.langKey], 'ru');
    expect(rig.state.phase, Phase.home);
  });

  test('the first guess is never posted', () async {
    final rig = Rig(session: Session(session, desk: true), zone: 'Europe/Madrid', languages: ['ru-RU'], answer: (req) async => json(200, deskMe));
    expect(rig.state.lang, 'ru');
    await rig.state.start();
    expect(rig.paths, isNot(contains('POST /api/haldus/profile')));
    expect(rig.prefs.values.containsKey(AppState.langKey), isFalse);
    // The sign-in screen's own picker is this phone only
    final out = Rig(answer: (_) async => json(200, {}));
    await out.state.start();
    await out.state.setSignInLang('en');
    expect(out.calls, isEmpty);
    expect(out.prefs.values[AppState.langKey], 'en');
  });

  test('logout on the desk ends the session on the server and removes the token, also offline', () async {
    for (final offline in [false, true]) {
      final rig = Rig(
        session: Session(session, desk: true),
        answer: (req) async {
          if (req.url.path == '/api/haldus/logout' && offline) throw http.ClientException('down');
          return req.url.path == '/api/haldus/me' ? json(200, deskMe) : json(200, {'token': session, 'success': true});
        },
      );
      await rig.state.start();
      await rig.state.signOut();
      await settle();
      expect(rig.paths.last, 'POST /api/haldus/logout');
      expect(rig.calls.last.headers['Authorization'], 'Bearer $session', reason: 'the request names this device');
      expect(rig.store.session, isNull);
      expect(rig.state.phase, Phase.signedOut);
      expect(rig.state.step, SignStep.email);
      expect(rig.state.desk, isNull);
    }
  });

  test('logout on the home ends this device\'s session on the server and removes the token, also offline', () async {
    for (final offline in [false, true]) {
      final rig = Rig(
        session: Session(session, desk: false),
        answer: (req) async {
          if (req.url.path == '/api/haldus/logout' && offline) throw http.ClientException('down');
          return req.url.path == '/api/me' ? json(200, homeMe) : json(200, {'success': true});
        },
      );
      await rig.state.start();
      await rig.state.signOut();
      await settle();
      expect(rig.paths, ['GET /api/me', 'GET /api/me/extras', 'POST /api/haldus/logout']);
      expect(rig.calls.last.headers['Authorization'], 'Bearer $session', reason: 'the request names this device');
      expect(rig.store.session, isNull);
      expect(rig.state.home, isNull);
      expect(rig.state.phase, Phase.signedOut);
    }
  });

  group('osa 7h2: „Ava see kodu“', () {
    final other = 'b' * 40;
    const otherMe = {'order': {'id': 'o2'}};

    /// The home of `session`; homes/open answers [open], and GET /api/me answers by the token asked with
    Rig rigWith(Future<http.Response> Function() open, {MemoryStore? store, int otherStatus = 200}) => Rig(
          session: Session(session, desk: false),
          store: store,
          answer: (req) async => switch (req.url.path) {
            '/api/me/homes/open' => open(),
            '/api/me' => req.headers['Authorization'] == 'Bearer $other' ? json(otherStatus, otherMe) : json(200, homeMe),
            _ => json(200, {'requests': []}),
          },
        );

    test('the new session is stored and used, the other home opens and the old one asks nothing more', () async {
      final rig = rigWith(() async => json(200, {'token': other}));
      await rig.state.start();
      await settle();
      final old = rig.state.home!;
      rig.calls.clear();
      await rig.state.openHome(old, 'o2');
      await settle();
      expect(rig.paths, ['POST /api/me/homes/open', 'GET /api/me', 'GET /api/me/extras']);
      expect(rig.calls.first.headers['Authorization'], 'Bearer $session');
      expect(rig.calls[1].headers['Authorization'], 'Bearer $other');
      expect(rig.api.token, other);
      expect([rig.store.session?.token, rig.store.session?.desk], [other, false]);
      expect(rig.state.phase, Phase.home);
      expect(identical(rig.state.home, old), isFalse);
      expect(rig.state.home!.me, otherMe);
      rig.calls.clear();
      await old.reload();
      await settle();
      expect(rig.calls, isEmpty, reason: 'the old home sends nothing with the new session');

      // A cold start opens the home opened last
      final again = Rig(session: rig.store.session, answer: (req) async => json(200, req.headers['Authorization'] == 'Bearer $other' ? otherMe : homeMe));
      await again.state.start();
      expect(again.state.home!.me, otherMe);
    });

    test('a phone that cannot store the session keeps the other home for this run; the next start opens the one before', () async {
      final store = _WriteFails(Session(session, desk: false));
      final rig = rigWith(() async => json(200, {'token': other}), store: store);
      await rig.state.start();
      await settle();
      await rig.state.openHome(rig.state.home!, 'o2');
      expect([rig.state.phase, rig.state.home!.me, rig.api.token], [Phase.home, otherMe, other]);
      await rig.state.start();
      expect(rig.state.home!.me, homeMe);
    });

    test('a 401 on the other home\'s first load ends on the sign-in screen with nothing stored', () async {
      final rig = rigWith(() async => json(200, {'token': other}), otherStatus: 401);
      await rig.state.start();
      await settle();
      await rig.state.openHome(rig.state.home!, 'o2');
      await settle();
      expect(rig.state.phase, Phase.signedOut);
      expect(rig.store.session, isNull);
    });

    test('signed out while it runs: the answer opens nothing and stores nothing', () async {
      final held = Completer<http.Response>();
      final rig = rigWith(() => held.future);
      await rig.state.start();
      await settle();
      final run = rig.state.openHome(rig.state.home!, 'o2');
      await settle();
      await rig.state.signOut();
      held.complete(json(200, {'token': other}));
      await run;
      await settle();
      expect([rig.state.phase, rig.state.home, rig.api.token, rig.store.session], [Phase.signedOut, null, null, null]);
    });

    test('a refusal keeps the home, its session and the store', () async {
      final rig = rigWith(() async => json(404, {'error': 'Not found'}));
      await rig.state.start();
      await settle();
      final h = rig.state.home!;
      await rig.state.openHome(h, 'o2');
      await settle();
      expect(identical(rig.state.home, h), isTrue);
      expect([rig.state.phase, rig.api.token, rig.store.session?.token], [Phase.home, session, session]);
    });

    test('the loading screen stands in for the old Konto while the other home loads', () async {
      final held = Completer<http.Response>();
      final rig = Rig(
        session: Session(session, desk: false),
        answer: (req) async => switch (req.url.path) {
          '/api/me/homes/open' => json(200, {'token': other}),
          '/api/me' => req.headers['Authorization'] == 'Bearer $other' ? await held.future : json(200, homeMe),
          _ => json(200, {'requests': []}),
        },
      );
      await rig.state.start();
      await settle();
      final run = rig.state.openHome(rig.state.home!, 'o2');
      await settle();
      expect(rig.state.phase, Phase.loading, reason: 'the old Konto and its „Ava see kodu“ are gone at once');
      held.complete(json(200, otherMe));
      await run;
      expect([rig.state.phase, rig.state.home!.me], [Phase.home, otherMe]);
    });

    test('the old home is closed before the switch: its reload landing while the other home loads asks nothing', () async {
      final oldMe = Completer<http.Response>();
      final newMe = Completer<http.Response>();
      var mine = 0;
      final rig = Rig(
        session: Session(session, desk: false),
        answer: (req) async => switch (req.url.path) {
          '/api/me/homes/open' => json(200, {'token': other}),
          '/api/me' when req.headers['Authorization'] == 'Bearer $other' => await newMe.future,
          '/api/me' => ++mine == 1 ? json(200, homeMe) : await oldMe.future,
          _ => json(200, {'requests': []}),
        },
      );
      await rig.state.start();
      await settle();
      final old = rig.state.home!;
      final reloading = old.reload();
      await settle();
      rig.calls.clear();
      final run = rig.state.openHome(old, 'o2');
      await settle();
      oldMe.complete(json(200, homeMe));
      await reloading;
      await settle();
      newMe.complete(json(200, otherMe));
      await run;
      await settle();
      expect(rig.paths, ['POST /api/me/homes/open', 'GET /api/me', 'GET /api/me/extras'], reason: 'only the new home asks for its extras');
    });
  });

  test('„Saada uus kood“ goes back to the e-mail step with the address kept', () async {
    final rig = Rig(prefs: {AppState.pendingKey: 'kodu@example.test'}, answer: (_) async => json(200, {}));
    await rig.state.start();
    rig.state.backToEmail();
    expect(rig.state.step, SignStep.email);
    expect(rig.state.email, 'kodu@example.test');
    expect(rig.state.t('shell.signReady', {'email': rig.state.email}), 'Saadame kuuekohalise koodi aadressile kodu@example.test.');
  });
}

/// A Keychain or Keystore that reads but does not write
class _WriteFails extends MemoryStore {
  _WriteFails(super.session);
  @override
  Future<void> write(Session s) async => throw PlatformException(code: 'keychain');
}
