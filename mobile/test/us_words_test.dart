import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations, Locale;
import 'package:sukoda/api.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/texts.dart';
import 'package:sukoda/us_words.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';

/// The words and the calendar of a US desk and a US home (docs/plaanid/2026-12-23-usa-sonad.md)
void main() {
  test('a text reads as functions/lib/us-sonad.js words it (functions/test/fixtures/us-words.json)', () {
    final cases = (jsonDecode(File('../functions/test/fixtures/us-words.json').readAsStringSync()) as Map)['cases'] as List;
    expect(cases.length, greaterThanOrEqualTo(22));
    for (final c in cases.cast<List<dynamic>>()) {
      expect(countryWords(c[0] as String, c[1] as String, c[2] as String?), c[3], reason: '$c');
    }
  });

  test('outside the US every text of the app is the one in texts.json, letter for letter', () {
    var us = 0;
    for (final row in texts.rows.entries) {
      for (final MapEntry(key: lang, value: text) in row.value.entries) {
        for (final country in ['EE', 'ES', 'GB', 'BR', '', null]) {
          expect(texts.get(row.key, lang, const {}, country), text);
        }
        final there = texts.get(row.key, lang, const {}, 'US');
        if (lang == 'et' || lang == 'ru') expect(there, text);
        if (there != text) us++;
      }
    }
    expect(us, greaterThan(100));
  });

  test('a name in a text stays as the person wrote it', () {
    final t = Texts({
      'k': {'et': '{name} tühistas.', 'en': '{name} cancelled the clean.'},
    });
    expect(t.get('k', 'en', {'name': 'The Clean Team'}, 'US'), 'The Clean Team canceled the cleaning.');
    expect(t.get('k', 'en', {'name': 'The Clean Team'}), 'The Clean Team cancelled the clean.');
  });

  test('the app\'s texts and the server\'s errors follow the desk\'s or the home\'s country, and none before the sign-in', () async {
    for (final desk in [true, false]) {
      for (final (country, cancelled) in [('US', 'canceled'), ('EE', 'cancelled'), (null, 'cancelled')]) {
        final who = {'timeZone': 'America/Chicago', 'country': ?country};
        final rig = Rig(
          session: Session('d' * 40, desk: desk),
          prefs: {AppState.langKey: 'en'},
          answer: (req) async => json(200, req.url.path.contains('validate') ? {'valid': true} : desk ? {'provider': who} : {'order': who, 'bookings': <Object>[]}),
        );
        expect(rig.state.t('desk.statusCancelled'), 'Cancelled');
        await rig.state.start();
        expect(rig.state.phase, desk ? Phase.desk : Phase.home);
        expect(rig.state.t('desk.statusCancelled').toLowerCase(), cancelled, reason: '$desk $country');
        final refused = ApiResult(409, {'error': {'et': 'Tühistatud', 'en': 'This visit is cancelled'}});
        expect(rig.state.errorText(refused, ''), 'This visit is $cancelled', reason: '$desk $country');
      }
    }
  });

  test('every date picker, server error and written date of the app gets the country of its desk or home', () {
    var calls = 0;
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      final src = file.readAsStringSync();
      for (final m in RegExp(r'(?<!\w )\b(pickerLocale|homeErrText|deskErrText|formatRecord|formatUpcoming)\(').allMatches(src)) {
        // The call up to its own closing bracket
        var end = m.end, depth = 1;
        while (depth > 0) {
          depth += switch (src[end++]) { '(' => 1, ')' => -1, _ => 0 };
        }
        calls++;
        expect(src.substring(m.start, end), contains('ountry'), reason: file.path);
      }
      expect('showDatePicker('.allMatches(src).length, 'locale: pickerLocale('.allMatches(src).length, reason: file.path);
    }
    expect(calls, greaterThan(25));
  });

  test('the calendar\'s week starts on Sunday in the US and where it did elsewhere', () async {
    expect(pickerLocale('en', 'US'), const Locale('en', 'US'));
    expect(pickerLocale('es', 'US'), const Locale('es', 'US'));
    for (final country in ['EE', 'ES', 'GB', '', null]) {
      expect(pickerLocale('en', country), const Locale('en', 'GB'));
      for (final lang in ['et', 'ru', 'es']) {
        expect(pickerLocale(lang, country), isNull);
      }
    }
    for (final lang in ['et', 'ru']) {
      expect(pickerLocale(lang, 'US'), isNull);
    }
    // 0 is Sunday; the letters above the days turn with it
    for (final (locale, first) in [(const Locale('en', 'US'), 0), (const Locale('es', 'US'), 0), (const Locale('en', 'GB'), 1), (const Locale('es'), 1), (const Locale('et'), 1)]) {
      final words = await GlobalMaterialLocalizations.delegate.load(locale);
      expect(words.firstDayOfWeekIndex, first, reason: '$locale');
    }
  });
}
