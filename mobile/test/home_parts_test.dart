import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/home_parts.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// functions/test/fixtures/desk-homeparts.json: homes and haldus.html's Korduv graafik, Kes saab teated and Märkmed on
/// them, written by the page's own methods with a fake api (functions/test/toolaud-kopia.test.js). The same steps here
/// run the Dart copies and DeskState's saves against a fake server that answers as the fixture's api did.
final _fixture = jsonDecode(File('../functions/test/fixtures/desk-homeparts.json').readAsStringSync()) as Map<String, dynamic>;

Map<String, dynamic> _rowOf(ContactRow r) => {...r.saved, 'name': r.name, 'email': r.email, 'notify': r.notify};

void main() {
  final desks = [for (final d in _fixture['desks'] as List) d as Map<String, dynamic>];

  test('the fixture has its floor', () {
    final cases = [for (final d in desks) ...d['cases'] as List];
    expect(desks.length, greaterThanOrEqualTo(2));
    expect(cases.length, greaterThanOrEqualTo(14));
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
        final id = k['home'] as String;
        final view = k['view'] as String;
        Map<String, dynamic> home() => state.view.customer(id)!;
        var keys = 0;
        String key() => 'k${keys++}';
        final v = state.view;
        final f = v.scheduleFormFor(home());
        final rows = v.contactRowsFor(home(), key);
        var notes = '${home()['providerNotes'] ?? ''}';
        if (view == 'schedule') {
          expect(f.toJson(), want['form']);
          expect(v.priceApplies({'orderId': id}, null), want['price']);
          expect(v.schedulePreview(f), want['preview']);
        }
        if (view == 'contacts') expect([for (final r in rows) _rowOf(r)], want['rows']);
        if (view == 'notes') expect(notes, want['notes']);
        // Kodu rütm and Eemalolek: the screen as the page paints it, from the home as it is now
        final mf = MaintForm();
        final af = AwayForm();
        const tones = {'err': 'bg-err', 'accent': 'bg-accent', 'line': 'bg-line-strong'};
        Map<String, dynamic> rhythm() {
          final v = state.view;
          return {
            'rows': [
              for (final it in (home()['maintenance'] as List? ?? const []).cast<Map<String, dynamic>>())
                {
                  'id': it['id'],
                  'name': v.maintName(it),
                  'who': v.maintWho(it),
                  'meta': v.maintMeta(it),
                  'dot': tones[v.maintTone(it)],
                  'done': it['doneBy'] == 'provider',
                  'switch': v.maintSwitchLabel(it),
                  'remove': it['doneBy'] == 'provider',
                },
            ],
            'chips': [
              for (final m in v.maintSuggestionsFor(home())) {'id': m['id'], 'label': v.maintChipLabel(m), 'quiet': m['byProvider'] != true},
            ],
            'form': mf.toJson(),
            'addOff': state.busyId.isNotEmpty || mf.name.isEmpty,
          };
        }

        Map<String, dynamic> away({bool periods = true}) => {
              if (periods)
                'periods': [
                  for (final p in (home()['awayPeriods'] as List? ?? const []).cast<Map<String, dynamic>>())
                    {'id': p['id'], 'range': state.view.awayRange(p), 'meta': state.view.awayMeta(p)},
                ],
              'form': af.toJson(),
              'saveOff': state.busyId.isNotEmpty || af.from.isEmpty,
            };
        if (view == 'rhythm') {
          expect({...rhythm(), 'intervals': [for (final m in v.maintenanceIntervals) v.maintIntervalLabel(m)]},
              {for (final k in ['rows', 'chips', 'form', 'addOff', 'intervals']) k: want[k]});
        }
        if (view == 'away') expect(away(), {for (final k in ['periods', 'form', 'saveOff']) k: want[k]});
        // A press: what it posts with the step's answers, its toast and error, and the screen after
        Future<void> press(int i, List answers, Future<String?> Function() go, Map<String, dynamic> w) async {
          queue.addAll(answers.cast<Map<String, dynamic>>());
          final before = rig.calls.length;
          state.toast = '';
          saving = true;
          final r = await go();
          final after = view == 'rhythm' ? rhythm() : away(periods: false);
          await settle();
          saving = false;
          final made = rig.calls.sublist(before);
          expect([for (final c in made) if (c.method == 'POST') {'url': c.url.path, 'body': jsonDecode(c.body)}], w['calls'], reason: 'step $i');
          // The app loads after a 400 or 404 and the page does not: its screen has no pull (plan osa 4e, Vead)
          final refused = answers.any((a) => a['status'] == 400 || a['status'] == 404);
          expect(made.any((c) => c.method == 'GET' && c.url.path == '/api/haldus/me'), w['reload'] == true || refused, reason: 'step $i reloads');
          expect(queue, isEmpty, reason: 'every answer was asked for');
          expect(state.toast.isEmpty ? [] : [state.toast], w['toasts'], reason: 'step $i');
          expect(r ?? '', w['error'], reason: 'step $i');
          expect(after, {for (final k in after.keys) k: w[k]}, reason: 'step $i, the screen after');
        }

        Map<String, dynamic> item(Object? id) => (home()['maintenance'] as List).cast<Map<String, dynamic>>().firstWhere((x) => x['id'] == id);
        final steps = (k['steps'] as List).cast<Map<String, dynamic>>();
        final wants = (want['steps'] as List).cast<Map<String, dynamic>>();
        for (var i = 0; i < steps.length; i++) {
          final step = steps[i], w = wants[i];
          if (step['press'] case final String what) {
            final it = item(step['item']);
            await press(i, step['answers'] as List, () => switch (what) {
                  'done' => state.rhythmDone(home(), it),
                  'update' => state.rhythmSwitch(home(), it),
                  _ => state.rhythmRemove(home(), it),
                }, w);
          } else if (step['chip'] case final String id) {
            await press(i, step['answers'] as List, () => state.rhythmAdd(home(), v.maintenanceCatalogue.firstWhere((m) => m['id'] == id)), w);
          } else if (step['maintForm'] case final Map<String, dynamic> m) {
            if (m['name'] case final String s) mf.name = s;
            if (m['intervalMonths'] case final int n) mf.intervalMonths = n;
            final r = rhythm();
            expect({'form': r['form'], 'addOff': r['addOff']}, w, reason: 'step $i');
          } else if (step['addOwn'] == true) {
            await press(i, step['answers'] as List, () => state.rhythmAddOwn(home(), mf), w);
          } else if (step['awayForm'] case final Map<String, dynamic> m) {
            if (m['from'] case final String s) af.from = s;
            if (m['to'] case final String s) af.to = s;
            if (m['note'] case final String s) af.note = s;
            expect(away(periods: false), w, reason: 'step $i');
          } else if (step['saveAway'] == true) {
            await press(i, step['answers'] as List, () => state.addAway(home(), af), w);
          } else if (step['removeAway'] case final String pid) {
            final p = (home()['awayPeriods'] as List).cast<Map<String, dynamic>>().firstWhere((x) => x['id'] == pid);
            await press(i, step['answers'] as List, () => state.removeAway(home(), p), w);
          } else if (step['set'] case final Map<String, dynamic> set) {
            for (final MapEntry(:key, :value) in set.entries) {
              switch (key) {
                case 'active':
                  f.active = value as bool;
                case 'frequency':
                  f.frequency = value as String;
                case 'anchorDate':
                  f.anchorDate = value as String;
                case 'time':
                  f.time = value as String;
                case 'durationMin':
                  f.durationMin = value as int;
                case 'price':
                  f.price = value as String;
                default:
                  fail('a field the form does not have: $key');
              }
            }
            expect(state.view.schedulePreview(f), w['preview'], reason: 'step $i');
            expect(state.view.priceApplies({'orderId': id}, null), w['price'], reason: 'step $i');
          } else if (step['edit'] case final Map<String, dynamic> edit) {
            final r = rows[edit['i'] as int];
            if (edit['name'] case final String s) r.name = s;
            if (edit['email'] case final String s) r.email = s;
            if (edit['notify'] case final bool b) r.notify = b;
            expect([for (final r in rows) _rowOf(r)], w['rows'], reason: 'step $i');
          } else if (step['add'] == true) {
            rows.add(ContactRow.blank(key()));
            expect([for (final r in rows) _rowOf(r)], w['rows'], reason: 'step $i');
          } else if (step['remove'] case final int at) {
            rows.removeAt(at);
            expect([for (final r in rows) _rowOf(r)], w['rows'], reason: 'step $i');
          } else if (step['notes'] case final String s) {
            notes = s;
            expect(notes, w['notes'], reason: 'step $i');
          } else {
            queue.addAll((step['save'] as List).cast<Map<String, dynamic>>());
            final before = rig.calls.length;
            state.toast = '';
            saving = true;
            final r = await switch (view) {
              'schedule' => state.saveSchedule(home(), f),
              'contacts' => state.saveContacts(home(), rows),
              _ => state.saveNotes(home(), notes),
            };
            // What the card says right after the answer, before the reload lands (the fake server gives the old home)
            final c = home();
            final card = {
              'schedule': state.view.scheduleLabel(c['schedule']),
              'contacts': state.view.contactsLine(c),
              'notes': '${c['providerNotes'] ?? ''}',
            };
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
            expect(state.toast.isEmpty ? [] : [state.toast], w['toasts'], reason: 'step $i');
            expect(r ?? '', w['error'], reason: 'step $i');
            expect(r == null ? '' : view, w['view'], reason: 'step $i');
            expect(card, w['card'], reason: 'step $i');
          }
        }
      });
    }
  }
}
