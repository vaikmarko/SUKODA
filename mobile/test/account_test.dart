import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/account.dart';
import 'package:sukoda/desk/calendar.dart' show Calendar;
import 'package:sukoda/desk/home_parts.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// functions/test/fixtures/desk-account.json: desks and haldus.html's Konto, Tööaeg, Puhkus või eemalolek and Minu
/// andmed on them, written by the page's own methods with a fake api (functions/test/toolaud-kopia.test.js). The same
/// steps here run the Dart copies and DeskState's saves against a fake server that answers as the fixture's api did.
/// Plan osa 5a.
final _fixture = jsonDecode(File('../functions/test/fixtures/desk-account.json').readAsStringSync()) as Map<String, dynamic>;

void main() {
  final desks = [for (final d in _fixture['desks'] as List) d as Map<String, dynamic>];

  test('the fixture has its floor', () {
    final cases = [for (final d in desks) ...(d['cases'] as List).cast<Map<String, dynamic>>()];
    expect(desks.length, greaterThanOrEqualTo(2));
    expect(cases.length, greaterThanOrEqualTo(14));
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final view in ['konto', 'away']) {
        expect(cases.any((c) => c['view'] == view && c['lang'] == lang), isTrue, reason: '$view in $lang');
      }
      // Every month's short name
      expect(cases.any((c) => c['view'] == 'konto' && c['lang'] == lang && '${c['want']['away']}'.split(', ').length >= 12), isTrue,
          reason: 'every month in $lang');
    }
    expect(cases.any((c) => c['view'] == 'konto' && '${c['want']['meta']}'.isNotEmpty && !'${c['want']['meta']}'.contains('·')), isTrue,
        reason: 'a cleaner with no districts');
  });

  for (final desk in desks) {
    for (final k in (desk['cases'] as List).cast<Map<String, dynamic>>()) {
      test('${desk['name']}: ${k['name']} (${k['lang']})', () async {
        final want = k['want'] as Map<String, dynamic>;
        final me = desk['me'] as Map<String, dynamic>;
        final queue = <Map<String, dynamic>>[];
        var saving = false;
        // A request outside a save or with no answer: kept and checked at the end, because api.dart turns an exception
        // thrown here (a failed expect too) into an offline answer
        final stray = <String>[];
        final rig = Rig(
          session: Session('d' * 40, desk: true),
          prefs: {AppState.langKey: k['lang'] as String},
          clock: TestClock(DateTime.parse(k['now'] as String)).call,
          answer: (req) async {
            if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
            if (req.url.path == '/api/haldus/me') return json(200, jsonDecode(jsonEncode(me)) as Map<String, dynamic>);
            if (!saving || queue.isEmpty) {
              stray.add(req.url.path);
              return json(500, {'error': 'stray'});
            }
            final a = queue.removeAt(0);
            return http.Response(jsonEncode(a['data']), a['status'] as int, headers: {'content-type': 'application/json'});
          },
        );
        await rig.state.start();
        final state = rig.state.desk!;
        final v = state.view;
        final view = k['view'] as String;

        if (view == 'konto') {
          expect({
            'name': v.provider?['name'],
            'meta': v.accountMeta,
            'work': v.workSide,
            'away': v.awaySide,
            'days': [for (final d in v.weekdayChoices) {'n': d.n, 'label': d.label, 'long': d.long}],
            'forms': [for (final saved in (k['saved'] as List?) ?? const []) AvailForm.from(saved).toJson()],
            'services': v.isCleaningProvider,
          }, want);
          return;
        }

        final work = v.savedWork;
        // Teenused ja hinnad: the rows as the screen lists them, the box where it has one
        Map<String, dynamic> rows() => {
              'offered': [
                for (final ex in state.view.offeredRows(work))
                  {'id': ex['id'], 'name': state.view.svcName(ex), 'hint': state.view.svcHint(ex), 'included': includable(ex['id'])},
              ],
              'addable': [
                for (final ex in state.view.addableRows(work)) {'id': ex['id'], 'name': state.view.svcName(ex), 'hint': state.view.svcHint(ex)},
              ],
            };
        Map<String, dynamic> own(String id) => work.ownServices.firstWhere((o) => o['id'] == id);
        final away = AwayForm();
        final profile = ProfileForm.from(v.provider);
        var saved = false;
        if (view == 'work' || view == 'services') expect(work.toJson(), want['form']);
        if (view == 'services') expect(rows(), {'offered': want['offered'], 'addable': want['addable']});
        if (view == 'away') {
          expect([for (final p in v.myAwayPeriods) {'id': p['id'], 'line': v.awayLine(p)}], want['periods']);
        }
        if (view == 'profile') expect(profile.toJson(), want['form']);

        // A save: what it posts with the step's answers, its toast and its error, as the screen shows them. A failed
        // removal of a period is a toast, as the web's removeProviderAway.
        Future<String?> press(int i, List answers, Future<String?> Function() go, Map<String, dynamic> w, {bool toastError = false}) async {
          queue.addAll(answers.cast<Map<String, dynamic>>());
          final before = rig.calls.length;
          state.toast = '';
          saving = true;
          final r = await go();
          await settle();
          saving = false;
          final made = rig.calls.sublist(before);
          expect([for (final c in made) if (c.method == 'POST') {'url': c.url.path, 'body': jsonDecode(c.body)}], w['calls'], reason: 'step $i');
          expect(queue, isEmpty, reason: 'every answer was asked for');
          final toasts = toastError && r != null ? [r] : (state.toast.isEmpty ? [] : [state.toast]);
          expect(toasts, w['toasts'], reason: 'step $i');
          if (!toastError) expect(r ?? '', w['error'], reason: 'step $i');
          return r;
        }

        final steps = (k['steps'] as List).cast<Map<String, dynamic>>();
        final wants = (want['steps'] as List).cast<Map<String, dynamic>>();
        expect(wants.length, steps.length);
        for (var i = 0; i < steps.length; i++) {
          final step = steps[i], w = wants[i];
          if (step['day'] case final int n) {
            work.toggleDay(n);
            expect(work.days, w['days'], reason: 'step $i');
          } else if (step['work'] case final Map<String, dynamic> f) {
            work
              ..start = f['start'] as String? ?? work.start
              ..end = f['end'] as String? ?? work.end
              ..maxPerDay = f['maxPerDay'] as int? ?? work.maxPerDay
              ..leadDays = f['leadDays'] as int? ?? work.leadDays
              ..districtsText = f['districtsText'] as String? ?? work.districtsText
              ..priceNote = f['priceNote'] as String? ?? work.priceNote;
            expect(work.toJson(), w['form'], reason: 'step $i');
          } else if (step['saveWork'] == true) {
            await press(i, step['answers'] as List, () => state.saveWork(work), w);
            expect(state.view.provider?['availability'], w['availability'], reason: 'step $i');
          } else if (step['away'] case final Map<String, dynamic> f) {
            away
              ..from = f['from'] as String
              ..to = f['to'] as String;
            expect({'from': away.from, 'to': away.to}, w['form'], reason: 'step $i');
          } else if (step['saveAway'] == true) {
            saved = false;
            saved = await press(i, step['answers'] as List, () => state.addMyAway(away), w) == null;
            expect({'saved': saved, 'form': {'from': away.from, 'to': away.to}}, {'saved': w['saved'], 'form': w['form']}, reason: 'step $i');
          } else if (step['removeAway'] case final String id) {
            final p = state.view.myAwayPeriods.firstWhere((x) => x['id'] == id);
            if (await press(i, step['answers'] as List, () => state.removeMyAway(p), w, toastError: true) == null) saved = false;
            expect(saved, w['saved'], reason: 'step $i');
          } else if (step['service'] case final String id) {
            profile.toggle(id);
            expect(profile.services, w['services'], reason: 'step $i');
          } else if (step['profile'] case final Map<String, dynamic> f) {
            profile
              ..name = f['name'] as String? ?? profile.name
              ..phone = f['phone'] as String? ?? profile.phone
              ..notifyEmail = f['notifyEmail'] as String? ?? profile.notifyEmail;
            expect(profile.toJson(), w['form'], reason: 'step $i');
          } else if (step['saveProfile'] == true) {
            await press(i, step['answers'] as List, () => state.saveProfile(profile), w);
          } else if (step['extra'] case final String id) {
            work.toggleExtra(id);
            expect({...rows(), 'offeredExtras': work.offeredExtras, 'includedExtras': work.includedExtras}, w, reason: 'step $i');
          } else if (step['included'] case final String id) {
            work.toggleIncluded(id);
            expect(work.includedExtras, w['includedExtras'], reason: 'step $i');
          } else if (step['price'] case final Map<String, dynamic> p) {
            work.extraPrices['${p['id']}'] = p['value'];
            expect(work.extraPrices, w['extraPrices'], reason: 'step $i');
          } else if (step['own'] case final String id) {
            final row = work.addOwn();
            expect({'added': {'name': row['name'], 'price': row['price']}, 'idTaken': RegExp(r'^own-[a-z0-9]{4,16}$').hasMatch('${row['id']}')},
                {'added': w['added'], 'idTaken': w['idTaken']}, reason: 'step $i');
            // The web closes its choice; the screen test proves the app's does too
            expect(w['servicePickerOpen'], isFalse);
            row['id'] = id;
          } else if (step['ownEdit'] case final Map<String, dynamic> e) {
            own('${e['id']}').addAll({for (final x in e.entries) if (x.key != 'id') x.key: x.value});
            expect(work.ownServices, w['ownServices'], reason: 'step $i');
          } else if (step['removeOwn'] case final String id) {
            work.ownServices = [for (final o in work.ownServices) if (o['id'] != id) o];
            expect(work.ownServices, w['ownServices'], reason: 'step $i');
          } else if (step['saveServices'] == true) {
            await press(i, step['answers'] as List, () => state.saveServices(work), w);
            expect(state.view.provider?['availability'], w['availability'], reason: 'step $i');
          } else {
            fail('an unknown step $step');
          }
        }
        expect(stray, isEmpty, reason: 'a request outside a save, or one the fixture has no answer for');
      });
    }
  }

  test('formatShort writes a bare day and a moment in the desk\'s zone', () {
    initDates();
    final now = DateTime.utc(2026, 12, 10, 10);
    expect(formatShort('2026-12-24', 'et', now: now, country: null), '24. dets');
    // 23:30 UTC on 31 December is New Year's Day in Tallinn, and this year there
    expect(formatShort('2026-12-31T23:30:00.000Z', 'et', now: DateTime.utc(2027, 1, 1, 9), country: null), '1. jaan');
    expect(formatShort('2027-09-04', 'ru', now: now, country: null), '4 сент. 2027 г.');
    expect(formatShort('', 'et', now: now, country: null), '');
    expect(formatShort('2026-09-04', 'en', now: now, country: 'US'), 'Sep 4', reason: 'Intl\'s September in the US, „4 Sept“ in Britain');
    expect(formatShort('2027-09-04', 'en', now: now, country: 'US'), 'Sep 4, 2027');
    expect(formatShort('2026-09-04', 'es', now: now, country: 'US'), '4 sept');
  });
}
