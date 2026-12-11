import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sukoda/api.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/home/home_state.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// The home's loads (plan osa 6a): GET /api/me and GET /api/me/extras in memory, one extras load at a time, the last
/// language wins, a failed first load says so, a return from the background loads at most once a minute.
http.Response _json(int status, Object body) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

class _Home {
  _Home() {
    api = Api(
      client: MockClient((req) {
        calls.add(req);
        final c = Completer<http.Response>();
        pending.add(c);
        return c.future;
      }),
      base: 'https://sukoda.test',
      platform: 'ios',
    );
    home = HomeState(api: api, lang: () => _lang, t: (key, [vars = const {}]) => key, me: {'order': {'id': 'o1'}}, clock: () => clock.at);
  }

  String _lang = 'et';
  set lang(String l) => _lang = l;
  final clock = TestClock(DateTime.utc(2026, 12, 11, 8));
  final calls = <http.Request>[];
  final pending = <Completer<http.Response>>[];
  late final Api api;
  late final HomeState home;

  /// Answers the oldest request still waiting
  Future<void> answer(int status, Object body) async {
    pending.removeAt(0).complete(_json(status, body));
    await settle();
  }

  Future<void> drop() async {
    pending.removeAt(0).completeError(http.ClientException('down'));
    await settle();
  }

  List<String> get paths => [for (final c in calls) '${c.method} ${c.url.path}${c.url.hasQuery ? '?${c.url.query}' : ''}'];
}

void main() {
  test('one extras load at a time: a second ask waits and follows in the language of that moment', () async {
    final h = _Home();
    final first = h.home.loadExtras();
    await settle();
    h.lang = 'ru';
    final second = h.home.loadExtras();
    final third = h.home.loadExtras();
    await settle();
    // Two at once could release a held visit twice and mail the specialist twice (haldus.js releaseOpenReschedules)
    expect(h.paths, ['GET /api/me/extras?lang=et']);
    await h.answer(200, {'requests': [], 'lang': 'et'});
    expect(h.paths, ['GET /api/me/extras?lang=et', 'GET /api/me/extras?lang=ru'], reason: 'one follow-up for both asks');
    await h.answer(200, {'requests': [], 'lang': 'ru'});
    await Future.wait([first, second, third]);
    expect(h.home.extras?['lang'], 'ru');
    expect(h.pending, isEmpty);
    // The next ask after the end is a new load
    unawaited(h.home.loadExtras());
    await settle();
    expect(h.paths.length, 3);
  });

  test('a failed first extras load says so in the screen\'s words, „Proovi uuesti“ loads again', () async {
    for (final (offline, line) in [(false, 'app.loadFail'), (true, 'shell.netFail')]) {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      offline ? await h.drop() : await h.answer(500, {'error': 'x'});
      expect(h.home.extrasError, line);
      expect(h.home.extras, isNull);
      unawaited(h.home.loadExtras());
      await settle();
      // The line stays while it tries again, so the title and the line never blink away
      expect(h.home.extrasError, line);
      expect(h.home.extrasLoading, isTrue);
      await h.answer(200, {'requests': []});
      expect(h.home.extrasLoading, isFalse);
      expect(h.home.extras, {'requests': []});
      expect(h.home.extrasError, '');
    }
  });

  test('a later failed extras load keeps the last answer and says nothing, as the web', () async {
    final h = _Home();
    unawaited(h.home.loadExtras());
    await settle();
    await h.answer(200, {'requests': [], 'away': []});
    unawaited(h.home.loadExtras());
    await settle();
    await h.answer(503, {});
    expect(h.home.extras, {'requests': [], 'away': []});
    expect(h.home.extrasError, '');
  });

  test('„Kontrolli uuesti“ loads /api/me and then the extras and rests while it runs; a failure keeps the screen and says so', () async {
    final h = _Home();
    final run = h.home.reload(asked: true);
    await settle();
    expect(h.home.checking, isTrue);
    expect(h.paths, ['GET /api/me']);
    await h.answer(200, {'order': {'id': 'o1', 'status': 'active'}});
    expect(h.paths.last, 'GET /api/me/extras?lang=et');
    expect(h.home.checking, isTrue, reason: 'until the extras are in');
    await h.answer(200, {'requests': []});
    await run;
    expect(h.home.checking, isFalse);
    expect(h.home.me['order'], {'id': 'o1', 'status': 'active'});
    for (final (offline, line) in [(false, 'app.loadFail'), (true, 'shell.netFail')]) {
      unawaited(h.home.reload(asked: true));
      await settle();
      offline ? await h.drop() : await h.answer(500, {});
      await h.answer(200, {'requests': []});
      expect(h.home.me['order'], {'id': 'o1', 'status': 'active'});
      expect(h.home.checking, isFalse);
      expect(h.home.checkError, line);
    }
    // The next press starts without the old line
    unawaited(h.home.reload(asked: true));
    await settle();
    expect(h.home.checkError, '');
    await h.answer(200, {'order': {'id': 'o1', 'status': 'active'}});
    await h.answer(200, {'requests': []});
    expect(h.home.checkError, '');
  });

  test('a reload back from the background neither rests the button nor speaks of a failure', () async {
    final h = _Home();
    unawaited(h.home.reload());
    await settle();
    expect(h.home.checking, isFalse);
    await h.drop();
    await h.answer(200, {'requests': []});
    expect(h.home.checkError, '');
  });

  test('a good reload from the background clears the line of a failed check; one that takes over a check answers for it', () async {
    final h = _Home();
    unawaited(h.home.reload(asked: true));
    await settle();
    await h.drop();
    await h.answer(200, {'requests': []});
    expect(h.home.checkError, 'shell.netFail');
    unawaited(h.home.reload());
    await settle();
    await h.answer(200, {'order': {'id': 'o1', 'status': 'pending'}});
    await h.answer(200, {'requests': []});
    expect(h.home.checkError, '', reason: 'the line spoke of a failure that is over');
    // The person presses, goes to the bank app and comes back a minute later: that load decides the line
    unawaited(h.home.reload(asked: true));
    await settle();
    unawaited(h.home.reload());
    await settle();
    final pressed = h.pending.removeAt(0);
    await h.answer(503, {});
    await h.answer(200, {'requests': []});
    pressed.complete(_json(200, {'order': {'id': 'o1'}}));
    await settle();
    expect(h.home.checking, isFalse);
    expect(h.home.checkError, 'app.loadFail');
  });

  test('an older /api/me answer never overwrites a newer one', () async {
    final h = _Home();
    unawaited(h.home.reload());
    await settle();
    unawaited(h.home.reload());
    await settle();
    final older = h.pending.removeAt(0);
    await h.answer(200, {'order': {'id': 'new'}});
    older.complete(_json(200, {'order': {'id': 'old'}}));
    await settle();
    expect(h.home.me['order'], {'id': 'new'});
  });

  test('back from the background the clock is read at once, the data at most once a minute', () async {
    final h = _Home();
    h.clock.at = h.clock.at.add(const Duration(seconds: 50));
    await h.home.resumed();
    expect(h.calls, isEmpty, reason: 'loaded 50 s ago');
    expect(h.home.view.now, h.clock.at);
    h.clock.at = h.clock.at.add(const Duration(seconds: 10));
    unawaited(h.home.resumed());
    await settle();
    expect(h.paths, ['GET /api/me']);
  });

  test('a later answer of an older /api/me neither rests the button nor starts the extras', () async {
    final h = _Home();
    unawaited(h.home.reload(asked: true));
    await settle();
    unawaited(h.home.reload(asked: true));
    await settle();
    final older = h.pending.removeAt(0);
    older.complete(_json(200, {'order': {'id': 'old'}}));
    await settle();
    expect(h.home.checking, isTrue, reason: 'the newer check is still out');
    expect(h.paths, ['GET /api/me', 'GET /api/me']);
    await h.answer(200, {'order': {'id': 'new'}});
    expect(h.paths.last, 'GET /api/me/extras?lang=et');
  });

  test('a load starts the minute again: back from the background half a minute after it loads nothing', () async {
    final h = _Home();
    h.clock.at = h.clock.at.add(const Duration(minutes: 5));
    unawaited(h.home.reload());
    await settle();
    await h.answer(200, {'order': {'id': 'o1'}});
    await h.answer(200, {'requests': []});
    h.calls.clear();
    h.clock.at = h.clock.at.add(const Duration(seconds: 30));
    await h.home.resumed();
    expect(h.calls, isEmpty);
  });

  test('a change of language draws Kodu in it at once, before the extras answer', () async {
    final h = _Home();
    expect(h.home.view.lang, 'et');
    h.lang = 'ru';
    expect(h.home.view.lang, 'ru');
  });

  test('a 401 on the extras signs out and leaves no error line', () async {
    final rig = Rig(
      session: Session('t' * 64, desk: false),
      answer: (req) async => req.url.path == '/api/me/extras' ? _json(401, {'error': 'Unauthorized'}) : _json(200, {'order': {'id': 'o1'}, 'bookings': []}),
    );
    await rig.state.start();
    final home = rig.state.home!;
    await settle();
    expect(rig.state.phase, Phase.signedOut);
    expect(home.extrasError, '');
  });
}
