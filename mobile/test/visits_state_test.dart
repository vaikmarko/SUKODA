import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/calendar.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/session.dart';
import 'package:timezone/timezone.dart' as tz;

import 'fakes.dart';

final token = 'd' * 40;

/// 10.12.2026 09:00 in Tallinn
final morning = DateTime.utc(2026, 12, 10, 7);

/// A visit as serializeBooking gives it (functions/haldus.js:1748)
Map<String, dynamic> booked(String id, String orderId, DateTime start, int minutes,
        {String status = 'scheduled', String? serviceId, String source = 'provider', String note = ''}) =>
    {
      'id': id,
      'orderId': orderId,
      'customerName': orderId == 'o1' ? 'Kristiina Tammekivi' : 'Jaan Kask',
      'address': '',
      'scheduledAt': start.toUtc().toIso8601String(),
      'endTime': start.add(Duration(minutes: minutes)).toUtc().toIso8601String(),
      'status': status,
      'kind': serviceId == null ? 'regular' : 'extra',
      'serviceId': serviceId,
      'price': null,
      'note': note,
      'customerNote': '',
      'source': source,
      'previousScheduledAt': null,
    };

/// The fake server's side of the desk: its visits, what it writes for a new visit and a move, and the homes' zone
class Desk {
  Desk([List<Map<String, dynamic>>? list]) : bookings = list ?? [];
  final List<Map<String, dynamic>> bookings;
  String homeZone = 'Europe/Tallinn';
  int made = 0;

  /// POST /api/haldus/visits as the server writes it: the day and clock in the home's zone. Its 200 carries the visit
  Map<String, dynamic> add(Map<String, dynamic> b) {
    final start = zonedMoment(b['date'] as String, b['time'] as String, homeZone)!;
    final v = booked('n${++made}', b['orderId'] as String, start, b['durationMin'] as int,
        status: b['completed'] == true ? 'completed' : 'scheduled', serviceId: b['serviceId'] as String?, note: b['note'] as String);
    bookings.add(v);
    return v;
  }

  /// visits/reschedule (rescheduleVisit): the new start and end, the old start kept. Its 200 is the visit read before
  /// the write with the new start and end (haldus.js:2021): the previousScheduledAt and note it carries are the old ones
  Map<String, dynamic> move(Map<String, dynamic> b) {
    final v = bookings.firstWhere((x) => x['id'] == b['bookingId']);
    final was = Map<String, dynamic>.of(v);
    final start = zonedMoment(b['date'] as String, b['time'] as String, homeZone)!;
    v['previousScheduledAt'] = v['scheduledAt'];
    v['scheduledAt'] = start.toUtc().toIso8601String();
    v['endTime'] = start.add(Duration(minutes: b['durationMin'] as int)).toUtc().toIso8601String();
    v['status'] = 'scheduled';
    v['note'] = b['note'];
    return {...was, 'scheduledAt': v['scheduledAt'], 'endTime': v['endTime'], 'status': 'scheduled'};
  }
}

bool inRange(Map<String, dynamic> b, String from, String to) {
  final day = tz.TZDateTime.from(DateTime.parse(b['scheduledAt'] as String), tz.getLocation('Europe/Tallinn')).toIso8601String().substring(0, 10);
  return day.compareTo(from) >= 0 && day.compareTo(to) <= 0;
}

Map<String, dynamic> meOf(http.Request req, Desk d) => {
      'provider': {'name': 'Mari Maasikas', 'services': ['cleaning'], 'timeZone': 'Europe/Tallinn', 'country': 'EE'},
      'customers': [
        {'id': 'o1', 'name': 'Kristiina Tammekivi', 'status': 'paid', 'ownHome': true, 'size': 'medium', 'address': 'Pärnu mnt 12-5, Tallinn'},
        {'id': 'o2', 'name': 'Jaan Kask', 'status': 'paid', 'size': 'large', 'address': 'Tartu mnt 3-1, Tallinn'},
      ],
      // As haldus.js:4645 does: only the visits whose desk day is in the range asked
      'bookings': [
        for (final b in d.bookings)
          if (inRange(b, req.url.queryParameters['from']!, req.url.queryParameters['to']!)) Map<String, dynamic>.of(b),
      ],
      'requests': [],
      'catalogue': [
        {'id': 'windows', 'name': 'Akende pesu', 'category': 'cleaning'},
      ],
      'range': {'from': req.url.queryParameters['from'], 'to': req.url.queryParameters['to']},
    };

/// A signed-in desk; `answer` sees every request after the start and may answer it, else GET me answers from `d`
Future<Rig> visitRig(Desk d, {FutureOr<http.Response?> Function(http.Request req)? answer, TestClock? clock}) async {
  final rig = Rig(
    session: Session(token, desk: true),
    clock: (clock ?? TestClock(morning)).call,
    answer: (req) async {
      if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
      final own = await answer?.call(req);
      if (own != null) return own;
      if (req.url.path == '/api/haldus/me') return json(200, meOf(req, d));
      return json(404, {});
    },
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

Map<String, dynamic> bodyOf(http.Request req) => jsonDecode(req.body) as Map<String, dynamic>;

List<http.Request> posts(Rig rig) => [for (final c in rig.calls) if (c.method == 'POST' && c.url.path.startsWith('/api/haldus/visits')) c];
List<http.Request> loads(Rig rig) => [for (final c in rig.calls) if (c.url.path == '/api/haldus/me') c];

/// A new visit of the own client tomorrow at 10:00, as the form sends it
Future<VisitSave> addTomorrow(DeskState desk, {String note = '', bool notify = true, bool force = false, String serviceId = ''}) =>
    desk.saveVisit(orderId: 'o1', date: '2026-12-11', time: '10:00', durationMin: 180, serviceId: serviceId, note: note, notify: notify, force: force);

void main() {
  setUpAll(initDates);

  test('a new visit sends the web\'s body and the toast says whether the client got a confirmation', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(
      orderId: 'o1', date: '2026-12-11', time: '10:00', durationMin: 180, price: '45 €', note: 'Võti naabril', customerNote: 'Tulen hommikul',
    );
    expect(res.ok, isTrue);
    expect(bodyOf(posts(rig).single), {
      'orderId': 'o1', 'date': '2026-12-11', 'time': '10:00', 'durationMin': 180, 'serviceId': null, 'price': '45 €',
      'note': 'Võti naabril', 'customerNote': 'Tulen hommikul', 'force': false, 'notify': true, 'completed': false,
    });
    expect(desk.toast, rig.state.t('desk.visitAdded'));
    expect((await desk.saveVisit(orderId: 'o2', date: '2026-12-12', time: '10:00', durationMin: 240, notify: false)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedQuiet'));
  });

  test('a past time sends completed and says the completed visit is added', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-10', time: '08:30', durationMin: 30)).ok, isTrue);
    expect(bodyOf(posts(rig).single)['completed'], isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedDone'));
  });

  test('an overlap shows the visits and Salvesta siiski sends force', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      if (bodyOf(req)['force'] != true) {
        return json(409, {'code': 'CONFLICT', 'conflicts': [{'id': 'x', 'label': '10:00–13:00 · Jaan Kask'}], 'error': {'et': 'Kattub'}});
      }
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    final first = await addTomorrow(desk);
    expect(first.ok, isFalse);
    expect(first.conflicts.single['label'], '10:00–13:00 · Jaan Kask');
    expect(first.error, '');
    expect((await addTomorrow(desk, force: true)).ok, isTrue);
    expect([for (final p in posts(rig)) bodyOf(p)['force']], [false, true]);
  });

  test('an away day shows the warning and Salvesta siiski sends force', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      if (bodyOf(req)['force'] != true) return json(409, {'code': 'AWAY', 'conflicts': [], 'error': {'et': 'Eemal'}});
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    final first = await addTomorrow(desk);
    expect(first.away, isTrue);
    expect(first.error, '');
    expect((await addTomorrow(desk, force: true)).ok, isTrue);
    expect(d.bookings, hasLength(1));
  });

  test('a lost answer on a new visit that landed says it quietly and sends nothing more', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      // The visit is written, then the mail fails: a 500 after the write, as the emulator's mail fallback
      d.add(bodyOf(req));
      return json(500, {'error': 'Internal'});
    });
    final desk = rig.state.desk!;
    final res = await addTomorrow(desk);
    expect(res.ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedQuiet'));
    expect(posts(rig), hasLength(1));
    expect(d.bookings, hasLength(1));
  });

  test('a lost answer whose reload fails too: the next save reloads first and sends only when the visit is not there', () async {
    final d = Desk();
    var offline = false;
    var write = true;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        if (write) d.add(bodyOf(req));
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    final lost = await addTomorrow(desk);
    expect(lost.ok, isFalse);
    expect(lost.error, rig.state.t('desk.netFail'));
    offline = false;
    // It landed: the same visit again sends nothing
    expect((await addTomorrow(desk)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedQuiet'));
    expect(posts(rig), hasLength(1));
    expect(d.bookings, hasLength(1));

    // Another visit that did not land: the next save loads, finds nothing and sends
    offline = true;
    write = false;
    await desk.saveVisit(orderId: 'o2', date: '2026-12-14', time: '12:00', durationMin: 240);
    offline = false;
    write = true;
    final before = loads(rig).length;
    expect((await desk.saveVisit(orderId: 'o2', date: '2026-12-14', time: '12:00', durationMin: 240)).ok, isTrue);
    expect(loads(rig).length, greaterThan(before));
    expect(posts(rig), hasLength(3));
    expect(d.bookings, hasLength(2));
  });

  test('a lost answer on an extra added at the cleaning\'s time is found by its new id', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(502, {});
    });
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(orderId: 'o1', date: '2026-12-11', time: '10:00', durationMin: 60, serviceId: 'windows', force: true);
    expect(res.ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedQuiet'));
    expect(d.bookings, hasLength(2));
  });

  test('a lost answer on a home in another zone is found and nothing is sent again', () async {
    final d = Desk()..homeZone = 'Europe/Berlin';
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(500, {});
    });
    final desk = rig.state.desk!;
    expect((await addTomorrow(desk)).ok, isTrue);
    // The server put it an hour later on the desk's clock: still the new visit
    expect(desk.view.fmtTime('${d.bookings.single['scheduledAt']}'), '11:00');
    expect(posts(rig), hasLength(1));
  });

  test('a lost past visit retried after its start sends nothing more', () async {
    final d = Desk();
    final clock = TestClock(morning);
    var offline = false;
    final rig = await visitRig(d, clock: clock, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        d.add(bodyOf(req));
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    // 09:30 is still ahead at 09:00
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-10', time: '09:30', durationMin: 60)).ok, isFalse);
    offline = false;
    clock.at = morning.add(const Duration(minutes: 45));
    desk.tick();
    // Now it is past, `completed` would be true: the same visit all the same
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-10', time: '09:30', durationMin: 60)).ok, isTrue);
    expect(posts(rig), hasLength(1));
    expect(d.bookings, hasLength(1));
  });

  test('an edited note after a lost answer still checks before it sends', () async {
    final d = Desk();
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        d.add(bodyOf(req));
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await addTomorrow(desk, note: 'Võti');
    offline = false;
    expect((await addTomorrow(desk, note: 'Võti on naabril')).ok, isTrue);
    expect(posts(rig), hasLength(1));
    expect(d.bookings, hasLength(1));
  });

  test('a lost answer on a moved visit that landed says the time is changed', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits/reschedule') return null;
      d.move(bodyOf(req));
      return json(500, {});
    });
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    expect(res.ok, isTrue);
    expect(desk.toast, rig.state.t('app.movedQuiet'));
    expect(bodyOf(posts(rig).single), {'bookingId': 'v1', 'date': '2026-12-12', 'time': '12:00', 'durationMin': 180, 'note': '', 'force': false, 'notify': true});
  });

  test('a visit of the same kind already there the day before is not taken for the lost one', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) => req.url.path == '/api/haldus/visits' ? json(500, {}) : null);
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(orderId: 'o1', date: '2026-12-12', time: '10:00', durationMin: 180);
    expect(res.ok, isFalse);
    expect(res.error, isNotEmpty);
  });

  test('a visit the schedule made meanwhile is not taken for the lost one', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      // The weekly schedule writes its visit on that day while hers is lost (functions/haldus.js:1957)
      d.bookings.add(booked('s1', 'o1', DateTime.utc(2026, 12, 11, 8), 180, source: 'schedule'));
      return json(500, {});
    });
    final res = await addTomorrow(rig.state.desk!);
    expect(res.ok, isFalse);
  });

  test('a lost move that did not land is not called moved and the visit stays', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) => req.url.path == '/api/haldus/visits/reschedule' ? json(503, {}) : null);
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    expect(res.ok, isFalse);
    expect(res.error, isNotEmpty);
    expect(d.bookings.single['scheduledAt'], DateTime.utc(2026, 12, 11, 8).toIso8601String());
  });

  test('a visit cancelled meanwhile closes the form after a lost move and nothing more is sent', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits/reschedule') return null;
      d.bookings.single['status'] = 'cancelled';
      return json(500, {});
    });
    final res = await rig.state.desk!.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    expect(res.gone, isTrue);
    expect(posts(rig), hasLength(1));
  });

  test('a visit saved before is not taken for a lost one when the reload after it failed', () async {
    final d = Desk();
    var lose = false;
    var loadsDown = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        if (lose) throw const SocketException('lost');
        return json(200, {'success': true, 'booking': d.add(bodyOf(req))});
      }
      if (loadsDown && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    loadsDown = true;
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-11', time: '10:00', durationMin: 180)).ok, isTrue);
    await settle();
    // The next one of the same home, type and length the same day is lost and never reaches the server; the reload works
    loadsDown = false;
    lose = true;
    final res = await desk.saveVisit(orderId: 'o1', date: '2026-12-11', time: '14:00', durationMin: 180);
    expect(res.ok, isFalse);
    expect(res.error, rig.state.t('desk.netFail'));
    expect(d.bookings, hasLength(1));
  });

  test('a second move after a reload that failed is not called moved when it is lost', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    var lose = false;
    var loadsDown = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits/reschedule') {
        if (lose) return json(503, {});
        return json(200, {'success': true, 'booking': d.move(bodyOf(req))});
      }
      if (loadsDown && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    loadsDown = true;
    expect((await desk.saveVisit(bookingId: 'v1', date: '2026-12-11', time: '11:00', durationMin: 180)).ok, isTrue);
    await settle();
    loadsDown = false;
    lose = true;
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-11', time: '12:00', durationMin: 180);
    expect(res.ok, isFalse);
    expect(desk.toast, isNot(rig.state.t('app.movedQuiet')));
    expect(d.bookings.single['scheduledAt'], DateTime.utc(2026, 12, 11, 9).toIso8601String());
  });

  test('a saved visit is in the data at once, even when the reload after it fails', () async {
    final d = Desk();
    var loadsDown = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') return json(200, {'success': true, 'booking': d.add(bodyOf(req))});
      if (loadsDown && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    loadsDown = true;
    await addTomorrow(desk);
    await settle();
    expect(desk.view.dayVisits('2026-12-11').map((b) => b['id']), ['n1']);
  });

  test('a lost visit cancelled meanwhile is sent again when it is added again', () async {
    final d = Desk();
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        final v = d.add(bodyOf(req));
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true, 'booking': v});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await addTomorrow(desk);
    offline = false;
    // She sees it after a pull and cancels it, then adds it again
    await desk.load();
    d.bookings.single['status'] = 'cancelled';
    await desk.load();
    expect((await addTomorrow(desk)).ok, isTrue);
    expect(posts(rig), hasLength(2));
    expect([for (final b in d.bookings) b['status']], ['cancelled', 'scheduled']);
  });

  test('a lost move whose visit was cancelled meanwhile closes the form with a sentence and sends nothing', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (offline) throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    offline = false;
    d.bookings.single['status'] = 'cancelled';
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    expect(res.gone, isTrue);
    expect(desk.toast, rig.state.t('app.visitGone'));
    expect(posts(rig), hasLength(1));
  });

  test('a lost move is not called moved after the visit was moved elsewhere', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (offline) throw const SocketException('lost');
      if (req.url.path == '/api/haldus/visits/reschedule') return json(200, {'success': true, 'booking': d.move(bodyOf(req))});
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180);
    offline = false;
    expect((await desk.saveVisit(bookingId: 'v1', date: '2026-12-13', time: '14:00', durationMin: 180)).ok, isTrue);
    await settle();
    expect((await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitMoved'));
    expect(posts(rig).length, 3);
    expect(d.bookings.single['scheduledAt'], DateTime.utc(2026, 12, 12, 10).toIso8601String());
  });

  test('a visit saved after a lost one is not taken for it when the lost one is saved again', () async {
    final d = Desk();
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (offline) throw const SocketException('lost');
      if (req.url.path == '/api/haldus/visits') return json(200, {'success': true, 'booking': d.add(bodyOf(req))});
      return null;
    });
    final desk = rig.state.desk!;
    // 10:00 never reaches the server and its check cannot load
    offline = true;
    await addTomorrow(desk);
    offline = false;
    // She saves 11:00 instead, then 10:00 again
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-11', time: '11:00', durationMin: 180)).ok, isTrue);
    await settle();
    expect((await addTomorrow(desk)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAdded'));
    expect(d.bookings, hasLength(2));
  });

  test('two saves offline after a lost answer, then online: one visit', () async {
    final d = Desk();
    var offline = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        if (offline && d.bookings.isNotEmpty) throw const SocketException('lost');
        final v = d.add(bodyOf(req));
        if (offline) throw const SocketException('lost');
        return json(200, {'success': true, 'booking': v});
      }
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await addTomorrow(desk);
    await addTomorrow(desk);
    offline = false;
    expect((await addTomorrow(desk)).ok, isTrue);
    expect(d.bookings, hasLength(1));
  });

  test('a home whose zone puts the visit on the desk\'s day before is found', () async {
    final d = Desk()..homeZone = 'Asia/Tokyo';
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(500, {});
    });
    final desk = rig.state.desk!;
    // 06:00 in Tokyo on 12.12 is 23:00 on 11.12 in Tallinn
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-12', time: '06:00', durationMin: 180)).ok, isTrue);
    expect(desk.view.dateOf('${d.bookings.single['scheduledAt']}'), '2026-12-11');
    expect(posts(rig), hasLength(1));
  });

  for (final (name, other) in [
    ('another home', {'orderId': 'o2'}),
    ('another type', {'serviceId': 'windows'}),
    ('another length', {'durationMin': 240}),
    ('the next day at the same time', {'date': '2026-12-12'}),
  ]) {
    test('a visit of $name added meanwhile is not taken for the lost one', () async {
      final d = Desk();
      final rig = await visitRig(d, answer: (req) {
        if (req.url.path != '/api/haldus/visits') return null;
        // The web desk adds a visit while this one is lost before it is written
        d.add({'orderId': 'o1', 'date': '2026-12-11', 'time': '10:00', 'durationMin': 180, 'serviceId': null, 'note': '', ...other});
        return json(500, {});
      });
      final res = await addTomorrow(rig.state.desk!);
      expect(res.ok, isFalse);
      expect(res.error, isNotEmpty);
    });
  }

  test('a lost answer that did not land says netFail and the next save sends it', () async {
    final d = Desk();
    var lose = true;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      if (lose) throw const SocketException('lost');
      return json(200, {'success': true, 'booking': d.add(bodyOf(req))});
    });
    final desk = rig.state.desk!;
    final res = await addTomorrow(desk);
    expect(res.error, rig.state.t('desk.netFail'));
    lose = false;
    expect((await addTomorrow(desk)).ok, isTrue);
    expect(d.bookings, hasLength(1));
  });

  test('a lost past visit that landed says the done visit is added', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(502, {});
    });
    final desk = rig.state.desk!;
    expect((await desk.saveVisit(orderId: 'o1', date: '2026-12-10', time: '08:00', durationMin: 60)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitAddedDone'));
  });

  test('a far day whose load fails is not sent', () async {
    var offline = false;
    final rig = await visitRig(Desk(), answer: (req) {
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    final res = await desk.saveVisit(orderId: 'o1', date: '2027-06-15', time: '10:00', durationMin: 180);
    expect(res.error, rig.state.t('desk.netFail'));
    expect(posts(rig), isEmpty);
  });

  test('a lost change the web made meanwhile with another length is not called moved', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits/reschedule') return null;
      // The web moved it to 12:00 for four hours; this 14:00 never landed
      d.move({'bookingId': 'v1', 'date': '2026-12-11', 'time': '12:00', 'durationMin': 240, 'note': ''});
      return json(503, {});
    });
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-11', time: '14:00', durationMin: 180);
    expect(res.ok, isFalse);
    expect(desk.toast, isNot(rig.state.t('app.movedQuiet')));
  });

  test('a lost length-only change is not called moved', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) => req.url.path == '/api/haldus/visits/reschedule' ? json(503, {}) : null);
    final desk = rig.state.desk!;
    final res = await desk.saveVisit(bookingId: 'v1', date: '2026-12-11', time: '10:00', durationMin: 240);
    expect(res.ok, isFalse);
    expect(res.error, isNotEmpty);
    expect(desk.toast, isNot(rig.state.t('app.movedQuiet')));
  });

  test('a moved visit with the notice off says movedQuiet', () async {
    final d = Desk([booked('v1', 'o1', DateTime.utc(2026, 12, 11, 8), 180)]);
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits/reschedule') return null;
      d.move(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    expect((await desk.saveVisit(bookingId: 'v1', date: '2026-12-12', time: '12:00', durationMin: 180, notify: false)).ok, isTrue);
    expect(desk.toast, rig.state.t('app.movedQuiet'));
    await settle();
    expect((await desk.saveVisit(bookingId: 'v1', date: '2026-12-13', time: '12:00', durationMin: 180)).ok, isTrue);
    expect(desk.toast, rig.state.t('desk.visitMoved'));
  });

  test('a month inside the range loads nothing, a month outside it loads once, and only the month on screen is kept', () async {
    final rig = await visitRig(Desk());
    final desk = rig.state.desk!;
    final start = loads(rig).length;
    expect(loads(rig).last.url.queryParameters, {'from': '2026-10-01', 'to': '2027-03-20'});
    await desk.ensureMonth('2026-12');
    expect(loads(rig).length, start);
    await desk.ensureMonth('2027-05');
    expect(loads(rig).length, start + 1);
    expect(loads(rig).last.url.queryParameters, {'from': '2026-10-01', 'to': '2027-07-10'});
    await desk.ensureMonth('2027-05');
    await desk.ensureMonth('2026-09');
    expect(loads(rig).length, start + 2);
    // A year stepped through is not loaded on every later reload: the month on screen replaces the one before
    expect(loads(rig).last.url.queryParameters, {'from': '2026-07-23', 'to': '2027-03-20'});
    await desk.load();
    expect(loads(rig).last.url.queryParameters, {'from': '2026-07-23', 'to': '2027-03-20'});
    // Leaving Kalender asks for the usual range again
    desk.leaveCalendar();
    await desk.load();
    expect(loads(rig).last.url.queryParameters, {'from': '2026-10-01', 'to': '2027-03-20'});
  });

  test('a lost far visit saved again after Kalender was left is found, not sent twice', () async {
    final d = Desk();
    var loadsDown = false;
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path == '/api/haldus/visits') {
        d.add(bodyOf(req));
        loadsDown = true;
        throw const SocketException('lost');
      }
      if (loadsDown && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    expect((await desk.saveVisit(orderId: 'o1', date: '2027-06-15', time: '10:00', durationMin: 180)).ok, isFalse);
    // Kalender opened and closed before she taps Salvesta again: the last answer still holds June, the next request not
    await desk.ensureMonth('2026-12');
    desk.leaveCalendar();
    loadsDown = false;
    final res = await desk.saveVisit(orderId: 'o1', date: '2027-06-15', time: '10:00', durationMin: 180);
    expect(res.ok, isTrue);
    expect(d.bookings, hasLength(1));
  });

  test('a far visit lost after Kalender showed its month is found by the reload', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      throw const SocketException('lost');
    });
    final desk = rig.state.desk!;
    await desk.ensureMonth('2027-06');
    desk.leaveCalendar();
    final res = await desk.saveVisit(orderId: 'o1', date: '2027-06-15', time: '10:00', durationMin: 180);
    expect(res.ok, isTrue);
    expect(posts(rig), hasLength(1));
  });

  test('Kalender opened again on a month the last answer still holds keeps it in the next reload', () async {
    final rig = await visitRig(Desk());
    final desk = rig.state.desk!;
    await desk.ensureMonth('2027-06');
    desk.leaveCalendar();
    await desk.ensureMonth('2027-06');
    await desk.load();
    expect(loads(rig).last.url.queryParameters, {'from': '2026-10-01', 'to': '2027-08-09'});
  });

  test('a date past the loaded range loads it before the visit is sent', () async {
    final d = Desk();
    final rig = await visitRig(d, answer: (req) {
      if (req.url.path != '/api/haldus/visits') return null;
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    rig.calls.clear();
    expect((await desk.saveVisit(orderId: 'o1', date: '2027-06-15', time: '10:00', durationMin: 180)).ok, isTrue);
    expect(rig.paths.take(2), ['GET /api/haldus/me', 'POST /api/haldus/visits']);
    // 40 days past the day after it: a home in another zone can put the visit there
    expect(rig.calls.first.url.queryParameters['to'], '2027-07-26');
  });

  test('a failed month load leaves the month unloaded and the next arrow tries again', () async {
    var offline = false;
    final rig = await visitRig(Desk(), answer: (req) {
      if (offline && req.url.path == '/api/haldus/me') throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    offline = true;
    await desk.ensureMonth('2027-05');
    expect(desk.dayLoaded('2027-05-31'), isFalse);
    expect(desk.loadError, isNotEmpty);
    offline = false;
    final before = loads(rig).length;
    await desk.ensureMonth('2027-05');
    expect(loads(rig).length, before + 1);
    expect(desk.dayLoaded('2027-05-31'), isTrue);
  });

  test('a month load during an action waits for its end and keeps the wider range', () async {
    final d = Desk();
    final hold = Completer<void>();
    final rig = await visitRig(d, answer: (req) async {
      if (req.url.path != '/api/haldus/visits') return null;
      await hold.future;
      d.add(bodyOf(req));
      return json(200, {'success': true});
    });
    final desk = rig.state.desk!;
    final saving = addTomorrow(desk);
    await settle();
    final before = loads(rig).length;
    await desk.ensureMonth('2027-05');
    expect(loads(rig).length, before);
    hold.complete();
    expect((await saving).ok, isTrue);
    await settle();
    expect(loads(rig).last.url.queryParameters['to'], '2027-07-10');
    expect(desk.dayLoaded('2027-05-31'), isTrue);
  });
}
