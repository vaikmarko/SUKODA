import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/address.dart';

void main() {
  test('the short address follows functions/test/fixtures/short-address.json', () {
    final file = File('../functions/test/fixtures/short-address.json');
    final cases = (jsonDecode(file.readAsStringSync()) as Map)['cases'] as List;
    expect(cases.length, greaterThanOrEqualTo(20));
    for (final c in cases.cast<Map<String, dynamic>>()) {
      expect(shortAddress(c['address'] as String?), c['want'], reason: jsonEncode(c));
    }
  });
}
