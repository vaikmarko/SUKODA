import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/add_client.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// A fake server for Lisa klient as createHome writes (haldus.js:3084): the home goes in before the mails, a repeat of
/// a live home of hers is ALREADY_MINE. `mode` says how the next add answers: 'ok', 'lost' (written, then 500, as when
/// the operator mail fails), 'offline' (nothing reaches it) or 'cap' (402).
class Server {
  final homes = <Map<String, dynamic>>[
    {
      'id': 'o1',
      'name': 'Kristiina',
      'email': 'kristiina@example.test',
      'status': 'paid',
      'source': 'manual',
      'canEditHome': true,
    },
  ];
  final bookings = <Map<String, dynamic>>[];
  String mode = 'ok';
  bool meDown = false;
  int added = 0;

  /// Holds the next /me answer, read before the wait: a load that was on its way while the client was added
  Completer<void>? meHold;

  /// Runs before an extra is answered
  Future<void> Function()? onExtra;

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == '/api/haldus/auth/validate') return json(200, {'valid': true});
    if (path == '/api/haldus/me') {
      if (meDown) throw const SocketException('lost');
      final read = json(200, {
        ...deskMe(const []),
        'customers': [for (final c in homes) Map<String, dynamic>.of(c)],
        'bookings': [for (final b in bookings) Map<String, dynamic>.of(b)],
      });
      final hold = meHold;
      meHold = null;
      if (hold != null) await hold.future;
      return read;
    }
    if (path == '/api/haldus/customers/maintenance') {
      await onExtra?.call();
      return json(200, {'success': true});
    }
    if (path != '/api/haldus/customers') return json(404, {});
    if (mode == 'offline') throw const SocketException('lost');
    final b = jsonDecode(req.body) as Map<String, dynamic>;
    final email = '${b['email']}'.trim().toLowerCase();
    if (mode == 'cap') return json(402, {'error': {'et': 'Paketis saab hallata kuni 3 kodu.', 'en': 'Up to 3 homes.'}});
    if (mode == 'many') return json(429, {'error': 'Too many requests'});
    final mine = homes.where((h) => h['email'] == email && h['status'] == 'paid').firstOrNull;
    if (mine != null) {
      return json(409, {
        'error': {'et': 'See klient on juba sinu nimekirjas', 'en': 'Already on your list.'},
        'code': 'ALREADY_MINE',
        'orderId': mine['id'],
      });
    }
    final id = 'n${++added}';
    homes.add({'id': id, 'name': b['name'], 'email': email, 'status': 'paid', 'source': 'manual', 'canEditHome': true});
    final at = '${(b['schedule'] as Map?)?['anchorDate'] ?? '2026-12-15'}T08:00:00.000Z';
    bookings.add({
      'id': 'v$id',
      'orderId': id,
      'scheduledAt': at,
      'endTime': at,
      'status': 'scheduled',
      'kind': 'regular',
    });
    if (mode == 'lost') return json(500, {'error': 'Internal Server Error'});
    return json(200, {
      'success': true,
      'customer': {'id': id},
      'createdVisits': [bookings.last],
      'welcomeSent': true,
      'inviteUrl': 'https://sukoda.ee/minu?token=t-$id',
    });
  }
}

Future<Rig> rigFor(Server s) async {
  final rig = Rig(
    session: Session('d' * 40, desk: true),
    prefs: {AppState.langKey: 'et'},
    clock: TestClock(DateTime.utc(2026, 12, 10, 7)).call,
    answer: (req) async => s.answer(req),
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

ClientForm liis(DeskState desk) => desk.view.blankCustomerForm()
  ..name = 'Liis Lepp'
  ..email = ' Liis@Example.test'
  ..address = 'Narva mnt 7-9, Tallinn'
  ..services = ['windows'];

List<String> posts(Rig rig) => [
  for (final c in rig.calls)
    if (c.method == 'POST' && c.url.path != '/api/haldus/auth/validate') c.url.path,
];
const add = '/api/haldus/customers';
const extra = '/api/haldus/customers/maintenance';

void main() {
  test('an answer lost after the home was written says the client is in, once, with the extras on that home', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final r = await desk.addClient(liis(desk));
    await settle();
    expect(r.error, '');
    expect(r.done?.unsure, isTrue);
    expect(r.done?.inviteUrl, '');
    // The visit the load found, in the done view's short form (whenMid)
    expect(r.done?.when, 'T 15. detsember 10:00');
    expect(posts(rig), [add, extra]);
    expect(jsonDecode(rig.calls.lastWhere((c) => c.url.path == extra).body)['orderId'], 'n1');
    expect(s.homes.where((h) => h['email'] == 'liis@example.test'), hasLength(1));
    expect(desk.busyId, '');
  });

  test('an answer lost before the server saw it is an error, and the form can send again', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = liis(desk);
    final r = await desk.addClient(f);
    expect(r.done, isNull);
    expect(r.error, rig.state.t('desk.netFail'));
    expect(posts(rig), [add]);
    s.mode = 'ok';
    final again = await desk.addClient(f);
    expect(again.done?.unsure, isFalse);
    expect(again.done?.welcomeSent, isTrue);
    expect(posts(rig), [add, add, extra]);
  });

  test('when the check after a lost answer cannot load, the next add looks first and sends nothing twice', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = liis(desk);
    s.meDown = true;
    final r = await desk.addClient(f);
    expect(r.done, isNull);
    expect(r.error, rig.state.t('desk.saveFailed'));
    expect(posts(rig), [add]);
    // Back online, and the plan is now full: a second add would be refused and mail her the plan letter
    s
      ..meDown = false
      ..mode = 'cap';
    final again = await desk.addClient(f);
    expect(again.done?.unsure, isTrue);
    expect(posts(rig), [add, extra], reason: 'the home was found before any second add');
    expect(s.homes, hasLength(2));
  });

  test(
    'a lost answer whose home is not there after a good load is the error; the next add looks once more, then sends',
    () async {
      final s = Server()..mode = 'offline';
      final rig = await rigFor(s);
      final desk = rig.state.desk!;
      final f = liis(desk);
      final r = await desk.addClient(f);
      expect(r.error, rig.state.t('desk.netFail'));
      final gets = rig.calls.where((c) => c.url.path == '/api/haldus/me').length;
      s.mode = 'ok';
      final again = await desk.addClient(f);
      await settle();
      expect(again.done?.unsure, isFalse);
      // The request may still be on its way: one load before the add, one after it
      expect(rig.calls.where((c) => c.url.path == '/api/haldus/me').length, gets + 2);
      expect(posts(rig), [add, add, extra]);
    },
  );

  test('a lost add whose load before sending fails sends nothing', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = liis(desk);
    await desk.addClient(f);
    s
      ..mode = 'ok'
      ..meDown = true;
    final again = await desk.addClient(f);
    expect(again.done, isNull);
    expect(again.error, rig.state.t('desk.netFail'));
    expect(posts(rig), [add]);
  });

  test('a lost add found after a good load meanwhile is the client added, not clientMine', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = liis(desk);
    s.meDown = true;
    await desk.addClient(f);
    // The pull-to-refresh on Kodud loads the new home before the add is tried again
    s.meDown = false;
    await desk.load();
    expect(desk.view.customers.map((c) => c['id']), contains('n1'));
    final again = await desk.addClient(f);
    expect(again.error, '');
    expect(again.done?.unsure, isTrue);
    expect(posts(rig), [add, extra]);
  });

  test('a client added is in the list at once, even when the load after it fails', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meDown = true;
    final r = await desk.addClient(liis(desk));
    await settle();
    expect(r.done?.inviteUrl, 'https://sukoda.ee/minu?token=t-n1');
    expect(desk.view.customers.map((c) => c['id']), contains('n1'));
    expect(desk.view.bookings.map((b) => b['id']), contains('vn1'));
    // The same e-mail again is the client already there, not a second add said as done
    s.meDown = false;
    final again = await desk.addClient(liis(desk));
    expect(again.error, rig.state.t('desk.clientMine'));
    expect(again.done, isNull);
  });

  test(
    'a client already in her list is said so; one this form added before its answer was lost is the client added',
    () async {
      final s = Server();
      final rig = await rigFor(s);
      final desk = rig.state.desk!;
      final mine = await desk.addClient(liis(desk)..email = 'Kristiina@example.test');
      expect(mine.done, isNull);
      expect(mine.error, rig.state.t('desk.clientMine'));
      expect(posts(rig), [add]);
      // The server wrote Liis while the app was not looking (a timeout while the request ran)
      s.homes.add({
        'id': 'n9',
        'name': 'Liis Lepp',
        'email': 'liis@example.test',
        'status': 'paid',
        'source': 'manual',
        'canEditHome': true,
      });
      final landed = await desk.addClient(liis(desk));
      expect(landed.done?.unsure, isTrue);
      expect(landed.error, '');
      expect(posts(rig), [add, add, extra]);
      expect(jsonDecode(rig.calls.lastWhere((c) => c.url.path == extra).body)['orderId'], 'n9');
    },
  );

  test('after a lost answer found as added, the same e-mail again is clientMine and the extras go once', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect((await desk.addClient(liis(desk))).done?.unsure, isTrue);
    s.mode = 'ok';
    final again = await desk.addClient(liis(desk));
    expect(again.done, isNull);
    expect(again.error, rig.state.t('desk.clientMine'));
    expect(posts(rig), [add, extra, add]);
  });

  test('after a lost answer and a good retry, the same e-mail again is clientMine', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.addClient(liis(desk));
    s.mode = 'ok';
    expect((await desk.addClient(liis(desk))).done?.unsure, isFalse);
    await settle();
    final again = await desk.addClient(liis(desk));
    expect(again.error, rig.state.t('desk.clientMine'));
    expect(posts(rig), [add, add, extra, add]);
  });

  test('a lost answer whose home has two visits names the earliest', () async {
    final s = Server()..mode = 'lost';
    s.bookings.add({
      'id': 'later',
      'orderId': 'n1',
      'scheduledAt': '2026-12-29T08:00:00.000Z',
      'endTime': '2026-12-29T11:00:00.000Z',
      'status': 'scheduled',
    });
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final r = await desk.addClient(liis(desk));
    expect(r.done?.when, 'T 15. detsember 10:00');
  });

  test('a lost answer whose home has no visit yet names no first time', () async {
    // The server writes the home before its visits (syncSchedule): a 500 between them leaves a home with none
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.homes.add({
      'id': 'n7',
      'name': 'Liis Lepp',
      'email': 'liis@example.test',
      'status': 'paid',
      'source': 'manual',
      'canEditHome': true,
    });
    final r = await desk.addClient(liis(desk));
    expect(r.done?.unsure, isTrue);
    expect(r.done?.when, '');
  });

  test('a lost add whose e-mail matches an ended home of hers is not the client added', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The home she ended, and another provider's home where she only helps, both with the e-mail and both loaded later
    s.homes.add({
      'id': 'old',
      'name': 'Liis Lepp',
      'email': 'liis@example.test',
      'status': 'cancelled',
      'source': 'manual',
      'canEditHome': true,
    });
    s.homes.add({
      'id': 'theirs',
      'name': 'Liis Lepp',
      'email': 'liis@example.test',
      'status': 'paid',
      'source': 'stripe',
      'canEditHome': false,
    });
    final r = await desk.addClient(liis(desk));
    expect(r.done, isNull);
    expect(r.error, rig.state.t('desk.netFail'));
    expect(posts(rig), [add]);
  });

  test('a 429 after a lost answer keeps the check: the home written meanwhile is the client added', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.addClient(liis(desk));
    s.mode = 'many';
    final busy = await desk.addClient(liis(desk));
    expect(busy.error, rig.state.t('desk.errMany'));
    // The first add was still on its way and lands; a pull on Kodud loads it
    s.homes.add({
      'id': 'n9',
      'name': 'Liis Lepp',
      'email': 'liis@example.test',
      'status': 'paid',
      'source': 'manual',
      'canEditHome': true,
    });
    await desk.load();
    s.mode = 'ok';
    final third = await desk.addClient(liis(desk));
    expect(third.error, '');
    expect(third.done?.unsure, isTrue);
    expect(posts(rig), [add, add, extra]);
  });

  test('a load already on its way when the client is added does not take the home away', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final hold = Completer<void>();
    s.meHold = hold;
    final pending = desk.load();
    await pumpEventQueue();
    // The pull's answer arrives while the extra is sent, then the reload after the add fails
    s.onExtra = () async {
      s.onExtra = null;
      hold.complete();
      await pending;
      s.meDown = true;
    };
    final r = await desk.addClient(liis(desk));
    await settle();
    expect(r.done?.unsure, isFalse);
    expect(desk.view.customers.map((c) => c['id']), contains('n1'));
  });

  test('the plan cap is the server\'s sentence and sends no extras', () async {
    final s = Server()..mode = 'cap';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final r = await desk.addClient(liis(desk));
    expect(r.error, 'Paketis saab hallata kuni 3 kodu.');
    expect(posts(rig), [add]);
  });

  test('while another action runs the add sends nothing', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final first = desk.addClient(liis(desk));
    final second = await desk.addClient(liis(desk)..email = 'other@example.test');
    expect(second.done, isNull);
    expect(second.error, '');
    expect((await first).done, isNotNull);
    expect(posts(rig).where((p) => p == add), hasLength(1));
  });
}
