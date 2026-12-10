import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/languages.dart';

void main() {
  test('the first language follows functions/test/fixtures/first-language.json', () {
    final file = File('../functions/test/fixtures/first-language.json');
    final cases = (jsonDecode(file.readAsStringSync()) as Map)['cases'] as List;
    expect(cases.length, greaterThan(10));
    for (final c in cases.cast<Map<String, dynamic>>()) {
      final got = firstLanguage(
        stored: c['stored'] as String?,
        url: c['url'] as String?,
        browser: c['browser'],
        timeZone: c['timeZone'] as String?,
      );
      expect(got, c['want'], reason: jsonEncode(c));
    }
  });
}
