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

/// A fake server for Kodu rütm and Eemalolek as functions/haldus.js writes them (applyMaintenanceAction, addAwayPeriod,
/// removeAwayPeriod). `mode` says how the next press answers: 'ok', 'lost' (written, then 500), 'offline' (nothing
/// reaches it), 'late' (it lands when the test says), 'bad' (400 with the server's sentence) or 'unauth' (401). Plan
/// osa 4e.
class Server {
  final home = <String, dynamic>{
    'id': 'h1',
    'name': 'Kati Kask',
    'status': 'paid',
    'source': 'manual',
    'role': 'cleaning',
    'ownHome': true,
    'canEditHome': true,
    'maintenance': <Map<String, dynamic>>[
      {'id': 'm1', 'catalogId': 'vent-filters', 'name': 'Ventilatsiooni filtrid', 'intervalMonths': 6, 'lastDoneAt': '2026-05-02',
        'lastDoneBy': 'provider', 'nextDueAt': '2026-11-02', 'state': 'overdue', 'doneBy': 'provider'},
      {'id': 'm2', 'catalogId': null, 'name': 'Akende pesu', 'intervalMonths': 3, 'lastDoneAt': null, 'lastDoneBy': null,
        'nextDueAt': '2026-12-20', 'state': 'due', 'doneBy': 'home'},
    ],
    'awayPeriods': <Map<String, dynamic>>[
      {'id': 'a1', 'from': '2026-12-14', 'to': '2026-12-16', 'note': '', 'createdBy': 'provider'},
      {'id': 'a2', 'from': '2027-01-06', 'to': '2027-01-06', 'note': '', 'createdBy': 'customer'},
    ],
  };
  /// Today's visit and two in the coming away days
  final bookings = <Map<String, dynamic>>[
    visit('t1', DateTime.utc(2026, 12, 10, 9), orderId: 'h1'),
    visit('v1', DateTime.utc(2026, 12, 20, 9), orderId: 'h1'),
    visit('v2', DateTime.utc(2026, 12, 22, 9), orderId: 'h1'),
  ];
  String mode = 'ok';
  bool meDown = false;
  bool meUnauth = false;

  /// The home left her list
  bool homeGone = false;

  /// GET /me waits for it
  Completer<void>? meGate;

  /// The day „Tehtud“ writes: the home's today, which can differ from the desk's
  String doneAt = '2026-12-10';
  int writes = 0;
  final bodies = <Map<String, dynamic>>[];
  void Function()? late;
  void land() => late?.call();

  List<Map<String, dynamic>> get items => (home['maintenance'] as List).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get periods => (home['awayPeriods'] as List).cast<Map<String, dynamic>>();

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == '/api/haldus/auth/validate') return json(200, {'valid': true});
    if (path == '/api/haldus/me') {
      if (meGate != null) await meGate!.future;
      if (meDown) throw const SocketException('lost');
      if (meUnauth) return json(401, {'error': 'Unauthorized'});
      return json(200, {
        ...deskMe([for (final b in bookings) Map<String, dynamic>.of(b)]),
        'customers': [if (!homeGone) jsonDecode(jsonEncode(home))],
      });
    }
    if (mode == 'unauth') return json(401, {'error': 'Unauthorized'});
    if (mode == 'offline') throw const SocketException('lost');
    if (mode == 'bad') return json(400, {'error': {'et': 'See aeg kattub teise eemalolekuga', 'en': 'This time overlaps another away period'}});
    final b = jsonDecode(req.body) as Map<String, dynamic>;
    bodies.add(b);
    if (mode == 'late') {
      late = () => write(path, b);
      throw const SocketException('lost');
    }
    final (status, reply) = write(path, b);
    if (mode == 'lost') return json(500, {'error': 'Server error'});
    return json(status, reply);
  }

  (int, Map<String, dynamic>) write(String path, Map<String, dynamic> b) {
    writes++;
    if (path == '/api/haldus/customers/maintenance') {
      final at = items.indexWhere((x) => x['id'] == b['itemId']);
      switch (b['action']) {
        case 'done':
          items[at] = {...items[at], 'lastDoneAt': doneAt, 'lastDoneBy': 'provider', 'nextDueAt': '2027-06-10', 'state': 'ok'};
        case 'update':
          items[at] = {...items[at], 'doneBy': b['doneBy']};
        case 'remove':
          if (at < 0) return (404, {'error': {'et': 'Tööd ei leitud'}});
          items.removeAt(at);
        default:
          final name = b['catalogId'] == null ? '${b['name']}'.trim() : 'Madratsi pööramine';
          items.add({'id': 'n$writes', 'catalogId': b['catalogId'], 'name': name.length > 80 ? name.substring(0, 80) : name,
            'intervalMonths': b['intervalMonths'] ?? 6, 'nextDueAt': '2026-12-10', 'state': 'due', 'doneBy': 'provider'});
      }
      return (200, {'success': true, 'maintenance': jsonDecode(jsonEncode(items)), 'notified': b['action'] == 'done'});
    }
    if (path == '/api/haldus/customers/away') {
      final p = {'id': 'p$writes', 'from': b['from'], 'to': b['to'], 'note': b['note'], 'createdBy': 'provider'};
      periods.add(p);
      // The answer holds the visits as they were before they were cancelled (haldus.js:2118)
      final before = jsonDecode(jsonEncode(bookings.sublist(1))) as List;
      for (final v in bookings.sublist(1)) {
        v.addAll({'status': 'cancelled', 'awayPeriodId': p['id']});
      }
      return (200, {'success': true, 'period': p, 'cancelled': before, 'kept': []});
    }
    // away/remove: the answer holds the ended periods too (haldus.js:2125), which GET /me leaves out
    final at = periods.indexWhere((x) => x['id'] == b['periodId']);
    if (at < 0) return (404, {'error': {'et': 'Eemalolekut ei leitud'}});
    periods.removeAt(at);
    for (final v in bookings) {
      if (v['awayPeriodId'] == b['periodId']) {
        v
          ..remove('awayPeriodId')
          ..['status'] = 'scheduled';
      }
    }
    return (200, {'success': true, 'restored': 2, 'created': 0, 'awayPeriods': [
      {'id': 'a0', 'from': '2026-11-01', 'to': '2026-11-03', 'note': '', 'createdBy': 'provider'}, ...periods,
    ]});
  }
}

Future<Rig> rigFor(Server s, {TestClock? clock}) async {
  final rig = Rig(
    session: Session('d' * 40, desk: true),
    prefs: {AppState.langKey: 'et'},
    clock: (clock ?? TestClock(DateTime.utc(2026, 12, 10, 7))).call,
    answer: (req) async => s.answer(req),
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

/// What the app sent after the start, in order: the presses and the loads
List<String> calls(Rig rig, int from) => [
  for (final c in rig.calls.sublist(from))
    if (c.url.path != '/api/haldus/auth/validate') '${c.method} ${c.url.path.replaceFirst('/api/haldus/', '')}',
];

const maint = 'POST customers/maintenance';
const me = 'GET me';
const netFail = 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.';

void main() {
  test('every rhythm button puts the answer on the home at once without a load, and only Tehtud täna says so', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> h() => desk.view.customer('h1')!;
    Map<String, dynamic> row(String id) => (h()['maintenance'] as List).cast<Map<String, dynamic>>().firstWhere((x) => x['id'] == id);
    final start = rig.calls.length;
    // Her late job is on today's visit until it is done
    expect(desk.view.todayTasks(desk.booking('t1')!), ['Ventilatsiooni filtrid']);
    expect(await desk.rhythmDone(h(), row('m1')), isNull);
    expect(row('m1')['lastDoneAt'], '2026-12-10');
    expect(desk.view.todayTasks(desk.booking('t1')!), isEmpty);
    expect(desk.toast, 'Märgitud tehtuks. Klient sai teate.');
    desk.toast = '';
    expect(await desk.rhythmSwitch(h(), row('m2')), isNull);
    expect(row('m2')['doneBy'], 'provider');
    expect(await desk.rhythmAdd(h(), {'id': 'mattress', 'name': 'Madratsi pööramine'}), isNull);
    final own = MaintForm()..name = 'Rõdu'..intervalMonths = 12;
    expect(await desk.rhythmAddOwn(h(), own), isNull);
    expect(own.name, '');
    expect(await desk.rhythmRemove(h(), row('m1')), isNull);
    expect([for (final x in h()['maintenance'] as List) x['name']], ['Akende pesu', 'Madratsi pööramine', 'Rõdu']);
    expect(desk.toast, '');
    await settle();
    expect(calls(rig, start), List.filled(5, maint));
    expect(s.bodies.map((b) => b['action']), ['done', 'update', 'add', 'add', 'remove']);
  });

  test('a lost Tehtud täna that landed says it is marked, without the mail it cannot know of', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    expect(await desk.rhythmDone(c, (c['maintenance'] as List).first as Map<String, dynamic>), isNull);
    expect(desk.toast, 'Märgitud tehtuks.');
    expect(((desk.view.customer('h1')!['maintenance'] as List).first as Map)['lastDoneAt'], '2026-12-10');
    expect(s.writes, 1);
  });

  test('a lost Tehtud täna that did not land: the next press sends nothing while its load fails, then sends once', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> m1() => (desk.view.customer('h1')!['maintenance'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    s
      ..mode = 'ok'
      ..meDown = true;
    final start = rig.calls.length;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    expect(calls(rig, start), [me]);
    s.meDown = false;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(calls(rig, start), [me, me, maint]);
    expect(s.writes, 1);
    // Sent, it is forgotten: the next press is sent at once
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(calls(rig, start), [me, me, maint, maint]);
    expect(s.writes, 2);
  });

  test('a lost Tehtud täna the server dated in the home\'s zone, a day before the desk\'s, is seen landed', () async {
    final s = Server()
      ..mode = 'lost'
      ..doneAt = '2026-12-09';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    expect(await desk.rhythmDone(c, (c['maintenance'] as List).first as Map<String, dynamic>), isNull);
    expect(desk.toast, 'Märgitud tehtuks.');
    expect(s.writes, 1);
  });

  test('a lost Tehtud täna on a job done today already is seen landed, and the next press is sent at once', () async {
    final s = Server()..mode = 'offline';
    s.items[0] = {...s.items[0], 'lastDoneAt': '2026-12-10', 'state': 'ok'};
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> m1() => (desk.view.customer('h1')!['maintenance'] as List).first as Map<String, dynamic>;
    final start = rig.calls.length;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(desk.toast, 'Märgitud tehtuks.');
    expect(calls(rig, start), [maint, me]);
    s.mode = 'ok';
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(calls(rig, start), [maint, me, maint]);
  });

  test('a lost Tehtud täna seen landed by a later load does not swallow a press on another day', () async {
    final clock = TestClock(DateTime.utc(2026, 12, 10, 7));
    final s = Server()..mode = 'late';
    final rig = await rigFor(s, clock: clock);
    final desk = rig.state.desk!;
    Map<String, dynamic> m1() => (desk.view.customer('h1')!['maintenance'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), netFail);
    s
      ..land()
      ..mode = 'ok';
    await desk.load();
    expect(m1()['lastDoneAt'], '2026-12-10');
    clock.at = DateTime.utc(2026, 12, 17, 7);
    desk.tick();
    s.doneAt = '2026-12-17';
    final start = rig.calls.length;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(calls(rig, start), [maint]);
    expect(s.writes, 2);
    expect(desk.toast, 'Märgitud tehtuks. Klient sai teate.');
  });

  test('a lost Tehtud täna at 23:59 that landed is found by its retry after midnight, which mails nobody again', () async {
    final clock = TestClock(DateTime.utc(2026, 12, 10, 21, 59, 30));
    final s = Server()..mode = 'late';
    final rig = await rigFor(s, clock: clock);
    final desk = rig.state.desk!;
    Map<String, dynamic> m1() => (desk.view.customer('h1')!['maintenance'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), netFail);
    s
      ..land()
      ..mode = 'ok';
    clock.at = DateTime.utc(2026, 12, 10, 22, 2);
    desk.tick();
    final start = rig.calls.length;
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1()), isNull);
    expect(calls(rig, start), [me]);
    expect(s.writes, 1);
    expect(desk.toast, 'Märgitud tehtuks.');
  });

  test('a lost press that lands after its check is found by the same button, which sends nothing again', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final m1 = (c['maintenance'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmDone(c, m1), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    s
      ..land()
      ..mode = 'ok';
    final start = rig.calls.length;
    // The screen still holds the row as it was before the press
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1), isNull);
    expect(calls(rig, start), [me]);
    expect(desk.toast, 'Märgitud tehtuks.');
    expect(s.writes, 1);
    // Seen landed, it is forgotten: a later press is sent
    expect(await desk.rhythmDone(desk.view.customer('h1')!, m1), isNull);
    expect(s.writes, 2);
  });

  test('after a lost press another button is sent at once', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final items = (c['maintenance'] as List).cast<Map<String, dynamic>>();
    await desk.rhythmDone(c, items[0]);
    s.mode = 'ok';
    final start = rig.calls.length;
    expect(await desk.rhythmSwitch(desk.view.customer('h1')!, items[1]), isNull);
    expect(calls(rig, start), [maint]);
  });

  test('a lost switch is seen landed only when the row has the hand it was sent to', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final m2 = (c['maintenance'] as List).cast<Map<String, dynamic>>()[1];
    expect(await desk.rhythmSwitch(c, m2), isNull);
    expect(desk.toast, '');
    s.mode = 'offline';
    expect(await desk.rhythmSwitch(desk.view.customer('h1')!, (desk.view.customer('h1')!['maintenance'] as List)[1] as Map<String, dynamic>),
        'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
  });

  test('a lost switch that lands late does not swallow the opposite press after it', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> m2() => (desk.view.customer('h1')!['maintenance'] as List)[1] as Map<String, dynamic>;
    expect(await desk.rhythmSwitch(desk.view.customer('h1')!, m2()), netFail);
    s
      ..land()
      ..mode = 'ok';
    // Another button's answer holds the whole list, with the switch landed; no load has looked
    expect(await desk.rhythmAdd(desk.view.customer('h1')!, {'id': 'mattress'}), isNull);
    expect(m2()['doneBy'], 'provider');
    final start = rig.calls.length;
    expect(await desk.rhythmSwitch(desk.view.customer('h1')!, m2()), isNull);
    expect(calls(rig, start), [maint]);
    expect(s.writes, 3);
    expect(m2()['doneBy'], 'home');
  });

  test('a lost removal, chip or away removal that did not land says so, and the next press loads first and sends', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> h() => desk.view.customer('h1')!;
    final m1 = (h()['maintenance'] as List).first as Map<String, dynamic>;
    final a1 = (h()['awayPeriods'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmRemove(h(), m1), netFail);
    expect(await desk.rhythmAdd(h(), {'id': 'mattress'}), netFail);
    expect(await desk.removeAway(h(), a1), netFail);
    expect([for (final x in h()['maintenance'] as List) x['id']], ['m1', 'm2']);
    expect([for (final p in h()['awayPeriods'] as List) p['id']], ['a1', 'a2']);
    s.mode = 'ok';
    final start = rig.calls.length;
    expect(await desk.rhythmRemove(h(), m1), isNull);
    expect(await desk.rhythmAdd(h(), {'id': 'mattress'}), isNull);
    expect(await desk.removeAway(h(), a1), isNull);
    await settle();
    expect(calls(rig, start), [me, maint, me, maint, me, 'POST customers/away/remove', me]);
  });

  test('a lost removal whose home left the list is not taken as done', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    s.homeGone = true;
    expect(await desk.rhythmRemove(c, (c['maintenance'] as List).first as Map<String, dynamic>), netFail);
    expect(await desk.removeAway(c, (c['awayPeriods'] as List).first as Map<String, dynamic>), netFail);
  });

  test('a 401 on a rhythm or away press, or on the load before a repeat press, signs out with no line and no load after', () async {
    for (final which in ['maintenance', 'away', 'away/remove', 'load']) {
      final s = Server();
      final rig = await rigFor(s);
      final desk = rig.state.desk!;
      final c = desk.view.customer('h1')!;
      final m1 = (c['maintenance'] as List).first as Map<String, dynamic>;
      if (which == 'load') {
        s.mode = 'offline';
        await desk.rhythmDone(c, m1);
        s.meUnauth = true;
      } else {
        s.mode = 'unauth';
      }
      final start = rig.calls.length;
      final r = switch (which) {
        'maintenance' => await desk.rhythmDone(c, m1),
        'away' => await desk.addAway(c, AwayForm()..from = '2027-02-01'),
        'away/remove' => await desk.removeAway(c, (c['awayPeriods'] as List).first as Map<String, dynamic>),
        _ => await desk.rhythmDone(c, m1),
      };
      await settle();
      expect(r, '', reason: which);
      expect(rig.state.phase, Phase.signedOut, reason: which);
      expect(calls(rig, start).where((x) => x == me), which == 'load' ? hasLength(1) : isEmpty, reason: which);
    }
  });

  test('a load on its way when a rhythm press lands is made again, so the visits a removal brought back come', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> h() => desk.view.customer('h1')!;
    expect(await desk.addAway(h(), AwayForm()..from = '2026-12-20'..to = '2026-12-22'), isNull);
    await settle();
    expect(desk.booking('v1')!['status'], 'cancelled');
    final p = (h()['awayPeriods'] as List).cast<Map<String, dynamic>>().firstWhere((x) => x['from'] == '2026-12-20');
    final gate = s.meGate = Completer<void>();
    final start = rig.calls.length;
    expect(await desk.removeAway(h(), p), isNull);
    // The removal's load waits; a rhythm press lands meanwhile
    expect(await desk.rhythmSwitch(h(), (h()['maintenance'] as List)[1] as Map<String, dynamic>), isNull);
    gate.complete();
    await settle();
    expect(calls(rig, start).where((x) => x == me), hasLength(2));
    expect(desk.booking('v1')!['status'], 'scheduled');
  });

  test('an own job is matched by its name cut to 80 as the server keeps it, and by its rhythm', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    Map<String, dynamic> h() => desk.view.customer('h1')!;
    // 45 houses are 90 UTF-16 units: the field counts 45 characters, the server keeps 80 units
    final long = MaintForm()..name = '🏠' * 45;
    expect(await desk.rhythmAddOwn(h(), long), isNull);
    expect(long.name, '');
    expect(s.writes, 1);
    // A name of another rhythm is another job: its lost press holds nothing back
    s.mode = 'offline';
    expect(await desk.rhythmAddOwn(h(), MaintForm()..name = 'Rõdu'..intervalMonths = 12), netFail);
    s.mode = 'ok';
    final start = rig.calls.length;
    expect(await desk.rhythmAddOwn(h(), MaintForm()..name = 'Rõdu'..intervalMonths = 6), isNull);
    expect(calls(rig, start), [maint]);
  });

  test('a lost own job is not taken as landed by a row of its name with another rhythm, and spaces make no new press', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The family adds Rõdu every 12 months from the portal; the desk has not loaded it
    s.items.add({'id': 'm9', 'catalogId': null, 'name': 'Rõdu', 'intervalMonths': 12, 'nextDueAt': '2027-01-01', 'state': 'ok', 'doneBy': 'home'});
    s.mode = 'offline';
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, MaintForm()..name = '  Rõdu '..intervalMonths = 6), netFail);
    s.mode = 'ok';
    final start = rig.calls.length;
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, MaintForm()..name = 'Rõdu'..intervalMonths = 6), isNull);
    expect(calls(rig, start), [me, maint]);
  });

  test('a lost away save is not taken as landed by a period of the same dates that was there before', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2026-12-14'
      ..to = '2026-12-16';
    expect(await desk.addAway(desk.view.customer('h1')!, f), netFail);
    expect(f.from, '2026-12-14');
  });

  test('a lost own job is seen landed by one more row of its trimmed name and rhythm, and its name empties', () async {
    final s = Server()..mode = 'lost';
    s.items.add({'id': 'm3', 'catalogId': null, 'name': 'Rõdu', 'intervalMonths': 12, 'nextDueAt': '2027-01-01', 'state': 'ok', 'doneBy': 'provider'});
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = MaintForm()..name = '  Rõdu '..intervalMonths = 12;
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, f), isNull);
    expect(f.name, '');
    expect([for (final x in desk.view.customer('h1')!['maintenance'] as List) x['name']], ['Ventilatsiooni filtrid', 'Akende pesu', 'Rõdu', 'Rõdu']);
    // Lost and not landed: the same name and rhythm wait for a load that tells
    s.mode = 'offline';
    final g = MaintForm()..name = 'Rõdu'..intervalMonths = 12;
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, g), isNotNull);
    expect(g.name, 'Rõdu');
    s
      ..mode = 'ok'
      ..meDown = true;
    final start = rig.calls.length;
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, g), isNotNull);
    expect(calls(rig, start), [me]);
  });

  test('a lost catalogue job and a lost row removal that landed go back quietly', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect(await desk.rhythmAdd(desk.view.customer('h1')!, {'id': 'mattress'}), isNull);
    final m1 = (desk.view.customer('h1')!['maintenance'] as List).first as Map<String, dynamic>;
    expect(await desk.rhythmRemove(desk.view.customer('h1')!, m1), isNull);
    expect(desk.toast, '');
    expect([for (final x in desk.view.customer('h1')!['maintenance'] as List) x['catalogId']], [null, 'mattress']);
  });

  test('an away period goes on the home in the order of its start, its visits leave at once, the form empties and it loads', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    // The load after it fails: the cancelled visits are gone all the same
    s.meDown = true;
    final f = AwayForm()
      ..from = '2026-12-20'
      ..note = 'Maal';
    final start = rig.calls.length;
    expect(await desk.addAway(desk.view.customer('h1')!, f), isNull);
    expect([for (final p in desk.view.customer('h1')!['awayPeriods'] as List) p['id']], ['a1', 'p1', 'a2']);
    expect(desk.toast, 'Eemalolek on kirjas. Tühistatud visiite: 2. Klient sai teate.');
    expect(f.toJson(), {'from': '', 'to': '', 'note': ''});
    expect(s.bodies.single, {'orderId': 'h1', 'from': '2026-12-20', 'to': '2026-12-20', 'note': 'Maal'});
    expect([for (final id in ['t1', 'v1', 'v2']) desk.booking(id)!['status']], ['scheduled', 'cancelled', 'cancelled']);
    await settle();
    expect(calls(rig, start), ['POST customers/away', me]);
    expect(desk.booking('v1')!['status'], 'cancelled');
  });

  test('a removed away period is off the home at once, and the ended ones of the answer do not come back', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final a1 = (desk.view.customer('h1')!['awayPeriods'] as List).first as Map<String, dynamic>;
    expect(await desk.removeAway(desk.view.customer('h1')!, a1), isNull);
    expect([for (final p in desk.view.customer('h1')!['awayPeriods'] as List) p['id']], ['a2']);
    expect(desk.toast, 'Eemalolek on eemaldatud. Taastatud visiite: 2.');
    await settle();
    expect([for (final p in desk.view.customer('h1')!['awayPeriods'] as List) p['id']], ['a2']);
  });

  test('a lost away save that landed says Salvestatud, as its counts are not known, and a lost removal says nothing', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-02-01'
      ..to = '2027-02-03';
    expect(await desk.addAway(desk.view.customer('h1')!, f), isNull);
    expect(desk.toast, 'Salvestatud');
    expect(f.from, '');
    desk.toast = '';
    final a1 = (desk.view.customer('h1')!['awayPeriods'] as List).first as Map<String, dynamic>;
    expect(await desk.removeAway(desk.view.customer('h1')!, a1), isNull);
    expect(desk.toast, '');
    expect(s.writes, 2);
  });

  test('a lost away save that did not land keeps the form, and the next save of the same dates loads first', () async {
    final s = Server()..mode = 'late';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()..from = '2027-02-01';
    expect(await desk.addAway(desk.view.customer('h1')!, f), 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
    expect(f.from, '2027-02-01');
    s
      ..land()
      ..mode = 'ok';
    final start = rig.calls.length;
    expect(await desk.addAway(desk.view.customer('h1')!, f), isNull);
    expect(calls(rig, start), [me]);
    expect(s.periods.length, 3);
    expect(f.from, '');
  });

  test('a 400 or 404 shows the server\'s sentence, keeps the form and loads, as the screen may be old', () async {
    final s = Server()..mode = 'bad';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final start = rig.calls.length;
    final f = AwayForm()
      ..from = '2026-12-15'
      ..to = '2026-12-18';
    expect(await desk.addAway(desk.view.customer('h1')!, f), 'See aeg kattub teise eemalolekuga');
    expect(f.to, '2026-12-18');
    final own = MaintForm()..name = 'x';
    expect(await desk.rhythmAddOwn(desk.view.customer('h1')!, own), 'See aeg kattub teise eemalolekuga');
    expect(own.name, 'x');
    s.mode = 'ok';
    expect(await desk.rhythmRemove(desk.view.customer('h1')!, {'id': 'gone'}), 'Tööd ei leitud');
    await settle();
    expect(calls(rig, start), ['POST customers/away', me, maint, me, maint, me]);
  });

  test('a second press while one runs sends nothing', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final c = desk.view.customer('h1')!;
    final items = (c['maintenance'] as List).cast<Map<String, dynamic>>();
    final first = desk.rhythmDone(c, items[0]);
    expect(desk.busyId, 'done:m1 h1');
    expect(await desk.rhythmSwitch(c, items[1]), '');
    expect(await desk.addAway(c, AwayForm()..from = '2027-02-01'), '');
    expect(await first, isNull);
    expect(s.writes, 1);
  });
}
