import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/home_parts.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// A fake server for a home's forms as functions/haldus.js writes them: POST /api/haldus/schedule stores the rule with
/// a new updatedAt (switched off, it keeps the old rule and turns it off), customers/update replaces the contacts or the
/// notes. `mode` says how the next save answers: 'ok', 'lost' (written, then 500), 'offline' (nothing reaches it) or
/// 'bad' (400 with the server's sentence).
class Server {
  final home = <String, dynamic>{
    'id': 'h1',
    'name': 'Kati Kask',
    'email': 'kati@example.test',
    'status': 'paid',
    'source': 'manual',
    'role': 'cleaning',
    'ownHome': true,
    'canEditHome': true,
    'schedule': {
      'active': true,
      'frequency': 'weekly',
      'anchorDate': '2026-12-04',
      'weekday': 5,
      'time': '09:30',
      'durationMin': 240,
      'price': '55 €',
      'updatedAt': '2026-11-20T10:00:00.000Z',
    },
    'contacts': [
      {'id': 'c1', 'name': 'Peeter', 'email': 'peeter@example.test', 'phone': '+372 5', 'notify': true, 'role': 'household'},
    ],
    'providerNotes': 'Võti postkastis',
  };
  String mode = 'ok';
  bool meDown = false;
  int writes = 0;

  /// Holds the next /me answer, read before the wait: a load that was on its way while the save went in
  Completer<void>? meHold;

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == '/api/haldus/auth/validate') return json(200, {'valid': true});
    if (path == '/api/haldus/me') {
      if (meDown) throw const SocketException('lost');
      final read = json(200, {...deskMe(const []), 'customers': [jsonDecode(jsonEncode(home))]});
      final hold = meHold;
      meHold = null;
      if (hold != null) await hold.future;
      return read;
    }
    if (mode == 'offline') throw const SocketException('lost');
    if (mode == 'bad') return json(400, {'error': {'et': 'Kellaaeg peab olema kujul HH:MM.', 'en': 'The time must be HH:MM.'}});
    final b = jsonDecode(req.body) as Map<String, dynamic>;
    bodies.add(b);
    // The request is on its way: it lands when the test says (land), after the app has looked
    if (mode == 'late') {
      late = () => write(path, b);
      throw const SocketException('lost');
    }
    final reply = write(path, b);
    if (mode == 'lost') return json(500, {'error': 'Server error'});
    return json(200, reply);
  }

  final bodies = <Map<String, dynamic>>[];
  void Function()? late;
  void land() => late?.call();

  Map<String, dynamic> write(String path, Map<String, dynamic> b) {
    writes++;
    Map<String, dynamic> reply;
    if (path == '/api/haldus/schedule') {
      final s = b['schedule'] as Map<String, dynamic>;
      final old = home['schedule'] as Map<String, dynamic>?;
      home['schedule'] = s['active'] == false
          ? {...?old, 'active': false}
          : {
              ...s,
              // sanitizeSchedule: trimmed and cut to 60 UTF-16 units
              'price': (() {
                final p = '${s['price'] ?? ''}'.trim();
                return p.length > 60 ? p.substring(0, 60) : p;
              })(),
              'weekday': 2,
              'updatedAt': '2026-12-10T07:00:0$writes.000Z',
            };
      // A SUKODA home pays SUKODA's price: the server drops hers (placedPrice), and an empty one is not kept
      final kept = home['schedule'] as Map<String, dynamic>;
      if (kept['price'] == '' || (home['ownHome'] != true && home['role'] == 'cleaning')) kept.remove('price');
      reply = {'success': true, 'schedule': home['schedule'], 'created': [{'id': 'v1'}, {'id': 'v2'}], 'removed': 3, 'notified': true};
    } else {
      // The owner's own e-mail is taken off the list (haldus.js:4829)
      if (b.containsKey('contacts')) home['contacts'] = [for (final c in b['contacts'] as List) if (c['email'] != home['email']) c];
      if (b.containsKey('providerNotes')) home['providerNotes'] = b['providerNotes'];
      reply = {'success': true, 'customer': jsonDecode(jsonEncode(home))};
    }
    return reply;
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

List<String> posts(Rig rig) => [
  for (final c in rig.calls)
    if (c.method == 'POST' && c.url.path != '/api/haldus/auth/validate') c.url.path,
];
const schedule = '/api/haldus/schedule';
const update = '/api/haldus/customers/update';

void main() {
  test('a saved schedule is on the home at once and the toast counts the new times', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '14:00';
    // The reload after the save fails: the card still says the new time
    s.meDown = true;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    await settle();
    expect(desk.toast, 'Graafik on salvestatud. Uusi visiite: 2, eemaldatud: 3. Klient sai teate.');
    expect(desk.view.customer('h1')!['schedule']['time'], '14:00');
    expect(posts(rig), [schedule]);
    expect(desk.busyId, '');
  });

  test('off stays off and posts nothing', () async {
    final s = Server();
    (s.home['schedule'] as Map)['active'] = false;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!);
    expect(f.active, isFalse);
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(posts(rig), isEmpty);
    expect(desk.toast, '');
  });

  test('a lost schedule save that landed goes back quietly, and nothing is sent again', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..frequency = 'biweekly';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    await settle();
    expect(desk.toast, 'Salvestatud');
    expect(posts(rig), [schedule]);
    expect(desk.view.customer('h1')!['schedule']['frequency'], 'biweekly');
    // Seen landed, it is done: the same rule saved again later is sent at once, as the web sends it
    s.mode = 'ok';
    final before = rig.calls.length;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(rig.calls.sublist(before).first.url.path, schedule);
    expect(posts(rig), [schedule, schedule]);
  });

  test('a lost save is not taken for landed when another rule was written meanwhile', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The web desk saves 12:00 after the app loaded
    (s.home['schedule'] as Map)
      ..['time'] = '12:00'
      ..['updatedAt'] = '2026-12-10T06:00:00.000Z';
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '13:00';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(desk.view.customer('h1')!['schedule']['time'], '12:00');
  });

  test('a lost price change is not taken for landed when the server holds another price', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    (s.home['schedule'] as Map)['updatedAt'] = '2026-12-10T06:00:00.000Z';
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..price = '60 €';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
  });

  test('on a SUKODA home the price the server drops does not keep a landed save from being seen', () async {
    final s = Server()..mode = 'lost';
    s.home
      ..['ownHome'] = false
      ..['source'] = 'stripe';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The form still holds the saved price; the server keeps none
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '11:00';
    expect(f.price, '55 €');
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(desk.view.customer('h1')!['schedule'].containsKey('price'), isFalse);
  });

  test('a lost save whose price the server cut to 60 is seen landed', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The field takes 40 letters; an emoji is two UTF-16 units, and the server keeps 60 of them
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..price = '🧹' * 35;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(desk.view.customer('h1')!['schedule']['price'], '🧹' * 30);
  });

  test('after a lost save that landed late, a price-only change is sent', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..price = '60 €';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    s
      ..land()
      ..mode = 'ok';
    f.price = '65 €';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(posts(rig), [schedule, schedule]);
    expect(desk.view.customer('h1')!['schedule']['price'], '65 €');
  });

  test('a switch-off after a lost switch-on loads first and posts the off when the on landed', () async {
    final s = Server()..mode = 'late';
    (s.home['schedule'] as Map)['active'] = false;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final f = desk.view.scheduleFormFor(c)..active = true;
    expect(await desk.saveSchedule(c, f), rig.state.t('desk.netFail'));
    s
      ..land()
      ..mode = 'ok';
    // The screen's home is still the one it opened with: off
    f.active = false;
    expect(await desk.saveSchedule(c, f), isNull);
    expect(posts(rig), [schedule, schedule]);
    expect(s.home['schedule']['active'], isFalse);
  });

  test('a switch-off after a lost switch-on that did not land posts nothing', () async {
    final s = Server()..mode = 'offline';
    (s.home['schedule'] as Map)['active'] = false;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final f = desk.view.scheduleFormFor(c)..active = true;
    expect(await desk.saveSchedule(c, f), rig.state.t('desk.netFail'));
    s.mode = 'ok';
    f.active = false;
    expect(await desk.saveSchedule(c, f), isNull);
    expect(posts(rig), [schedule]);
    // The switch-on is not seen landed and may still be on its way: the next press loads first, then sends
    f.active = true;
    final before = rig.calls.length;
    expect(await desk.saveSchedule(c, f), isNull);
    expect(rig.calls.sublist(before).take(2).map((r) => r.url.path), ['/api/haldus/me', schedule]);
  });

  test('a switch-off said saved while a lost switch-on is on its way keeps it in mind: the reopened form sends nothing', () async {
    final s = Server()..mode = 'late';
    (s.home['schedule'] as Map)['active'] = false;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final f = desk.view.scheduleFormFor(c)..active = true;
    expect(await desk.saveSchedule(c, f), rig.state.t('desk.netFail'));
    final onItsWay = s.late!;
    s.mode = 'ok';
    f.active = false;
    expect(await desk.saveSchedule(c, f), isNull);
    expect(s.writes, 0);
    onItsWay();
    await desk.load();
    final again = desk.view.scheduleFormFor(desk.view.customer('h1')!);
    expect(again.active, isTrue);
    expect(await desk.saveSchedule(desk.view.customer('h1')!, again), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(s.writes, 1);
  });

  for (final (name, sukoda, price) in [
    ('a SUKODA home with an old price', true, null),
    ('a price with a space after it', false, '60 eurot '),
  ]) {
    test('a lost save that landed late is found by the reopened form: $name', () async {
      final s = Server()..mode = 'late';
      if (sukoda) {
        s.home
          ..['ownHome'] = false
          ..['source'] = 'stripe';
      }
      final rig = await rigFor(s);
      final desk = rig.state.desk!;
      final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '11:00';
      if (price != null) f.price = price;
      expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
      s
        ..land()
        ..mode = 'ok';
      await desk.load();
      // The form opened again brings the price as the server kept it: none, or trimmed
      final again = desk.view.scheduleFormFor(desk.view.customer('h1')!);
      expect(again.price, sukoda ? '' : '60 eurot');
      expect(await desk.saveSchedule(desk.view.customer('h1')!, again), isNull);
      expect(desk.toast, 'Salvestatud');
      expect(s.writes, 1);
    });
  }

  test('a lost schedule save that did not land says netFail and leaves the form', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..frequency = 'biweekly';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(posts(rig), [schedule]);
    expect(desk.toast, '');
  });

  test('the same rule saved again and lost is not taken for landed when the server did not write', () async {
    // The rule sent is the rule saved: only a moved updatedAt tells a write
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!);
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
  });

  test('a lost switch-off that landed is seen as off', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..active = false;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(desk.view.customer('h1')!['schedule']['active'], isFalse);
  });

  test('a lost switch-off that did not land says netFail: the schedule is still on', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..active = false;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(desk.view.customer('h1')!['schedule']['active'], isTrue);
  });

  test('a home added with a schedule has no updatedAt, and its lost save that landed goes back quietly', () async {
    final s = Server()..mode = 'lost';
    (s.home['schedule'] as Map).remove('updatedAt');
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The same rule again: only the updatedAt the server now gives tells it landed
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!);
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
  });

  test('a lost schedule save whose check fails sends nothing on the next press until a load says it did not land', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meDown = true;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..frequency = 'monthly';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(posts(rig), [schedule]);
    // The data comes back without the rule: the press sends it
    s
      ..meDown = false
      ..mode = 'ok';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(posts(rig), [schedule, schedule]);
    expect(desk.toast, startsWith('Graafik on salvestatud'));
    // Answered: the next press sends at once, with no load before it
    await settle();
    final before = rig.calls.length;
    f.frequency = 'weekly';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(rig.calls.sublist(before).first.url.path, schedule);
  });

  test('a lost schedule save that landed after its check is found by the next press and sends nothing', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '12:00';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    s
      ..land()
      ..mode = 'ok';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(posts(rig), [schedule]);
    expect(s.writes, 1);
    // A different rule after that is a new save
    f.time = '13:00';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    expect(posts(rig), [schedule, schedule]);
  });

  test('a lost save that landed late, then a different rule: the second is sent and checked against the first', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '12:00';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    s
      ..land()
      ..mode = 'offline';
    f.time = '13:00';
    // The first landed; the second is lost before the server: the home has 12:00, not 13:00
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.netFail'));
    expect(desk.view.customer('h1')!['schedule']['time'], '12:00');
    expect(posts(rig), [schedule, schedule]);
  });

  test('a specialist who does not manage the home posts only her notes', () async {
    final s = Server();
    s.home['canEditHome'] = false;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect(await desk.saveNotes(desk.view.customer('h1')!, 'Minu märge'), isNull);
    expect(s.bodies.single, {'orderId': 'h1', 'providerNotes': 'Minu märge'});
  });

  test('the card shows the contacts the server kept, without the owner\'s e-mail', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    var k = 0;
    final rows = desk.view.contactRowsFor(desk.view.customer('h1')!, () => 'k${k++}')
      ..add(ContactRow.blank('own')..email = 'kati@example.test');
    s.meDown = true;
    expect(await desk.saveContacts(desk.view.customer('h1')!, rows), isNull);
    expect(s.bodies.single['contacts'], hasLength(2));
    expect(desk.view.contactsLine(desk.view.customer('h1')!), 'kati@example.test, Peeter');
  });

  test('a lost schedule save whose check load fails says it was not saved', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meDown = true;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..frequency = 'biweekly';
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), rig.state.t('desk.saveFailed'));
  });

  test('a load already on its way does not take the saved schedule away', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // A pull reads the server before the save, then answers after it
    final hold = s.meHold = Completer<void>();
    final pull = desk.load();
    await pumpEventQueue();
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!)..time = '15:00';
    s.meDown = true;
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), isNull);
    hold.complete();
    await pull;
    await settle();
    expect(desk.view.customer('h1')!['schedule']['time'], '15:00');
  });

  test('contacts post only rows with a name or an e-mail and keep id, phone and role', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    var k = 0;
    final rows = desk.view.contactRowsFor(desk.view.customer('h1')!, () => 'k${k++}');
    rows.first.name = 'Peeter Allik';
    rows.add(ContactRow.blank('new')..email = 'uus@example.test');
    rows.add(ContactRow.blank('empty'));
    rows.add(ContactRow.blank('named')..name = 'Ilma Postita');
    s.meDown = true;
    expect(await desk.saveContacts(desk.view.customer('h1')!, rows), isNull);
    final body = jsonDecode(rig.calls.lastWhere((c) => c.url.path == update).body) as Map<String, dynamic>;
    expect(body, {
      'orderId': 'h1',
      'contacts': [
        {'id': 'c1', 'name': 'Peeter Allik', 'email': 'peeter@example.test', 'phone': '+372 5', 'notify': true, 'role': 'household'},
        {'name': '', 'email': 'uus@example.test', 'phone': '', 'notify': true},
        {'name': 'Ilma Postita', 'email': '', 'phone': '', 'notify': true},
      ],
    });
    expect(desk.toast, 'Salvestatud');
    // On the card at once, though the reload failed
    expect(desk.view.contactsLine(desk.view.customer('h1')!), 'kati@example.test, Peeter Allik, uus@example.test, Ilma Postita');
  });

  test('a lost contacts or notes save says netFail and sends nothing more', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    expect(await desk.saveNotes(c, 'Uus märge'), rig.state.t('desk.netFail'));
    expect(await desk.saveContacts(c, desk.view.contactRowsFor(c, () => 'k')), rig.state.t('desk.netFail'));
    await settle();
    expect(posts(rig), [update, update]);
    expect(desk.toast, '');
  });

  test('saved notes are on the home at once, an empty text too', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect(await desk.saveNotes(desk.view.customer('h1')!, ''), isNull);
    expect(jsonDecode(rig.calls.lastWhere((c) => c.url.path == update).body), {'orderId': 'h1', 'providerNotes': ''});
    expect(desk.view.customer('h1')!['providerNotes'], '');
  });

  test('a 400 shows the server\'s sentence', () async {
    final s = Server()..mode = 'bad';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.scheduleFormFor(desk.view.customer('h1')!);
    expect(await desk.saveSchedule(desk.view.customer('h1')!, f), 'Kellaaeg peab olema kujul HH:MM.');
    expect(await desk.saveNotes(desk.view.customer('h1')!, 'x'), 'Kellaaeg peab olema kujul HH:MM.');
  });

  test('a second press while saving sends nothing', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final first = desk.saveNotes(c, 'a');
    expect(await desk.saveNotes(c, 'b'), '');
    expect(await desk.saveSchedule(c, desk.view.scheduleFormFor(c)), '');
    expect(await first, isNull);
    expect(posts(rig), [update]);
  });
}
