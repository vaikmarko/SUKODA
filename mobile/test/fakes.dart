import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sukoda/api.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/identity.dart';
import 'package:sukoda/push.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/texts.dart';

class MemoryStore implements SessionStore {
  MemoryStore([this.session]);
  Session? session;

  @override
  Future<Session?> read() async => session;
  @override
  Future<void> write(Session s) async => session = s;
  @override
  Future<void> clear() async => session = null;
}

/// A Keychain or Keystore that fails, as one can after a restore or a system update
class BrokenStore extends MemoryStore {
  @override
  Future<Session?> read() async => throw PlatformException(code: 'keychain');
  @override
  Future<void> write(Session s) async => throw PlatformException(code: 'keychain');
}

class MemoryPrefs implements Prefs {
  MemoryPrefs([Map<String, String>? values]) : values = values ?? {};
  final Map<String, String> values;

  @override
  String? getString(String key) => values[key];
  @override
  Future<void> setString(String key, String value) async => values[key] = value;
  @override
  Future<void> remove(String key) async => values.remove(key);
}

final texts = Texts.parse(File('assets/texts.json').readAsStringSync());

http.Response json(int status, Object body) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

/// The app with a fake server: `answer` gets each request, `calls` keeps them in order
class Rig {
  Rig({
    required Future<http.Response> Function(http.Request req) answer,
    Session? session,
    MemoryStore? store,
    Map<String, String>? prefs,
    String? zone = 'Europe/Tallinn',
    List<String> languages = const ['et-EE'],
    DateTime Function()? clock,
    FakeMessaging? messaging,
    String platform = 'ios',
    FakeIdentity? identity,
  })  : store = store ?? MemoryStore(session),
        prefs = MemoryPrefs(prefs) {
    api = Api(
      client: MockClient((req) {
        calls.add(req);
        return answer(req);
      }),
      base: 'https://sukoda.test',
      platform: platform,
    );
    state = AppState(
      api: api,
      store: this.store,
      prefs: this.prefs,
      texts: texts,
      deviceZone: zone,
      deviceLanguages: languages,
      clock: clock,
      messaging: messaging,
      identity: identity,
    );
  }

  final calls = <http.Request>[];
  final MemoryStore store;
  final MemoryPrefs prefs;
  late final Api api;
  late final AppState state;

  List<String> get paths => [for (final c in calls) '${c.method} ${c.url.path}'];
  Map<String, dynamic> body(int i) => jsonDecode(calls[i].body) as Map<String, dynamic>;
}

/// Lets the requests that were fired and not awaited reach the fake server
Future<void> settle() async {
  for (var i = 0; i < 5; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

/// A clock the test moves: `at` is the instant every reading returns
class TestClock {
  TestClock(this.at);
  DateTime at;
  DateTime call() => at;
}

/// A desk with one own client and the given visits, as GET /api/haldus/me answers (haldus.js serializeBooking)
Map<String, dynamic> deskMe(List<Map<String, dynamic>> bookings, {String zone = 'Europe/Tallinn'}) => {
      'provider': {'name': 'Mari Maasikas', 'services': ['cleaning'], 'timeZone': zone},
      'customers': [
        {'id': 'o1', 'name': 'Kristiina Tammekivi', 'status': 'paid', 'ownHome': true, 'size': 'medium', 'address': 'Pärnu mnt 12-5, Tallinn', 'phone': '+372 5555 1234'},
        {'id': 'o2', 'name': 'Jaan Kask', 'status': 'paid', 'ownHome': false, 'size': 'large', 'address': 'Tartu mnt 3-1, Tallinn'},
      ],
      'bookings': bookings,
      'requests': [],
      'maintenanceCatalogue': [],
      'catalogue': [
        {'id': 'windows', 'name': 'Akende pesu', 'nameEn': 'Window cleaning', 'category': 'cleaning'},
      ],
      // What GET me loaded: 70 days back and 100 ahead of deskMorning (haldus.js:4702)
      'range': {'from': '2026-10-01', 'to': '2027-03-20'},
    };

/// One visit: `at` is the start in UTC, two hours long
Map<String, dynamic> visit(String id, DateTime at, {String orderId = 'o1', String status = 'scheduled', String? price}) => {
      'id': id,
      'orderId': orderId,
      'customerName': orderId == 'o1' ? 'Kristiina Tammekivi' : 'Jaan Kask',
      'customerPhone': orderId == 'o1' ? '+372 5555 1234' : '',
      'address': orderId == 'o1' ? 'Pärnu mnt 12-5, Tallinn' : 'Tartu mnt 3-1, Tallinn',
      'scheduledAt': at.toUtc().toIso8601String(),
      'endTime': at.add(const Duration(hours: 2)).toUtc().toIso8601String(),
      'status': status,
      'kind': 'regular',
      'serviceId': null,
      'serviceName': null,
      'price': price,
    };

/// 10.12.2026 09:00 in Tallinn: the morning every Tööd screen test lives in
final deskMorning = DateTime.utc(2026, 12, 10, 7);

/// A full day for the screens, with the longest data a desk has: yesterday unmarked, the first visit inside its code
/// window with flowers riding along, a second visit later today, one tomorrow
Map<String, dynamic> deskDay() {
  Map<String, dynamic> at(String id, String orderId, int hours, {String kind = 'regular', String? serviceId, String? serviceName, String? price}) => {
        ...visit(id, deskMorning.add(Duration(hours: hours)), orderId: orderId, price: price),
        'kind': kind,
        'serviceId': serviceId,
        'serviceName': serviceName,
      };
  final me = deskMe([
    at('v0', 'o2', -24),
    at('v1', 'o1', 1, price: '65 €'),
    at('v1f', 'o1', 1, kind: 'extra', serviceId: 'flowers', serviceName: 'Lilled', price: '35 €'),
    at('v2', 'o2', 4),
    at('v3', 'o1', 25),
  ]);
  final o1 = (me['customers'] as List)[0] as Map<String, dynamic>;
  o1['name'] = 'Kristiina Tammekivi-Lepasaar';
  o1['address'] = 'Vana-Kalamaja tänav 112-45, Põhja-Tallinna linnaosa, Tallinn';
  o1['floorPlan'] = 'https://sukoda.test/plaan.pdf';
  o1['homeProfile'] = {
    'access': 'Võti postkastis, kood 4512#',
    'pets': 'Kass Miisu, palun ära lase teda välja',
    'linens': 'Voodipesu kapis vannitoa kõrval',
    'flowerPreference': 'Valged tulbid',
  };
  for (final b in me['bookings'] as List) {
    if (b['orderId'] == 'o1') {
      b['customerName'] = o1['name'];
      b['address'] = o1['address'];
    }
  }
  return me;
}

/// The code of the first visit in deskDay()
const deskDayCode = 'Võti postkastis, kood 4512#';

/// Soovid with the longest data a desk has (functions/haldus.js serializeRequest): a visit wish with a thread, flowers
/// and the door, an issue, a question, a time change, a time offered, and three answered wishes
Map<String, dynamic> deskWishes() {
  final me = deskDay();
  const name = 'Kristiina Tammekivi-Lepasaar';
  const address = 'Vana-Kalamaja tänav 112-45, Põhja-Tallinna linnaosa, Tallinn';
  Map<String, dynamic> said(String by, String text, String at) => {'id': '$by$at', 'by': by, 'name': '', 'text': text, 'at': at};
  Map<String, dynamic> w(String id, {String kind = 'visit', String type = 'service', String status = 'requested', Map<String, dynamic>? extra}) => {
        'id': id,
        'type': type,
        'orderId': 'o1',
        'customerName': name,
        'address': address,
        'serviceId': 'windows',
        'serviceName': 'Akende pesu ja raamide puhastus',
        'kind': kind,
        'status': status,
        'proposal': null,
        'preferredDate': '2026-12-12',
        'preferredTime': '10:15',
        'timeWindow': 'morning',
        'note': '',
        'urgent': false,
        'access': '',
        'createdAt': '2026-12-09T10:00:00.000Z',
        'messages': [said('client', 'Palun pesta kõik aknad ka seestpoolt, rõdu uks samuti, ja vaadake üle kraan köögis.', '2026-12-09T10:00:00.000Z')],
        ...?extra,
      };
  me['requests'] = [
    w('w1', extra: {
      'urgent': true,
      'access': 'Võti postkastis, kood 4512#',
      'flowerPrice': '35 €',
      'messages': [
        said('client', 'Kas reedel sobiks?', '2026-12-08T10:00:00.000Z'),
        said('provider', 'Reede on kinni, kas laupäev?', '2026-12-08T12:00:00.000Z'),
        said('client', 'Laupäev sobib, kell kümme või hiljem.', '2026-12-09T10:00:00.000Z'),
      ],
    }),
    w('w2', kind: 'issue', extra: {'serviceId': 'repair', 'serviceName': 'Kraan lekib', 'category': 'warranty', 'preferredDate': null, 'preferredTime': ''}),
    w('w3', kind: 'question', extra: {'serviceName': 'Küsimus', 'preferredDate': null}),
    w('w4', type: 'reschedule', extra: {
      'targetBookingId': 'v3',
      'targetScheduledAt': deskMorning.add(const Duration(hours: 25)).toIso8601String(),
      'serviceName': 'Koristus',
      'serviceId': null,
    }),
    w('w5', extra: {'proposal': {'date': '2026-12-14', 'time': '11:00', 'startAt': '2026-12-14T09:00:00.000Z', 'price': ''}}),
    w('w6', status: 'confirmed', extra: {'scheduledAt': '2026-12-15T08:00:00.000Z', 'confirmedAt': '2026-12-09T12:00:00.000Z'}),
    w('w7', status: 'declined', kind: 'issue', extra: {'outcome': 'not_covered', 'declinedAt': '2026-12-09T12:00:00.000Z'}),
    // A visit wish declined: the longest chip, „НУЖНО НОВОЕ ВРЕМЯ“
    w('w9', status: 'declined', extra: {'declinedAt': '2026-12-09T11:00:00.000Z'}),
    w('w8', status: 'answered', kind: 'question', extra: {
      'answeredAt': '2026-12-09T12:00:00.000Z',
      'messages': [
        said('client', 'Kas pesete ka kardinaid?', '2026-12-08T10:00:00.000Z'),
        said('provider', 'Jah, kokkuleppel.', '2026-12-08T12:00:00.000Z'),
        said('client', 'Siis järgmisel korral palun.', '2026-12-09T13:00:00.000Z'),
      ],
    }),
  ];
  return me;
}

/// Kalender's longest month: the day of deskDay(), five visits on Christmas Eve with the longest names and an extra,
/// and a 100-minute visit at 10:15 to move
Map<String, dynamic> deskCalendar() {
  final me = deskDay();
  final eve = DateTime.utc(2026, 12, 24, 6);
  Map<String, dynamic> at(String id, String orderId, int hours, {int minutes = 120, String kind = 'regular'}) => {
        ...visit(id, eve.add(Duration(hours: hours)), orderId: orderId, price: '65 €'),
        'endTime': eve.add(Duration(hours: hours, minutes: minutes)).toIso8601String(),
        'kind': kind,
        'note': 'Võti on naabri juures, kolmas korrus vasakul',
        'customerNote': 'nt tulen seekord veidi hiljem, kui olime kokku leppinud',
        'source': 'provider',
      };
  (me['bookings'] as List).addAll(<Map<String, dynamic>>[
    at('c1', 'o1', 0),
    at('c2', 'o2', 2, kind: 'extra'),
    at('c3', 'o1', 4),
    {...at('c4', 'o2', 5, minutes: 100), 'scheduledAt': DateTime.utc(2026, 12, 24, 8, 15).toIso8601String(), 'endTime': DateTime.utc(2026, 12, 24, 9, 55).toIso8601String()},
    at('c5', 'o1', 8),
  ]);
  return me;
}

/// Kodud with the longest data a desk has: the full day's homes with an own client's schedule, rhythm, away days,
/// contacts, notes and a month's invoice, a home she does not manage, a home with only a door code, an ended home
Map<String, dynamic> deskHomes() {
  final me = deskCalendar();
  me['provider'] = {
    ...(me['provider'] as Map<String, dynamic>),
    'country': 'EE',
    'inviteUrl': 'https://sukoda.app/k/KRISTIINA-TAMMEKIVI-LEPASAAR-7Q2',
    'inviteCode': 'KRISTIINA-7Q2',
  };
  // deskMe's homes are literal maps of Object: copied, so they take any value
  final customers = me['customers'] = <Map<String, dynamic>>[for (final c in me['customers'] as List) Map<String, dynamic>.of(c as Map<String, dynamic>)];
  final o1 = customers[0];
  o1.addAll({
    'email': 'kristiina.tammekivi-lepasaar@example.test',
    'source': 'manual',
    'canEditHome': true,
    'role': 'cleaning',
    'schedule': {'frequency': 'biweekly', 'anchorDate': '2026-12-08', 'time': '10:00', 'durationMin': 180, 'price': '65 €', 'active': true},
    'maintenance': [
      {'id': 'm1', 'catalogId': null, 'name': 'Akende pesu mõlemalt poolt koos raamidega', 'intervalMonths': 6},
      {'id': 'm2', 'catalogId': null, 'name': 'Vaipade süvapuhastus', 'intervalMonths': 12},
    ],
    'awayPeriods': [
      {'id': 'a1', 'from': '2026-12-13', 'to': '2026-12-20', 'note': ''},
    ],
    'contacts': [
      {'name': 'Jaan-Eerik Tammekivi-Lepasaar', 'email': 'jaan@example.test', 'notify': true},
    ],
    'providerNotes': 'Võti on naabri juures, kolmas korrus vasakul. Koer on rahulik.',
  });
  final o2 = customers[1];
  // Another trade's home: a cleaning role always manages its home (haldus.js canManageHome)
  o2.addAll({'email': 'jaan@example.test', 'source': 'stripe', 'canEditHome': false, 'role': 'handyman', 'homeProfile': {'pets': 'Koer'}});
  customers.add({
    'id': 'o3', 'name': 'Mari Mets', 'email': '', 'status': 'cancelled', 'source': 'manual', 'canEditHome': true, 'role': 'cleaning',
    'ownHome': true, 'size': 'small', 'address': 'Kadaka tee 3, Tallinn', 'homeProfile': {'access': '1234'},
  });
  me['invoice'] = {
    'months': [
      {
        'month': '2026-11',
        'homes': [
          {
            'orderId': 'o1',
            'cents': 13000,
            'lines': [
              {'id': 'i1', 'at': '2026-11-10T08:00:00.000Z', 'name': '', 'cents': 6500, 'price': '65 €', 'included': false},
              {'id': 'i2', 'at': '2026-11-24T08:00:00.000Z', 'name': 'Akende pesu', 'cents': 6500, 'price': '65 €', 'included': false},
            ],
          },
        ],
      },
    ],
  };
  return me;
}

/// Firebase Messaging without a phone: `log` keeps what the app asked of it
class FakeMessaging implements Messaging {
  /// The system's answer, also to its own question
  bool yes = true;

  /// The system has not asked on this phone
  bool fresh = false;
  String? address = 't1';
  String? first;

  /// Deleting fails, as without a connection
  bool stuck = false;
  final log = <String>[];
  final tokens = StreamController<String>.broadcast(sync: true);
  final notices = StreamController<void>.broadcast(sync: true);
  final taps = StreamController<String>.broadcast(sync: true);

  @override
  Future<bool?> allowed() async {
    if (!fresh) return yes;
    // The phone answers after the view is drawn
    await Future<void>.delayed(const Duration(milliseconds: 50));
    return null;
  }
  @override
  Future<bool> ask() async {
    log.add('ask');
    fresh = false;
    return yes;
  }

  /// The system has a question of its own; Android 12 and older has none
  bool question = true;
  @override
  Future<bool> asks() async => question;

  @override
  Future<void> openSettings() async => log.add('settings');

  @override
  Future<String?> token() async {
    log.add('token');
    return address;
  }

  @override
  Future<void> deleteToken() async {
    if (stuck) throw PlatformException(code: 'offline');
    log.add('delete');
    address = 't2';
  }

  @override
  Stream<String> get onToken => tokens.stream;
  @override
  Stream<void> get onNotice => notices.stream;
  @override
  Future<String?> firstTap() async => first;
  @override
  Stream<String> get onTap => taps.stream;
}

/// Apple's and Google's sheets without a phone: `answer` is what the person does with the next one
class FakeIdentity implements Identity {
  FakeIdentity({this.providers = const [IdProvider.apple, IdProvider.google], this.answer = give});

  @override
  final List<IdProvider> providers;
  Future<Proof?> Function(IdProvider provider) answer;
  int signOuts = 0;

  static Future<Proof?> give(IdProvider p) async => Proof(
        provider: p,
        idToken: '${p.name}-token',
        nonce: 'n1',
        code: p == IdProvider.apple ? 'c1' : null,
      );

  @override
  Future<Proof?> ask(IdProvider provider) => answer(provider);
  @override
  Future<void> signOut() async => signOuts++;
}
