import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/et_name.dart';

void main() {
  test('the allative follows functions/test/fixtures/et-name.json, as the web writes „Kirjuta {nimi}“', () {
    final file = File('../functions/test/fixtures/et-name.json');
    final cases = (jsonDecode(file.readAsStringSync()) as Map)['cases'] as List;
    expect(cases.length, greaterThanOrEqualTo(80));
    for (final c in cases.cast<Map<String, dynamic>>()) {
      expect(etAllative(c['name'] as String), c['want'], reason: jsonEncode(c));
    }
    expect(etAllative(null), '');
  });
}
