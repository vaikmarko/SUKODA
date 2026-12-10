import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

final token = 'd' * 40;

/// 10.12.2026 09:00 in Tallinn
final morning = DateTime.utc(2026, 12, 10, 7);

/// A visit wish of the own client, as serializeRequest gives it (functions/haldus.js:2734)
Map<String, dynamic> wish(String id, {String kind = 'visit', String status = 'requested', List<Map<String, dynamic>>? messages, Map<String, dynamic>? proposal}) => {
      'id': id,
      'type': 'service',
      'orderId': 'o1',
      'customerName': 'Kristiina Tammekivi',
      'address': 'Pärnu mnt 12-5, Tallinn',
      'serviceId': 'windows',
      'serviceName': 'Akende pesu',
      'kind': kind,
      'status': status,
      'proposal': proposal,
      'preferredDate': '2026-12-12',
      'preferredTime': '',
      'timeWindow': 'morning',
      'note': '',
      'createdAt': '2026-12-09T10:00:00.000Z',
      'messages': messages ?? [
        {'id': 'm1', 'by': 'client', 'name': '', 'text': 'Palun pesta aknad', 'at': '2026-12-09T10:00:00.000Z'},
      ],
    };

Map<String, dynamic> said(String text) => {'id': 'p${text.hashCode}', 'by': 'provider', 'name': 'Mari', 'text': text, 'at': '2026-12-10T07:00:00.000Z'};

/// A signed-in desk whose GET me carries `wishes`; `answer` sees every request after the start and may change them
Future<Rig> wishRig(
  List<Map<String, dynamic>> wishes, {
  FutureOr<http.Response?> Function(http.Request req, List<Map<String, dynamic>> wishes)? answer,
}) async {
  final list = [for (final w in wishes) Map<String, dynamic>.of(w)];
  final rig = Rig(
    session: Session(token, desk: true),
    clock: TestClock(morning).call,
    answer: (req) async {
      if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
      final own = await answer?.call(req, list);
      if (own != null) return own;
      if (req.url.path == '/api/haldus/me') return json(200, {...deskMe([visit('v1', morning.add(const Duration(hours: 1)))]), 'requests': list});
      return json(404, {});
    },
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

List<String> posts(Rig rig) => [for (final p in rig.paths) if (p.startsWith('POST /api/haldus/requests/')) p];

void main() {
  setUpAll(initDates);

  test('Kinnita sends the web\'s body, says confirmedToast and reloads', () async {
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/confirm') return null;
      list[0]['status'] = 'confirmed';
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    final res = await desk.confirmRequest(r, date: '2026-12-12', time: '10:00', durationMin: 90, price: '45 €', message: 'Tulen hommikul', force: false);
    expect(res.ok, isTrue);
    await settle();
    expect(rig.paths.skip(2), ['POST /api/haldus/requests/confirm', 'GET /api/haldus/me']);
    expect(rig.body(2), {
      'requestId': 'w1',
      'date': '2026-12-12',
      'time': '10:00',
      'durationMin': 90,
      'price': '45 €',
      'message': 'Tulen hommikul',
      'force': false,
    });
    expect(desk.toast, rig.state.t('desk.confirmedToast'));
    expect(desk.view.pendingRequests, isEmpty);
    desk.pause();
  });

  test('an overlap comes back as the visits without an error line; „siiski“ sends force', () async {
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/confirm') return null;
      if (rig0Body(req)['force'] == true) return json(200, {'success': true});
      return json(409, {'code': 'CONFLICT', 'error': 'Kattub', 'conflicts': [{'id': 'v1', 'customerName': 'Jaan Kask', 'scheduledAt': '2026-12-12T08:00:00.000Z', 'endTime': '2026-12-12T10:00:00.000Z'}]});
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    final first = await desk.confirmRequest(r, date: '2026-12-12', time: '10:00', durationMin: 60, price: '', message: '', force: false);
    expect(first.ok, isFalse);
    expect(first.error, '');
    expect(first.conflicts.single['id'], 'v1');
    expect(desk.toast, '');
    final again = await desk.confirmRequest(r, date: '2026-12-12', time: '10:00', durationMin: 60, price: '', message: '', force: true);
    expect(again.ok, isTrue);
    expect(rig.body(3)['force'], isTrue);
    desk.pause();
  });

  test('a busy 409 and a 400 show the server\'s sentence in the desk\'s language', () async {
    for (final (status, body) in [
      (409, {'error': {'et': 'Keegi vastab juba sellele soovile.', 'en': 'Someone is already answering this wish.'}}),
      (400, {'error': {'et': 'Sellele soovile on juba vastatud.', 'en': 'This wish is already answered.'}}),
    ]) {
      final rig = await wishRig([wish('w1')], answer: (req, list) => req.url.path == '/api/haldus/requests/confirm' ? json(status, body) : null);
      final desk = rig.state.desk!;
      final res = await desk.confirmRequest(desk.view.pendingRequests.single, date: '2026-12-12', time: '10:00', durationMin: 60, price: '', message: '', force: false);
      expect(res.ok, isFalse);
      expect(res.conflicts, isEmpty);
      expect(res.error, (body['error'] as Map)['et']);
      desk.pause();
    }
  });

  test('Paku sends the day, the hour and the shown price; a lost answer that landed sends nothing more', () async {
    for (final landed in [true, false]) {
      final rig = await wishRig([wish('w1')], answer: (req, list) {
        if (req.url.path != '/api/haldus/requests/propose') return null;
        if (landed) {
          list[0]['proposal'] = {'date': '2026-12-14', 'time': '11:00', 'startAt': '2026-12-14T09:00:00.000Z', 'price': ''};
          list[0]['messages'] = [...list[0]['messages'] as List, said('Kas esmaspäev sobib?')];
        }
        throw const SocketException('lost');
      });
      final desk = rig.state.desk!;
      final r = desk.view.pendingRequests.single;
      final res = await desk.proposeRequest(r, date: '2026-12-14', time: '11:00', price: '', message: 'Kas esmaspäev sobib?', force: false);
      expect(rig.body(2), {
        'requestId': 'w1',
        'date': '2026-12-14',
        'time': '11:00',
        'price': '',
        'message': 'Kas esmaspäev sobib?',
        'force': false,
      });
      expect(rig.paths.skip(2), ['POST /api/haldus/requests/propose', 'GET /api/haldus/me'], reason: 'one request, then a look');
      expect(res.ok, landed);
      expect(res.error, landed ? '' : rig.state.t('desk.netFail'));
      expect(desk.toast, landed ? rig.state.t('app.proposedQuiet') : '', reason: 'whether the family got the mail is not known');
      desk.pause();
    }
  });

  test('the same day and hour offered again counts as landed only with a new note in the thread', () async {
    final offer = {'date': '2026-12-14', 'time': '11:00', 'startAt': '2026-12-14T09:00:00.000Z', 'price': ''};
    final rig = await wishRig([wish('w1', proposal: offer, messages: [said('Kas esmaspäev sobib?')])], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/propose') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    final res = await desk.proposeRequest(desk.view.proposedRequests.single, date: '2026-12-14', time: '11:00', price: '', message: '', force: false);
    expect(res.ok, isFalse, reason: 'the offer was already there: nothing shows that this one landed');
    expect(res.error, rig.state.t('desk.netFail'));
    desk.pause();
  });

  test('Vasta and Kirjuta send their own field; a lost answer landed only when one more of her messages has the text', () async {
    for (final (path, field) in [('/api/haldus/requests/reply', 'message'), ('/api/haldus/requests/message', 'text')]) {
      for (final landed in [true, false]) {
        // An older „Ok“ of hers is in the thread already: it is not this one
        final rig = await wishRig([wish('w1', status: 'answered', kind: 'question', messages: [said('Ok')])], answer: (req, list) {
          if (req.url.path != path) return null;
          if (landed) list[0]['messages'] = [...list[0]['messages'] as List, said('Ok')];
          throw const SocketException('lost');
        });
        final desk = rig.state.desk!;
        final r = desk.wish('w1')!;
        final e = path.endsWith('reply') ? await desk.replyRequest(r, 'Ok') : await desk.messageRequest(r, 'Ok');
        expect(rig.body(2), {'requestId': 'w1', field: 'Ok'});
        expect(rig.paths.skip(2), ['POST $path', 'GET /api/haldus/me']);
        expect(e, landed ? isNull : rig.state.t('desk.netFail'));
        expect(desk.toast, landed ? rig.state.t(path.endsWith('reply') ? 'app.replyQuiet' : 'desk.messageSent') : '');
        desk.pause();
      }
    }
  });

  test('after a lost answer and a failed reload, the same reply looks before it sends again', () async {
    for (final landed in [true, false]) {
      var offline = false;
      final rig = await wishRig([wish('w1', kind: 'question')], answer: (req, list) {
        if (req.url.path == '/api/haldus/requests/reply') {
          if (!offline) {
            list[0]['messages'] = [...list[0]['messages'] as List, said('Jah, sobib')];
            list[0]['status'] = 'answered';
            return json(200, {'success': true});
          }
          // The stairwell: the reply lands (or not), then the answer and the reload are lost
          if (landed) list[0]['messages'] = [...list[0]['messages'] as List, said('Jah, sobib')];
          throw const SocketException('lost');
        }
        if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
        return null;
      });
      final desk = rig.state.desk!;
      final r = desk.view.pendingRequests.single;
      offline = true;
      expect(await desk.replyRequest(r, 'Jah, sobib'), rig.state.t('desk.netFail'));
      // Still no signal: nothing is sent
      expect(await desk.replyRequest(r, 'Jah, sobib'), rig.state.t('desk.netFail'));
      offline = false;
      expect(await desk.replyRequest(r, 'Jah, sobib'), isNull);
      expect(posts(rig).length, landed ? 1 : 2, reason: landed ? 'the family got one mail' : 'the first reply never landed');
      expect(desk.toast, rig.state.t(landed ? 'app.replyQuiet' : 'desk.replySent'));
      desk.pause();
    }
  });

  test('after a lost reply, a different text is sent as new', () async {
    var offline = false;
    final rig = await wishRig([wish('w1', kind: 'question')], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/reply') {
        list[0]['messages'] = [...list[0]['messages'] as List, said(rig0Body(req)['message'] as String)];
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    offline = true;
    expect(await desk.replyRequest(r, 'Jah'), rig.state.t('desk.netFail'));
    offline = false;
    expect(await desk.replyRequest(r, 'Jah, kell 10'), isNull);
    expect(posts(rig), ['POST /api/haldus/requests/reply', 'POST /api/haldus/requests/reply'], reason: 'a changed text is a new message');
    desk.pause();
  });

  test('Ütle ära sends the reason; a lost answer landed by her words, though the family wrote right after', () async {
    for (final declined in [true, false]) {
      final rig = await wishRig([wish('w1', kind: 'issue')], answer: (req, list) {
        if (req.url.path != '/api/haldus/requests/decline') return null;
        if (declined) {
          // Declined, and the family wrote back at once: the wish is requested again (functions/haldus.js:6742)
          list[0]['declinedAt'] = '2026-12-10T07:01:00.000Z';
          list[0]['messages'] = [...list[0]['messages'] as List, said('Kraan on vana'), {'id': 'c2', 'by': 'client', 'name': '', 'text': 'Miks?', 'at': '2026-12-10T07:02:00.000Z'}];
        }
        throw const SocketException('lost');
      });
      final desk = rig.state.desk!;
      final e = await desk.declineRequest(desk.view.pendingRequests.single, 'Kraan on vana');
      expect(rig.body(2), {'requestId': 'w1', 'message': 'Kraan on vana'});
      expect(e, declined ? isNull : rig.state.t('desk.netFail'));
      expect(desk.toast, declined ? rig.state.t('app.declinedQuiet') : '');
      desk.pause();
    }
  });

  test('a lost Kinnita of a time change landed by confirmedAt: the wish ends completed, not confirmed', () async {
    for (final landed in [true, false]) {
      final rig = await wishRig([{...wish('w1'), 'type': 'reschedule', 'targetBookingId': 'v1'}], answer: (req, list) {
        if (req.url.path != '/api/haldus/requests/confirm') return null;
        if (!landed) throw const SocketException('lost');
        list[0]['status'] = 'completed';
        list[0]['confirmedAt'] = '2026-12-10T07:01:00.000Z';
        return json(500, {'error': 'Internal'});
      });
      final desk = rig.state.desk!;
      final res = await desk.confirmRequest(desk.view.pendingRequests.single, date: '2026-12-12', time: '10:00', durationMin: 120, price: '', message: '', force: false);
      expect(res.ok, landed);
      expect(res.error, landed ? '' : rig.state.t('desk.netFail'));
      expect(rig.paths.skip(2), ['POST /api/haldus/requests/confirm', 'GET /api/haldus/me']);
      expect(desk.toast, landed ? rig.state.t('app.confirmedQuiet') : '');
      desk.pause();
    }
  });

  test('a text the server cut at 1500 and trimmed counts as landed', () async {
    final long = '${'a' * 1499}  b c';
    final rig = await wishRig([wish('w1', kind: 'question')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/reply') return null;
      list[0]['messages'] = [...list[0]['messages'] as List, said(serverText(long))];
      throw const SocketException('lost');
    });
    final desk = rig.state.desk!;
    expect(serverText(long), 'a' * 1499);
    expect(await desk.replyRequest(desk.view.pendingRequests.single, long), isNull);
    desk.pause();
  });

  test('after a lost reply and a failed reload, a good reload elsewhere keeps the check: the next tap sends nothing', () async {
    var offline = false;
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/reply') {
        list[0]['messages'] = [...list[0]['messages'] as List, said('Tulen laupäeval')];
        throw const SocketException('lost');
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    offline = true;
    expect(await desk.replyRequest(r, 'Tulen laupäeval'), rig.state.t('desk.netFail'));
    offline = false;
    // A pull on Soovid, or the return from the background
    await desk.reload();
    expect(await desk.replyRequest(r, 'Tulen laupäeval'), isNull);
    expect(posts(rig), ['POST /api/haldus/requests/reply'], reason: 'the family got one mail');
    desk.pause();
  });

  test('a wish answered meanwhile on the web: the refusal reloads, says the server\'s sentence and leaves the screen', () async {
    const answered = {'et': 'Sellele soovile on juba vastatud.', 'en': 'This request is already answered.'};
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/propose') return null;
      list[0]['status'] = 'confirmed';
      return json(400, {'error': answered});
    });
    final desk = rig.state.desk!;
    final res = await desk.proposeRequest(desk.view.pendingRequests.single, date: '2026-12-14', time: '11:00', price: '', message: '', force: false);
    expect(res.gone, isTrue);
    expect(rig.paths.skip(2), ['POST /api/haldus/requests/propose', 'GET /api/haldus/me']);
    expect(desk.toast, answered['et']);
    expect(desk.view.pendingRequests, isEmpty);
    desk.pause();
  });

  test('a refusal on a wish still open keeps the screen and its line', () async {
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/propose') return null;
      return json(400, {'error': {'et': 'Vali päev ja kellaaeg.'}});
    });
    final desk = rig.state.desk!;
    final res = await desk.proposeRequest(desk.view.pendingRequests.single, date: '2026-12-14', time: '11:00', price: '', message: '', force: false);
    expect(res.gone, isFalse);
    expect(res.error, 'Vali päev ja kellaaeg.');
    expect(desk.toast, '');
    desk.pause();
  });

  test('after a lost reply, another action on the wish leaves its check: the same reply is not sent twice', () async {
    var offline = false;
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/reply') {
        list[0]['messages'] = [...list[0]['messages'] as List, said('Tulen laupäeval')];
        throw const SocketException('lost');
      }
      if (req.url.path == '/api/haldus/requests/confirm') return json(409, {'code': 'CONFLICT', 'error': 'Kattub', 'conflicts': []});
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    offline = true;
    expect(await desk.replyRequest(r, 'Tulen laupäeval'), rig.state.t('desk.netFail'));
    offline = false;
    // „Kinnita“ meets an overlap and she backs out
    await desk.confirmRequest(r, date: '2026-12-12', time: '10:00', durationMin: 60, price: '', message: '', force: false);
    expect(await desk.replyRequest(r, 'Tulen laupäeval'), isNull);
    expect([for (final p in posts(rig)) if (p.endsWith('/reply')) p].length, 1, reason: 'the family got one mail');
    desk.pause();
  });

  test('after a lost message, an edit of the sheet ends the check: the same words written again are new', () async {
    var offline = false;
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/message') {
        list[0]['messages'] = [...list[0]['messages'] as List, said('Aitäh')];
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    final r = desk.wish('w1')!;
    final key = DeskState.sheetKey('message', 'w1');
    desk.sheetTexts[key] = 'Aitäh';
    offline = true;
    expect(await desk.messageRequest(r, 'Aitäh'), rig.state.t('desk.netFail'));
    offline = false;
    await desk.reload();
    // She clears the field; days later she thanks again on purpose
    desk.keepText(key, '');
    desk.keepText(key, 'Aitäh');
    expect(await desk.messageRequest(r, 'Aitäh'), isNull);
    expect([for (final p in posts(rig)) if (p.endsWith('/message')) p].length, 2);
    desk.pause();
  });

  test('a lost Ütle ära does not count as landed from a decline made on the web meanwhile', () async {
    final rig = await wishRig([wish('w1', kind: 'issue')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/decline') return null;
      // Unseen by the app: the web declined, the family wrote back, the wish waits again (functions/haldus.js:6742).
      // The app's own decline never got there.
      list[0]['declinedAt'] = '2026-12-10T06:00:00.000Z';
      throw const SocketException('lost');
    });
    final desk = rig.state.desk!;
    final r = desk.view.pendingRequests.single;
    expect(await desk.declineRequest(r, 'Kraan on vana'), rig.state.t('desk.netFail'));
    expect(desk.toast, '');
    desk.pause();
  });

  test('a lost answer on a wish gone from the list closes the screen and sends nothing more', () async {
    var gone = false;
    final rig = await wishRig([wish('w1')], answer: (req, list) {
      if (req.url.path == '/api/haldus/requests/propose') {
        gone = true;
        throw const SocketException('lost');
      }
      if (gone && req.url.path == '/api/haldus/me') return json(200, {...deskMe([]), 'requests': []});
      return null;
    });
    final desk = rig.state.desk!;
    final res = await desk.proposeRequest(desk.view.pendingRequests.single, date: '2026-12-14', time: '11:00', price: '', message: '', force: false);
    expect(res.gone, isTrue);
    expect(posts(rig), ['POST /api/haldus/requests/propose']);
    desk.pause();
  });

  test('a reply on a wish answered meanwhile closes the sheet with the server\'s sentence', () async {
    const answered = {'et': 'Sellele soovile on juba vastatud.'};
    final rig = await wishRig([wish('w1', kind: 'question')], answer: (req, list) {
      if (req.url.path != '/api/haldus/requests/reply') return null;
      list[0]['status'] = 'answered';
      return json(400, {'error': answered});
    });
    final desk = rig.state.desk!;
    expect(await desk.replyRequest(desk.view.pendingRequests.single, 'Tere'), isNull);
    expect(desk.toast, answered['et']);
    desk.pause();
  });

  test('one action at a time: a wish and a visit share the lock', () async {
    final gate = Completer<http.Response>();
    final rig = await wishRig([wish('w1'), wish('w2')], answer: (req, list) => req.method == 'POST' ? gate.future : null);
    final desk = rig.state.desk!;
    final w = desk.view.pendingRequests;
    final first = desk.confirmRequest(w.first, date: '2026-12-12', time: '10:00', durationMin: 60, price: '', message: '', force: false);
    await settle();
    expect(desk.busyId, 'w1');
    expect((await desk.proposeRequest(w.last, date: '2026-12-14', time: '11:00', price: '', message: '', force: false)).error, '');
    expect(await desk.replyRequest(w.last, 'Tere'), '', reason: 'the sheet stays open: null would close it as done');
    expect(await desk.markDone(desk.view.todayVisits.first), isFalse);
    gate.complete(json(200, {'success': true}));
    await first;
    expect(posts(rig), ['POST /api/haldus/requests/confirm']);
    expect(desk.busyId, '');
    desk.pause();
  });
}

Map<String, dynamic> rig0Body(http.Request req) => jsonDecode(req.body) as Map<String, dynamic>;
