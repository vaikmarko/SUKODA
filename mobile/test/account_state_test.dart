import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/desk/account.dart';
import 'package:sukoda/desk/home_parts.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// A fake server for Konto's saves as functions/haldus.js writes them (availability, profile, applyProviderAway, away
/// remove). `mode` says how the next save answers: 'ok', 'lost' (written, then 500), 'offline' (nothing reaches it),
/// 'bad' (400 with the server's sentence) or 'unauth' (401). Plan osa 5a.
class Server {
  final provider = <String, dynamic>{
    'id': 'p1',
    'name': 'Mari Maasikas',
    'email': 'mari@example.test',
    'notifyEmail': 'mari@example.test',
    'services': ['cleaning'],
    'timeZone': 'Europe/Tallinn',
    'availability': {
      'days': [1, 2, 3, 4, 5], 'hours': {'start': '08:00', 'end': '17:00'}, 'leadDays': 14, 'maxPerDay': 4, 'districts': ['Kristiine'],
      'priceNote': '', 'bio': 'Koristan hoolega', 'openForNewClients': true, 'offeredExtras': ['windows', 'flowers'],
      'extraPrices': {'windows': '25 €'}, 'includedExtras': [], 'ownServices': [{'id': 'own-ab12cd', 'name': 'Triikimine', 'price': '15 €'}],
    },
    'awayPeriods': <Map<String, dynamic>>[
      {'id': 'ap1', 'from': '2026-12-24', 'to': '2026-12-27', 'note': ''},
    ],
  };
  String mode = 'ok';

  /// How many visits the next away period moves: each moved visit mails its family
  int moved = 1;

  /// GET /me waits for it
  Completer<void>? meGate;

  /// Every save waits for it
  Completer<void>? postGate;

  /// GET /me fails while set
  bool meFails = false;

  /// The removal's answer leaves these out, as liveAway cuts the list by Tallinn's day (haldus.js:5174)
  Set<String> cutFromAnswer = {};
  int ids = 0;
  final bodies = <Map<String, dynamic>>[];

  List<Map<String, dynamic>> get periods => (provider['awayPeriods'] as List).cast<Map<String, dynamic>>();

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == '/api/haldus/auth/validate') return json(200, {'valid': true});
    if (path == '/api/haldus/me') {
      if (meFails) return json(500, {'error': 'Server error'});
      final gate = meGate;
      // What the server holds when the request comes, as Firestore's read
      final now = jsonDecode(jsonEncode(provider));
      if (gate != null) await gate.future;
      return json(200, {...deskMe(const []), 'customers': [], 'provider': now});
    }
    if (postGate != null) await postGate!.future;
    if (mode == 'unauth') return json(401, {'error': 'Unauthorized'});
    if (mode == 'offline') throw const SocketException('lost');
    if (mode == 'bad') return json(400, {'error': {'et': 'See aeg kattub teise eemalolekuga', 'en': 'This time overlaps another away period'}});
    final b = jsonDecode(req.body) as Map<String, dynamic>;
    bodies.add(b);
    final Map<String, dynamic> out;
    switch (path) {
      case '/api/haldus/availability':
        provider['availability'] = b;
        out = {'success': true, 'availability': b};
      case '/api/haldus/profile':
        for (final k in ['name', 'businessName', 'phone', 'city', 'notifyEmail', 'services']) {
          provider[k] = b[k];
        }
        out = {'success': true};
      case '/api/haldus/away':
        periods.add({'id': 'new${++ids}', 'from': b['from'], 'to': b['to'], 'note': ''});
        out = {'success': true, 'moved': moved, 'homes': moved > 0 ? 1 : 0};
      case '/api/haldus/away/remove':
        periods.removeWhere((p) => p['id'] == b['periodId']);
        out = {'success': true, 'awayPeriods': [for (final p in periods) if (!cutFromAnswer.contains(p['id'])) p]};
      default:
        return json(404, {'error': 'Not found'});
    }
    return mode == 'lost' ? json(500, {'error': 'Server error'}) : json(200, out);
  }
}

const netFail = 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.';

Future<Rig> rigFor(Server s) async {
  final rig = Rig(
    session: Session('d' * 40, desk: true),
    clock: TestClock(DateTime.utc(2026, 12, 10, 10)).call,
    answer: s.answer,
  );
  await rig.state.start();
  rig.calls.clear();
  return rig;
}

void main() {
  test('Tööaeg sends the whole availability, the services as saved, and puts the answer on the desk without a load', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final before = jsonDecode(jsonEncode(s.provider['availability'])) as Map;
    final f = desk.view.savedWork
      ..toggleDay(6)
      ..start = '09:30';
    expect(await desk.saveWork(f), isNull);
    await settle();
    expect(rig.paths, ['POST /api/haldus/availability']);
    final b = rig.body(0);
    expect(b['days'], [1, 2, 3, 4, 5, 6]);
    expect(b['hours'], {'start': '09:30', 'end': '17:00'});
    // The fields Tööaeg does not show go back as they were: the server gives a missing one its default
    for (final k in ['bio', 'openForNewClients', 'offeredExtras', 'extraPrices', 'includedExtras', 'ownServices']) {
      expect(b[k], before[k], reason: k);
    }
    expect(b['bio'], 'Koristan hoolega');
    expect(desk.view.workSide, '09:30–17:00');
    expect(desk.toast, 'Salvestatud');
  });

  test('Tööaeg sends the services of the last load, not of the form\'s opening: a price changed on the web stays', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.savedWork..end = '18:00';
    // Teenused ja hinnad on the web, while the form is open; the app comes back from the background and loads
    final av = s.provider['availability'] as Map<String, dynamic>;
    av['extraPrices'] = {'windows': '30 €'};
    av['ownServices'] = [];
    av['bio'] = 'Uus tutvustus';
    await desk.load();
    expect(await desk.saveWork(f), isNull);
    final b = s.bodies.single;
    expect(b['extraPrices'], {'windows': '30 €'});
    expect(b['ownServices'], isEmpty);
    expect(b['bio'], 'Uus tutvustus');
    expect(b['hours'], {'start': '08:00', 'end': '18:00'});
  });

  test('a lost Tööaeg answer is said, and the same press sends the same again', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.savedWork..maxPerDay = 6;
    expect(await desk.saveWork(f), 'Salvestamine ei õnnestunud. Proovi uuesti.');
    s.mode = 'offline';
    expect(await desk.saveWork(f), netFail);
    s.mode = 'ok';
    expect(await desk.saveWork(f), isNull);
    expect(rig.paths.where((p) => p.startsWith('POST')).length, 3);
    expect(s.bodies.last['maxPerDay'], 6);
  });

  test('Teenused sends its four fields and the working hours of the last load, and puts the answer on the desk without a load', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.savedWork;
    f
      ..toggleExtra('linens')
      ..toggleIncluded('linens')
      ..extraPrices['windows'] = '30 €'
      ..addOwn()['price'] = '5 €';
    f.addOwn().addAll({'name': 'Kardinad', 'included': true});
    // Tööaeg saved on the web while the form is open, every field of it; the app has loaded since
    final av = s.provider['availability'] as Map<String, dynamic>;
    av.addAll(<String, Object>{
      'days': [1, 2, 3], 'hours': {'start': '07:00', 'end': '15:00'}, 'leadDays': 7, 'maxPerDay': 2, 'districts': ['Nõmme'],
      'priceNote': '3 tuba 70 €', 'bio': 'Uus tutvustus', 'openForNewClients': false,
    });
    await desk.load();
    rig.calls.clear();
    expect(await desk.saveServices(f), isNull);
    await settle();
    expect(rig.paths, ['POST /api/haldus/availability']);
    final b = rig.body(0);
    Map<String, dynamic> work(Map<String, dynamic> x) => {...x}..removeWhere((k, _) => AvailForm.priceKeys.contains(k));
    expect(work(b), {
      'days': [1, 2, 3], 'hours': {'start': '07:00', 'end': '15:00'}, 'leadDays': 7, 'maxPerDay': 2, 'districts': ['Nõmme'],
      'priceNote': '3 tuba 70 €', 'bio': 'Uus tutvustus', 'openForNewClients': false,
    });
    expect(b['offeredExtras'], ['windows', 'flowers', 'linens']);
    expect(b['includedExtras'], ['linens']);
    expect(b['extraPrices'], {'windows': '30 €'});
    // The row with no name stays out, as the web's filter
    expect([for (final o in b['ownServices'] as List) o['name']], ['Triikimine', 'Kardinad']);
    expect((b['ownServices'] as List).last['included'], isTrue);
    expect(((desk.view.provider?['availability'] as Map)['extraPrices'] as Map)['windows'], '30 €');
    expect(desk.toast, 'Salvestatud');
  });

  test('a new own service has an id the server takes, a fresh one each time', () {
    final f = AvailForm.from(null);
    final ids = {for (var i = 0; i < 200; i++) '${f.addOwn()['id']}'};
    expect(ids.length, 200);
    for (final id in ids) {
      expect(id, matches(RegExp(r'^own-[a-z0-9]{8}$')));
    }
  });

  test('a lost Teenused answer is said, and the same press sends the same again', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.savedWork..extraPrices['windows'] = '40 €';
    expect(await desk.saveServices(f), 'Salvestamine ei õnnestunud. Proovi uuesti.');
    s.mode = 'ok';
    expect(await desk.saveServices(f), isNull);
    expect(rig.paths.where((p) => p.startsWith('POST')).length, 2);
    expect((s.bodies.last['extraPrices'] as Map)['windows'], '40 €');
  });

  test('a lost Teenused answer that saved loads, so Tööaeg then sends the new prices, not the old', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = desk.view.savedWork..extraPrices['windows'] = '40 €';
    rig.calls.clear();
    expect(await desk.saveServices(f), 'Salvestamine ei õnnestunud. Proovi uuesti.');
    await settle();
    expect(rig.paths, ['POST /api/haldus/availability', 'GET /api/haldus/me']);
    // She leaves the screen and saves her hours
    s.mode = 'ok';
    expect(await desk.saveWork(desk.view.savedWork..end = '18:00'), isNull);
    expect((s.bodies.last['extraPrices'] as Map)['windows'], '40 €');
    expect(s.bodies.last['hours'], {'start': '08:00', 'end': '18:00'});
  });

  test('a lost Tööaeg answer that saved loads, so Teenused then sends the new hours, not the old', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    rig.calls.clear();
    // Nothing reached the server: the load finds the old hours and the next save sends them
    expect(await desk.saveWork(desk.view.savedWork..end = '18:00'), netFail);
    await settle();
    expect(rig.paths.last, 'GET /api/haldus/me');
    // A timeout after the write
    s.mode = 'lost';
    expect(await desk.saveWork(desk.view.savedWork..end = '19:00'), 'Salvestamine ei õnnestunud. Proovi uuesti.');
    await settle();
    expect(rig.paths.last, 'GET /api/haldus/me');
    s.mode = 'ok';
    expect(await desk.saveServices(desk.view.savedWork..extraPrices['windows'] = '40 €'), isNull);
    expect(s.bodies.last['hours'], {'start': '08:00', 'end': '19:00'});
  });

  test('a refused Konto availability save saved nothing and loads nothing', () async {
    final s = Server()..mode = 'bad';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    rig.calls.clear();
    expect(await desk.saveServices(desk.view.savedWork), 'See aeg kattub teise eemalolekuga');
    expect(await desk.saveWork(desk.view.savedWork), 'See aeg kattub teise eemalolekuga');
    await settle();
    expect(rig.paths, ['POST /api/haldus/availability', 'POST /api/haldus/availability']);
  });

  test('Minu andmed sends the form and loads', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = ProfileForm.from(desk.view.provider)
      ..name = 'Mari M'
      ..toggle('garden');
    expect(await desk.saveProfile(f), isNull);
    await settle();
    expect(rig.paths, ['POST /api/haldus/profile', 'GET /api/haldus/me']);
    expect(rig.body(0), {
      'name': 'Mari M', 'businessName': '', 'phone': '', 'city': '', 'notifyEmail': 'mari@example.test', 'services': ['cleaning', 'garden'],
    });
    expect(desk.view.provider?['name'], 'Mari M');
    expect(desk.toast, 'Salvestatud');
  });

  test('Märgi eemalolek: the form empties and the load brings the period', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-12';
    expect(await desk.addMyAway(f), isNull);
    await settle();
    expect(rig.paths, ['POST /api/haldus/away', 'GET /api/haldus/me']);
    expect(rig.body(0), {'from': '2027-01-10', 'to': '2027-01-12'});
    expect((f.from, f.to), ('', ''));
    expect(desk.view.awaySide, '24. dets–27. dets, 10. jaan 2027–12. jaan 2027');
    // A visit moved, so its family was mailed: the web's line
    expect(desk.myAwaySaid, 'Eemalolek on kirjas. Visiidid lükkusid edasi ja kliendid said teate.');
  });

  test('a period that moves no visit says Salvestatud: no family got a mail', () async {
    final s = Server()..moved = 0;
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-12';
    expect(await desk.addMyAway(f), isNull);
    expect(desk.myAwaySaid, 'Salvestatud');
  });

  test('a lost Märgi eemalolek that landed is saved, and nothing is sent again', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-12';
    expect(await desk.addMyAway(f), isNull);
    await settle();
    expect(rig.paths.where((p) => p.startsWith('POST')), ['POST /api/haldus/away']);
    expect(s.periods.length, 2);
    expect((f.from, f.to), ('', ''));
    // The app cannot know whether the families were mailed, as osa 4e
    expect(desk.myAwaySaid, 'Salvestatud');
  });

  test('a lost Märgi eemalolek that did not land: the next press loads first and sends once', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-12';
    expect(await desk.addMyAway(f), netFail);
    expect(f.from, '2027-01-10', reason: 'the form stays');
    s.mode = 'ok';
    rig.calls.clear();
    expect(await desk.addMyAway(f), isNull);
    await settle();
    expect(rig.paths, ['GET /api/haldus/me', 'POST /api/haldus/away', 'GET /api/haldus/me']);
    expect(s.periods.length, 2);
  });

  test('a lost Märgi eemalolek that lands later: the next press finds it and sends nothing', () async {
    final s = Server()..mode = 'offline';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-12';
    expect(await desk.addMyAway(f), netFail);
    // The request reached the server after all
    s.periods.add({'id': 'late', 'from': '2027-01-10', 'to': '2027-01-12', 'note': ''});
    s.mode = 'ok';
    rig.calls.clear();
    expect(await desk.addMyAway(f), isNull);
    expect(rig.paths, ['GET /api/haldus/me']);
    expect(s.periods.length, 2);
  });

  test('an overlap says the server\'s sentence and loads', () async {
    final s = Server()..mode = 'bad';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final f = AwayForm()
      ..from = '2026-12-25'
      ..to = '2026-12-26';
    expect(await desk.addMyAway(f), 'See aeg kattub teise eemalolekuga');
    await settle();
    expect(rig.paths, ['POST /api/haldus/away', 'GET /api/haldus/me']);
    expect(f.from, '2026-12-25');
  });

  test('Eemalda takes the period off at once, from her own list, before the load comes', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meGate = Completer<void>();
    expect(await desk.removeMyAway(desk.view.myAwayPeriods.single), isNull);
    expect(desk.view.myAwayPeriods, isEmpty);
    expect(desk.view.awaySide, '');
    expect(desk.toast, 'Eemalolek on eemaldatud.');
    s.meGate!.complete();
    await settle();
    expect(rig.paths, ['POST /api/haldus/away/remove', 'GET /api/haldus/me']);
  });

  test('a lost Eemalda that landed says it is removed', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect(await desk.removeMyAway(desk.view.myAwayPeriods.single), isNull);
    expect(desk.view.myAwayPeriods, isEmpty);
    expect(desk.toast, 'Eemalolek on eemaldatud.');
    expect(rig.paths.where((p) => p.startsWith('POST')).length, 1);
  });

  test('a load on its way when Tööaeg saves is made again: its older answer does not take the change away', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final gate = Completer<void>();
    s.meGate = gate;
    final pull = desk.load();
    await settle();
    s.meGate = null;
    final f = desk.view.savedWork..end = '18:00';
    expect(await desk.saveWork(f), isNull);
    await settle();
    expect(desk.view.workSide, '08:00–18:00');
    // The pull's answer was read before the save: it comes last and is dropped, and the load after the save is newer
    gate.complete();
    await pull;
    await settle();
    expect(desk.view.workSide, '08:00–18:00');
    expect(rig.paths, ['GET /api/haldus/me', 'POST /api/haldus/availability', 'GET /api/haldus/me']);
  });

  test('a second press while a Konto save runs sends nothing: Tööaeg, Teenused, Minu andmed, Märgi eemalolek and Eemalda', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final away = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-10';
    // Each press and the path it posts to
    final presses = <String, (String, Future<String?> Function())>{
      'work': ('availability', () => desk.saveWork(desk.view.savedWork)),
      'services': ('availability', () => desk.saveServices(desk.view.savedWork)),
      'profile': ('profile', () => desk.saveProfile(ProfileForm.from(desk.view.provider))),
      'away': ('away', () => desk.addMyAway(away)),
      'remove': ('away/remove', () => desk.removeMyAway(desk.view.myAwayPeriods.first)),
    };
    for (final e in presses.entries) {
      s.postGate = Completer<void>();
      rig.calls.clear();
      final first = e.value.$2();
      await settle();
      expect(desk.busyId, isNotEmpty);
      // The same press and every other one: none sends while the first runs
      for (final again in presses.values) {
        expect(await again.$2(), '', reason: '${e.key}: a press while busy');
      }
      s.postGate!.complete();
      s.postGate = null;
      expect(await first, isNull, reason: e.key);
      await settle();
      expect(rig.paths.where((p) => p.startsWith('POST')), ['POST /api/haldus/${e.value.$1}']);
    }
  });

  test('Minu andmed\'s 200 is on the desk at once: a load that fails after it does not bring the old name back', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meFails = true;
    final f = ProfileForm.from(desk.view.provider)
      ..name = ' Mari M '
      ..notifyEmail = '';
    expect(await desk.saveProfile(f), isNull);
    await settle();
    expect(rig.paths, ['POST /api/haldus/profile', 'GET /api/haldus/me']);
    // The form opens again from what was saved; an empty notifications e-mail is the sign-in one, as GET me gives it
    final again = ProfileForm.from(desk.view.provider);
    expect(again.name, 'Mari M');
    expect(again.notifyEmail, 'mari@example.test');
    expect(desk.view.provider?['name'], 'Mari M');
    // A typed one as the server keeps it (core.normalizeEmail): trimmed, in small letters
    again
      ..notifyEmail = ' Teated@Example.TEST '
      ..toggle('handyman');
    expect(await desk.saveProfile(again), isNull);
    await settle();
    expect(desk.view.provider?['notifyEmail'], 'teated@example.test');
    // The form still open, a chip taken off and not saved: what was saved stays on the desk
    again.toggle('cleaning');
    expect(desk.view.provider?['services'], ['cleaning', 'handyman']);
    expect(desk.view.isCleaningProvider, isTrue);
  });

  test('Eemalda takes the period from her own list: a period the answer cut by Tallinn\'s day stays', () async {
    final s = Server();
    s.periods.add({'id': 'ap2', 'from': '2026-12-10', 'to': '2026-12-10', 'note': ''});
    s.cutFromAnswer = {'ap2'};
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.meGate = Completer<void>();
    expect(await desk.removeMyAway(desk.view.myAwayPeriods.first), isNull);
    expect([for (final p in desk.view.myAwayPeriods) p['id']], ['ap2']);
    s.meGate!.complete();
    await settle();
    expect(rig.paths, ['POST /api/haldus/away/remove', 'GET /api/haldus/me']);
  });

  test('401 on every Konto save ends quietly', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    s.mode = 'unauth';
    final away = AwayForm()
      ..from = '2027-01-10'
      ..to = '2027-01-10';
    expect(await desk.saveWork(desk.view.savedWork), '');
    expect(await desk.saveServices(desk.view.savedWork), '');
    expect(await desk.saveProfile(ProfileForm.from(desk.view.provider)), '');
    expect(await desk.addMyAway(away), '');
    expect(await desk.removeMyAway(desk.view.myAwayPeriods.single), '');
  });
}
