import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sukoda/api.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/home/home_state.dart';
import 'package:sukoda/home/kodu.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/texts.dart';

import 'fakes.dart';

/// The home's loads (plan osa 6a): GET /api/me and GET /api/me/extras in memory, one extras load at a time, the last
/// language wins, a failed first load says so, a return from the background loads at most once a minute.
http.Response _json(int status, Object body) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

class _Home {
  /// [t] is the key itself unless a test reads the lines in a language
  _Home({String Function(String key, [Map<String, String> vars])? t}) {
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
    home = HomeState(
      api: api,
      lang: () => _lang,
      t: t ?? (key, [vars = const {}]) => key,
      me: {'order': {'id': 'o1'}},
      clock: () => clock.at,
      after: (wait, run) => (timers..add(_FakeTimer(wait, run))).last,
    );
  }

  /// The timers HomeState set, in order (osa 7g): the test fires them itself
  final timers = <_FakeTimer>[];

  Iterable<_FakeTimer> get activeTimers => timers.where((x) => x.isActive);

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

  /// Answers the newest request still waiting, ahead of older ones
  Future<void> answerNewest(int status, Object body) async {
    pending.removeLast().complete(_json(status, body));
    await settle();
  }

  Future<void> drop() async {
    pending.removeAt(0).completeError(http.ClientException('down'));
    await settle();
  }

  List<String> get paths => [for (final c in calls) '${c.method} ${c.url.path}${c.url.hasQuery ? '?${c.url.query}' : ''}'];
}

/// A timer the test fires itself (osa 7g)
class _FakeTimer implements Timer {
  _FakeTimer(this.wait, this._run);
  final Duration wait;
  final void Function() _run;
  bool _active = true;

  @override
  bool get isActive => _active;

  @override
  int get tick => 0;

  @override
  void cancel() => _active = false;

  Future<void> fire() async {
    expect(_active, isTrue, reason: 'a cancelled timer does not run');
    _active = false;
    _run();
    await settle();
  }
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

  group('osa 6b', () {
    final offer = {'id': 'r2', 'status': 'requested', 'proposal': {'startAt': '2027-01-13T09:00:00.000Z'}, 'messages': <Object>[]};
    Map<String, dynamic> said(String text, {String by = 'client'}) => {...offer, 'messages': [{'by': by, 'text': text}]};
    Future<_Home> withExtras(List<Map<String, dynamic>> requests) async {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': requests});
      h.calls.clear();
      return h;
    }

    int posts(_Home h) => h.paths.where((p) => p.startsWith('POST')).length;

    test('„Sobib“ loads the home after every answer but a 401, also offline, and rests until it has', () async {
      for (final (status, body, line) in <(int?, Map<String, Object>, String)>[
        (200, {'success': true}, ''),
        (409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}, 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'),
        (409, {'error': {'et': 'See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.'}, 'code': 'PROPOSAL_GONE'}, 'See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.'),
        (429, {'error': 'Too many requests'}, 'home.errMany'),
        (500, {'error': 'Server error'}, 'home.proposalFailed'),
        (null, {}, 'home.netFail'),
      ]) {
        final h = await withExtras([offer]);
        unawaited(h.home.acceptProposal(offer));
        await settle();
        unawaited(h.home.acceptProposal(offer));
        await settle();
        expect(h.paths, ['POST /api/me/requests/accept-proposal'], reason: 'one at a time');
        expect(jsonDecode(h.calls.single.body), {'requestId': 'r2'});
        status == null ? await h.drop() : await h.answer(status, body);
        await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
        expect(h.home.proposalBusy, isTrue, reason: 'until the extras answer');
        await h.answer(200, {'requests': [offer]});
        expect(h.paths, ['POST /api/me/requests/accept-proposal', 'GET /api/me', 'GET /api/me/extras?lang=et'], reason: '$status');
        expect(h.home.proposalError, line, reason: '$status');
        expect(h.home.proposalBusy, isFalse);
      }
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(h.paths, ['POST /api/me/requests/accept-proposal'], reason: 'signed out: nothing loads');
      expect(h.home.proposalError, '');
    });

    test('„Sobib“ that made the visit but lost its answer says nothing once Kodu shows the visit', () async {
      for (final lost in [true, false]) {
        final h = await withExtras([offer]);
        unawaited(h.home.acceptProposal(offer));
        await settle();
        lost ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
        await h.answer(200, {'requests': [{...offer, 'status': 'confirmed', 'bookingId': 'b9', 'proposal': null}]});
        expect(h.home.proposalError, '', reason: lost ? 'offline' : '500');
        expect(h.home.view.nextThing.kind, isNot('proposal'));
      }
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.drop();
      await h.drop();
      await h.drop();
      expect(h.paths, ['POST /api/me/requests/accept-proposal', 'GET /api/me', 'GET /api/me/extras?lang=et']);
      expect(h.home.proposalError, 'home.netFail', reason: 'the load failed too: the card and the line stay');
      h.home.clearProposalError();
      expect(h.home.proposalError, '');
    });

    test('„Sobib“ whose reload a return from the background takes over still decides its line on extras asked after it', () async {
      final h = await withExtras([offer]);
      final done = h.home.acceptProposal(offer);
      await settle();
      await h.drop();
      expect(h.paths.last, 'GET /api/me');
      // The phone comes back from the background while „Sobib“'s load is on its way
      unawaited(h.home.reload());
      await settle();
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      expect(h.home.proposalBusy, isTrue, reason: 'its own load was taken over: it waits for extras');
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      final made = {...offer, 'status': 'confirmed', 'bookingId': 'b9', 'proposal': null};
      while (h.pending.isNotEmpty) {
        await h.answer(200, {'requests': [made]});
      }
      await done;
      expect(h.home.proposalError, '', reason: 'the visit was made');
      expect(h.home.proposalBusy, isFalse);
    });

    test('the „Sobib“ line reads in the language of the moment', () async {
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.answer(409, {'error': {'et': 'Ei kehti.', 'en': 'Not open.'}, 'code': 'PROPOSAL_GONE'});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      await h.answer(200, {'requests': [offer]});
      expect(h.home.proposalError, 'Ei kehti.');
      h.lang = 'en';
      expect(h.home.proposalError, 'Not open.');
    });

    test('a message goes with declineProposal only when it turns the offer down, and its answer is in the extras at once', () async {
      final h = await withExtras([offer]);
      final sent = h.home.sendMessage(offer, '  Neljapäev sobib paremini  ', declines: true);
      await settle();
      expect(h.home.threadBusy, 'send');
      expect(await h.home.sendMessage(offer, 'teine', declines: false), isNull, reason: 'one at a time');
      expect(jsonDecode(h.calls.single.body), {'requestId': 'r2', 'text': 'Neljapäev sobib paremini', 'declineProposal': true});
      await h.answer(200, {'success': true, 'request': {'id': 'r2', 'proposal': null, 'messages': [{'by': 'client', 'text': 'Neljapäev sobib paremini'}]}});
      expect(await sent, '');
      expect(h.home.request('r2')?['proposal'], isNull);
      expect(h.home.request('r2')?['status'], 'requested', reason: 'the rest of the wish stays');
      expect(h.home.view.nextThing.kind, isNot('proposal'));
      final plain = h.home.sendMessage(offer, 'Võti on postkastis', declines: false);
      await settle();
      expect(jsonDecode(h.calls.last.body), {'requestId': 'r2', 'text': 'Võti on postkastis'});
      await h.answer(400, {'error': {'et': 'See soov on tühistatud. Sõnumit ei saa enam saata.', 'en': 'Cancelled.'}});
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'nothing was written: the wish loads as it is');
      await h.answer(200, {'requests': [{...offer, 'status': 'cancelled'}]});
      expect(await plain, 'See soov on tühistatud. Sõnumit ei saa enam saata.');
      expect(h.home.request('r2')?['status'], 'cancelled');
      final many = h.home.sendMessage(offer, 'x y', declines: false);
      await settle();
      await h.answer(429, {'error': 'Too many requests'});
      expect(await many, 'home.errMany');
      expect(h.home.threadBusy, isNull);
    });

    test('a lost message, offline or a 5xx, loads the thread at once and is not sent twice when it is there', () async {
      for (final lost in [true, false]) {
        final h = await withExtras([said('Kas reede sobib?')]);
        final first = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
        await settle();
        lost ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        expect(h.paths.last, 'GET /api/me/extras?lang=et');
        // The same text once before, twice now: this one is in
        await h.answer(200, {'requests': [{...offer, 'messages': [{'by': 'client', 'text': 'Kas reede sobib?'}, {'by': 'client', 'text': 'Kas reede sobib?'}]}]});
        expect(await first, '', reason: lost ? 'offline' : '500');
        expect(posts(h), 1);
      }
      // The load shows it is not there: the line, and the next press loads first and sends
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.answer(502, {'error': 'Bad gateway'});
      await h.answer(200, {'requests': [offer]});
      expect(await lost, 'home.telliFailed');
      final again = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'the message may have arrived since');
      await h.answer(200, {'requests': [offer]});
      expect(h.paths.last, 'POST /api/me/requests/message');
      await h.answer(200, {'success': true});
      await h.answer(200, {'requests': [said('Kas reede sobib?')]});
      expect(await again, '');
      expect(posts(h), 2);
    });

    test('a lost message whose check cannot read the server: the next press loads first, sends nothing offline, a new text goes', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await lost, 'home.netFail');
      final blind = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.drop();
      expect(await blind, 'home.netFail');
      expect(posts(h), 1);
      final found = h.home.sendMessage(offer, ' Kas reede sobib? ', declines: false);
      await settle();
      await h.answer(200, {'requests': [said('Kas reede sobib?')]});
      expect(await found, '', reason: 'the same text as the server keeps it');
      expect(posts(h), 1);
      final other = h.home.sendMessage(offer, 'Kas laupäev sobib?', declines: false);
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message', reason: 'a changed text is a new message');
      await h.answer(200, {'success': true});
      await h.answer(200, {'requests': <Object>[]});
      expect(await other, '');
    });

    test('another text sent after a lost one leaves the lost one\'s check in place', () async {
      final h = await withExtras([offer]);
      final a = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await a, 'home.netFail');
      final b = h.home.sendMessage(offer, 'Või laupäev?', declines: false);
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message', reason: 'another text goes at once');
      await h.answer(200, {'success': true});
      await h.answer(200, {'requests': [said('Või laupäev?')]});
      expect(await b, '');
      final again = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'the lost one may still be there');
      await h.answer(200, {'requests': [{...offer, 'messages': [{'by': 'client', 'text': 'Või laupäev?'}, {'by': 'client', 'text': 'Kas reede sobib?'}]}]});
      expect(await again, '');
      expect(posts(h), 2);
    });

    test('a cut that ends inside an emoji drops its half, so the server keeps the text as sent', () async {
      final h = await withExtras([offer]);
      final sent = h.home.sendMessage(offer, 'a${'😀' * 760}', declines: false);
      await settle();
      expect(jsonDecode(h.calls.single.body)['text'], 'a${'😀' * 749}');
      await h.answer(200, {'success': true});
      await h.answer(200, {'requests': <Object>[]});
      expect(await sent, '');
    });

    test('a thread answer for a wish no longer among the extras is kept for the thread', () async {
      final h = await withExtras([]);
      final sent = h.home.sendMessage(offer, 'Tere', declines: false);
      await settle();
      await h.answer(200, {'success': true, 'request': said('Tere')});
      expect(await sent, '');
      expect(h.home.lastMerged?['messages'], hasLength(1));
      expect(h.home.request('r2'), isNull);
    });

    test('a long message is compared as the server cuts it: 1500 UTF-16 units, trimmed', () async {
      final long = '${'😀' * 760} ';
      final kept = '😀' * 750;
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, long, declines: false);
      await settle();
      expect(jsonDecode(h.calls.single.body)['text'], kept);
      await h.drop();
      await h.answer(200, {'requests': [said(kept)]});
      expect(await lost, '');
      expect(posts(h), 1);
    });

    test('an extras load asked before a message\'s answer is merged does not bring the old thread back', () async {
      final h = await withExtras([offer]);
      unawaited(h.home.loadExtras());
      await settle();
      final sent = h.home.sendMessage(offer, 'Neljapäev', declines: true);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et', 'POST /api/me/requests/message']);
      await h.answerNewest(200, {'success': true, 'request': {...said('Neljapäev'), 'proposal': null}});
      expect(await sent, '');
      // The load sent before the merge answers with the offer still in it
      await h.answer(200, {'requests': [offer]});
      expect(h.home.request('r2')?['proposal'], isNull);
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'asked again');
      expect(h.paths.where((p) => p.startsWith('GET')).length, 2);
      await h.answer(200, {'requests': [{...said('Neljapäev'), 'proposal': null}]});
      expect(h.home.request('r2')?['messages'], hasLength(1));
      expect(h.home.extrasLoading, isFalse);
    });

    test('„Võta tagasi“ loads the wish after every answer but a 401, and a wish found withdrawn is done', () async {
      final cancelled = {...offer, 'status': 'cancelled'};
      for (final (status, body, after, line) in <(int?, Map<String, Object>, Map<String, dynamic>, String)>[
        (200, {'success': true}, cancelled, ''),
        (500, {'error': 'Server error'}, cancelled, ''),
        (null, {}, cancelled, ''),
        // Another member of the family withdrew it first
        (400, {'error': {'et': 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'}}, cancelled, ''),
        (400, {'error': {'et': 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'}}, {...offer, 'status': 'confirmed'}, 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'),
        (500, {'error': 'Server error'}, offer, 'home.withdrawFail'),
        (404, {'error': 'Not found'}, offer, 'home.withdrawFail'),
        (null, {}, offer, 'home.netFail'),
      ]) {
        // A 200's withdrawal is in the extras at once; the others are read from the load
        final h = await withExtras([offer]);
        final done = h.home.cancelRequest(offer);
        await settle();
        expect(h.home.threadBusy, 'cancel');
        expect(await h.home.cancelRequest(offer), isNull, reason: 'one at a time');
        expect(jsonDecode(h.calls.single.body), {'requestId': 'r2'});
        status == null ? await h.drop() : await h.answer(status, body);
        expect(h.paths, ['POST /api/me/requests/cancel', 'GET /api/me/extras?lang=et'], reason: '$status');
        await h.answer(200, {'requests': [after]});
        expect(await done, line, reason: '$status ${after['status']}');
        expect(h.home.threadBusy, isNull);
      }
      final h = await withExtras([offer]);
      final out = h.home.cancelRequest(offer);
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await out, isNull);
      expect(h.paths, ['POST /api/me/requests/cancel']);
    });

    test('„Sobib“ 500 whose load shows a confirmed wish without a visit keeps the line', () async {
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      await h.answer(200, {'requests': [{...offer, 'status': 'confirmed', 'proposal': null}]});
      expect(h.home.proposalError, 'home.proposalFailed');
    });

    test('„Sobib“ 500 whose load shows the wish still waiting with a bookingId keeps the line', () async {
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      await h.answer(200, {'requests': [{...offer, 'bookingId': 'b1'}]});
      expect(h.home.proposalError, 'home.proposalFailed');
    });

    test('a second „Sobib“ after 409 busy clears the line as it is pressed, and a 200 leaves none', () async {
      final h = await withExtras([offer]);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      await h.answer(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      await h.answer(200, {'requests': [offer]});
      expect(h.home.proposalError, isNotEmpty);
      unawaited(h.home.acceptProposal(offer));
      await settle();
      expect(h.home.proposalError, '', reason: 'the press clears it');
      await h.answer(200, {'success': true});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      await h.answer(200, {'requests': [{...offer, 'status': 'confirmed', 'bookingId': 'b9', 'proposal': null}]});
      expect(h.home.proposalError, '');
    });

    test('a lost message whose text the family sent once before: a load with it once is not „in“', () async {
      final h = await withExtras([said('Aitäh')]);
      final first = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.answer(200, {'requests': [said('Aitäh')]});
      expect(await first, 'home.netFail', reason: 'still one: this one is not in');
      unawaited(h.home.sendMessage(offer, 'Aitäh', declines: false));
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': [said('Aitäh')]});
      expect(h.paths.last, 'POST /api/me/requests/message', reason: 'still not there: it goes');
      expect(posts(h), 2);
    });

    test('a lost message whose wish left the extras: the next press sends nothing and says telliFailed', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await lost, 'home.netFail');
      final next = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.answer(200, {'requests': <Object>[]});
      expect(await next, 'home.telliFailed');
      expect(posts(h), 1);
    });

    test('a lost message: the specialist writing the same text meanwhile does not count as the family\'s', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.answer(200, {'requests': [said('Aitäh', by: 'provider')]});
      expect(await lost, 'home.netFail');
    });

    test('a 404 on a message loads the extras', () async {
      final h = await withExtras([offer]);
      final sent = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.answer(404, {'error': 'Not found'});
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': <Object>[]});
      expect(await sent, 'home.telliFailed');
    });

    test('after a doubt is settled by a good send, the same text sent on purpose again goes at once', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.answer(200, {'requests': [offer]});
      expect(await lost, 'home.netFail');
      final again = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.answer(200, {'requests': [offer]});
      await h.answer(200, {'success': true, 'request': said('Aitäh')});
      expect(await again, '');
      final onPurpose = h.home.sendMessage(said('Aitäh'), 'Aitäh', declines: false);
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message', reason: 'no doubt is left: it goes without a load');
      await h.answer(200, {'success': true, 'request': {...offer, 'messages': [{'by': 'client', 'text': 'Aitäh'}, {'by': 'client', 'text': 'Aitäh'}]}});
      expect(await onPurpose, '');
    });

    test('a doubt settled by finding the message: the same text sent on purpose again goes at once', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await lost, 'home.netFail');
      final found = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.answer(200, {'requests': [said('Aitäh')]});
      expect(await found, '');
      unawaited(h.home.sendMessage(said('Aitäh'), 'Aitäh', declines: false));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message');
    });

    test('the immediate check finds a lost message: the same text sent on purpose again goes at once', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.answer(200, {'requests': [said('Aitäh')]});
      expect(await lost, '');
      unawaited(h.home.sendMessage(said('Aitäh'), 'Aitäh', declines: false));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message');
    });

    test('a doubt on one wish does not hold back the same text on another', () async {
      final other = {...offer, 'id': 'r9'};
      final h = await withExtras([offer, other]);
      final lost = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await lost, 'home.netFail');
      unawaited(h.home.sendMessage(other, 'Aitäh', declines: false));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message', reason: 'another wish: no load first');
    });

    test('a merged answer keeps the fields it does not carry', () async {
      final h = await withExtras([{...offer, 'serviceName': 'Akende pesu'}]);
      final sent = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.answer(200, {'success': true, 'request': {'id': 'r2', 'messages': [{'by': 'client', 'text': 'Aitäh'}]}});
      expect(await sent, '');
      expect(h.home.request('r2')?['serviceName'], 'Akende pesu');
    });
    test('a 401 on a message says nothing and loads nothing', () async {
      final h = await withExtras([offer]);
      final out = h.home.sendMessage(offer, 'Aitäh', declines: false);
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await out, isNull);
      expect(h.paths, ['POST /api/me/requests/message']);
    });
    test('while a lost text is in doubt, a changed text goes at once', () async {
      final h = await withExtras([offer]);
      final lost = h.home.sendMessage(offer, 'Kas reede sobib?', declines: false);
      await settle();
      await h.drop();
      await h.drop();
      expect(await lost, 'home.netFail');
      unawaited(h.home.sendMessage(offer, 'Kas laupäev sobib?', declines: false));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests/message');
    });

    test('a withdrawal\'s 5xx read only by a load asked before it says the connection', () async {
      final h = await withExtras([offer]);
      // Opening the thread loads; the withdrawal is pressed while that load runs
      unawaited(h.home.loadExtras());
      await settle();
      final out = h.home.cancelRequest(offer);
      await settle();
      await h.answerNewest(500, {'error': 'Server error'});
      await h.answer(200, {'requests': [offer]});
      await h.drop();
      expect(await out, 'home.netFail', reason: 'no load asked after the answer read the server');
    });

    test('a 200 withdrawal answers before the load after it', () async {
      final h = await withExtras([offer]);
      var done = false;
      unawaited(h.home.cancelRequest(offer).then((_) => done = true));
      await settle();
      await h.answer(200, {'success': true});
      expect(done, isTrue, reason: 'the thread closes without waiting for the load');
      expect(h.home.threadBusy, isNull);
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
    });

    test('„Sobib“ whose reload is taken over during its own extras loads them no extra time', () async {
      final h = await withExtras([offer]);
      final done = h.home.acceptProposal(offer);
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.answer(200, {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      unawaited(h.home.reload());
      await settle();
      final made = {...offer, 'status': 'confirmed', 'bookingId': 'b9', 'proposal': null};
      await h.answer(200, {'requests': [made]});
      while (h.pending.isNotEmpty) {
        final p = h.paths[h.calls.length - h.pending.length];
        await h.answer(200, p.startsWith('GET /api/me/extras') ? {'requests': [made]} : {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      }
      await done;
      expect(h.home.proposalError, '');
      expect(h.paths.where((p) => p.startsWith('GET /api/me/extras')).length, 2, reason: 'its own and the return\'s');
    });

    test('a withdrawal whose load fails: a 200 still drops the wish, a 400 or a 5xx says the connection, not the server', () async {
      final h = await withExtras([offer]);
      final ok = h.home.cancelRequest(offer);
      await settle();
      await h.answer(200, {'success': true});
      expect(h.home.request('r2')?['status'], 'cancelled');
      await h.drop();
      expect(await ok, '');
      expect(h.home.request('r2')?['status'], 'cancelled', reason: 'a failed load keeps the last answer');
      for (final (status, body) in [(400, {'error': {'et': 'See aeg on juba kinnitatud.'}}), (500, {'error': 'Server error'})]) {
        final h = await withExtras([offer]);
        final out = h.home.cancelRequest(offer);
        await settle();
        await h.answer(status, body);
        await h.drop();
        expect(await out, 'home.netFail', reason: 'it may be withdrawn already: $status');
      }
    });
  });

  group('osa 6c', () {
    final visit = {'id': 'b1', 'scheduledAt': '2026-12-15T08:00:00.000Z', 'status': 'scheduled'};
    Map<String, dynamic> wish({String id = 'r9', String date = '2026-12-17', String time = '14:00', String status = 'requested', String target = 'b1'}) =>
        {'id': id, 'type': 'reschedule', 'status': status, 'targetBookingId': target, 'preferredDate': date, 'preferredTime': time};
    Future<_Home> withExtras(List<Map<String, dynamic>> requests) async {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': requests});
      h.calls.clear();
      return h;
    }

    /// Answers every load still waiting: /api/me with the order, the extras with `requests`
    Future<void> loads(_Home h, List<Map<String, dynamic>> requests) async {
      while (h.pending.isNotEmpty) {
        final p = h.paths[h.calls.length - h.pending.length];
        await h.answer(200, p.startsWith('GET /api/me/extras') ? {'requests': requests} : {'order': {'id': 'o1'}, 'bookings': <Object>[]});
      }
    }

    test('the body is the web\'s: the visit, the day, the time and the note, trimmed', () async {
      final h = await withExtras([]);
      unawaited(h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '  Pärastlõunal  '));
      await settle();
      expect(h.paths, ['POST /api/me/requests/reschedule']);
      expect(jsonDecode(h.calls.single.body), {'bookingId': 'b1', 'preferredDate': '2026-12-17', 'preferredTime': '14:00', 'note': 'Pärastlõunal'});
    });

    test('a note is cut at the server\'s 500 units, never in the middle of an emoji', () async {
      for (final (note, want) in [('a' * 600, 'a' * 500), ('${'a' * 499}😀b', 'a' * 499), ('${'a' * 498} 😀', 'a' * 498)]) {
        final h = await withExtras([]);
        unawaited(h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: note));
        await settle();
        expect(jsonDecode(h.calls.single.body)['note'], want);
      }
    });

    test('200: the wish is first in the extras at once, „sent“ runs before the loads, the home loads; also when they fail', () async {
      final h = await withExtras([wish(id: 'r1', target: 'b0', date: '2026-12-20')]);
      var sentAfter = -1;
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '', sent: () => sentAfter = h.calls.length);
      await settle();
      await h.answer(200, {'success': true, 'request': wish()});
      expect(sentAfter, 1, reason: 'the check shows before any load');
      expect([for (final r in h.home.view.requests) r['id']], ['r9', 'r1']);
      expect(h.home.view.pendingRescheduleIds, contains('b1'));
      expect(h.paths.last, 'GET /api/me', reason: 'the visit was dropped: /api/me changed too');
      await h.drop();
      await h.drop();
      expect(await out, '');
      expect(h.home.view.pendingRescheduleIds, contains('b1'), reason: 'a failed load keeps it');
      expect(h.paths, ['POST /api/me/requests/reschedule', 'GET /api/me', 'GET /api/me/extras?lang=et']);
    });

    test('a load asked before the 200 is asked again, so its old list does not drop the wish', () async {
      final h = await withExtras([]);
      unawaited(h.home.loadExtras());
      await settle();
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      await settle();
      await h.answerNewest(200, {'success': true, 'request': wish()});
      await h.answer(200, {'requests': <Object>[]});
      await loads(h, [wish()]);
      expect(await out, '');
      expect(h.home.view.pendingRescheduleIds, ['b1']);
    });

    test('a refusal says the server\'s sentence and loads the home; 429 says too many and does not; 401 says nothing', () async {
      for (final (status, body, line, loaded) in <(int, Map<String, Object>, String?, bool)>[
        (400, {'error': 'Seda visiiti ei saa enam muuta. Visiit on tehtud või tühistatud.'}, 'Seda visiiti ei saa enam muuta. Visiit on tehtud või tühistatud.', true),
        (400, {'error': 'See päev on juba möödas. Vali päev tulevikus.'}, 'See päev on juba möödas. Vali päev tulevikus.', true),
        (404, {'error': 'Booking not found'}, 'home.telliFailed', true),
        (409, {'error': 'Sa oled sellele visiidile juba uut aega küsinud. Oota vastust.'}, 'Sa oled sellele visiidile juba uut aega küsinud. Oota vastust.', true),
        (429, {'error': 'Too many requests'}, 'home.errMany', false),
        (401, {'error': 'Unauthorized'}, null, false),
      ]) {
        final h = await withExtras([]);
        var sent = false;
        final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '', sent: () => sent = true);
        await settle();
        await h.answer(status, body);
        await loads(h, []);
        expect(await out, line, reason: '$status');
        expect(sent, isFalse, reason: '$status');
        expect(h.paths.contains('GET /api/me'), loaded, reason: '$status');
      }
    });

    test('a lost answer is a success only when fresh extras hold this wish: this visit, day and time, not withdrawn', () async {
      for (final (lost, found, line) in <(String, List<Map<String, dynamic>>, String)>[
        ('500', [wish()], ''),
        ('offline', [wish()], ''),
        ('500', [], 'home.telliFailed'),
        ('offline', [], 'home.netFail'),
        // Another member asked for another day for the same visit
        ('500', [wish(id: 'r7', date: '2026-12-18')], 'home.telliFailed'),
        ('500', [wish(id: 'r7', time: '15:00')], 'home.telliFailed'),
        ('500', [wish(id: 'r7', target: 'b2')], 'home.telliFailed'),
        ('500', [wish(status: 'cancelled')], 'home.telliFailed'),
        // An earlier wish carried out to this very time: the visit stands there again, this one never arrived
        ('500', [wish(id: 'r0', status: 'completed')], 'home.telliFailed'),
        ('offline', [wish(id: 'r0', status: 'completed')], 'home.netFail'),
      ]) {
        final h = await withExtras([]);
        var sent = false;
        final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '', sent: () => sent = true);
        await settle();
        lost == 'offline' ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        expect(h.paths.last, 'GET /api/me/extras?lang=et');
        await h.answer(200, {'requests': found});
        await loads(h, found);
        expect(await out, line, reason: '$lost $found');
        expect(sent, line.isEmpty, reason: '$lost $found');
        expect(h.paths.contains('GET /api/me'), line.isEmpty, reason: 'a found wish loads the home: $lost $found');
        expect(h.paths.where((p) => p.startsWith('POST')).length, 1, reason: 'never sent twice');
      }
    });

    test('a lost answer whose check cannot read the server says the connection, also after a 5xx', () async {
      for (final lost in ['500', 'offline']) {
        final h = await withExtras([]);
        final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
        await settle();
        lost == 'offline' ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        await h.drop();
        expect(await out, 'home.netFail', reason: lost);
      }
    });

    test('offline with no fresh extras, a waiting wish in the old ones is not taken for this one', () async {
      final h = await withExtras([wish(id: 'r0')]);
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      await settle();
      await h.drop();
      await h.drop();
      expect(await out, 'home.netFail');
    });

    test('a lost answer read only by a load asked before the press says the connection', () async {
      final h = await withExtras([]);
      unawaited(h.home.loadExtras());
      await settle();
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      await settle();
      await h.answerNewest(500, {'error': 'Server error'});
      await h.answer(200, {'requests': <Object>[]});
      await h.drop();
      expect(await out, 'home.netFail');
    });

    test('a 200 answers only after the loads, so the screen counts its 2.5 s from them', () async {
      final h = await withExtras([]);
      var done = false;
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      unawaited(out.then((_) => done = true));
      await settle();
      await h.answer(200, {'success': true, 'request': wish()});
      expect(done, isFalse, reason: 'GET /api/me is still out');
      await loads(h, [wish()]);
      expect(await out, '');
      expect(done, isTrue);
    });

    test('a lost answer that went in shows the check before /api/me loads', () async {
      final h = await withExtras([]);
      var sentAt = -1;
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '', sent: () => sentAt = h.calls.length);
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.answer(200, {'requests': [wish()]});
      expect(sentAt, 2, reason: 'after the check, before GET /api/me');
      await loads(h, [wish()]);
      expect(await out, '');
    });

    test('a wish a load already brought is listed once', () async {
      final h = await withExtras([]);
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      await settle();
      unawaited(h.home.loadExtras());
      await settle();
      await h.answerNewest(200, {'requests': [wish()]});
      await h.answer(200, {'success': true, 'request': wish()});
      expect([for (final r in h.home.view.requests) r['id']], ['r9']);
      while (h.pending.isNotEmpty) {
        await h.drop();
      }
      expect(await out, '');
      expect([for (final r in h.home.view.requests) r['id']], ['r9'], reason: 'a failed load keeps one');
    });

    test('a 200 before the extras ever came does not throw and loads the home', () async {
      final h = _Home();
      final out = h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: '');
      await settle();
      await h.answer(200, {'success': true, 'request': wish()});
      await loads(h, [wish()]);
      expect(await out, '');
      expect(h.home.view.pendingRescheduleIds, ['b1']);
    });

    test('the wish shows at once also where the view was read before the 200', () async {
      final h = await withExtras([]);
      expect(h.home.view.pendingRescheduleIds, isEmpty);
      var told = 0;
      h.home.addListener(() => told++);
      unawaited(h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: ''));
      await settle();
      told = 0;
      await h.answer(200, {'success': true, 'request': wish()});
      expect(h.home.view.pendingRescheduleIds, ['b1'], reason: 'before GET /api/me answers');
      expect(told, greaterThan(0));
    });

    test('an old extras answer after the 200 does not drop the wish, even for a moment', () async {
      final h = await withExtras([]);
      unawaited(h.home.loadExtras());
      await settle();
      unawaited(h.home.askNewTime(visit, date: '2026-12-17', time: '14:00', note: ''));
      await settle();
      await h.answerNewest(200, {'success': true, 'request': wish()});
      await h.answer(200, {'requests': <Object>[]});
      expect(h.home.view.pendingRescheduleIds, ['b1'], reason: 'the list asked before the 200');
    });
  });

  group('osa 6d', () {
    final visit = {'id': 'b0', 'scheduledAt': '2026-12-02T08:00:00.000Z', 'status': 'completed'};
    const tagged = '[2. detsember 2026] Aitäh, kõik oli hea';
    Map<String, dynamic> note(String id, String text, {String status = 'requested', String service = 'cleaning-note'}) =>
        {'id': id, 'serviceId': service, 'category': 'cleaning', 'kind': 'question', 'status': status, 'note': text};
    Future<_Home> withExtras(List<Map<String, dynamic>> requests) async {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': requests});
      h.calls.clear();
      return h;
    }

    int posts(_Home h) => h.paths.where((p) => p == 'POST /api/me/requests').length;

    test('the body is the web\'s: the visit\'s day as a tag with its year, the text trimmed; a plain message has no tag', () async {
      for (final (v, want) in [(visit, tagged), (null, 'Aitäh, kõik oli hea')]) {
        final h = await withExtras([]);
        unawaited(h.home.sendNote(v, '  Aitäh, kõik oli hea  ', sent: (_, _) {}));
        await settle();
        expect(h.paths, ['POST /api/me/requests']);
        expect(jsonDecode(h.calls.single.body), {
          'serviceId': 'cleaning-note',
          'preferredDate': null,
          'timeWindow': 'any',
          'note': want,
          'access': '',
          'urgent': false,
        });
      }
    });

    test('the note is cut at 500 units with its tag, never in the middle of an emoji, and ends as the server keeps it', () async {
      for (final (v, text, want) in [
        (visit, 'a' * 600, '[2. detsember 2026] ${'a' * 480}'),
        (null, '${'a' * 499}😀b', 'a' * 499),
        (null, '${'a' * 498} 😀', 'a' * 498),
        // The server trims before its cut, so a space at the cut would not match the stored note
        (null, '${'a' * 499} b', 'a' * 499),
      ]) {
        final h = await withExtras([]);
        unawaited(h.home.sendNote(v, text, sent: (_, _) {}));
        await settle();
        expect(jsonDecode(h.calls.single.body)['note'], want);
      }
    });

    test('200: the note is first in the extras at once, „sent“ runs before the load with the wish and who answers', () async {
      final h = await withExtras([note('n1', 'Eelmine')]);
      Map<String, dynamic>? got;
      Object? name;
      var sentAt = -1;
      final out = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (r, n) {
        got = r;
        name = n;
        sentAt = h.calls.length;
      });
      await settle();
      await h.answer(200, {'success': true, 'request': note('n2', tagged), 'providerName': 'Kristi Kask'});
      expect(sentAt, 1, reason: 'the check shows before the load');
      expect(got?['id'], 'n2');
      expect(name, 'Kristi Kask');
      expect([for (final r in h.home.view.requests) r['id']], ['n2', 'n1']);
      await h.drop();
      expect(await out, '');
      expect([for (final r in h.home.view.requests) r['id']], ['n2', 'n1'], reason: 'a failed load keeps it');
      expect(h.paths, ['POST /api/me/requests', 'GET /api/me/extras?lang=et'], reason: 'as the web, only the extras load');
    });

    test('a refusal says the server\'s sentence and loads nothing; a bare 429 says too many; 401 says nothing', () async {
      for (final (status, body, line) in <(int, Map<String, Object>, String?)>[
        (400, {'error': 'Kirjuta oma küsimus'}, 'Kirjuta oma küsimus'),
        (429, {'error': 'Sul on juba mitu vastuseta soovi. Oota vastust või võta mõni soov tagasi.'}, 'Sul on juba mitu vastuseta soovi. Oota vastust või võta mõni soov tagasi.'),
        (429, {'error': 'Too many requests'}, 'home.errMany'),
        (401, {'error': 'Unauthorized'}, null),
      ]) {
        final h = await withExtras([]);
        var sent = false;
        final out = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) => sent = true);
        await settle();
        await h.answer(status, body);
        expect(await out, line, reason: '$status');
        expect(sent, isFalse, reason: '$status');
        expect(h.paths, ['POST /api/me/requests'], reason: '$status');
      }
    });

    test('a lost answer is a success when fresh extras hold a new note with this text, whatever its status', () async {
      for (final (lost, before, found, line) in <(String, List<Map<String, dynamic>>, List<Map<String, dynamic>>, String)>[
        ('500', [], [note('n2', tagged)], ''),
        ('offline', [], [note('n2', tagged)], ''),
        // The housekeeper's written answer makes it answered at once
        ('500', [], [note('n2', tagged, status: 'answered')], ''),
        // The same text sent before the press is not this one
        ('500', [note('n1', tagged)], [note('n1', tagged)], 'home.telliFailed'),
        ('offline', [note('n1', tagged)], [note('n1', tagged)], 'home.netFail'),
        ('500', [], [note('n2', '[2. detsember 2026] Muu')], 'home.telliFailed'),
        ('500', [], [note('n2', tagged, service: 'other')], 'home.telliFailed'),
      ]) {
        final h = await withExtras(before);
        Map<String, dynamic>? got;
        var sent = false;
        final out = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (r, n) {
          sent = true;
          got = r;
          expect(n, isNull, reason: 'who answers is the home\'s, as the web shows it without the answer');
        });
        await settle();
        lost == 'offline' ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        expect(h.paths.last, 'GET /api/me/extras?lang=et');
        await h.answer(200, {'requests': found});
        expect(await out, line, reason: '$lost $found');
        expect(sent, line.isEmpty, reason: '$lost $found');
        if (line.isEmpty) expect(got?['id'], 'n2');
        expect(posts(h), 1, reason: 'never sent twice');
      }
    });

    test('the same text again after an unread check does not count a note that was there before the first press', () async {
      final h = await withExtras([note('n1', tagged)]);
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      await h.drop();
      await h.drop();
      var sent = false;
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) => sent = true));
      await settle();
      await h.answer(200, {'requests': [note('n1', tagged)]});
      expect(sent, isFalse);
      expect(h.paths.last, 'POST /api/me/requests');
      expect(posts(h), 2);
    });

    test('a note found by a check ends its doubt: the same text sent again later goes at once', () async {
      // Found right after the lost answer
      final h = await withExtras([]);
      final out = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.answer(200, {'requests': [note('n2', tagged)]});
      expect(await out, '');
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests');
      // Found on the next press
      final h2 = await withExtras([]);
      unawaited(h2.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      await h2.drop();
      await h2.drop();
      final again = h2.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      await h2.answer(200, {'requests': [note('n2', tagged)]});
      expect(await again, '');
      unawaited(h2.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      expect(h2.paths.last, 'POST /api/me/requests');
    });

    test('a 5xx: a check that cannot read says the connection; one that read no note keeps the doubt, as the POST may land later', () async {
      final h = await withExtras([]);
      final out = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await h.drop();
      expect(await out, 'home.netFail');
      final h2 = await withExtras([]);
      final out2 = h2.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      await h2.answer(500, {'error': 'Server error'});
      await h2.answer(200, {'requests': []});
      expect(await out2, 'home.telliFailed');
      unawaited(h2.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      expect(h2.paths.last, 'GET /api/me/extras?lang=et', reason: 'the same text again reads first');
    });

    test('unread extras are read before sending, so an older note with this text never counts as this one', () async {
      final old = note('n1', 'Aitäh, kõik oli hea', status: 'answered');
      // Unread: the read comes first, and when it fails nothing is sent
      final h = _Home();
      var sent = false;
      final failed = h.home.sendNote(null, 'Aitäh, kõik oli hea', sent: (_, _) => sent = true);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.drop();
      expect(await failed, 'home.netFail');
      expect(posts(h), 0);
      // Read now: the old note is known before the POST, and a lost answer does not take it for this one
      final out = h.home.sendNote(null, 'Aitäh, kõik oli hea', sent: (_, _) => sent = true);
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': [old]});
      expect(h.paths.last, 'POST /api/me/requests');
      await h.answer(500, {'error': 'Server error'});
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': [old]});
      expect(await out, 'home.telliFailed');
      expect(sent, isFalse);
    });

    test('a check that cannot read says the connection; the same text again reads first and does not send what is there', () async {
      final h = await withExtras([]);
      expect(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}), completion('home.netFail'));
      await settle();
      await h.drop();
      await h.drop();
      var sent = false;
      final again = h.home.sendNote(visit, '  Aitäh, kõik oli hea ', sent: (_, _) => sent = true);
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'it reads before it sends');
      await h.answer(200, {'requests': [note('n2', tagged)]});
      expect(await again, '');
      expect(sent, isTrue);
      expect(posts(h), 1);
    });

    test('the same text again when the server still cannot be read: the connection and no second POST', () async {
      final h = await withExtras([]);
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      await h.drop();
      await h.drop();
      final again = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      await h.drop();
      expect(await again, 'home.netFail');
      expect(posts(h), 1);
    });

    test('the same text again when the note is not there: one POST; a changed text is sent at once', () async {
      final h = await withExtras([]);
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      await h.drop();
      await h.drop();
      // A changed text: straight to the server, the lost one stays in doubt
      final other = h.home.sendNote(visit, 'Aitäh, kõik oli väga hea', sent: (_, _) {});
      await settle();
      expect(h.paths.last, 'POST /api/me/requests');
      await h.answer(200, {'success': true, 'request': note('n3', '[2. detsember 2026] Aitäh, kõik oli väga hea')});
      await h.answer(200, {'requests': [note('n3', '[2. detsember 2026] Aitäh, kõik oli väga hea')]});
      expect(await other, '');
      final again = h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {});
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: 'the earlier lost text is still checked first');
      await h.answer(200, {'requests': [note('n3', '[2. detsember 2026] Aitäh, kõik oli väga hea')]});
      expect(h.paths.last, 'POST /api/me/requests');
      await h.answer(200, {'success': true, 'request': note('n4', tagged)});
      await h.answer(200, {'requests': [note('n4', tagged)]});
      expect(await again, '');
      expect(posts(h), 3);
      // Its success ends the doubt: a fourth press of the same text sends without reading first
      unawaited(h.home.sendNote(visit, 'Aitäh, kõik oli hea', sent: (_, _) {}));
      await settle();
      expect(h.paths.last, 'POST /api/me/requests');
    });
  });

  group('osa 7a', () {
    Map<String, dynamic> upkeep(bool on) => {'homeType': null, 'remindersEnabled': on, 'provider': null, 'items': <Object>[]};
    Future<_Home> withExtras(bool on) async {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': <Object>[], 'maintenance': upkeep(on)});
      h.calls.clear();
      return h;
    }

    int posts(_Home h) => h.paths.where((p) => p == 'POST /api/me/maintenance').length;

    test('Teavitused sends the web\'s body; the pressed value shows until the server\'s upkeep is in the extras', () async {
      final h = await withExtras(true);
      var heard = 0;
      h.home.addListener(() => heard++);
      final done = h.home.setReminders(false);
      await settle();
      expect(heard, greaterThan(0), reason: 'the screen hears the press before the answer');
      expect(h.paths, ['POST /api/me/maintenance']);
      expect(jsonDecode(h.calls.single.body), {'action': 'reminders', 'enabled': false});
      expect((h.home.kontoBusy, h.home.kontoWant, h.home.view.remindersOn), ('reminders', false, true));
      await h.answer(200, {'success': true, 'maintenance': upkeep(false)});
      expect(await done, '');
      expect((h.home.kontoBusy, h.home.kontoWant, h.home.view.remindersOn), ('', null, false));
      expect(h.home.view.notifyState, 'home.notifyOff');
      expect(h.home.extras!['requests'], isEmpty, reason: 'the rest of the extras stays');
    });

    test('before the extras, and while a change runs, nothing is sent', () async {
      final h = _Home();
      expect(await h.home.setReminders(false), '');
      expect(h.calls, isEmpty);
      final h2 = await withExtras(true);
      unawaited(h2.home.setReminders(false));
      await settle();
      expect(await h2.home.setReminders(true), '');
      expect(posts(h2), 1);
      expect(h2.home.kontoWant, false);
    });

    test('an extras load asked before the press cannot bring the old value back, whichever answers first', () async {
      for (final postFirst in [true, false]) {
        final h = await withExtras(true);
        unawaited(h.home.loadExtras());
        await settle();
        final done = h.home.setReminders(false);
        await settle();
        expect(h.paths, ['GET /api/me/extras?lang=et', 'POST /api/me/maintenance']);
        if (postFirst) {
          await h.answerNewest(200, {'success': true, 'maintenance': upkeep(false)});
          await h.answer(200, {'requests': <Object>[], 'maintenance': upkeep(true)});
          // Asked before the answer was merged: asked again, and the fresh one holds the server's value
          expect(h.paths.where((p) => p.startsWith('GET')).length, 2, reason: 'post first');
          expect(h.home.view.remindersOn, false, reason: 'post first, before the second load');
          await h.answer(200, {'requests': <Object>[], 'maintenance': upkeep(false)});
        } else {
          await h.answer(200, {'requests': <Object>[], 'maintenance': upkeep(true)});
          expect(h.home.kontoWant, false, reason: 'the box keeps showing the press');
          await h.answer(200, {'success': true, 'maintenance': upkeep(false)});
        }
        expect(await done, '');
        expect(h.home.view.remindersOn, false, reason: postFirst ? 'post first' : 'get first');
      }
    });

    test('a refusal leaves the server\'s value and says why as the web\'s failText; a 401 signs out', () async {
      for (final (status, body, want) in [
        (429, <String, Object>{}, 'home.errMany'),
        (400, <String, Object>{}, 'home.maintFailed'),
        (400, {'error': 'Teenus ei ole saadaval'}, 'Teenus ei ole saadaval'),
      ]) {
        final h = await withExtras(true);
        final done = h.home.setReminders(false);
        await settle();
        await h.answer(status, body);
        expect(await done, want);
        expect((h.home.view.remindersOn, h.home.kontoWant, h.home.kontoBusy), (true, null, ''));
        expect(h.paths, ['POST /api/me/maintenance'], reason: 'a refusal reads nothing');
      }
      final h = await withExtras(true);
      final done = h.home.setReminders(false);
      await settle();
      await h.answer(401, {});
      expect(await done, isNull);
    });

    test('a lost answer reads the extras: a value written is a success, one not written says so and shows the server\'s', () async {
      for (final offline in [true, false]) {
        for (final landed in [true, false]) {
          final why = 'offline $offline, landed $landed';
          final h = await withExtras(true);
          final done = h.home.setReminders(false);
          await settle();
          offline ? await h.drop() : await h.answer(500, {});
          expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: why);
          await h.answer(200, {'requests': <Object>[], 'maintenance': upkeep(!landed)});
          expect(await done, landed ? '' : (offline ? 'home.netFail' : 'home.maintFailed'), reason: why);
          expect(h.home.view.remindersOn, !landed, reason: why);
          expect(posts(h), 1, reason: why);
        }
      }
    });

    test('a lost answer whose check cannot read says the connection and keeps what was read before', () async {
      for (final offline in [true, false]) {
        final h = await withExtras(true);
        final done = h.home.setReminders(false);
        await settle();
        offline ? await h.drop() : await h.answer(500, {});
        await h.answer(500, {});
        expect(await done, 'home.netFail');
        expect((h.home.view.remindersOn, h.home.kontoWant), (true, null));
      }
    });
  });

  group('osa 7b', () {
    Map<String, dynamic> order({Object? profile}) => {
      'id': 'o1',
      'status': 'active',
      'source': 'provider',
      'provider': {'name': 'Kristi Kask'},
      'schedule': {'frequency': 'biweekly', 'active': true},
      'homeProfile': profile,
    };
    Map<String, dynamic> upkeep(String? type) => {'homeType': type, 'remindersEnabled': true, 'provider': null, 'items': <Object>[]};
    Map<String, dynamic> extrasOf(String? type) =>
        {'requests': <Object>[], 'away': <Object>[], 'showProvider': true, 'provider': {'name': 'Kristi Kask'}, 'maintenance': upkeep(type)};
    Future<_Home> withHome({Object? profile, String? type = 'house', bool extras = true}) async {
      final h = _Home();
      h.home.me = {'order': order(profile: profile), 'bookings': <Object>[]};
      if (extras) {
        unawaited(h.home.loadExtras());
        await settle();
        await h.answer(200, extrasOf(type));
      }
      h.calls.clear();
      return h;
    }

    Map<String, String> fields(Map<String, dynamic> p) => {for (final k in profileKeys) k: '${p[k] ?? ''}'};
    Map<String, dynamic> sent(_Home h) => (jsonDecode(h.calls.last.body) as Map)['homeProfile'] as Map<String, dynamic>;
    HomeView view(Object? profile, {Map<String, dynamic>? extras}) =>
        HomeView(me: {'order': order(profile: profile)}, extras: extras, lang: 'et', now: DateTime.utc(2026, 12, 11, 8), t: (k, [v = const {}]) => k);

    test('the body: a changed field as typed and untrimmed, an untouched one as the last load has it, the type the server holds', () {
      final v = view({'access': 'Kood 1', 'pets': 'Koer', 'homeType': 'summer'}, extras: extrasOf('house'));
      // The screen was filled when pets read „Kass“; another member has written „Koer“ since
      final base = {...fields({'access': 'Kood 1', 'pets': 'Kass'})};
      final typed = {...base, 'access': '  Kood 2\n', 'allergies': 'Tolm'};
      expect(v.profileBody(typed, base), {
        'access': '  Kood 2\n',
        'pets': 'Koer',
        'allergies': 'Tolm',
        'flowerPreference': '',
        'linens': '',
        'towels': '',
        'specialRequests': '',
        'homeType': 'house',
      });
      expect(view({'homeType': 'summer'}).profileBody({}, {})['homeType'], 'summer', reason: 'before the extras: the order\'s');
      expect(view({'homeType': 'garage'}, extras: extrasOf(null)).profileBody({}, {}).containsKey('homeType'), isFalse);
      expect(view({'homeType': 'garage'}).profileBody({}, {}).containsKey('homeType'), isFalse, reason: 'an unknown type of the order is not sent');
      // The server's length in UTF-16 units; a cut inside an emoji drops its half
      final cut = view(null).profileBody({'pets': '${'a' * 299}😀b', 'access': '${'x' * 499}😀', 'specialRequests': 's' * 600}, {});
      expect((cut['pets'], cut['access'], cut['specialRequests']), ('a' * 299, 'x' * 499, 's' * 500));
    });

    test('a save sends one POST and calms Kodu\'s card at once; a load asked before its 200 cannot bring the old profile back', () async {
      final h = await withHome(profile: null);
      expect(h.home.view.nextThing.kind, 'profile');
      unawaited(h.home.reload());
      await settle();
      final base = fields(h.home.view.homeProfile);
      final typed = {...base, 'access': 'Võti postkastis', 'linens': 'Kapis', 'flowerPreference': 'Tulbid'};
      final done = h.home.saveProfile(typed, base);
      await settle();
      expect(h.paths, ['GET /api/me', 'POST /api/me/home-profile']);
      expect(h.home.kontoBusy, 'profile');
      expect(sent(h), {...typed, 'homeType': 'house'});
      await h.answerNewest(200, {'success': true});
      expect(await done, '');
      expect((h.home.kontoBusy, h.home.view.nextThing.kind, h.home.view.homeProfile['linens']), ('', 'calm', 'Kapis'));
      // The load asked before the 200 answers with the old profile
      await h.answer(200, {'order': order(profile: null), 'bookings': <Object>[]});
      expect(h.home.view.homeProfile['linens'], 'Kapis');
      await h.answer(200, extrasOf('house'));
      expect(h.home.view.nextThing.kind, 'calm');
      // A load asked after it has the server's
      unawaited(h.home.reload());
      await settle();
      await h.answer(200, {'order': order(profile: {'linens': 'Riiulil'}), 'bookings': <Object>[]});
      expect(h.home.view.homeProfile['linens'], 'Riiulil');
      await h.answer(200, extrasOf('house'));
      unawaited(h.home.reload());
      await settle();
      await h.answer(200, {'order': order(profile: {'linens': 'Kapis 2'}), 'bookings': <Object>[]});
      expect(h.home.view.homeProfile['linens'], 'Kapis 2', reason: 'the saved one is gone after the first newer load');
    });

    test('only the card\'s three fields calm Kodu: pets alone or linens of spaces leave „Kolm asja“, as kodu.js', () async {
      for (final (typed, want) in [
        ({'pets': 'Kass'}, 'profile'),
        ({'linens': ' \n ', 'access': 'Võti', 'flowerPreference': 'Tulbid'}, 'profile'),
        ({'linens': 'Kapis', 'access': 'Võti', 'flowerPreference': 'Tulbid'}, 'calm'),
      ]) {
        final h = await withHome(profile: null);
        final base = fields(h.home.view.homeProfile);
        final done = h.home.saveProfile({...base, ...typed}, base);
        await settle();
        await h.answer(200, {'success': true});
        expect(await done, '');
        expect(h.home.view.nextThing.kind, want, reason: '$typed');
      }
    });

    test('a refusal or a lost answer keeps what was typed and says why, and the same press sends again; a 401 signs out', () async {
      for (final (status, want) in [(429, 'home.errMany'), (400, 'home.saveFailed'), (500, 'home.saveFailed'), (0, 'home.netFail'), (401, null)]) {
        final h = await withHome(profile: {'access': 'Kood 1'});
        final base = fields(h.home.view.homeProfile);
        final typed = {...base, 'pets': 'Kass'};
        final done = h.home.saveProfile(typed, base);
        await settle();
        status == 0 ? await h.drop() : await h.answer(status, {'error': 'Server error'});
        expect(await done, want, reason: '$status');
        expect((h.home.kontoBusy, h.home.view.homeProfile['pets']), ('', ''), reason: '$status');
        final lost = status == 0 || status >= 500;
        expect(h.paths, ['POST /api/me/home-profile', if (lost) 'GET /api/me'], reason: '$status: a lost answer loads the home');
        if (lost) {
          // The write landed: the load shows it
          await h.answer(200, {'order': order(profile: {'access': 'Kood 1', 'pets': 'Kass'}), 'bookings': <Object>[]});
          await h.answer(200, extrasOf('house'));
          expect(h.home.view.homeProfile['pets'], 'Kass', reason: '$status');
          h.calls.removeRange(1, h.calls.length);
        }
        if (want == null) continue;
        final again = h.home.saveProfile(typed, base);
        await settle();
        expect(h.paths.length, 2, reason: '$status');
        expect(sent(h)['pets'], 'Kass');
        await h.answer(200, {'success': true});
        expect(await again, '');
        expect(h.home.view.homeProfile['pets'], 'Kass');
      }
    });

    test('the type: the pressed one shows at once, 200 takes the server\'s upkeep and keeps the profile; one request at a time', () async {
      final before = await withHome(extras: false);
      expect(await before.home.setHomeType('summer'), '', reason: 'before the extras');
      expect(before.calls, isEmpty);
      final h = await withHome(profile: {'access': 'Kood 1'}, type: 'house');
      expect(await h.home.setHomeType('house'), '', reason: 'the same type is not sent');
      expect(h.calls, isEmpty);
      var heard = 0;
      h.home.addListener(() => heard++);
      final done = h.home.setHomeType('summer');
      await settle();
      expect(heard, greaterThan(0));
      expect(jsonDecode(h.calls.single.body), {'homeType': 'summer'});
      expect((h.home.kontoBusy, h.home.kontoWant), ('type', 'summer'));
      expect(await h.home.saveProfile({}, {}), isNull, reason: 'nothing sent: not read as saved');
      expect(await h.home.setReminders(false), '');
      expect(h.calls.length, 1, reason: 'one at a time');
      await h.answer(200, {'success': true, 'maintenance': upkeep('summer')});
      expect(await done, '');
      expect(
        (h.home.kontoBusy, h.home.kontoWant, h.home.view.maintenance['homeType'], h.home.view.homeProfile['homeType'], h.home.view.homeProfile['access']),
        ('', null, 'summer', 'summer', 'Kood 1'),
      );
      expect(h.home.view.profileBody({}, {})['homeType'], 'summer');
    });

    test('a refused type stays the server\'s with a line; a lost answer reads the extras and shows the server\'s type', () async {
      for (final (status, want) in [(429, 'home.errMany'), (400, 'home.saveFailed')]) {
        final h = await withHome(type: 'house');
        final done = h.home.setHomeType('apartment');
        await settle();
        await h.answer(status, {'error': 'Unknown home type'});
        expect(await done, want);
        expect((h.home.view.maintenance['homeType'], h.home.kontoWant), ('house', null));
        expect(h.paths, ['POST /api/me/home-type'], reason: '$status: no load');
      }
      for (final (offline, server, want) in [(true, 'apartment', ''), (false, 'apartment', ''), (true, 'house', 'home.netFail'), (false, 'house', 'home.saveFailed')]) {
        final why = 'offline:$offline server:$server';
        final h = await withHome(type: 'house');
        final done = h.home.setHomeType('apartment');
        await settle();
        offline ? await h.drop() : await h.answer(500, {});
        expect(h.paths, ['POST /api/me/home-type', 'GET /api/me/extras?lang=et'], reason: why);
        await h.answer(200, extrasOf(server));
        expect(await done, want, reason: why);
        expect((h.home.view.maintenance['homeType'], h.home.view.savedHomeType), (server, server), reason: why);
      }
    });
  });

  group('osa 7c', () {
    Map<String, dynamic> visit(String id, String at) => {'id': id, 'status': 'confirmed', 'scheduledAt': at, 'kind': 'regular'};
    Map<String, dynamic> period(String id, String from, String to) => {'id': id, 'from': from, 'to': to, 'note': ''};
    final p0 = period('p0', '2027-02-10', '2027-02-12');
    Future<_Home> withHome({List<Map<String, dynamic>>? away, bool extras = true}) async {
      final h = _Home();
      h.home.me = {
        'order': {'id': 'o1', 'status': 'paid', 'provider': {'name': 'Kristi Kask'}},
        'bookings': [visit('b1', '2026-12-22T08:00:00.000Z'), visit('b2', '2027-01-12T08:00:00.000Z')],
      };
      if (extras) {
        unawaited(h.home.loadExtras());
        await settle();
        await h.answer(200, {'requests': <Object>[], 'away': away ?? [p0]});
      }
      h.calls.clear();
      return h;
    }

    int posts(_Home h, String path) => h.paths.where((p) => p == 'POST $path').length;
    String status(_Home h, String id) => ((h.home.me['bookings'] as List).firstWhere((b) => b['id'] == id) as Map)['status'] as String;

    test('„Märgi eemalolek“ sends the start as the end when the end is empty; the 200 lists the period, cancels its visits at once and loads the home', () async {
      final h = await withHome();
      final done = h.home.addAway('2026-12-20', '', 'Puhkus');
      await settle();
      expect(h.paths, ['POST /api/me/away']);
      expect(jsonDecode(h.calls.single.body), {'from': '2026-12-20', 'to': '2026-12-20', 'note': 'Puhkus'});
      expect(h.home.kontoBusy, 'away');
      final fresh = period('p1', '2026-12-20', '2026-12-20');
      await h.answer(200, {'success': true, 'period': fresh, 'cancelled': [visit('b1', '2026-12-22T08:00:00.000Z')], 'kept': <Object>[], 'away': [fresh, p0]});
      expect(await done, (done: 'home.awaySavedOne', error: ''));
      expect(h.home.kontoBusy, '');
      expect([for (final p in h.home.view.away) p['id']], ['p1', 'p0']);
      // Kodu and Ajad leave the cancelled visit at once, also when the load after it fails
      expect((status(h, 'b1'), status(h, 'b2')), ('cancelled', 'confirmed'));
      expect(h.paths.last, 'GET /api/me', reason: 'the web\'s loadProfile');
      await h.drop();
      expect(status(h, 'b1'), 'cancelled');
    });

    test('an extras load asked before the press cannot take the new period away', () async {
      final h = await withHome();
      unawaited(h.home.loadExtras());
      await settle();
      final done = h.home.addAway('2026-12-20', '2026-12-24', '');
      await settle();
      final fresh = period('p1', '2026-12-20', '2026-12-24');
      await h.answerNewest(200, {'success': true, 'period': fresh, 'cancelled': <Object>[], 'kept': <Object>[], 'away': [fresh, p0]});
      expect(await done, (done: 'home.awaySavedNone', error: ''));
      // The old load's answer, read before the period was in
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect([for (final p in h.home.view.away) p['id']], ['p1', 'p0']);
      expect(h.paths.where((p) => p.startsWith('GET /api/me/extras')).length, 2, reason: 'asked again after the period went in');
    });

    test('a lost answer reads the extras: a period with these days that was not there before is the one sent, and nothing is sent again', () async {
      for (final lose in ['offline', '503']) {
        final h = await withHome();
        final done = h.home.addAway('2027-01-05', '2027-01-10', '');
        await settle();
        lose == 'offline' ? await h.drop() : await h.answer(503, {});
        expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: lose);
        await h.answer(200, {'requests': <Object>[], 'away': [p0, period('p9', '2027-01-05', '2027-01-10')]});
        expect(await done, (done: 'home.saved', error: ''), reason: lose);
        expect(posts(h, '/api/me/away'), 1);
        expect(h.paths.last, 'GET /api/me', reason: 'the visits it cancelled leave Kodu');
      }
    });

    test('a lost answer whose period is not there says so; one that had the same days before is not taken for it', () async {
      // Offline, the extras not read: netFail
      var h = await withHome();
      var done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.drop();
      await h.drop();
      expect(await done, (done: '', error: 'home.netFail'));
      // A 500, the extras read and the period not there: the save failed
      h = await withHome();
      done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(500, {});
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.awaySaveFail'));
      // The days of a period that was there before the press
      h = await withHome();
      done = h.home.addAway('2027-02-10', '2027-02-12', '');
      await settle();
      await h.answer(502, {});
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.awaySaveFail'));
    });

    test('the next press of days whose answer was lost reads the extras first: a period landed late is not sent again', () async {
      final h = await withHome();
      var done = h.home.addAway('2027-01-05', '2027-01-08', '');
      await settle();
      await h.drop();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.netFail'));
      // The server wrote it after the check
      done = h.home.addAway('2027-01-05', '2027-01-08', '');
      await settle();
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': <Object>[], 'away': [p0, period('p9', '2027-01-05', '2027-01-08')]});
      expect(await done, (done: 'home.saved', error: ''));
      expect(posts(h, '/api/me/away'), 1, reason: 'no second period, no second mail');
      // The doubt went with it: the same days again send at once
      h.calls.clear();
      unawaited(h.home.addAway('2027-01-05', '2027-01-08', ''));
      await settle();
      expect(h.paths.where((p) => p != 'GET /api/me' && !p.startsWith('GET /api/me/extras')), ['POST /api/me/away']);
    });

    test('a doubted press that is not there sends; its overlap refusal reads the extras and a period landed meanwhile is saved', () async {
      final h = await withHome();
      var done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(504, {});
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.awaySaveFail'));
      done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(h.paths.last, 'POST /api/me/away', reason: 'not there: sent');
      await h.answer(400, {'error': {'et': 'See aeg kattub teise eemalolekuga'}});
      expect(h.paths.last, 'GET /api/me/extras?lang=et');
      await h.answer(200, {'requests': <Object>[], 'away': [p0, period('p9', '2027-01-05', '2027-01-05')]});
      expect(await done, (done: 'home.saved', error: ''));
      // Other days are not doubted: they send without a read
      h.calls.clear();
      unawaited(h.home.addAway('2027-03-01', '', ''));
      await settle();
      expect(h.paths.where((p) => p.startsWith('GET /api/me/extras') || p.startsWith('POST')), ['POST /api/me/away']);
    });

    test('the note goes trimmed and cut at the server\'s 300 units without half an emoji', () async {
      final h = await withHome();
      unawaited(h.home.addAway('2027-01-05', '', '  ${'a' * 299}😀b  '));
      await settle();
      expect((jsonDecode(h.calls.single.body) as Map)['note'], 'a' * 299);
    });

    test('without the extras it reads them first, so the check has the periods before the press; a failed read sends nothing', () async {
      final h = await withHome(extras: false);
      var done = h.home.addAway('2027-01-05', '', '');
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.drop();
      expect(await done, (done: '', error: 'home.netFail'));
      expect(posts(h, '/api/me/away'), 0);
      done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(posts(h, '/api/me/away'), 1);
      await h.answer(400, {'error': {'et': 'See aeg kattub teise eemalolekuga', 'en': 'This time overlaps another away period'}});
      expect(await done, (done: '', error: 'See aeg kattub teise eemalolekuga'));
    });

    test('a refusal says the server\'s sentence and loads the list, which may be older than the server\'s; a 429 says errMany, a 401 nothing', () async {
      final h = await withHome();
      for (final (code, body, want) in [
        (400, {'error': {'et': 'See aeg kattub teise eemalolekuga', 'en': 'This time overlaps another away period'}}, (done: '', error: 'See aeg kattub teise eemalolekuga')),
        (400, {'error': 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.'}, (done: '', error: 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.')),
      ]) {
        h.calls.clear();
        final done = h.home.addAway('2027-01-05', '', '');
        await settle();
        await h.answer(code, body);
        expect(await done, want, reason: '$code');
        expect(h.paths.last, 'GET /api/me/extras?lang=et');
        await h.answer(200, {'requests': <Object>[], 'away': [p0, period('other', '2027-01-04', '2027-01-06')]});
        expect(h.home.view.away.length, 2, reason: 'the period it overlaps shows');
      }
      h.calls.clear();
      final many = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(429, {'error': 'Too many requests'});
      expect(await many, (done: '', error: 'home.errMany'));
      final out = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await out, isNull);
      expect(h.paths.where((p) => p.startsWith('GET')), isEmpty);
    });

    test('one request at a time: a second press, a removal and an empty start send nothing', () async {
      final h = await withHome();
      expect(await h.home.addAway('', '2027-01-05', ''), isNull);
      final first = h.home.addAway('2027-01-05', '', '');
      await settle();
      expect(await h.home.addAway('2027-01-06', '', ''), isNull);
      expect(await h.home.removeAway(p0), isNull);
      expect(h.paths, ['POST /api/me/away']);
      await h.answer(200, {'success': true, 'cancelled': <Object>[], 'kept': <Object>[], 'away': [p0]});
      await first;
    });

    test('„Eemalda“ takes the row off at once and keeps the live ones; the answer\'s ended periods do not come back', () async {
      final p1 = period('p1', '2026-12-20', '2026-12-24');
      final h = await withHome(away: [p1, p0]);
      final done = h.home.removeAway(p1);
      await settle();
      expect(jsonDecode(h.calls.single.body), {'periodId': 'p1'});
      expect(h.home.kontoBusy, 'away:p1');
      await h.answer(200, {'success': true, 'restored': 2, 'created': 0, 'awayPeriods': [p0, period('old', '2026-11-01', '2026-11-03')]});
      expect(await done, (done: 'home.awayRemoved home.awayRestored', error: ''));
      expect([for (final p in h.home.view.away) p['id']], ['p0']);
      expect(h.paths.last, 'GET /api/me', reason: 'the visits it brought back');
    });

    test('a removal\'s 404 or lost answer reads the extras: a period gone is removed, one still there says why', () async {
      final p1 = period('p1', '2026-12-20', '2026-12-24');
      final gone = {'error': {'et': 'Eemalolekut ei leitud', 'en': 'Away period not found.'}};
      for (final (lose, still, want) in [
        ('404', false, (done: 'home.awayRemoved', error: '')),
        ('offline', false, (done: 'home.awayRemoved', error: '')),
        ('404', true, (done: '', error: 'Eemalolekut ei leitud')),
        ('500', true, (done: '', error: 'home.awayRemoveFail')),
        ('offline', true, (done: '', error: 'home.netFail')),
      ]) {
        final h = await withHome(away: [p1, p0]);
        final done = h.home.removeAway(p1);
        await settle();
        lose == 'offline' ? await h.drop() : await h.answer(int.parse(lose), lose == '404' ? gone : {});
        expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: '$lose $still');
        await h.answer(200, {'requests': <Object>[], 'away': [if (still) p1, p0]});
        expect(await done, want, reason: '$lose $still');
        expect(posts(h, '/api/me/away/remove'), 1);
      }
    });

    // Osa 7c mutation round: each of these failed one wrong edit the earlier tests let through
    test('after a lost answer, the same start with another end sends at once', () async {
      final h = await withHome();
      final done = h.home.addAway('2027-01-05', '2027-01-08', '');
      await settle();
      await h.drop();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.netFail'));
      h.calls.clear();
      unawaited(h.home.addAway('2027-01-05', '2027-01-09', ''));
      await settle();
      expect(h.paths, ['POST /api/me/away']);
    });

    test('a doubted period that a load brought in before the next press is still found, not sent again', () async {
      final h = await withHome();
      var done = h.home.addAway('2027-01-05', '2027-01-08', '');
      await settle();
      await h.drop();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.netFail'));
      final late = period('p9', '2027-01-05', '2027-01-08');
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': <Object>[], 'away': [p0, late]});
      done = h.home.addAway('2027-01-05', '2027-01-08', '');
      await settle();
      await h.answer(200, {'requests': <Object>[], 'away': [p0, late]});
      expect(await done, (done: 'home.saved', error: ''));
      expect(posts(h, '/api/me/away'), 1);
    });

    test('a doubted press the server takes ends the doubt; the same days again send at once', () async {
      final h = await withHome();
      var done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(504, {});
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: '', error: 'home.awaySaveFail'));
      done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      final fresh = period('p9', '2027-01-05', '2027-01-05');
      await h.answer(200, {'success': true, 'period': fresh, 'cancelled': <Object>[], 'kept': <Object>[], 'away': [p0, fresh]});
      expect(await done, (done: 'home.awaySavedNone', error: ''));
      h.calls.clear();
      unawaited(h.home.addAway('2027-01-05', '', ''));
      await settle();
      expect(h.paths.where((p) => p.startsWith('POST') || p.startsWith('GET /api/me/extras')), ['POST /api/me/away']);
    });

    test('a 5xx whose check cannot read the extras says netFail', () async {
      final h = await withHome();
      final done = h.home.addAway('2027-01-05', '', '');
      await settle();
      await h.answer(503, {});
      await h.drop();
      expect(await done, (done: '', error: 'home.netFail'));
    });

    test('a removal found gone reloads; a 5xx unread says netFail; a 401 says nothing', () async {
      final p1 = period('p1', '2026-12-20', '2026-12-24');
      var h = await withHome(away: [p1, p0]);
      var done = h.home.removeAway(p1);
      await settle();
      await h.answer(404, {'error': {'et': 'Eemalolekut ei leitud'}});
      await h.answer(200, {'requests': <Object>[], 'away': [p0]});
      expect(await done, (done: 'home.awayRemoved', error: ''));
      expect(h.paths.last, 'GET /api/me', reason: 'the first press may have brought visits back');
      h = await withHome(away: [p1, p0]);
      done = h.home.removeAway(p1);
      await settle();
      await h.answer(500, {});
      await h.drop();
      expect(await done, (done: '', error: 'home.netFail'));
      h = await withHome(away: [p1, p0]);
      done = h.home.removeAway(p1);
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await done, isNull);
      expect(h.paths.where((p) => p.startsWith('GET')), isEmpty);
    });
  });

  group('osa 7d', () {
    final jaan = {'id': 'k1', 'name': 'Jaan', 'email': 'jaan@example.com', 'phone': '', 'notify': true, 'role': 'household'};
    final handyman = {'category': 'handyman', 'label': 'Meister', 'name': 'Toomas Tamm', 'canDisconnect': true};
    final cleaner = {'category': 'cleaning', 'label': 'Koristus', 'name': 'Kristi Kask', 'canDisconnect': true};
    Future<_Home> withHome({List<Map<String, dynamic>>? partners, bool extras = true, String Function(String key, [Map<String, String> vars])? t}) async {
      final h = _Home(t: t);
      h.home.me = {
        'viewer': {'email': 'mari@example.com', 'primary': true, 'role': 'owner'},
        'order': {'id': 'o1', 'status': 'paid', 'provider': {'name': 'Kristi Kask'}, 'contacts': [jaan]},
        'bookings': <Object>[],
      };
      if (extras) {
        unawaited(h.home.loadExtras());
        await settle();
        await h.answer(200, {'requests': <Object>[], 'partners': partners ?? [cleaner, handyman]});
      }
      h.calls.clear();
      return h;
    }

    int posts(_Home h, String path) => h.paths.where((p) => p == 'POST $path').length;
    List<Object?> names(_Home h) => [for (final c in h.home.view.contacts) c['name']];
    List<Object?> partners(_Home h) => [for (final p in h.home.view.partners) p['category']];

    test('a person with a phone alone is not dropped without a word: nothing goes and the line asks for the name', () async {
      final h = await withHome();
      expect(await h.home.saveContacts([jaan, {'name': ' ', 'email': '', 'phone': '5555', 'notify': true, 'role': 'household'}]), 'home.contactNeedsName');
      expect(h.paths, isEmpty);
      expect(h.home.kontoBusy, '');
    });

    test('„Salvesta“ sends the cards with a name or an address, a new one without an id; the 200 is the list at once', () async {
      final h = await withHome();
      final done = h.home.saveContacts([
        jaan,
        {'name': 'Liis', 'email': 'liis@example.com', 'phone': '', 'notify': true, 'role': 'tenant'},
        {'name': '', 'email': '', 'phone': '', 'notify': true, 'role': 'household'},
      ]);
      await settle();
      expect(h.paths, ['POST /api/me/contacts']);
      expect(jsonDecode(h.calls.single.body), {
        'contacts': [jaan, {'name': 'Liis', 'email': 'liis@example.com', 'phone': '', 'notify': true, 'role': 'tenant'}],
      });
      expect(h.home.kontoBusy, 'contacts');
      await h.answer(200, {'success': true, 'contacts': [jaan, {...jaan, 'id': 'r1', 'name': 'Liis', 'email': 'liis@example.com', 'role': 'tenant'}]});
      expect(await done, '');
      expect(h.home.kontoBusy, '');
      expect(names(h), ['Jaan', 'Liis']);
      expect(h.home.view.peopleRowValue, 'Jaan, Liis');
    });

    test('a GET /api/me asked before the 200 does not bring the old list back; the first one after it has the server\'s', () async {
      final h = await withHome();
      unawaited(h.home.reload());
      await settle();
      final done = h.home.saveContacts([{'name': 'Liis', 'email': '', 'phone': '', 'notify': true, 'role': 'household'}]);
      await settle();
      expect(h.paths, ['GET /api/me', 'POST /api/me/contacts']);
      await h.answerNewest(200, {'success': true, 'contacts': [{'id': 'r1', 'name': 'Liis'}]});
      expect(await done, '');
      await h.answer(200, {'order': {'id': 'o1', 'contacts': [jaan]}, 'bookings': <Object>[]});
      expect(names(h), ['Liis']);
      unawaited(h.home.reload());
      await settle();
      await h.answerNewest(200, {'order': {'id': 'o1', 'contacts': [jaan]}, 'bookings': <Object>[]});
      expect(names(h), ['Jaan'], reason: 'a load asked after the 200 is the server\'s');
    });

    test('a lost answer loads the home and says so; the same press sends again; a wrong address is the server\'s sentence', () async {
      for (final lose in ['offline', '503']) {
        final h = await withHome();
        final done = h.home.saveContacts([jaan]);
        await settle();
        lose == 'offline' ? await h.drop() : await h.answer(503, {});
        expect(await done, lose == 'offline' ? 'home.netFail' : 'home.contactsSaveFailed');
        expect(h.paths.last, 'GET /api/me', reason: lose);
      }
      final h = await withHome();
      var done = h.home.saveContacts([jaan]);
      await settle();
      await h.answer(400, {'error': {'et': 'E-posti aadress ei ole õige: liis@', 'en': 'The e-mail address is not valid: liis@'}});
      expect(await done, 'E-posti aadress ei ole õige: liis@');
      for (final (status, body, want) in [
        (400, {'error': 'Kontaktide nimekiri'}, 'home.contactsSaveFailed'),
        (403, {'error': 'Forbidden'}, 'home.contactsSaveFailed'),
        (429, {'error': 'Too many requests'}, 'home.errMany'),
      ]) {
        done = h.home.saveContacts([jaan]);
        await settle();
        await h.answer(status, body);
        expect(await done, want, reason: '$status');
      }
      done = h.home.saveContacts([jaan]);
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await done, isNull);
      expect(posts(h, '/api/me/contacts'), 5);
    });

    test('„Eemalda“ on a specialist: the 200 takes him off at once and loads the home; the housekeeper also leaves the order', () async {
      var h = await withHome();
      var done = h.home.disconnectPartner(handyman);
      await settle();
      expect(jsonDecode(h.calls.single.body), {'category': 'handyman'});
      expect(h.home.kontoBusy, 'partner:handyman');
      await h.answer(200, {'success': true});
      expect(await done, '');
      expect(partners(h), ['cleaning']);
      expect(h.paths.last, 'GET /api/me', reason: 'the cancelled visits leave Kodu');
      h = await withHome(partners: [cleaner]);
      done = h.home.disconnectPartner(cleaner);
      await settle();
      await h.answer(200, {'success': true});
      expect(await done, '');
      expect(partners(h), isEmpty, reason: 'the order\'s housekeeper would come back as the fallback');
    });

    test('a lost removal reads the extras: gone is done, there says so; a refusal never shows the server\'s English', () async {
      for (final (lose, still, want) in [('offline', false, ''), ('503', false, ''), ('offline', true, 'home.netFail'), ('503', true, 'home.maintFailed')]) {
        final h = await withHome();
        final done = h.home.disconnectPartner(handyman);
        await settle();
        lose == 'offline' ? await h.drop() : await h.answer(503, {});
        expect(h.paths.last, 'GET /api/me/extras?lang=et', reason: '$lose $still');
        await h.answer(200, {'requests': <Object>[], 'partners': [cleaner, if (still) handyman]});
        expect(await done, want, reason: '$lose $still');
        expect(posts(h, '/api/me/providers/disconnect'), 1);
      }
      final h = await withHome();
      var done = h.home.disconnectPartner(handyman);
      await settle();
      await h.answer(503, {});
      await h.drop();
      expect(await done, 'home.netFail', reason: 'the extras could not be read');
      for (final (status, body, want) in [(400, {'error': 'Active subscription'}, 'home.maintFailed'), (429, {'error': 'Too many requests'}, 'home.errMany')]) {
        done = h.home.disconnectPartner(handyman);
        await settle();
        await h.answer(status, body);
        expect(await done, want, reason: '$status');
      }
      expect(partners(h), ['cleaning', 'handyman']);
    });

    test('an invite link is asked once a role and kept; a refusal says the server\'s sentence; a lost answer asks again', () async {
      final h = await withHome();
      var done = h.home.sendHomeInvite('pets');
      await settle();
      expect(jsonDecode(h.calls.single.body), {'role': 'pets', 'lang': 'et'});
      expect(h.home.kontoBusy, 'invite:pets');
      await h.answer(200, {'url': 'https://sukoda.ee/haldus?alusta&kutse=x&role=pets&lang=et'});
      expect(await done, (url: 'https://sukoda.ee/haldus?alusta&kutse=x&role=pets&lang=et', error: ''));
      h.calls.clear();
      expect(await h.home.sendHomeInvite('pets'), (url: 'https://sukoda.ee/haldus?alusta&kutse=x&role=pets&lang=et', error: ''));
      expect(h.calls, isEmpty);
      done = h.home.sendHomeInvite('garden');
      await settle();
      await h.answer(403, {'error': {'et': 'Kutset saab saata kodu omanik.'}});
      expect(await done, (url: '', error: 'Kutset saab saata kodu omanik.'));
      done = h.home.sendHomeInvite('garden');
      await settle();
      await h.drop();
      expect(await done, (url: '', error: 'home.netFail'));
      done = h.home.sendHomeInvite('garden');
      await settle();
      await h.answer(500, {});
      expect(await done, (url: '', error: 'home.telliFailed'));
      expect(posts(h, '/api/haldus/invite-partner'), 3);
    });

    test('the housekeeper\'s removal takes him off the order and the extras at once: Kokkulepe and Soovita go before the load', () async {
      final h = await withHome();
      h.home.extras = {...h.home.extras!, 'provider': {'name': 'Kristi Kask'}};
      expect(h.home.view.hasCleaner, isTrue);
      final done = h.home.disconnectPartner(cleaner);
      await settle();
      await h.answer(200, {'success': true});
      expect(await done, '');
      expect(h.home.view.hasCleaner, isFalse, reason: 'before the load answers');
      expect(partners(h), ['handyman']);
      await h.drop();
      expect(h.home.view.hasCleaner, isFalse, reason: 'also when the load fails');
    });

    test('a lost removal of the only housekeeper reads the server\'s list, not the order\'s fallback: an empty list is done', () async {
      final h = await withHome(partners: [cleaner]);
      final done = h.home.disconnectPartner(cleaner);
      await settle();
      await h.drop();
      await h.answer(200, {'requests': <Object>[], 'partners': <Object>[]});
      expect(await done, '');
      expect(partners(h), isEmpty, reason: 'the order\'s housekeeper goes too, so the fallback does not bring him back');
    });

    test('a removal drops the work\'s invite link: the next press asks the server for a fresh one', () async {
      final h = await withHome();
      var link = h.home.sendHomeInvite('handyman');
      await settle();
      await h.answer(200, {'url': 'https://sukoda.ee/haldus?kutse=old'});
      await link;
      final done = h.home.disconnectPartner(handyman);
      await settle();
      await h.answer(200, {'success': true});
      await done;
      expect(h.home.inviteUrls.containsKey('handyman'), isFalse);
      h.calls.clear();
      link = h.home.sendHomeInvite('handyman');
      await settle();
      expect(h.paths.first, 'POST /api/haldus/invite-partner');
    });

    test('a type\'s 200 marks the extras old until their next answer, so Inimesed reads the works again', () async {
      final h = await withHome();
      h.home.extras = {...h.home.extras!, 'maintenance': {'homeType': 'apartment'}};
      final done = h.home.setHomeType('house');
      await settle();
      await h.answer(200, {'maintenance': {'homeType': 'house'}});
      expect(await done, '');
      expect(h.home.typeChanged, isTrue);
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, {'requests': <Object>[], 'partners': [cleaner]});
      expect(h.home.typeChanged, isFalse);
    });

    test('„Salvesta“ sends back what the desk set: a quieted person stays quiet, an id stays the id', () async {
      final h = await withHome();
      final quiet = {...jaan, 'id': 'k6', 'notify': false};
      unawaited(h.home.saveContacts([quiet]));
      await settle();
      expect(jsonDecode(h.calls.single.body), {'contacts': [quiet]});
    });

    test('„Salvesta“, „Eemalda“ and a work send what minu.html sends in every case of kodu-next.json, and say what it says', () async {
      final texts = Texts.parse(File('assets/texts.json').readAsStringSync());
      final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
      final cases = (fixture['people'] as List).cast<Map<String, dynamic>>();
      expect(cases.length, greaterThanOrEqualTo(16));
      // The web case's form: a saved person, a new one (the web's „new-“ id, none in the app), an empty card
      final form = [
        {'id': 'k1', 'name': 'Jaan Maasikas', 'email': 'jaan@example.com', 'phone': '', 'notify': true, 'role': 'household'},
        {'name': 'Liis Lepp', 'email': 'liis@example.com', 'phone': '+372 5555 1234', 'notify': true, 'role': 'tenant'},
        {'name': '', 'email': '', 'phone': '', 'notify': true, 'role': 'household'},
      ];
      for (final c in cases) {
        final lang = c['lang'] as String, kind = c['kind'] as String, status = c['status'] as int;
        final data = c['data'] as Map<String, dynamic>?;
        final why = '$kind $lang $status';
        final h = await withHome(t: (key, [vars = const {}]) => texts.get(key, lang, vars));
        h.lang = lang;
        final want = {...(c['want'] as Map<String, dynamic>)['request'] as Map<String, dynamic>};
        final url = want.remove('url');
        final Future<Object?> done;
        switch (kind) {
          case 'save':
            done = h.home.saveContacts(form);
            want['contacts'] = [
              for (final x in (want['contacts'] as List).cast<Map<String, dynamic>>())
                {for (final e in x.entries) if (!(e.key == 'id' && '${e.value}'.startsWith('new-'))) e.key: e.value},
            ];
          case 'disconnect':
            done = h.home.disconnectPartner(handyman);
          default:
            done = h.home.sendHomeInvite('handyman');
        }
        await settle();
        expect(h.paths, ['POST $url'], reason: why);
        expect(jsonDecode(h.calls.single.body), want, reason: why);
        // The web says nothing on a removal; the app's lines for it are the tests above
        if (kind == 'disconnect') continue;
        status == 0 ? await h.drop() : await h.answer(status, data ?? const {});
        final said = await done;
        final line = said is String ? said : (said as ({String url, String error})?)?.error;
        var wantLine = (c['want'] as Map<String, dynamic>)['error'];
        // Differs on purpose (Veebist erineb): a wrong address is said in the server's words, which name it
        if (kind == 'save' && status == 400 && data?['error'] is Map) wantLine = (data!['error'] as Map)[lang];
        expect(line, wantLine, reason: why);
        if (kind == 'invite' && status == 200) expect((said as ({String url, String error})).url, (c['want'] as Map)['url'], reason: why);
      }
    });

    test('an extras load asked before a removal\'s 200 does not bring the specialist back', () async {
      final h = await withHome();
      unawaited(h.home.loadExtras());
      await settle();
      final done = h.home.disconnectPartner(handyman);
      await settle();
      await h.answerNewest(200, {'success': true});
      expect(await done, '');
      expect(partners(h), ['cleaning']);
      await h.answer(200, {'requests': <Object>[], 'partners': [cleaner, handyman]});
      expect(partners(h), ['cleaning'], reason: 'asked before the removal: asked again');
    });

    test('one Konto request at a time: a press while one runs sends nothing', () async {
      final h = await withHome();
      final first = h.home.saveContacts([jaan]);
      await settle();
      expect(await h.home.disconnectPartner(handyman), isNull);
      expect(await h.home.sendHomeInvite('pets'), isNull);
      expect(await h.home.saveContacts([jaan]), isNull);
      expect(h.paths, ['POST /api/me/contacts']);
      await h.answer(200, {'success': true, 'contacts': [jaan]});
      expect(await first, '');
    });
  });

  group('osa 7e', () {
    Map<String, dynamic> row(String id, {String name = 'Ventilatsiooni filtrid', String? catalogId, int months = 6, String? lastDoneAt, String doneBy = 'home'}) =>
        {'id': id, 'catalogId': catalogId, 'name': name, 'intervalMonths': months, 'lastDoneAt': lastDoneAt, 'nextDueAt': '2026-12-01', 'state': 'overdue', 'doneBy': doneBy, 'doer': doneBy};
    Map<String, dynamic> upkeep(List<Map<String, dynamic>> items) =>
        {'items': items, 'suggestions': <Object>[], 'intervals': [1, 2, 3, 6, 12, 24], 'today': '2026-12-11', 'remindersEnabled': true, 'provider': {'name': 'Kristi Kask'}};
    Map<String, dynamic> extrasWith(List<Map<String, dynamic>> items) => {'requests': <Object>[], 'maintenance': upkeep(items)};

    Future<_Home> withHome({List<Map<String, dynamic>>? items, bool extras = true, String Function(String key, [Map<String, String> vars])? t}) async {
      final h = _Home(t: t);
      h.home.me = {'order': {'id': 'o1', 'status': 'paid', 'provider': {'name': 'Kristi Kask'}}, 'bookings': <Object>[]};
      if (extras) {
        unawaited(h.home.loadExtras());
        await settle();
        await h.answer(200, extrasWith(items ?? [row('m1')]));
      }
      h.calls.clear();
      return h;
    }

    int posts(_Home h) => h.paths.where((p) => p == 'POST /api/me/maintenance').length;
    List<Object?> ids(_Home h) => [for (final i in h.home.view.maintItems) i['id']];

    test('each press sends what minu.html sends in every case of kodu-next.json, and says what it says', () async {
      final texts = Texts.parse(File('assets/texts.json').readAsStringSync());
      final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
      final cases = (fixture['upkeeps'] as List).cast<Map<String, dynamic>>();
      expect(cases.length, greaterThanOrEqualTo(19));
      var gone = 0;
      for (final c in cases) {
        final lang = c['lang'] as String, kind = c['kind'] as String, status = c['status'] as int;
        final data = c['data'] as Map<String, dynamic>?;
        final why = '$kind $lang $status';
        final h = await withHome(t: (key, [vars = const {}]) => texts.get(key, lang, vars));
        h.lang = lang;
        final want = {...(c['want'] as Map<String, dynamic>)['request'] as Map<String, dynamic>};
        final url = want.remove('url');
        final body = switch (kind) {
          'suggest' => HomeView.maintAddSuggestion('gutters'),
          'own' => HomeView.maintAddOwn('  Rõduukse tihend  ', 3, '2026-11-02'),
          'ownNoDate' => HomeView.maintAddOwn('Kraanikausi sifoon', 12, ''),
          'done' => HomeView.maintDone('m1'),
          'doneOn' => HomeView.maintDone('m1', '2026-12-01'),
          'interval' => HomeView.maintInterval('m1', 12),
          'give' => HomeView.maintAssign('m1', 'provider'),
          'take' => HomeView.maintAssign('m1', 'home'),
          _ => HomeView.maintRemove('m1'),
        };
        final done = h.home.maintenanceAction(body);
        await settle();
        expect(h.paths, ['POST $url'], reason: why);
        expect(jsonDecode(h.calls.single.body), want, reason: why);
        status == 0 ? await h.drop() : await h.answer(status, data ?? const {});
        var wantLine = (c['want'] as Map<String, dynamic>)['error'];
        // A lost answer, a 404 and a suggestion's 400 read the extras: here the press did not land, the row is still
        // there and taken back by its housekeeper; the reading fails where the press had no answer at all
        if (status == 0) {
          await h.drop();
        } else if (status >= 500 || status == 404 || (kind == 'suggest' && status == 400)) {
          await h.answer(200, extrasWith([row('m1', doneBy: 'provider')]));
        }
        // Differs on purpose (Veebist erineb): a removal's 404 is a row that is gone
        if (kind == 'remove' && status == 404) {
          wantLine = '';
          gone++;
        }
        if (status == 200) expect(h.home.view.maintenance, data!['maintenance'], reason: why);
        expect(await done, wantLine, reason: why);
      }
      expect(gone, 1);
    });

    test('a lost answer of each press reads the extras and finds it landed: one POST and nothing to say', () async {
      final landed = <String, (Map<String, dynamic>, List<Map<String, dynamic>>)>{
        'suggest': (HomeView.maintAddSuggestion('gutters'), [row('m1'), row('m2', catalogId: 'gutters', name: 'Vihmaveerennid')]),
        'own': (HomeView.maintAddOwn('  Rõduukse tihend  ', 3, ''), [row('m1'), row('m2', name: 'Rõduukse tihend', months: 3)]),
        'done': (HomeView.maintDone('m1'), [row('m1', lastDoneAt: '2026-12-11')]),
        'doneOn': (HomeView.maintDone('m1', '2026-12-01'), [row('m1', lastDoneAt: '2026-12-01')]),
        'interval': (HomeView.maintInterval('m1', 12), [row('m1', months: 12)]),
        'give': (HomeView.maintAssign('m1', 'provider'), [row('m1', doneBy: 'provider')]),
        'remove': (HomeView.maintRemove('m1'), <Map<String, dynamic>>[]),
      };
      for (final MapEntry(key: kind, value: (body, after)) in landed.entries) {
        for (final offline in [true, false]) {
          final h = await withHome();
          final done = h.home.maintenanceAction(body);
          await settle();
          offline ? await h.drop() : await h.answer(503, const {});
          expect(h.paths.last, startsWith('GET /api/me/extras'), reason: kind);
          await h.answer(200, extrasWith(after));
          expect(await done, '', reason: '$kind offline $offline');
          expect(posts(h), 1, reason: kind);
        }
      }
    });

    test('a lost answer not found says netFail offline or unread and maintFailed after a 5xx; the same own row before the press does not count', () async {
      // The own row's name as the server keeps it, trimmed and cut at 80
      final long = 'a' * 90;
      final h = await withHome(items: [row('m1'), row('m2', name: 'a' * 80)]);
      var done = h.home.maintenanceAction(HomeView.maintAddOwn(' $long ', 6, ''));
      await settle();
      await h.answer(502, const {});
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'a' * 80)]));
      expect(await done, 'home.maintFailed');
      done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'a' * 80)]));
      expect(await done, 'home.netFail', reason: 'offline, read and the last day as it was');
      done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.answer(500, const {});
      await h.drop();
      expect(await done, 'home.netFail', reason: 'unread');
    });

    test('a 404 is a row the order no longer has: a removal takes it off at once, even when the load fails; another press says the sentence', () async {
      final h = await withHome(items: [row('m1'), row('m2')]);
      var done = h.home.maintenanceAction(HomeView.maintRemove('m1'));
      await settle();
      await h.answer(404, {'error': {'et': 'Tööd ei leitud'}});
      expect(await done, '');
      expect(ids(h), ['m2']);
      expect(h.paths.last, startsWith('GET /api/me/extras'), reason: 'the list is read again');
      await h.drop();
      expect(ids(h), ['m2'], reason: 'a failed load keeps it off');
      done = h.home.maintenanceAction(HomeView.maintInterval('m2', 12));
      await settle();
      await h.answer(404, {'error': {'et': 'Tööd ei leitud'}});
      expect(await done, 'Tööd ei leitud');
      expect(h.paths.last, startsWith('GET /api/me/extras'));
      await h.answer(200, extrasWith(const []));
      expect(ids(h), isEmpty);
    });

    test('a suggestion\'s 400 reads the extras: on the list it is added, else the server\'s sentence (the 30 rows)', () async {
      final h = await withHome();
      final full = {'error': {'et': 'Nimekirjas võib olla kuni 30 tööd'}};
      var done = h.home.maintenanceAction(HomeView.maintAddSuggestion('gutters'));
      await settle();
      await h.answer(400, {'error': {'et': 'See töö on juba nimekirjas'}});
      await h.answer(200, extrasWith([row('m1'), row('m2', catalogId: 'gutters')]));
      expect(await done, '');
      done = h.home.maintenanceAction(HomeView.maintAddSuggestion('chimney'));
      await settle();
      await h.answer(400, full);
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'Nimekirjas võib olla kuni 30 tööd');
      done = h.home.maintenanceAction(HomeView.maintAddOwn('Sifoon', 6, ''));
      await settle();
      await h.answer(400, full);
      expect(await done, 'Nimekirjas võib olla kuni 30 tööd', reason: 'an own row is not looked for');
      expect(posts(h), 3);
    });

    test('an own row not found after a lost answer: the next „Lisa“ of it reads first and sends nothing when it is there or unread; another rhythm sends', () async {
      final h = await withHome();
      final sifoon = HomeView.maintAddOwn('Sifoon ', 6, '');
      var done = h.home.maintenanceAction(sifoon);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.netFail');
      // The same row again, offline: nothing is sent
      done = h.home.maintenanceAction(sifoon);
      await settle();
      await h.drop();
      expect(await done, 'home.netFail');
      expect(posts(h), 1);
      // The POST landed late: the next press finds it
      done = h.home.maintenanceAction(HomeView.maintAddOwn('Sifoon', 6, '2026-12-01'));
      await settle();
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'Sifoon')]));
      expect(await done, '');
      expect(posts(h), 1);
      // Remembered no more: the same row is a new press
      done = h.home.maintenanceAction(sifoon);
      await settle();
      expect(posts(h), 2);
      await h.answer(503, const {});
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'Sifoon')]));
      expect(await done, 'home.maintFailed');
      // Another rhythm is another row: sent at once
      done = h.home.maintenanceAction(HomeView.maintAddOwn('Sifoon', 12, ''));
      await settle();
      expect(posts(h), 3);
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m1'), row('m2', name: 'Sifoon'), row('m3', name: 'Sifoon', months: 12)])});
      expect(await done, '');
    });

    test('a load that shows the remembered own row answers the doubt: the next „Lisa“ of it is a new row, sent at once', () async {
      final h = await withHome();
      final sifoon = HomeView.maintAddOwn('Sifoon', 6, '');
      var done = h.home.maintenanceAction(sifoon);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.netFail');
      // The POST landed late; Hooldus opened again and read it. The screen drew the list while it loaded
      unawaited(h.home.loadExtras());
      await settle();
      expect(ids(h), ['m1']);
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'Sifoon')]));
      done = h.home.maintenanceAction(sifoon);
      await settle();
      expect(h.paths.last, 'POST /api/me/maintenance', reason: 'no read first');
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m1'), row('m2', name: 'Sifoon'), row('m3', name: 'Sifoon')])});
      expect(await done, '');
      expect(posts(h), 2);
    });

    test('another press\'s answer that shows the remembered own row answers the doubt too', () async {
      final h = await withHome();
      final sifoon = HomeView.maintAddOwn('Sifoon', 6, '');
      var done = h.home.maintenanceAction(sifoon);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.netFail');
      done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m1', lastDoneAt: '2026-12-11'), row('m2', name: 'Sifoon')])});
      expect(await done, '');
      // Its own load of the extras rides behind and fails: the answer alone has said it; the next „Lisa“ waits for nothing
      while (h.pending.isNotEmpty) {
        await h.drop();
      }
      done = h.home.maintenanceAction(sifoon);
      await settle();
      expect(h.paths.last, 'POST /api/me/maintenance', reason: 'no read first');
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m1'), row('m2', name: 'Sifoon'), row('m3', name: 'Sifoon')])});
      expect(await done, '');
    });

    test('a lost „Tehtud“ the server dated past midnight counts as landed', () async {
      final h = await withHome(items: [row('m1', lastDoneAt: '2026-06-01')]);
      final done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.drop();
      // The extras read before midnight said 2026-12-11; the server wrote its new day
      await h.answer(200, extrasWith([row('m1', lastDoneAt: '2026-12-12')]));
      expect(await done, '');
    });

    test('the 200 is the list at once; an extras load asked before the press does not bring the old list back', () async {
      final h = await withHome();
      unawaited(h.home.loadExtras());
      await settle();
      final done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      expect(h.home.kontoBusy, 'maint');
      await h.answerNewest(200, {'success': true, 'maintenance': upkeep([row('m1', lastDoneAt: '2026-12-11')])});
      expect(await done, '');
      expect(h.home.view.maintItems.single['lastDoneAt'], '2026-12-11');
      await h.answer(200, extrasWith([row('m1')]));
      expect(h.home.view.maintItems.single['lastDoneAt'], '2026-12-11', reason: 'asked before the press: asked again');
      // Asked again, once: the 200's own load rides on the one that runs; its answer is the list in the app's words
      expect(h.paths.where((p) => p.startsWith('GET /api/me/extras')).length, 2);
      await h.answer(200, extrasWith([row('m1', lastDoneAt: '2026-12-11', name: 'Filters')]));
      expect(h.home.view.maintItems.single['name'], 'Filters');
      expect(h.pending, isEmpty);
    });

    test('with no extras the press reads them first, and sends nothing when they cannot be read', () async {
      final h = await withHome(extras: false);
      var done = h.home.maintenanceAction(HomeView.maintAddSuggestion('gutters'));
      await settle();
      expect(h.paths, [startsWith('GET /api/me/extras')]);
      await h.drop();
      expect(await done, 'home.netFail');
      expect(posts(h), 0);
      done = h.home.maintenanceAction(HomeView.maintAddSuggestion('gutters'));
      await settle();
      await h.answer(200, extrasWith(const []));
      expect(posts(h), 1);
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m9', catalogId: 'gutters')])});
      expect(await done, '');
    });

    test('a 400 map in the app\'s language, 429 errMany, 401 signs out with nothing to say, one press at a time', () async {
      final h = await withHome();
      var done = h.home.maintenanceAction(HomeView.maintAddSuggestion('gutters'));
      await settle();
      expect(await h.home.maintenanceAction(HomeView.maintDone('m1')), isNull);
      expect(await h.home.setReminders(false), '', reason: 'one Konto request at a time');
      expect(posts(h), 1);
      await h.answer(400, {'error': {'et': 'See töö on juba nimekirjas', 'en': 'This job is already on the list'}});
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'See töö on juba nimekirjas');
      done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.answer(429, {'error': 'Too many requests'});
      expect(await done, 'home.errMany');
      done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await done, isNull);
      expect(h.home.kontoBusy, '');
    });

    test('a remembered own row the read does not show is sent after the read', () async {
      final h = await withHome();
      final sifoon = HomeView.maintAddOwn('Sifoon', 6, '');
      var done = h.home.maintenanceAction(sifoon);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.netFail');
      done = h.home.maintenanceAction(sifoon);
      await settle();
      expect(h.paths.last, startsWith('GET /api/me/extras'));
      await h.answer(200, extrasWith([row('m1')]));
      expect(posts(h), 2, reason: 'not on the list: sent');
      await h.answer(200, {'success': true, 'maintenance': upkeep([row('m1'), row('m2', name: 'Sifoon')])});
      expect(await done, '');
    });

    test('a lost own row of 90 letters is found as the server keeps it, cut at 80', () async {
      final h = await withHome();
      final done = h.home.maintenanceAction(HomeView.maintAddOwn('b' * 90, 6, ''));
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1'), row('m2', name: 'b' * 80)]));
      expect(await done, '');
      expect(posts(h), 1);
    });

    test('a lost „Tehtud“ of a row already done today is landed: the repeat writes the same day', () async {
      final h = await withHome(items: [row('m1', lastDoneAt: '2026-12-11')]);
      final done = h.home.maintenanceAction(HomeView.maintDone('m1'));
      await settle();
      await h.drop();
      await h.answer(200, extrasWith([row('m1', lastDoneAt: '2026-12-11')]));
      expect(await done, '');
    });

    test('a lost rhythm change or removal not found says maintFailed', () async {
      final h = await withHome();
      var done = h.home.maintenanceAction(HomeView.maintInterval('m1', 12));
      await settle();
      await h.answer(503, const {});
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.maintFailed');
      done = h.home.maintenanceAction(HomeView.maintRemove('m1'));
      await settle();
      await h.answer(503, const {});
      await h.answer(200, extrasWith([row('m1')]));
      expect(await done, 'home.maintFailed');
      expect(ids(h), ['m1']);
    });
  });

  group('osa 7f', () {
    final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
    final telliHome = ((fixture['tellis'] as List).first as Map<String, dynamic>)['home'] as Map<String, dynamic>;
    Map<String, dynamic> me({String email = 'mari@example.test'}) {
      final m = jsonDecode(jsonEncode(telliHome['me'])) as Map<String, dynamic>;
      (m['viewer'] as Map<String, dynamic>)['email'] = email;
      return m;
    }

    Map<String, dynamic> extrasWith({List<Map<String, dynamic>> more = const [], List<String>? interests}) {
      final e = jsonDecode(jsonEncode(telliHome['extras'])) as Map<String, dynamic>;
      e['requests'] = [...more, ...e['requests'] as List];
      if (interests != null) e['interests'] = interests;
      return e;
    }

    /// A home loaded as the app loads it: GET /api/me, then the extras
    Future<_Home> withTelli({bool extras = true, String email = 'mari@example.test'}) async {
      final h = _Home();
      unawaited(h.home.reload());
      await settle();
      await h.answer(200, me(email: email));
      extras ? await h.answer(200, extrasWith()) : await h.drop();
      h.calls.clear();
      return h;
    }

    Map<String, dynamic> body(_Home h, String open, {String date = '2026-12-20', String window = 'afternoon', String note = 'Palun ka rõdu klaasid.'}) =>
        h.home.view.telliBody(open: open, note: note, date: date, window: window, timing: 'pick');

    /// The wish as GET /api/me/extras gives it back (haldus.js serializeRequest), from what was sent
    Map<String, dynamic> wish(String id, Map<String, dynamic> b, {String note = 'Palun ka rõdu klaasid.', String email = 'mari@example.test', Object? own, String status = 'requested'}) => {
          'id': id,
          'serviceId': b['serviceId'],
          'preferredDate': b['preferredDate'],
          'timeWindow': b['timeWindow'],
          'note': note,
          'ownService': own,
          'submittedBy': {'name': 'Mari Maasikas', 'email': email},
          'status': status,
          'messages': <Object>[],
        };

    int posts(_Home h) => h.paths.where((p) => p == 'POST /api/me/requests').length;

    test('a wish that is in: its line, its row, and the home loads again for a visit the server placed at once', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      final sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.home.telliBusy, isTrue);
      expect(h.paths, ['POST /api/me/requests']);
      expect(jsonDecode(h.calls.single.body), b);
      await h.answer(200, {'request': wish('n1', b), 'providerName': 'Kristi Kask'});
      final r = await sent;
      expect(r, (done: h.home.view.telliDoneText('windows', {'providerName': 'Kristi Kask'}), error: '', checkoutUrl: ''));
      expect(r!.done, isNotEmpty);
      expect(h.home.view.requests.first['id'], 'n1');
      expect(h.home.telliBusy, isFalse);
      // haldus.js:5918 may confirm the wish and book the visit in the same call
      expect(h.paths.last, 'GET /api/me');
    });

    test('a card answer: its link, nothing on the list, and the next return from the browser loads at once', () async {
      final h = await withTelli();
      final sent = h.home.sendTelli('windows', body(h, 'windows'));
      await settle();
      await h.answer(200, {'checkoutUrl': 'https://checkout.stripe.test/c/1'});
      expect(await sent, (done: '', error: '', checkoutUrl: 'https://checkout.stripe.test/c/1'));
      expect(h.paths, ['POST /api/me/requests']);
      // Seconds after the load: a return would wait a minute, a payment's return does not
      await h.home.resumed().timeout(Duration.zero, onTimeout: () {});
      await settle();
      expect(h.paths.last, 'GET /api/me');
    });

    test('a lost answer finds its wish by what the server keeps: service, own service, day, time, note and sender', () async {
      final h0 = await withTelli();
      final b = body(h0, 'windows');
      final own = body(h0, 'own-oven');
      final cases = <(String, String, Map<String, dynamic>, Map<String, dynamic>, bool)>[
        ('the same', 'windows', b, wish('n1', b), true),
        ('confirmed at once', 'windows', b, wish('n1', b, status: 'confirmed'), true),
        ('another day', 'windows', b, wish('n1', {...b, 'preferredDate': '2026-12-21'}), false),
        ('another time', 'windows', b, wish('n1', {...b, 'timeWindow': 'morning'}), false),
        ('another note', 'windows', b, wish('n1', b, note: 'Palun ka rõdu.'), false),
        ('another service', 'windows', b, wish('n1', {...b, 'serviceId': 'deep-clean'}), false),
        ('another member', 'windows', b, wish('n1', b, email: 'jaan@example.test'), false),
        ('an e-mail in capitals', 'windows', b, wish('n1', b, email: 'Mari@Example.test'), true),
        ('an own service, its name first', 'own-oven', own, wish('n1', own, note: 'Ahju puhastus. Palun ka rõdu klaasid.', own: {'id': 'own-oven', 'name': 'Ahju puhastus'}), true),
        ('an own service without its name', 'own-oven', own, wish('n1', own, own: {'id': 'own-oven', 'name': 'Ahju puhastus'}), false),
        ('another own service', 'own-oven', own, wish('n1', own, note: 'Ahju puhastus. Palun ka rõdu klaasid.', own: {'id': 'own-closet', 'name': 'Riidekapp korda'}), false),
      ];
      for (final (why, open, sentBody, there, found) in cases) {
        final h = await withTelli();
        final sent = h.home.sendTelli(open, sentBody);
        await settle();
        await h.drop();
        expect(h.paths, ['POST /api/me/requests', 'GET /api/me/extras?lang=et'], reason: why);
        await h.answer(200, extrasWith(more: [there]));
        final r = await sent;
        expect(r, found ? (done: h.home.view.telliDoneText(open, const {}), error: '', checkoutUrl: '') : (done: '', error: 'home.netFail', checkoutUrl: ''), reason: why);
        // Found is as the 200: the home loads again for a visit the server placed at once
        await settle();
        expect(h.paths.last == 'GET /api/me', found, reason: why);
      }
    });

    test('a wish there before the press is not this one, and an unknown e-mail matches on the rest', () async {
      for (final (why, there, found) in [
        ('only the old one', <String>[], false),
        ('a new one, sender unknown to the app', ['jaan@example.test'], true),
      ]) {
        final h = await withTelli(email: '');
        final b = body(h, 'windows');
        // An old wish of the same: it was on the list before the press
        final old = wish('old', b);
        final first = h.home.sendTelli('windows', b);
        await settle();
        await h.answer(200, {'request': old});
        await first;
        await h.answer(200, me(email: ''));
        await h.answer(200, extrasWith(more: [old]));
        h.calls.clear();
        final sent = h.home.sendTelli('windows', b);
        await settle();
        await h.answer(500, {'error': 'Server error'});
        expect(h.paths, ['POST /api/me/requests', 'GET /api/me/extras?lang=et'], reason: why);
        await h.answer(200, extrasWith(more: [for (final e in there) wish('n2', b, email: e), old]));
        expect((await sent)?.error, found ? '' : 'home.telliFailed', reason: why);
      }
    });

    test('not found: the same press reads first and does not send what is now there; another day sends at once', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      var sent = h.home.sendTelli('windows', b);
      await settle();
      await h.answer(503, {'error': 'Server error'});
      await h.answer(200, extrasWith());
      expect((await sent)?.error, 'home.telliFailed');
      expect(posts(h), 1);

      // The same wish: the extras first, and it is there now
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      expect((await sent)?.done, isNotEmpty);
      expect(posts(h), 0);
      // Found is as the 200: the home loads again
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et', 'GET /api/me']);
      await h.answer(200, me());
      await h.answer(200, extrasWith(more: [wish('n1', b)]));

      // A second loss, not found twice: the same reads again and then sends
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      expect(h.paths, ['GET /api/me/extras?lang=et', 'POST /api/me/requests']);
      await h.answer(200, {'request': wish('n2', b)});
      expect((await sent)?.done, isNotEmpty);
      // The home's load after the wish
      await h.answer(200, me());
      await h.answer(200, extrasWith(more: [wish('n2', b), wish('n1', b)]));

      // Another day after a loss is another wish: it goes at once
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(more: [wish('n2', b), wish('n1', b)]));
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      sent = h.home.sendTelli('windows', body(h, 'windows', date: '2026-12-21'));
      await settle();
      expect(h.paths, ['POST /api/me/requests']);
      await h.answer(200, {'request': wish('n3', body(h, 'windows', date: '2026-12-21'))});
      await sent;
    });

    test('a load does not forget the lost wish: the form still shows its line, so the same press reads and finds it', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      var sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.drop();
      expect((await sent)?.error, 'home.netFail');
      // A load in the background (a return to the app) shows the wish while the form still says it failed
      unawaited(h.home.loadExtras());
      await settle();
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      expect((await sent)?.done, h.home.view.telliDoneText('windows', const {}));
      // Found is as the 200: the home loads again for a visit the server placed at once
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et', 'GET /api/me']);
      expect(posts(h), 0);
    });

    test('a 500 with the server\'s sentence is not a lost answer: the card did not open and the wish is gone', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      // As the server sends it: core.pick has already chosen the language (haldus.js:6635)
      var sent = h.home.sendTelli('windows', b);
      await settle();
      await h.answer(500, {'error': 'Makse ei avanenud. Proovi uuesti.'});
      expect(await sent, (done: '', error: 'Makse ei avanenud. Proovi uuesti.', checkoutUrl: ''));
      expect(h.paths, ['POST /api/me/requests']);
      // A map says its language as well
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.answer(500, {'error': {'et': 'Makse ei avanenud. Proovi uuesti.', 'en': 'The payment did not open. Try again.'}});
      expect((await sent)?.error, 'Makse ei avanenud. Proovi uuesti.');
      // Nothing to look for: the same press sends at once
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths, ['POST /api/me/requests']);
      await h.answer(400, {'error': {'et': 'Vali päev.'}});
      expect((await sent)?.error, 'Vali päev.');
      // The router's own 500 is technical: a lost answer, the extras are read
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.answer(500, {'error': 'Server error'});
      await settle();
      expect(h.paths, ['POST /api/me/requests', 'GET /api/me/extras?lang=et']);
      await h.answer(200, h.home.extras!);
      expect((await sent)?.error, h.home.t('home.telliFailed'));
    });

    test('an interest after a lost answer: the extras say whether it is in, and nothing is kept', () async {
      final h = await withTelli();
      expect(h.home.view.telliGathering('babysitting'), isTrue);
      final b = body(h, 'babysitting', note: '');
      var sent = h.home.sendTelli('babysitting', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(interests: ['dog-walk', 'babysitting']));
      expect(await sent, (done: 'home.noted', error: '', checkoutUrl: ''));

      final lawn = body(h, 'lawn');
      sent = h.home.sendTelli('lawn', lawn);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(interests: ['dog-walk', 'babysitting']));
      expect((await sent)?.error, 'home.netFail');
      // The server keeps one interest per service and mails only a new note: the press goes again at once
      h.calls.clear();
      sent = h.home.sendTelli('lawn', lawn);
      await settle();
      expect(h.paths, ['POST /api/me/requests']);
      await h.answer(200, {'success': true, 'interest': true, 'serviceId': 'lawn'});
      expect((await sent)?.done, h.home.view.telliDoneText('lawn', {'interest': true}));
    });

    test('unread extras are read before the press; a failed read sends nothing', () async {
      final h = await withTelli(extras: false);
      expect(h.home.view.extrasLoaded, isFalse);
      final b = {'serviceId': 'windows', 'preferredDate': '2026-12-20', 'timeWindow': 'afternoon', 'note': 'x', 'access': '', 'urgent': false, 'addonIds': <String>[]};
      final sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.drop();
      expect(await sent, (done: '', error: 'home.netFail', checkoutUrl: ''));
      expect(posts(h), 0);
      expect(h.home.telliBusy, isFalse);
    });

    test('one at a time; signed out says nothing; 400 and 429 say the server\'s line', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      final sent = h.home.sendTelli('windows', b);
      await settle();
      expect(await h.home.sendTelli('windows', b), isNull);
      expect(await h.home.sendTelliNote('Palun ka rõdu klaasid.'), isNull);
      expect(posts(h), 1);
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await sent, isNull);
      expect(h.home.kontoBusy, '');
      for (final (status, data, line) in [
        (400, {'error': {'et': 'Esimene vaba päev on 20.12.'}}, 'Esimene vaba päev on 20.12.'),
        (429, {'error': 'Too many requests'}, 'home.errMany'),
        (429, {'error': {'et': 'Sul on juba mitu vastuseta soovi.'}}, 'Sul on juba mitu vastuseta soovi.'),
      ]) {
        final again = h.home.sendTelli('windows', b);
        await settle();
        await h.answer(status, data);
        expect((await again)?.error, line);
      }
    });

    test('„Muu soov“ is Kodu\'s note: the same text after a lost answer is checked first from either screen', () async {
      final h = await withTelli();
      const text = '  Palun ka rõdu klaasid.  ';
      final note = h.home.view.noteText(null, text);
      final sent = h.home.sendTelliNote(text);
      await settle();
      expect(h.home.telliBusy, isTrue);
      expect(jsonDecode(h.calls.single.body), HomeView.noteBody(note));
      await h.answer(502, {'error': 'Server error'});
      await h.answer(200, extrasWith());
      expect(await sent, 'home.telliFailed');
      expect(h.home.telliBusy, isFalse);
      // Kodu's „Kirjuta …“ with the same text reads first and finds it
      h.calls.clear();
      final kodu = h.home.sendNote(null, text, sent: (_, _) {});
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(more: [{'id': 'n1', 'serviceId': 'cleaning-note', 'note': note, 'status': 'requested', 'messages': <Object>[]}]));
      expect(await kodu, '');
      expect(posts(h), 0);
    });

    // ---- lens 4 (mutation round): the parts of the lost-answer key and the doubt's life the cases above leave open ----

    test('the viewer\'s e-mail counts in small letters: a lost wish of „Mari@Example.TEST“ is found', () async {
      final h = await withTelli(email: 'Mari@Example.TEST');
      final b = body(h, 'windows');
      final sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(more: [wish('n1', b)]));
      expect(await sent, (done: h.home.view.telliDoneText('windows', const {}), error: '', checkoutUrl: ''));
    });

    test('after a lost wish that was not found, another time, text or service is another wish: it goes at once', () async {
      for (final (why, open, other) in [
        ('another time', 'windows', (_Home h) => body(h, 'windows', window: 'morning')),
        ('another text', 'windows', (_Home h) => body(h, 'windows', note: 'Palun ka rõdu.')),
        ('another service', 'deep-clean', (_Home h) => body(h, 'deep-clean')),
      ]) {
        final h = await withTelli();
        final sent = h.home.sendTelli('windows', body(h, 'windows'));
        await settle();
        await h.drop();
        await h.answer(200, extrasWith());
        expect((await sent)?.error, 'home.netFail', reason: why);
        h.calls.clear();
        unawaited(h.home.sendTelli(open, other(h)));
        await settle();
        expect(h.paths, ['POST /api/me/requests'], reason: why);
      }
    });

    test('another wish that is in leaves a lost wish\'s check: the lost one still reads first', () async {
      final h = await withTelli();
      final a = body(h, 'windows');
      var sent = h.home.sendTelli('windows', a);
      await settle();
      await h.drop();
      await h.drop();
      expect((await sent)?.error, 'home.netFail');
      final b = body(h, 'windows', date: '2026-12-21');
      sent = h.home.sendTelli('windows', b);
      await settle();
      expect(h.paths.last, 'POST /api/me/requests');
      await h.answer(200, {'request': wish('n2', b)});
      expect((await sent)?.done, isNotEmpty);
      // The home's load after it does not show the first wish
      await h.answer(200, me());
      await h.answer(200, extrasWith(more: [wish('n2', b)]));
      h.calls.clear();
      unawaited(h.home.sendTelli('windows', a));
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
    });

    test('the same wish sent again after its lost answer and in: a later same press is a new wish, also when the load after it fails', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      var sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith());
      expect((await sent)?.error, 'home.netFail');
      // The same: read first, not there, sent, and in
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.answer(200, extrasWith());
      await h.answer(200, {'request': wish('n1', b)});
      expect((await sent)?.done, isNotEmpty);
      // The home's load after it fails: GET /api/me, then the extras
      await h.drop();
      await h.drop();
      h.calls.clear();
      unawaited(h.home.sendTelli('windows', b));
      await settle();
      expect(h.paths, ['POST /api/me/requests'], reason: 'the wish just in is not the lost one: a second press is a second wish');
    });

    test('the same press after a lost wish, when its check cannot read the extras, sends nothing', () async {
      final h = await withTelli();
      final b = body(h, 'windows');
      var sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith());
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      sent = h.home.sendTelli('windows', b);
      await settle();
      await h.drop();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      expect(await sent, (done: '', error: 'home.netFail', checkoutUrl: ''));
    });

    group('osa 7g: back from the card payment', () {
      const stripe = 'https://checkout.stripe.test/c/1';

      /// A card answer for this wish: the mark the returns look for
      Future<void> pay(_Home h, Map<String, dynamic> b, [String url = stripe]) async {
        final sent = h.home.sendTelli('windows', b);
        await settle();
        await h.answer(200, {'checkoutUrl': url});
        expect((await sent)?.checkoutUrl, url);
        h.calls.clear();
      }

      /// GET /api/me with the visits of the placed wishes: Kodu has them
      Map<String, dynamic> meWith(List<Map<String, dynamic>> wishes) => {
            ...me(),
            'bookings': [
              for (final w in wishes)
                if (w['bookingId'] != null) {'id': w['bookingId'], 'status': 'scheduled', 'scheduledAt': '2026-12-20T08:00:00.000Z'},
            ],
          };

      /// A return from the browser whose GET /api/me and extras answer, the extras with these wishes
      Future<void> back(_Home h, List<Map<String, dynamic>> more) async {
        final r = h.home.resumed();
        await settle();
        expect(h.paths.take(1), ['GET /api/me'], reason: 'the return loads at once');
        await h.answer(200, meWith(more));
        await h.answer(200, extrasWith(more: more));
        await r;
      }

      Map<String, dynamic> placed(String id, Map<String, dynamic> b) => {...wish(id, b, status: 'confirmed'), 'bookingId': 'bk-$id'};

      test('the paid wish placed with its visit says paidBack once, the mark goes, and the next return keeps the minute', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, [placed('n1', b)]);
        expect(h.paths, ['GET /api/me', 'GET /api/me/extras?lang=et']);
        expect(h.home.takePaidLine(), 'home.paidBack');
        expect(h.home.takePaidLine(), '', reason: 'taken once');
        expect(h.activeTimers, isEmpty, reason: 'found: no retry');
        h.calls.clear();
        await h.home.resumed();
        await settle();
        expect(h.paths, isEmpty, reason: 'nothing looked for: the minute again');
      });

      test('a paid wish that waits for the housekeeper says it was sent, not that the time is on Kodu', () async {
        for (final (why, w) in [
          ('requested', (Map<String, dynamic> b) => wish('n1', b)),
          ('confirmed without its visit', (Map<String, dynamic> b) => wish('n1', b, status: 'confirmed')),
          ('answered by her', (Map<String, dynamic> b) => wish('n1', b, status: 'answered')),
        ]) {
          final h = await withTelli();
          final b = body(h, 'windows');
          await pay(h, b);
          await back(h, [w(b)]);
          expect(h.home.takePaidLine(), 'home.telliSent', reason: why);
        }
      });

      test('another member\'s wish, another day or a wish there before is not the paid one, and every return looks again at once', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        h.home.addRequest(wish('n0', b));
        await pay(h, b);
        for (final (why, w) in [
          ('another member', wish('n1', b, email: 'jaan@example.test')),
          ('another day', wish('n2', {...b, 'preferredDate': '2026-12-21'})),
          ('there before', wish('n0', b)),
        ]) {
          await back(h, [w]);
          expect(h.home.takePaidLine(), '', reason: why);
          expect(h.paths, ['GET /api/me', 'GET /api/me/extras?lang=et'], reason: 'seconds after the last load: $why');
          h.calls.clear();
        }
        await back(h, [placed('n3', b)]);
        expect(h.home.takePaidLine(), 'home.paidBack');
      });

      test('not in yet: again 3 s and 7 s more after each load ends, the third finds it; two empty retries end there', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, []);
        expect(h.home.takePaidLine(), '');
        expect([for (final x in h.activeTimers) x.wait], [const Duration(seconds: 3)]);
        h.calls.clear();
        await h.activeTimers.single.fire();
        expect(h.paths, ['GET /api/me']);
        expect(h.activeTimers, isEmpty, reason: 'the next counts from the end of this load');
        await h.answer(200, me());
        await h.answer(200, extrasWith());
        expect([for (final x in h.activeTimers) x.wait], [const Duration(seconds: 7)]);
        await h.activeTimers.single.fire();
        await h.answer(200, me());
        await h.answer(200, extrasWith(more: [placed('n1', b)]));
        expect(h.home.takePaidLine(), 'home.paidBack');
        expect(h.activeTimers, isEmpty);

        final e = await withTelli();
        final eb = body(e, 'windows');
        await pay(e, eb);
        await back(e, []);
        for (var i = 0; i < 2; i++) {
          await e.activeTimers.single.fire();
          await e.answer(200, me());
          await e.answer(200, extrasWith());
        }
        expect(e.activeTimers, isEmpty, reason: 'the wish waits for the next return');
        expect(e.pending, isEmpty);
        e.calls.clear();
        await back(e, [placed('n1', eb)]);
        expect(e.home.takePaidLine(), 'home.paidBack', reason: 'the next return, within the minute, still looks');
      });

      test('a pause ends the retries, also one paused while its load runs; a newer return starts them anew', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, []);
        final first = h.activeTimers.single;
        h.home.pause();
        expect(first.isActive, isFalse);
        await back(h, []);
        await h.activeTimers.single.fire();
        h.home.pause();
        await h.answer(200, me());
        await h.answer(200, extrasWith());
        expect(h.activeTimers, isEmpty, reason: 'paused during the load: no next retry');
        // A return during the retry's wait: the old chain goes, the new one starts at 3 s
        await back(h, []);
        final old = h.activeTimers.single;
        await back(h, []);
        expect(old.isActive, isFalse);
        expect([for (final x in h.activeTimers) x.wait], [const Duration(seconds: 3)]);
      });

      test('another session or an hour on: the mark ends, a return keeps the minute and no line comes', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        h.api.token = 'another-session';
        await h.home.resumed();
        await settle();
        expect(h.paths, isEmpty, reason: 'signed in again elsewhere: no load for the old payment');

        final o = await withTelli();
        final ob = body(o, 'windows');
        await pay(o, ob);
        await back(o, []);
        final retry = o.activeTimers.single;
        o.clock.at = o.clock.at.add(const Duration(minutes: 61));
        o.calls.clear();
        await retry.fire();
        expect(o.paths, isEmpty, reason: 'an hour on the retry loads nothing');
        await back(o, [placed('n1', ob)]);
        expect(o.home.takePaidLine(), '', reason: 'the wish comes with the load, without a line');
        expect(o.activeTimers, isEmpty);
      });

      test('a newer load that takes over still finds it, and any extras answer does: a load asked by a press', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        final r = h.home.resumed();
        await settle();
        final pressed = h.home.reload(asked: true);
        await settle();
        expect(h.paths, ['GET /api/me', 'GET /api/me']);
        await h.answer(200, me());
        await h.answer(200, me());
        await h.answer(200, extrasWith(more: [placed('n1', b)]));
        await r;
        await pressed;
        expect(h.home.takePaidLine(), 'home.paidBack');
        expect(h.activeTimers, isEmpty, reason: 'the retry the first return set goes with the find');
      });

      test('a placed wish whose visit GET /api/me did not have yet loads Kodu once more; an extras load alone does too', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        final r = h.home.resumed();
        await settle();
        // The webhook books the visit and then confirms the wish: it came between the two answers
        await h.answer(200, me());
        await h.answer(200, extrasWith(more: [placed('n1', b)]));
        await r;
        expect(h.home.takePaidLine(), 'home.paidBack');
        expect(h.paths.last, 'GET /api/me', reason: 'Kodu loads the visit the line points at');
        await h.answer(200, meWith([placed('n1', b)]));
        await h.answer(200, extrasWith(more: [placed('n1', b)]));
        expect(h.home.view.bookings.map((x) => x['id']), contains('bk-n1'));
        expect(h.pending, isEmpty, reason: 'once: the mark is gone');

        final e = await withTelli();
        final eb = body(e, 'windows');
        await pay(e, eb);
        final load = e.home.loadExtras();
        await settle();
        await e.answer(200, extrasWith(more: [placed('n1', eb)]));
        await load;
        expect(e.home.takePaidLine(), 'home.paidBack');
        expect(e.paths, ['GET /api/me/extras?lang=et', 'GET /api/me']);
      });

      test('a wish cancelled before the app found it, unpaid or not, says nothing and is no longer looked for', () async {
        for (final status in ['cancelled', 'declined']) {
          final h = await withTelli();
          final b = body(h, 'windows');
          await pay(h, b);
          await back(h, [wish('n1', b, status: status)]);
          expect(h.home.takePaidLine(), '', reason: status);
          expect(h.activeTimers, isEmpty, reason: '$status: found, no retry');
          h.calls.clear();
          await h.home.resumed();
          await settle();
          expect(h.paths, isEmpty, reason: '$status: the minute again');
        }
      });

      test('a return with no pause before it, while a retry\'s load runs, ends that chain: one retry at a time', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, []);
        await h.activeTimers.single.fire();
        // inactive → resumed (Control Center, a system sheet) calls onResume without onHide (main.dart)
        final r = h.home.resumed();
        await settle();
        await h.answer(200, me());
        await h.answer(200, me());
        await h.answer(200, extrasWith());
        await r;
        expect([for (final x in h.activeTimers) x.wait], [const Duration(seconds: 3)], reason: 'the older chain ends with the newer return');
      });

      test('a visit id on a cancelled wish does not say the time is on Kodu', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, [{...wish('n1', b, status: 'cancelled'), 'bookingId': 'bk-n1'}]);
        expect(h.home.takePaidLine(), '', reason: 'cancelled, though the visit id stayed (haldus.js:2105)');
      });

      test('the mark is the session\'s it was paid in: signed in with a token, the return finds the wish', () async {
        final h = await withTelli();
        h.api.token = 'session-a';
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, [placed('n1', b)]);
        expect(h.home.takePaidLine(), 'home.paidBack');
      });

      test('within the hour the mark holds: 59 minutes on, the return still finds the wish and says so', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        h.clock.at = h.clock.at.add(const Duration(minutes: 59));
        await back(h, [placed('n1', b)]);
        expect(h.home.takePaidLine(), 'home.paidBack');
      });

      test('a new card payment drops the earlier payment\'s line that Telli has not shown', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        await back(h, [placed('n1', b)]);
        await pay(h, body(h, 'windows', date: '2026-12-22'), 'https://checkout.stripe.test/c/2');
        expect(h.home.takePaidLine(), '');
      });


      test('a new card payment takes the place of the one before', () async {
        final h = await withTelli();
        final b = body(h, 'windows');
        await pay(h, b);
        final b2 = body(h, 'windows', date: '2026-12-22');
        await pay(h, b2, 'https://checkout.stripe.test/c/2');
        await back(h, [placed('n1', b)]);
        expect(h.home.takePaidLine(), '', reason: 'the first payment is no longer looked for');
        await back(h, [placed('n1', b), placed('n2', b2)]);
        expect(h.home.takePaidLine(), 'home.paidBack');
      });
    });
  });

  group('osa 7f2', () {
    final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
    final tellis = (fixture['tellis'] as List).cast<Map<String, dynamic>>();
    // The housekeeper's own client, and the SUKODA home where the card pays the clean
    final ownHome = tellis.first['home'] as Map<String, dynamic>;
    final cardHome = tellis.firstWhere((c) => c['open'] == 'clean' && (c['data'] as Map?)?['checkoutUrl'] != null)['home'] as Map<String, dynamic>;
    Map<String, dynamic> copy(Object? x) => jsonDecode(jsonEncode(x)) as Map<String, dynamic>;
    Map<String, dynamic> me(Map<String, dynamic> home) {
      final m = copy(home['me']);
      (m['viewer'] as Map<String, dynamic>)['email'] = 'mari@example.test';
      return m;
    }

    Map<String, dynamic> extrasWith(Map<String, dynamic> home, [List<Map<String, dynamic>> more = const []]) {
      final e = copy(home['extras']);
      e['requests'] = [...more, ...e['requests'] as List];
      return e;
    }

    Future<_Home> withHome(Map<String, dynamic> home) async {
      final h = _Home();
      unawaited(h.home.reload());
      await settle();
      await h.answer(200, me(home));
      await h.answer(200, extrasWith(home));
      h.calls.clear();
      return h;
    }

    Map<String, dynamic> cleanBody(_Home h, {Set<String> addons = const {'windows', 'flowers'}, int amount = 40}) => h.home.view.telliBody(
      open: 'clean',
      note: '',
      date: '2026-12-20',
      window: 'morning',
      timing: 'pick',
      addons: addons,
      flowerMode: 'tone',
      flowerTone: 'Roosad tulbid',
      flowerAmount: amount,
    );
    Map<String, dynamic> flowersBody(_Home h, {int amount = 35}) =>
        h.home.view.telliBody(open: 'flowers', note: '', date: '2026-12-20', window: 'afternoon', timing: 'pick', flowerAmount: amount);

    /// The wish as the server keeps it (haldus.js:6576–6585) and GET /api/me/extras gives it back (serializeRequest)
    Map<String, dynamic> kept(String id, Map<String, dynamic> b, {List<String>? addons, String? price, String? flowerPrice}) => {
      'id': id,
      'serviceId': b['serviceId'],
      'preferredDate': b['preferredDate'],
      'timeWindow': b['timeWindow'],
      'note': b['note'],
      'addons': addons ?? b['addonIds'],
      'price': price,
      'flowerPrice': flowerPrice,
      'ownService': null,
      'submittedBy': {'name': 'Mari Maasikas', 'email': 'mari@example.test'},
      'status': 'requested',
      'messages': <Object>[],
    };

    test('the clean\'s price is asked with its add-ons and the card; another service\'s with neither', () async {
      final h = await withHome(ownHome);
      final q = h.home.telliQuote('extra-clean', addonIds: ['flowers', 'windows'], pay: true);
      await settle();
      expect(h.paths, ['POST /api/me/requests/quote']);
      expect(jsonDecode(h.calls.single.body), {'serviceId': 'extra-clean', 'addonIds': ['flowers', 'windows'], 'pay': true});
      await h.answer(200, {'residentCents': 14000});
      expect(await q, {'residentCents': 14000});
      h.calls.clear();
      final w = h.home.telliQuote('windows');
      await settle();
      expect(jsonDecode(h.calls.single.body), {'serviceId': 'windows', 'addonIds': <String>[], 'pay': false});
      await h.answer(500, {'error': 'Server error'});
      expect(await w, isNull);
    });

    test('a lost clean is found by its add-ons and its bouquet\'s sum as the server keeps them, a lost bouquet by its price', () async {
      final h0 = await withHome(ownHome);
      final c = cleanBody(h0), plain = cleanBody(h0, addons: {'linens'}), f = flowersBody(h0);
      expect(c['addonIds'], ['flowers', 'windows']);
      expect((c['flowerAmount'], plain.containsKey('flowerAmount')), (40, false));
      final cases = <(String, String, Map<String, dynamic>, Map<String, dynamic>, bool)>[
        ('the clean as kept', 'clean', c, kept('n1', c, flowerPrice: '40 €'), true),
        ('its add-ons in another order', 'clean', c, kept('n1', c, addons: ['windows', 'flowers'], flowerPrice: '40 €'), true),
        ('another sum', 'clean', c, kept('n1', c, flowerPrice: '45 €'), false),
        ('no bouquet kept', 'clean', c, kept('n1', c), false),
        ('other add-ons', 'clean', c, kept('n1', c, addons: ['windows'], flowerPrice: '40 €'), false),
        ('a clean without flowers, no sum on either', 'clean', plain, kept('n1', plain), true),
        ('a clean without flowers, a sum kept', 'clean', plain, kept('n1', plain, flowerPrice: '35 €'), false),
        ('the flowers by their price', 'flowers', f, kept('n1', f, price: '35 €'), true),
        ('the flowers, another price', 'flowers', f, kept('n1', f, price: '40 €'), false),
      ];
      for (final (why, open, sentBody, there, found) in cases) {
        final h = await withHome(ownHome);
        h.home.telliWhen.addons.addAll({for (final id in sentBody['addonIds'] as List) '$id'});
        final sent = h.home.sendTelli(open, sentBody);
        await settle();
        await h.drop();
        expect(h.paths, ['POST /api/me/requests', 'GET /api/me/extras?lang=et'], reason: why);
        await h.answer(200, extrasWith(ownHome, [there]));
        final r = await sent;
        expect(r, found ? (done: h.home.view.telliDoneText(open, const {}), error: '', checkoutUrl: '') : (done: '', error: 'home.netFail', checkoutUrl: ''),
            reason: why);
        // Found is as the 200: the add-ons go; not found, they stay for the same press
        expect(h.home.telliWhen.addons.isEmpty, found || (sentBody['addonIds'] as List).isEmpty, reason: why);
      }
    });

    test('a lost bouquet not found: the same press reads first, another sum sends at once', () async {
      final h = await withHome(ownHome);
      final f = flowersBody(h);
      var sent = h.home.sendTelli('flowers', f);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(ownHome));
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      sent = h.home.sendTelli('flowers', f);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(ownHome, [kept('n1', f, price: '35 €')]));
      expect((await sent)?.done, isNotEmpty);
      expect(h.paths.where((p) => p == 'POST /api/me/requests'), isEmpty);
      await settle();
      await h.answer(200, me(ownHome));
      await h.answer(200, extrasWith(ownHome, [kept('n1', f, price: '35 €')]));
      // Lost again, then 40 €: another bouquet, sent at once
      h.calls.clear();
      sent = h.home.sendTelli('flowers', f);
      await settle();
      expect(h.paths, ['POST /api/me/requests'], reason: 'the bouquet just found is not a lost one');
      await h.drop();
      await h.answer(200, extrasWith(ownHome, [kept('n1', f, price: '35 €')]));
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      sent = h.home.sendTelli('flowers', flowersBody(h, amount: 40));
      await settle();
      expect(h.paths, ['POST /api/me/requests']);
      expect(jsonDecode(h.calls.single.body)['flowerAmount'], 40);
      await h.answer(200, {'request': kept('n2', flowersBody(h, amount: 40), price: '40 €')});
      expect((await sent)?.done, isNotEmpty);
    });

    test('a card clean whose answer is lost waits for the card, not among the extras: the same press reads, then opens a new payment', () async {
      final h = await withHome(cardHome);
      h.home.telliWhen.addons.add('linens');
      final c = cleanBody(h, addons: {'linens'});
      expect(c['pay'], isTrue);
      var sent = h.home.sendTelli('clean', c);
      await settle();
      await h.drop();
      // haldus.js:6114: a wish that waits for the card is left out of the extras
      await h.answer(200, extrasWith(cardHome));
      expect((await sent)?.error, 'home.netFail');
      expect(h.home.telliWhen.addons, {'linens'});
      h.calls.clear();
      sent = h.home.sendTelli('clean', c);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(cardHome));
      expect(h.paths, ['GET /api/me/extras?lang=et', 'POST /api/me/requests']);
      await h.answer(200, {'checkoutUrl': 'https://checkout.stripe.test/c/2'});
      expect(await sent, (done: '', error: '', checkoutUrl: 'https://checkout.stripe.test/c/2'));
      // The payment page has the add-ons; they stay until a wish is in
      expect(h.home.telliWhen.addons, {'linens'});
    });

    test('the add-ons go only once a wish or an interest is in: a refusal keeps them', () async {
      final h = await withHome(ownHome);
      h.home.telliWhen.addons.addAll({'windows', 'flowers'});
      var sent = h.home.sendTelli('clean', cleanBody(h));
      await settle();
      await h.answer(400, {'error': 'Kuupäev peab olema järgmise 120 päeva sees'});
      expect((await sent)?.error, 'Kuupäev peab olema järgmise 120 päeva sees');
      expect(h.home.telliWhen.addons, {'windows', 'flowers'});
      sent = h.home.sendTelli('clean', cleanBody(h));
      await settle();
      await h.answer(200, {'request': kept('n1', cleanBody(h), flowerPrice: '40 €'), 'providerName': 'Kristi Kask'});
      expect((await sent)?.done, isNotEmpty);
      expect(h.home.telliWhen.addons, isEmpty);
    });

    test('a lost clean not found: the same clean with other add-ons is another wish and sends at once, so a lost one found later cannot stand for it', () async {
      final h = await withHome(ownHome);
      h.home.telliWhen.addons.add('windows');
      final windows = cleanBody(h, addons: {'windows'});
      var sent = h.home.sendTelli('clean', windows);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(ownHome));
      expect((await sent)?.error, 'home.netFail');
      h.calls.clear();
      final linens = cleanBody(h, addons: {'linens'});
      sent = h.home.sendTelli('clean', linens);
      await settle();
      expect(h.paths, ['POST /api/me/requests'], reason: 'not the lost windows clean: it does not read first');
      expect(jsonDecode(h.calls.single.body)['addonIds'], ['linens']);
      await h.answer(200, {'request': kept('n2', linens), 'providerName': 'Kristi Kask'});
      expect((await sent)?.done, isNotEmpty);
    });

    test('a lost clean not found: its same press reads first, finds it, sends nothing and lets its add-ons go as after a 200', () async {
      final h = await withHome(ownHome);
      h.home.telliWhen.addons.addAll({'windows', 'flowers'});
      final c = cleanBody(h);
      var sent = h.home.sendTelli('clean', c);
      await settle();
      await h.drop();
      await h.answer(200, extrasWith(ownHome));
      expect((await sent)?.error, 'home.netFail');
      expect(h.home.telliWhen.addons, {'windows', 'flowers'});
      h.calls.clear();
      sent = h.home.sendTelli('clean', c);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et']);
      await h.answer(200, extrasWith(ownHome, [kept('n1', c, flowerPrice: '40 €')]));
      expect((await sent)?.done, isNotEmpty);
      expect(h.paths.where((p) => p == 'POST /api/me/requests'), isEmpty);
      expect(h.home.telliWhen.addons, isEmpty);
    });
  });

  group('osa 7h1: Anna kodu üle and Kustuta konto', () {
    Map<String, Object?> sent(_Home h) => jsonDecode(h.calls.last.body) as Map<String, Object?>;
    const sentence = {'error': {'et': 'Kood ei kehti.', 'en': 'The code is not valid.'}};

    test('„Anna üle“ sends the name, the address and confirm; the note is up while it runs, and every 200 is the end', () async {
      final h = _Home();
      final run = h.home.handOver('  Uus Omanik ', ' uus@example.test ');
      await settle();
      expect(h.paths, ['POST /api/me/handover']);
      expect(sent(h), {'name': 'Uus Omanik', 'email': 'uus@example.test', 'confirm': true});
      // A return from the background or a 7g retry may hear the server's 401 before this answer (haldus.js:6398)
      expect([h.home.endNote, h.home.kontoBusy], ['home.handoverSent', 'handover']);
      expect(await h.home.handOver('Teine', 'teine@example.test'), isNull, reason: 'one at a time');
      await h.answer(200, {'success': true, 'mailed': true, 'cardStopped': false});
      expect(await run, (end: 'home.handoverSent', error: ''));
      expect(h.home.kontoBusy, '');
      expect(h.paths, ['POST /api/me/handover']);
    });

    test('a refusal that wrote nothing says so and takes its note down: 400, 403, 502 `mail`, 429', () async {
      for (final (status, body, line) in [
        (400, {'error': 'name'}, 'home.handoverFail'),
        (400, {'error': 'email'}, 'home.handoverFail'),
        (403, {'error': 'Forbidden'}, 'home.handoverFail'),
        (502, {'error': 'mail'}, 'home.handoverFail'),
        (429, {'error': 'Too many requests'}, 'home.errMany'),
      ]) {
        final h = _Home();
        final run = h.home.handOver('Uus Omanik', 'uus@example.test');
        await settle();
        await h.answer(status, body);
        expect(await run, (end: '', error: line), reason: '$status $body');
        expect(h.home.endNote, '', reason: '$status');
        expect(h.paths, ['POST /api/me/handover'], reason: '$status: no check');
      }
    });

    test('a lost answer asks the server: its 401 is the end, its 200 keeps the note and the line, and the next press asks first', () async {
      for (final (lost, line) in [(true, 'home.netFail'), (false, 'home.handoverFail')]) {
        final h = _Home();
        final run = h.home.handOver('Uus Omanik', 'uus@example.test');
        await settle();
        // 500: the server may have stopped after the sessions were gone
        lost ? await h.drop() : await h.answer(500, {'error': 'Server error'});
        expect(h.paths.last, 'GET /api/me', reason: '$lost');
        expect(h.home.kontoBusy, 'handover', reason: 'the check is inside the lock: back waits for it');
        // The server mails before it ends the sessions: the check can still find the home
        await h.answer(200, {'order': {'id': 'o1'}});
        expect(await run, (end: '', error: line));
        expect(h.home.endNote, 'home.handoverSent', reason: 'kept while the screen is open');

        // The next press: the server first, so a home already handed over gets no second link
        final again = h.home.handOver('Uus Omanik', 'uus@example.test');
        await settle();
        expect(h.paths.last, 'GET /api/me');
        await h.answer(401, {'error': 'Unauthorized'});
        expect(await again, (end: 'home.handoverSent', error: ''));
        expect(h.paths.where((p) => p == 'POST /api/me/handover').length, 1, reason: '$lost: no second POST');
      }
      // The check's 401 right after the lost answer is the end
      final h = _Home();
      final run = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      await h.drop();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await run, (end: 'home.handoverSent', error: ''));
    });

    test('after a lost answer the home still there sends the next press, and a refusal then keeps the earlier note', () async {
      final h = _Home();
      final first = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      await h.drop();
      await h.answer(200, {'order': {'id': 'o1'}});
      await first;
      final again = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      await h.answer(200, {'order': {'id': 'o1'}});
      expect(h.paths.last, 'POST /api/me/handover');
      await h.answer(502, {'error': 'mail'});
      expect(await again, (end: '', error: 'home.handoverFail'));
      expect(h.home.endNote, 'home.handoverSent', reason: 'the lost answer may still end the session');
      // A check that cannot reach the server sends nothing
      final third = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      await h.drop();
      expect(await third, (end: '', error: 'home.netFail'));
      expect(h.paths.where((p) => p == 'POST /api/me/handover').length, 2);
    });

    test('after a lost answer a check that gets a 5xx sends nothing: handoverFail, and the note stays', () async {
      final h = _Home();
      final first = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      await h.drop();
      await h.answer(200, {'order': {'id': 'o1'}});
      await first;
      final again = h.home.handOver('Uus Omanik', 'uus@example.test');
      await settle();
      expect(h.paths.last, 'GET /api/me');
      await h.answer(503, {});
      expect(await again, (end: '', error: 'home.handoverFail'));
      expect(h.paths.where((p) => p == 'POST /api/me/handover').length, 1, reason: 'the server may have handed over: no second link');
      expect(h.home.endNote, 'home.handoverSent');
    });

    test('any 5xx but 502 `mail` on „Anna üle“ is a lost answer: the check, and the note stays', () async {
      for (final status in [503, 504]) {
        final h = _Home();
        final run = h.home.handOver('Uus Omanik', 'uus@example.test');
        await settle();
        await h.answer(status, {});
        expect(h.paths.last, 'GET /api/me', reason: '$status');
        await h.answer(200, {'order': {'id': 'o1'}});
        expect(await run, (end: '', error: 'home.handoverFail'), reason: '$status');
        expect(h.home.endNote, 'home.handoverSent', reason: '$status');
      }
    });

    test('„Saada kinnituskood“: the address the code went to, the server\'s sentence, errMany, netFail; no note', () async {
      final h = _Home()..lang = 'en';
      final run = h.home.askDeleteCode();
      await settle();
      expect([h.paths.single, h.calls.single.body, h.home.kontoBusy], ['POST /api/haldus/account/delete-code', '{}', 'delete code']);
      expect(h.home.endNote, '');
      // One Konto request at a time: a second press in the same frame sends nothing
      final second = h.home.askDeleteCode();
      await settle();
      expect(h.calls, hasLength(1), reason: 'one at a time');
      expect(await second, isNull);
      await h.answer(200, {'sent': true, 'email': 'mari@example.test'});
      expect(await run, (sentTo: 'mari@example.test', error: ''));
      for (final (status, body, offline, line) in [
        (500, {'error': {'et': 'Koodi ei õnnestunud saata.', 'en': 'The code did not go.'}}, false, 'The code did not go.'),
        (429, {'error': 'Too many requests'}, false, 'home.errMany'),
        (503, <String, Object>{}, false, 'home.deleteFail'),
        (0, <String, Object>{}, true, 'home.netFail'),
      ]) {
        final r = h.home.askDeleteCode();
        await settle();
        offline ? await h.drop() : await h.answer(status, body);
        expect(await r, (sentTo: '', error: line), reason: '$status');
        expect(h.home.endNote, '');
      }
      // A 401 has ended the session: nothing to show
      final gone = h.home.askDeleteCode();
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await gone, isNull);
    });

    test('„Kustuta lõplikult“: the code, the note up while it runs, 200 is the end; a wrong code and 429 keep the session and take the note down', () async {
      final h = _Home();
      final run = h.home.deleteAccount(' 123456 ');
      await settle();
      expect(h.paths, ['POST /api/haldus/account/delete']);
      expect(sent(h), {'code': '123456'});
      expect([h.home.endNote, h.home.kontoBusy], ['home.deleteDone', 'delete']);
      expect(await h.home.deleteAccount('123456'), isNull, reason: 'one at a time');
      await h.answer(200, {'deleted': true});
      expect(await run, (end: 'home.deleteDone', error: ''));
      for (final (status, body, line) in [(401, sentence, 'Kood ei kehti.'), (429, {'error': 'Too many requests'}, 'home.errMany')]) {
        final w = _Home();
        final r = w.home.deleteAccount('111111');
        await settle();
        await w.answer(status, body);
        expect(await r, (end: '', error: line), reason: '$status');
        expect(w.home.endNote, '', reason: '$status');
        expect(w.paths, ['POST /api/haldus/account/delete'], reason: '$status: no check');
      }
    });

    test('a lost deletion asks the server: 401 is the account deleted, 200 keeps the doubt and the line', () async {
      for (final (lost, line) in [(true, 'home.netFail'), (false, 'home.deleteFail')]) {
        final h = _Home();
        final run = h.home.deleteAccount('123456');
        await settle();
        // A 5xx with no sentence of the server's is a lost answer too
        lost ? await h.drop() : await h.answer(503, {});
        expect(h.paths.last, 'GET /api/me');
        await h.answer(200, {'order': {'id': 'o1'}});
        expect(await run, (end: '', error: line));
        // The server ends the sessions only after Stripe, the visits and the files
        expect(h.home.endNote, 'home.deleteDone');
        // A wrong code next keeps the doubt: the earlier press may still delete
        final again = h.home.deleteAccount('111111');
        await settle();
        await h.answer(401, sentence);
        await again;
        expect(h.home.endNote, 'home.deleteDone');
      }
      final h = _Home();
      final run = h.home.deleteAccount('123456');
      await settle();
      await h.drop();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await run, (end: 'home.deleteDone', error: ''));
    });

    test('a deletion that stopped halfway shows its sentence; after this home\'s sessions ended its 401 says it did not go through', () async {
      const halfway = {'error': {'et': 'Kustutamine jäi pooleli. Küsi uus kood.', 'en': 'Deleting stopped halfway.'}};
      final h = _Home();
      final run = h.home.deleteAccount('123456');
      await settle();
      await h.answer(500, halfway);
      expect(h.home.endNote, 'home.deleteFail');
      expect(h.paths.last, 'GET /api/me');
      await h.answer(200, {'order': {'id': 'o1'}});
      expect(await run, (end: '', error: 'Kustutamine jäi pooleli. Küsi uus kood.'));
      // A wrong new code puts back what the halfway press left: a later 401 must not say the account is deleted
      final wrong = h.home.deleteAccount('111111');
      await settle();
      expect(h.home.endNote, 'home.deleteDone', reason: 'while it runs this press may delete');
      await h.answer(401, sentence);
      await wrong;
      expect(h.home.endNote, 'home.deleteFail');
      // haldus.js:3977: an owner's home loses its sessions before its files and the order
      final gone = _Home();
      final run2 = gone.home.deleteAccount('123456');
      await settle();
      await gone.answer(500, halfway);
      // The screen closed by a 401 heard meanwhile resets the note: the answer still carries its own line
      gone.home.endNote = '';
      await gone.answer(401, {'error': 'Unauthorized'});
      expect(await run2, (end: 'home.deleteFail', error: ''));
    });

    test('a return from the background while a handover or a deletion runs finds the note up', () async {
      for (final run in [(HomeState h) => h.handOver('Uus Omanik', 'uus@example.test'), (HomeState h) => h.deleteAccount('123456')]) {
        final h = _Home();
        unawaited(run(h.home));
        await settle();
        h.clock.at = h.clock.at.add(const Duration(minutes: 2));
        unawaited(h.home.resumed());
        await settle();
        expect(h.paths.last, 'GET /api/me', reason: 'the home\'s loads do not wait for the lock');
        expect(h.home.endNote, isNotEmpty);
      }
    });
  });

  group('osa 7h2: Kodud', () {
    const two = {
      'homes': [
        {'id': 'o1', 'address': 'Kase 71', 'role': 'owner', 'current': true},
        {'id': 'o2', 'address': 'Pärna 72', 'role': 'member', 'current': false},
      ],
    };

    test('the list is the last one asked for; a failed load keeps the one before', () async {
      final h = _Home();
      final first = h.home.loadHomes();
      final second = h.home.loadHomes();
      await settle();
      expect(h.paths, ['GET /api/me/homes', 'GET /api/me/homes']);
      await h.answerNewest(200, two);
      await h.answer(200, {'homes': [two['homes']!.first]});
      await Future.wait([first, second]);
      expect([for (final x in h.home.homes) x['id']], ['o1', 'o2'], reason: 'the older answer came last and is not taken');
      unawaited(h.home.loadHomes());
      await settle();
      await h.answer(500, {});
      expect(h.home.homes, hasLength(2));
      unawaited(h.home.loadHomes());
      await settle();
      await h.drop();
      expect(h.home.homes, hasLength(2));
    });

    test('„Ava see kodu“: one request at a time, the token comes back and the lock opens', () async {
      final h = _Home();
      final run = h.home.openHome('o2');
      await settle();
      expect(h.home.kontoBusy, 'home:o2');
      expect(await h.home.openHome('o2'), isNull, reason: 'a second press in the same moment sends nothing');
      expect(h.paths, ['POST /api/me/homes/open']);
      expect(jsonDecode(h.calls.single.body), {'orderId': 'o2'});
      await h.answer(200, {'token': 'b' * 40});
      expect(await run, 'b' * 40);
      expect(h.home.kontoBusy, '');
      expect(h.home.homesError, '');
    });

    test('a home that did not open says why while it is on the card; a 404 loads the list and a home gone takes its line', () async {
      final h = _Home(t: (key, [vars = const {}]) => key);
      unawaited(h.home.loadHomes());
      await settle();
      await h.answer(200, two);

      // No connection: the line, and no list load
      var run = h.home.openHome('o2');
      await settle();
      await h.drop();
      expect(await run, isNull);
      expect(h.home.homesError, 'home.netFail');
      expect(h.paths.last, 'POST /api/me/homes/open');

      // The server's own sentence; the next press takes the line down at once
      run = h.home.openHome('o2');
      await settle();
      expect(h.home.homesError, '', reason: 'a new press clears the line');
      await h.answer(500, {'error': {'et': 'Proovi hiljem.', 'en': 'Try later.'}});
      expect(await run, isNull);
      expect(h.home.homesError, 'Proovi hiljem.');
      expect(h.paths.last, 'GET /api/me/homes', reason: 'a refusal loads the list again');
      await h.answer(200, two);
      expect(h.home.homesError, 'Proovi hiljem.', reason: 'the home is still there');

      // A 404: the home left the list, and its line goes with it
      run = h.home.openHome('o2');
      await settle();
      await h.answer(404, {'error': 'Not found'});
      expect(h.home.homesError, 'app.openHomeFail', reason: 'until the list comes, a technical answer says the home did not open');
      expect(h.paths.last, 'GET /api/me/homes');
      await h.answer(200, {'homes': [two['homes']!.first]});
      expect(await run, isNull);
      expect(h.home.homes, hasLength(1));
      expect(h.home.homesError, '');
    });

    test('a 401 on „Ava see kodu“ leaves no line and loads nothing', () async {
      final h = _Home();
      final run = h.home.openHome('o2');
      await settle();
      await h.answer(401, {'error': 'Unauthorized'});
      expect(await run, isNull);
      expect(h.paths, ['POST /api/me/homes/open']);
      expect(h.home.homesError, '');
    });

    test('a note sent while „Ava see kodu“ runs and its extras check answers after the switch is not posted to the other home', () async {
      final h = _Home();
      String? said = 'unset';
      final run = h.home.sendNote(null, 'Võti on postkastis', sent: (_, _) {}).then((r) => said = r);
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et'], reason: 'unread extras are read before sending');
      // The switch lands while the check waits
      h.home.close();
      h.api.token = 'b' * 40;
      await h.answer(200, {'requests': []});
      await run;
      expect(h.paths, ['GET /api/me/extras?lang=et'], reason: 'no POST with the other home\'s session');
      expect(said, isNull);
    });

    test('opening Konto again takes down the line of an earlier press and reads the list', () async {
      final h = _Home();
      unawaited(h.home.loadHomes());
      await settle();
      await h.answer(200, two);
      final run = h.home.openHome('o2');
      await settle();
      await h.drop();
      await run;
      expect(h.home.homesError, 'home.netFail');
      h.home.kontoOpened();
      expect(h.home.homesError, '');
      await settle();
      expect(h.paths.last, 'GET /api/me/homes');
    });

    test('a closed home sends nothing more: a reload, an extras load, the list, and a reload already running', () async {
      final h = _Home();
      final running = h.home.reload();
      await settle();
      expect(h.paths, ['GET /api/me']);
      h.home.close();
      await h.answer(200, {'order': {'id': 'o1'}});
      await running;
      await h.home.reload();
      await h.home.loadExtras();
      await h.home.loadHomes();
      await settle();
      expect(h.paths, ['GET /api/me'], reason: 'the new home loads its own; this one asks nothing with its session');
    });

    test('the line of a refusal follows a change of language', () async {
      final h = _Home(t: (key, [vars = const {}]) => key);
      unawaited(h.home.loadHomes());
      await settle();
      await h.answer(200, two);
      final run = h.home.openHome('o2');
      await settle();
      await h.answer(500, {'error': {'et': 'Proovi hiljem.', 'en': 'Try later.'}});
      expect(await run, isNull);
      await h.answer(200, two);
      expect(h.home.homesError, 'Proovi hiljem.');
      h.lang = 'en';
      expect(h.home.homesError, 'Try later.', reason: 'read when shown, as _proposalFail');
    });

    test('a closed home asks no further extras round: a reload that lands during the extras load queues none', () async {
      final h = _Home();
      unawaited(h.home.loadExtras());
      await settle();
      final running = h.home.reload();
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et', 'GET /api/me']);
      h.home.close();
      // The reload's answer asks for the extras again while the first load runs: a second round, after close
      await h.answerNewest(200, {'order': {'id': 'o1'}});
      await h.answer(200, {'requests': []});
      await running;
      await settle();
      expect(h.paths, ['GET /api/me/extras?lang=et', 'GET /api/me'], reason: 'every round checks close');
    });
  });
}
