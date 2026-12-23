import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/languages.dart';

/// functions/test/fixtures/dates.json: the web's answers, written by kuupaev.mjs, main.js and haldus.html
final _dates = jsonDecode(File('../functions/test/fixtures/dates.json').readAsStringSync()) as Map<String, dynamic>;

List<Map<String, dynamic>> _cases(String part) => (_dates[part] as List).cast<Map<String, dynamic>>();

DateTime? _now(Map<String, dynamic> c) => c['now'] == null ? null : DateTime.parse(c['now'] as String);
String _zone(Map<String, dynamic> c) => (c['timeZone'] as String?) ?? tallinnZone;

void main() {
  setUpAll(initDates);

  test('every language of languages.dart has a row of date words', () {
    expect(dateLanguages.toSet(), containsAll(languageCodes));
  });

  test('an upcoming time reads as kuupaev.mjs formatUpcoming writes it', () {
    expect(_cases('upcoming').length, greaterThanOrEqualTo(60));
    for (final c in _cases('upcoming')) {
      final got = formatUpcoming(c['at'], c['lang'] as String, time: c['time'], now: _now(c), zone: _zone(c), country: c['country'] as String?);
      expect(got, c['want'], reason: jsonEncode(c));
    }
  });

  test('a record reads as kuupaev.mjs formatRecord writes it', () {
    expect(_cases('record').length, greaterThanOrEqualTo(50));
    for (final c in _cases('record')) {
      final got = formatRecord(
        c['at'],
        c['lang'] as String,
        year: c['year'] as String?,
        clock: c['clock'] == true,
        now: _now(c),
        zone: _zone(c),
        country: c['country'] as String?,
      );
      expect(got, c['want'], reason: jsonEncode(c));
    }
  });

  test('the zone, the day, the shift, the clock and the day heading read as main.js and the desk write them', () {
    // Every list has a floor: an emptied list would pass on both sides
    expect(_cases('zones').length, greaterThanOrEqualTo(6));
    expect(_cases('days').length, greaterThanOrEqualTo(12));
    expect(_cases('shifts').length, greaterThanOrEqualTo(8));
    expect(_cases('times').length, greaterThanOrEqualTo(10));
    expect(_cases('headings').length, greaterThanOrEqualTo(13 * languageCodes.length));
    for (final c in _cases('zones')) {
      expect(knownZone(c['zone'] as String?), c['want'], reason: jsonEncode(c));
    }
    for (final c in _cases('days')) {
      expect(getDateString(DateTime.parse(c['at'] as String), _zone(c)), c['want'], reason: jsonEncode(c));
    }
    for (final c in _cases('shifts')) {
      expect(shiftDateString(c['day'] as String, c['by'] as int), c['want'], reason: jsonEncode(c));
    }
    for (final c in _cases('times')) {
      // The desk's own fmtTime, in a desk of that zone
      final view = DeskView(
        me: {
          'provider': {'timeZone': c['timeZone']},
        },
        lang: 'et',
        now: DateTime.now(),
        t: (k, [v = const {}]) => k,
      );
      expect(view.fmtTime(c['at'] as String), c['want'], reason: jsonEncode(c));
    }
    for (final c in _cases('headings')) {
      expect(dayHeading(c['day'] as String, c['lang'] as String, country: c['country'] as String?), c['want'], reason: jsonEncode(c));
    }
  });
}
