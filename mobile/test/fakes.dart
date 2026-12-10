import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sukoda/api.dart';
import 'package:sukoda/app_state.dart';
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
  })  : store = store ?? MemoryStore(session),
        prefs = MemoryPrefs(prefs) {
    api = Api(
      client: MockClient((req) {
        calls.add(req);
        return answer(req);
      }),
      base: 'https://sukoda.test',
      platform: 'ios',
    );
    state = AppState(
      api: api,
      store: this.store,
      prefs: this.prefs,
      texts: texts,
      deviceZone: zone,
      deviceLanguages: languages,
      clock: clock,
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
        {'id': 'o1', 'name': 'Kristiina Tammekivi', 'ownHome': true, 'address': 'Pärnu mnt 12-5, Tallinn', 'phone': '+372 5555 1234'},
        {'id': 'o2', 'name': 'Jaan Kask', 'ownHome': false, 'address': 'Tartu mnt 3-1, Tallinn'},
      ],
      'bookings': bookings,
      'requests': [],
      'maintenanceCatalogue': [],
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
