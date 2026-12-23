import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/riik.dart';

/// The country rules of functions/lib/riik.js on the same cases (functions/test/fixtures/riik.json)
void main() {
  final cases = jsonDecode(File('../functions/test/fixtures/riik.json').readAsStringSync()) as Map<String, dynamic>;
  List<List<dynamic>> rows(String key) => [for (final r in cases[key] as List) r as List];

  test('the app\'s country rules answer as riik.js does', () {
    // Every list has a floor: an emptied list would pass on both sides
    expect(rows('currency').length, greaterThanOrEqualTo(6));
    expect(rows('money').length, greaterThanOrEqualTo(13));
    expect(rows('typed').length, greaterThanOrEqualTo(41));
    expect(rows('clock').length, greaterThanOrEqualTo(14));
    for (final r in rows('currency')) {
      expect(currencyOf(r[0] as String?), r[1], reason: '$r');
    }
    for (final r in rows('money')) {
      expect(moneyText(r[0] as num, r[1] as String, withCents: r[2] as bool), r[3], reason: '$r');
    }
    for (final r in rows('typed')) {
      expect(foreignCents(r[0] as String?, r[1] as String), r[2], reason: '$r');
    }
    for (final r in rows('clock')) {
      expect(clockText(r[0] as String, r[1] as String?), r[2], reason: '$r');
    }
    expect(rows('dayAndClock').length, greaterThanOrEqualTo(8));
    expect(rows('weekOrder').length, greaterThanOrEqualTo(6));
    expect(rows('cellsBefore').length, greaterThanOrEqualTo(10));
    for (final r in rows('dayAndClock')) {
      expect(dayAndClock(r[0] as String, r[1] as String, r[2] as String?), r[3], reason: '$r');
    }
    for (final r in rows('weekOrder')) {
      expect(weekOrder(const [1, 2, 3, 4, 5, 6, 7], r[0] as String?), r[1], reason: '$r');
    }
    for (final r in rows('cellsBefore')) {
      expect(cellsBefore(r[0] as int, r[1] as String?), r[2], reason: '$r');
    }
  });
}
