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
    state = AppState(api: api, store: this.store, prefs: this.prefs, texts: texts, deviceZone: zone, deviceLanguages: languages);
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
