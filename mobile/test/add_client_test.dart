import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/add_client.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// functions/test/fixtures/desk-addclient.json: desks and haldus.html's Lisa klient on them, written by the page's own
/// methods with a fake api (functions/test/toolaud-kopia.test.js). The same steps here run the Dart copies and
/// DeskState.addClient against a fake server that answers as the fixture's api did.
final _fixture = jsonDecode(File('../functions/test/fixtures/desk-addclient.json').readAsStringSync()) as Map<String, dynamic>;

Map<String, dynamic> _formOf(ClientForm f) => {
      'name': f.name,
      'email': f.email,
      'phone': f.phone,
      'address': f.address,
      'size': f.size,
      'frequency': f.frequency,
      'weekday': f.weekday,
      'oneOffDate': f.oneOffDate,
      'time': f.time,
      'price': f.price,
      'services': f.services,
      'showContact2': f.showContact2,
      'contact2': {'name': f.contact2Name, 'email': f.contact2Email},
      'force': f.force,
      if (f.lang.isNotEmpty) 'lang': f.lang,
    };

void _set(ClientForm f, Map<String, dynamic> set) {
  for (final MapEntry(:key, :value) in set.entries) {
    switch (key) {
      case 'name':
        f.name = value as String;
      case 'email':
        f.email = value as String;
      case 'phone':
        f.phone = value as String;
      case 'address':
        f.address = value as String;
      case 'size':
        f.size = value as String;
      case 'lang':
        f.lang = value as String;
      case 'frequency':
        f.frequency = value as String;
      case 'weekday':
        f.weekday = value as int;
      case 'oneOffDate':
        f.oneOffDate = value as String;
      case 'time':
        f.time = value as String;
      case 'price':
        f.price = value as String;
      case 'showContact2':
        f.showContact2 = value as bool;
      case 'contact2':
        f.contact2Name = (value as Map)['name'] as String;
        f.contact2Email = value['email'] as String;
      case 'force':
        f.force = value as bool;
      default:
        fail('a field the form does not have: $key');
    }
  }
}

void main() {
  final desks = [for (final d in _fixture['desks'] as List) d as Map<String, dynamic>];

  test('the fixture has its floor', () {
    final cases = [for (final d in desks) ...d['cases'] as List];
    expect(desks.length, greaterThanOrEqualTo(4));
    expect(cases.length, greaterThanOrEqualTo(12));
  });

  for (final desk in desks) {
    for (final k in (desk['cases'] as List).cast<Map<String, dynamic>>()) {
      test('${desk['name']}: ${k['name']} (${k['lang']})', () async {
        final want = k['want'] as Map<String, dynamic>;
        final me = desk['me'] as Map<String, dynamic>;
        final queue = <Map<String, dynamic>>[];
        var saving = false;
        final rig = Rig(
          session: Session('d' * 40, desk: true),
          prefs: {AppState.langKey: k['lang'] as String},
          clock: TestClock(DateTime.parse(k['now'] as String)).call,
          answer: (req) async {
            if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
            if (req.url.path == '/api/haldus/me') return json(200, jsonDecode(jsonEncode(me)) as Map<String, dynamic>);
            expect(saving, isTrue, reason: 'a request only while a save runs: ${req.url.path}');
            expect(queue, isNotEmpty, reason: 'an answer for ${req.url.path}');
            final a = queue.removeAt(0);
            return http.Response(jsonEncode(a['data']), a['status'] as int, headers: {'content-type': 'application/json'});
          },
        );
        await rig.state.start();
        final state = rig.state.desk!;
        final v = state.view;
        final f = v.blankCustomerForm();
        expect(v.clientBack(k['from'] as String), want['back']);
        expect(_formOf(f), want['form']);
        expect([for (final r in v.rhythmChoices) [r.$1, v.t(r.$2)]], want['rhythms']);
        expect([for (final r in v.sizeChoices) [r.$1, v.t(r.$2)]], want['sizes']);
        expect([for (final w in v.weekdayChoices) [w.$1, w.$2]], want['weekdays']);
        expect(v.hourChoices, want['hours']);
        expect([for (final s in v.offerServices) [s.$1, s.$2]], want['services']);
        expect(v.servicesShown, want['servicesShown']);
        var existing = false;
        final steps = (k['steps'] as List).cast<Map<String, dynamic>>();
        final wants = (want['steps'] as List).cast<Map<String, dynamic>>();
        for (var i = 0; i < steps.length; i++) {
          final step = steps[i], w = wants[i];
          if (step['set'] != null) {
            _set(f, step['set'] as Map<String, dynamic>);
            final view = state.view;
            expect(view.firstVisitLine(f), w['firstVisit'], reason: 'step $i');
            expect({'day': view.shownDay(f), 'date': view.shownDate(f), 'time': view.shownTime(f), 'price': view.shownTime(f)}, w['shows']);
          } else if (step['toggle'] != null) {
            state.view.toggleService(f, step['toggle'] as String);
            expect(f.services, w['services'], reason: 'step $i');
          } else {
            queue.addAll((step['save'] as List).cast<Map<String, dynamic>>());
            final before = rig.calls.length;
            saving = true;
            final r = await state.addClient(f);
            await settle();
            saving = false;
            final made = rig.calls.sublist(before);
            final posts = [
              for (final c in made)
                if (c.method == 'POST') {'url': c.url.path, 'body': jsonDecode(c.body)},
            ];
            expect(posts, w['calls'], reason: 'step $i');
            expect(made.any((c) => c.method == 'GET' && c.url.path == '/api/haldus/me'), w['reload'], reason: 'step $i reloads');
            expect(queue, isEmpty, reason: 'every answer was asked for');
            final d = r.done;
            final webDone = w['done'] as Map<String, dynamic>?;
            expect(
              d == null
                  ? null
                  : {'name': d.name, 'email': d.email, 'when': d.when, 'inviteUrl': d.inviteUrl, 'welcomeSent': d.welcomeSent, 'missed': d.missed},
              webDone,
              reason: 'step $i',
            );
            expect(d?.unsure ?? false, isFalse);
            expect(r.error, w['error'], reason: 'step $i');
            // The web keeps its warning until the form closes, as the screen does
            existing = existing || r.existing;
            expect(existing ? v.t('desk.clientExists') : '', w['existing'], reason: 'step $i');
          }
        }
      });
    }
  }
}
