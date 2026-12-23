import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

final token = 'd' * 40;

/// 10.12.2026 09:00 in Tallinn
final morning = DateTime.utc(2026, 12, 10, 7);

/// A signed-in desk on a fake server. `answer` sees every request after the start's validate and first GET me.
Future<Rig> deskRig(
  List<Map<String, dynamic>> bookings, {
  FutureOr<http.Response?> Function(http.Request req, List<Map<String, dynamic>> bookings)? answer,
  TestClock? clock,
}) async {
  final list = [for (final b in bookings) Map<String, dynamic>.of(b)];
  final rig = Rig(
    session: Session(token, desk: true),
    clock: (clock ?? TestClock(morning)).call,
    answer: (req) async {
      if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
      final own = await answer?.call(req, list);
      if (own != null) return own;
      if (req.url.path == '/api/haldus/me') return json(200, deskMe(list));
      return json(404, {});
    },
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

void main() {
  setUpAll(initDates);

  test('the first GET me asks for the web desk\'s range, 70 days back and 100 ahead', () async {
    final rig = await deskRig([]);
    final me = rig.calls[0].url;
    expect(me.path, '/api/haldus/me');
    expect(me.queryParameters, {'from': '2026-10-01', 'to': '2027-03-20'});
  });

  test('Tehtud on the first card opens the Tehtud screen with the price of an own client', () async {
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)), price: '60 €'), visit('v2', morning.add(const Duration(days: 7)), price: '60 €')],
      answer: (req, list) {
        if (req.url.path != '/api/haldus/visits/v1/done') return null;
        list[0]['status'] = 'completed';
        return json(200, {'success': true, 'notified': true, 'rhythm': []});
      },
    );
    final desk = rig.state.desk!;
    desk.notes['v1'] = '  Aknad on pestud. ';
    expect(await desk.markDone(desk.view.todayVisits.first), isTrue);
    expect(rig.paths.skip(2), ['POST /api/haldus/visits/v1/done', 'GET /api/haldus/me']);
    expect(rig.body(2), {'note': 'Aknad on pestud.'});
    expect(desk.done!.cents, 6000);
    expect(desk.done!.notified, isTrue);
    expect(desk.done!.next, isNotEmpty, reason: 'the next visit is read after the reload');
    expect(desk.doneAlready, isFalse);
    expect(desk.notes.containsKey('v1'), isFalse, reason: 'the note went with the visit');
  });

  test('a second tap while a call runs sends nothing', () async {
    final gate = Completer<http.Response>();
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1))), visit('v2', morning.add(const Duration(hours: 4)))],
      answer: (req, list) => req.method == 'POST' ? gate.future : null,
    );
    final desk = rig.state.desk!;
    final first = desk.markDone(desk.view.todayVisits.first);
    await settle();
    expect(desk.busyId, 'v1');
    expect(await desk.markDone(desk.view.todayVisits.last), isFalse);
    expect(await desk.markNoEntry(desk.view.todayVisits.first), isFalse);
    expect(await desk.cancelVisit(desk.view.todayVisits.first, ''), '', reason: 'the sheet stays open: null would close it as done');
    gate.complete(json(200, {'success': true, 'notified': true}));
    await first;
    expect([for (final p in rig.paths) if (p.startsWith('POST /api/haldus/visits')) p], ['POST /api/haldus/visits/v1/done']);
    expect(desk.busyId, '');
  });

  test('a 401 on any desk call signs out', () async {
    for (final path in ['/api/haldus/visits/v1/done', '/api/haldus/visits/missed', '/api/haldus/visits/cancel', '/api/haldus/me']) {
      // Armed after the start, so the start's own GET me goes through
      var armed = false;
      final rig = await deskRig(
        [visit('v1', morning.add(const Duration(hours: 1)))],
        answer: (req, list) => armed && req.url.path == path ? json(401, {'error': 'Unauthorized'}) : null,
      );
      armed = true;
      rig.state.email = 'mari@example.test';
      final desk = rig.state.desk!;
      final b = desk.view.todayVisits.first;
      switch (path) {
        case '/api/haldus/visits/v1/done':
          await desk.markDone(b);
        case '/api/haldus/visits/missed':
          await desk.markNoEntry(b);
        case '/api/haldus/visits/cancel':
          await desk.cancelVisit(b, 'Haige');
        default:
          await desk.reload();
      }
      expect(rig.state.phase, Phase.signedOut, reason: path);
      expect(rig.store.session, isNull, reason: path);
      expect(rig.state.desk, isNull, reason: path);
      expect(desk.error, '', reason: 'no error line over the sign-in: $path');
      expect(rig.state.step, SignStep.email, reason: 'no code was sent: $path');
      expect(rig.state.email, 'mari@example.test', reason: 'the address stays in the field');
    }
  });

  test('a 401 for an old token keeps a new session', () async {
    final late401 = Completer<http.Response>();
    final rig = Rig(
      session: Session(token, desk: true),
      clock: TestClock(morning).call,
      answer: (req) async => switch (req.url.path) {
        '/api/haldus/logout' => late401.future,
        '/api/haldus/login/code' => json(200, {'sent': true}),
        '/api/haldus/login/verify' => json(200, {'token': 'e' * 40, 'desk': true}),
        '/api/haldus/me' => json(200, deskMe([])),
        _ => json(200, {'valid': true}),
      },
    );
    await rig.state.start();
    await rig.state.signOut();
    await rig.state.sendCode('mari@example.test');
    await rig.state.verify('123456');
    expect(rig.state.phase, Phase.desk);
    late401.complete(json(401, {'error': 'Unauthorized'}));
    await settle();
    expect(rig.state.phase, Phase.desk);
    expect(rig.state.api.token, 'e' * 40);
  });

  test('Tehtud on an unmarked row says alreadyDone, doneQuiet, markedDoneRhythm or markedDone', () async {
    final answers = <Map<String, dynamic>, String>{
      {'success': true, 'already': true}: 'desk.alreadyDone',
      {'success': true, 'notified': false}: 'desk.doneQuiet',
      {'success': true, 'notified': true, 'rhythm': ['Külmkapp']}: 'desk.markedDoneRhythm',
      {'success': true, 'notified': true, 'rhythm': []}: 'desk.markedDone',
    };
    for (final e in answers.entries) {
      final rig = await deskRig(
        [visit('v0', morning.subtract(const Duration(days: 2)))],
        answer: (req, list) => req.method == 'POST' ? json(200, e.key) : null,
      );
      final desk = rig.state.desk!;
      final b = desk.view.unmarkedPast.single;
      desk.notes['v0'] = 'Aknad on pestud.';
      expect(await desk.markDone(b, screen: false), isFalse, reason: 'an unmarked row stays on Tööd');
      expect(rig.body(2), isEmpty, reason: 'a note typed on the visit card is not sent from the row, as on the web');
      expect(desk.toast, rig.state.t(e.value));
      expect(desk.done, isNull);
      desk.pause();
    }
  });

  test('Ei saanud sisse without a mail says the client got no notice', () async {
    for (final mailed in [true, false]) {
      final rig = await deskRig(
        [visit('v1', morning.add(const Duration(hours: 1)))],
        answer: (req, list) {
          if (req.url.path != '/api/haldus/visits/missed') return null;
          list[0]['scheduledAt'] = morning.add(const Duration(days: 1, hours: 1)).toIso8601String();
          return json(200, {'success': true, 'mailed': mailed});
        },
      );
      final desk = rig.state.desk!;
      expect(await desk.markNoEntry(desk.view.todayVisits.first), isTrue);
      expect(rig.body(2), {'bookingId': 'v1'});
      expect(desk.toast, rig.state.t(mailed ? 'desk.noEntryDone' : 'app.noEntryQuiet'));
      desk.pause();
    }
  });

  test('a timed-out Ei saanud sisse reloads and sends nothing more when the visit has moved', () async {
    for (final moved in [true, false]) {
      final rig = await deskRig(
        [visit('v1', morning.add(const Duration(hours: 1)))],
        answer: (req, list) {
          if (req.url.path != '/api/haldus/visits/missed') return null;
          // The server moved it, the answer was lost on the way
          if (moved) list[0]['scheduledAt'] = morning.add(const Duration(days: 1, hours: 1)).toIso8601String();
          throw const SocketException('lost');
        },
      );
      final desk = rig.state.desk!;
      expect(await desk.markNoEntry(desk.view.todayVisits.first), moved);
      expect(rig.paths.skip(2), ['POST /api/haldus/visits/missed', 'GET /api/haldus/me']);
      expect(desk.toast, moved ? rig.state.t('app.noEntryMoved') : '', reason: 'the server may have mailed: no claim either way');
      expect(desk.error, moved ? '' : rig.state.t('desk.netFail'));
      desk.pause();
    }
  });

  test('a timed-out Tehtud reloads: a done visit opens the Tehtud screen without the notice, an open one says netFail', () async {
    for (final completed in [true, false]) {
      final rig = await deskRig(
        [visit('v1', morning.add(const Duration(hours: 1)), price: '60 €')],
        answer: (req, list) {
          if (req.url.path != '/api/haldus/visits/v1/done') return null;
          if (completed) list[0]['status'] = 'completed';
          throw const SocketException('lost');
        },
      );
      final desk = rig.state.desk!;
      expect(await desk.markDone(desk.view.todayVisits.first), completed);
      expect(rig.paths.skip(2), ['POST /api/haldus/visits/v1/done', 'GET /api/haldus/me'], reason: 'one request, then a look');
      if (completed) {
        expect(desk.doneAlready, isTrue, reason: 'whether the client got a notice is not known: the row is hidden');
        expect(desk.done!.notified, isFalse);
      } else {
        expect(desk.error, rig.state.t('desk.netFail'));
        expect(desk.done, isNull);
      }
      desk.pause();
    }
  });

  test('a timed-out Jäi ära reloads and sends nothing more when the visit is cancelled', () async {
    for (final cancelled in [true, false]) {
      final rig = await deskRig(
        [visit('v0', morning.subtract(const Duration(days: 1)))],
        answer: (req, list) {
          if (req.url.path != '/api/haldus/visits/cancel') return null;
          if (cancelled) list[0]['status'] = 'cancelled';
          throw const SocketException('lost');
        },
      );
      final desk = rig.state.desk!;
      final b = desk.view.unmarkedPast.single;
      desk.sheetTexts['v0'] = 'Olin haige';
      expect(await desk.cancelVisit(b, 'Olin haige'), cancelled ? isNull : rig.state.t('desk.netFail'));
      expect(rig.paths.skip(2), ['POST /api/haldus/visits/cancel', 'GET /api/haldus/me']);
      expect(desk.toast, cancelled ? rig.state.t('desk.visitCancelled') : '');
      expect(desk.sheetTexts.containsKey('v0'), !cancelled, reason: 'the reason stays for a retry');
      desk.pause();
    }
  });

  test('after a lost answer and a failed reload, Ei saanud sisse looks before it sends again', () async {
    for (final moved in [true, false]) {
      var offline = false;
      final rig = await deskRig(
        [visit('v1', morning.add(const Duration(hours: 1)))],
        answer: (req, list) {
          if (req.url.path == '/api/haldus/visits/missed') {
            if (!offline) return json(200, {'success': true, 'mailed': true});
            // The stairwell: the request moves the visit, then the answer and the reload are lost
            if (moved) list[0]['scheduledAt'] = morning.add(const Duration(days: 1, hours: 1)).toIso8601String();
            throw const SocketException('lost');
          }
          if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
          return null;
        },
      );
      final desk = rig.state.desk!;
      final b = desk.view.todayVisits.first;
      offline = true;
      expect(await desk.markNoEntry(b), isFalse);
      expect(desk.error, rig.state.t('desk.netFail'));
      // Still no signal: nothing is sent
      expect(await desk.markNoEntry(b), isFalse);
      expect(desk.error, rig.state.t('desk.netFail'));
      offline = false;
      expect(await desk.markNoEntry(b), isTrue);
      final sent = rig.paths.where((p) => p.endsWith('/visits/missed')).length;
      expect(sent, moved ? 1 : 2, reason: moved ? 'the visit moved once, the client got one mail' : 'the first request never landed');
      expect(desk.toast, rig.state.t(moved ? 'app.noEntryMoved' : 'desk.noEntryDone'));
      desk.pause();
    }
  });

  test('Ei saanud sisse that breaks with a 5xx after the move reloads and sends nothing more', () async {
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      answer: (req, list) {
        if (req.url.path != '/api/haldus/visits/missed') return null;
        list[0]['scheduledAt'] = morning.add(const Duration(days: 1, hours: 1)).toIso8601String();
        return json(500, {'error': 'Internal'});
      },
    );
    final desk = rig.state.desk!;
    final b = desk.view.todayVisits.first;
    expect(await desk.markNoEntry(b), isTrue);
    expect(rig.paths.skip(2), ['POST /api/haldus/visits/missed', 'GET /api/haldus/me']);
    expect(desk.toast, rig.state.t('app.noEntryMoved'));
    desk.pause();
  });

  test('a pull during an action waits for its end and keeps the action\'s error; the next pull clears it', () async {
    final gate = Completer<http.Response>();
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      answer: (req, list) => req.method == 'POST' ? gate.future : null,
    );
    final desk = rig.state.desk!;
    final action = desk.markDone(desk.view.todayVisits.first);
    await settle();
    await desk.reload();
    expect(rig.paths.skip(2), ['POST /api/haldus/visits/v1/done'], reason: 'no reload while the action runs');
    gate.complete(json(500, {'error': 'Internal'}));
    expect(await action, isFalse);
    expect(desk.error, isNotEmpty);
    await settle();
    expect(rig.paths.skip(2), ['POST /api/haldus/visits/v1/done', 'GET /api/haldus/me'], reason: 'the pull runs after the action');
    expect(desk.error, isNotEmpty, reason: 'the pull was asked for before the answer: the reason stays on screen');
    await desk.reload();
    expect(desk.error, '', reason: 'the web\'s loadData clears globalError');
    desk.pause();
  });

  test('a pull that answers after an action failed keeps the action\'s error', () async {
    final slow = Completer<void>();
    var armed = false;
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      answer: (req, list) async {
        if (!armed) return null;
        if (req.url.path == '/api/haldus/me') {
          await slow.future;
          return null;
        }
        if (req.method == 'POST') return json(400, {'error': {'et': 'Tühistatud visiiti ei saa tehtuks märkida.', 'en': 'x', 'ru': 'x', 'es': 'x'}});
        return null;
      },
    );
    armed = true;
    final desk = rig.state.desk!;
    final pull = desk.reload();
    await settle();
    expect(await desk.markDone(desk.view.todayVisits.first), isFalse);
    expect(desk.error, 'Tühistatud visiiti ei saa tehtuks märkida.');
    slow.complete();
    await pull;
    expect(desk.error, 'Tühistatud visiiti ei saa tehtuks märkida.', reason: 'the web clears it when a load starts, not when it answers');
    desk.pause();
  });

  test('a good reload after a lost Ei saanud sisse answer lets the next day\'s Ei saanud sisse through', () async {
    var offline = false;
    final clock = TestClock(morning);
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      clock: clock,
      answer: (req, list) {
        if (req.url.path == '/api/haldus/visits/missed') {
          final at = DateTime.parse(list[0]['scheduledAt'] as String);
          list[0]['scheduledAt'] = at.add(const Duration(days: 1)).toIso8601String();
          if (offline) throw const SocketException('lost');
          return json(200, {'success': true, 'mailed': true});
        }
        if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
        return null;
      },
    );
    final desk = rig.state.desk!;
    offline = true;
    expect(await desk.markNoEntry(desk.view.todayVisits.first), isFalse);
    offline = false;
    await desk.reload();
    expect(desk.view.tomorrowVisits.map((b) => b['id']), ['v1'], reason: 'the lost request did move it');
    clock.at = morning.add(const Duration(days: 1));
    desk.tick();
    expect(await desk.markNoEntry(desk.view.todayVisits.first), isTrue);
    expect(rig.paths.where((p) => p.endsWith('/visits/missed')).length, 2, reason: 'the next day\'s door is a new request');
    expect(desk.toast, rig.state.t('desk.noEntryDone'));
    desk.pause();
  });

  test('Jäi ära sends the reason and keeps the text on an error', () async {
    var fail = true;
    final rig = await deskRig(
      [visit('v0', morning.subtract(const Duration(days: 1)))],
      answer: (req, list) {
        if (req.url.path != '/api/haldus/visits/cancel') return null;
        if (fail) return json(400, {'error': {'et': 'Põhjus on liiga pikk.', 'en': 'The reason is too long.', 'ru': 'Причина слишком длинная.'}});
        list[0]['status'] = 'cancelled';
        return json(200, {'success': true});
      },
    );
    final desk = rig.state.desk!;
    final b = desk.view.unmarkedPast.single;
    desk.sheetTexts['v0'] = 'Olin haige';
    expect(await desk.cancelVisit(b, 'Olin haige'), 'Põhjus on liiga pikk.');
    expect(rig.body(2), {'bookingId': 'v0', 'reason': 'Olin haige'});
    expect(desk.sheetTexts['v0'], 'Olin haige');
    fail = false;
    expect(await desk.cancelVisit(b, 'Olin haige'), isNull);
    expect(desk.toast, rig.state.t('desk.visitCancelled'));
    expect(desk.sheetTexts.containsKey('v0'), isFalse);
    await settle();
    expect(desk.view.unmarkedPast, isEmpty);
    desk.pause();
  });

  test('a failed reload keeps the day and the door code', () async {
    var offline = false;
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      answer: (req, list) => offline && req.url.path == '/api/haldus/me' ? throw const SocketException('lost') : null,
    );
    final desk = rig.state.desk!;
    offline = true;
    await desk.reload();
    expect(desk.view.todayVisits.single['id'], 'v1');
    expect(desk.loadError, rig.state.t('desk.netFail'));
    expect(rig.state.phase, Phase.desk);
    offline = false;
    await desk.reload();
    expect(desk.loadError, '');
  });

  test('back from the background after a minute reloads, after a day also validates, sooner it does nothing', () async {
    final clock = TestClock(morning);
    final rig = await deskRig([], clock: clock);
    final before = rig.calls.length;
    clock.at = morning.add(const Duration(seconds: 50));
    await rig.state.resumed();
    expect(rig.calls.length, before, reason: 'under a minute: no call');
    clock.at = morning.add(const Duration(minutes: 2));
    await rig.state.resumed();
    expect(rig.paths.skip(before), ['GET /api/haldus/me']);
    clock.at = morning.add(const Duration(hours: 23));
    await rig.state.resumed();
    expect(rig.paths.skip(before + 1), ['GET /api/haldus/me'], reason: 'under a day: the session is not renewed');
    clock.at = morning.add(const Duration(days: 1, minutes: 5));
    await rig.state.resumed();
    expect(rig.paths.skip(before + 2), ['POST /api/haldus/auth/validate', 'GET /api/haldus/me']);
    rig.state.desk!.pause();
  });

  test('a 401 on the return\'s validate signs out', () async {
    final clock = TestClock(morning);
    var valid = true;
    final rig = Rig(
      session: Session(token, desk: true),
      clock: clock.call,
      answer: (req) async => req.url.path == '/api/haldus/auth/validate'
          ? (valid ? json(200, {'valid': true}) : json(401, {'error': 'Unauthorized'}))
          : json(200, deskMe([])),
    );
    await rig.state.start();
    valid = false;
    clock.at = morning.add(const Duration(days: 1, minutes: 5));
    final before = rig.calls.length;
    await rig.state.resumed();
    await settle();
    expect(rig.paths.skip(before), containsAll(['POST /api/haldus/auth/validate', 'GET /api/haldus/me']));
    expect(rig.state.phase, Phase.signedOut);
    expect(rig.state.desk, isNull);
  });

  test('an older GET me answer never overwrites a newer one', () async {
    final slow = Completer<void>();
    var armed = false, n = 0;
    final rig = await deskRig(
      [visit('v1', morning.add(const Duration(hours: 1)))],
      answer: (req, list) async {
        if (!armed || req.url.path != '/api/haldus/me') return null;
        if (n++ == 0) {
          // The first pull's answer leaves with the visit open and arrives last
          final old = json(200, deskMe([for (final b in list) Map<String, dynamic>.of(b)]));
          await slow.future;
          return old;
        }
        list[0]['status'] = 'completed';
        return null;
      },
    );
    armed = true;
    final desk = rig.state.desk!;
    final first = desk.reload();
    await settle();
    await desk.reload();
    expect(desk.view.todayVisits, isEmpty);
    slow.complete();
    await first;
    expect(desk.view.todayVisits, isEmpty, reason: 'the older answer came last and was dropped');
    desk.pause();
  });

  test('the day turns over at midnight', () async {
    // 23:59:40 in Tallinn; the visit is tomorrow at 08:00
    final clock = TestClock(DateTime.utc(2026, 12, 10, 21, 59, 40));
    final rig = await deskRig([visit('v1', DateTime.utc(2026, 12, 11, 6))], clock: clock);
    final desk = rig.state.desk!;
    expect(desk.view.todayVisits, isEmpty);
    expect(desk.view.tomorrowVisits.single['id'], 'v1');
    clock.at = DateTime.utc(2026, 12, 10, 22, 0, 10);
    desk.tick();
    expect(desk.view.todayStr, '2026-12-11');
    expect(desk.view.todayVisits.single['id'], 'v1');
  });
}
