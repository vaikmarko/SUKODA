import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/texts.dart';

import 'fakes.dart';

void main() {
  test('every t() key used in lib/ exists in texts.json', () {
    // A key is written whole in the code ('desk.logOut'), or as '$ns.langLabel' for the language screen
    final used = <String>{};
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      for (final m in RegExp(r"'((?:shell|desk|home|push|app)\.(?!dart')[A-Za-z]+)'").allMatches(f.readAsStringSync())) {
        used.add(m[1]!);
      }
      for (final m in RegExp(r"'\$ns\.([A-Za-z]+)'").allMatches(f.readAsStringSync())) {
        used.addAll(['desk.${m[1]}', 'home.${m[1]}']);
      }
    }
    expect(used.length, greaterThan(20));
    expect(used.where((k) => !texts.rows.containsKey(k)), isEmpty);
    expect(texts.rows.keys.where((k) => !used.contains(k)), isEmpty, reason: 'a text no screen uses');
  });

  test('a missing language falls back to Estonian, a missing key to the key', () {
    expect(texts.get('shell.enter', 'xx'), 'Sisene');
    expect(texts.get('shell.nothing', 'en'), 'shell.nothing');
    expect(texts.get('shell.codeWhere', 'en', {'email': 'a@b.c'}), 'We sent the code to a@b.c.');
  });

  test('a server text is the reader\'s, else Estonian, as the web\'s err[lang] || err.et', () {
    expect(pickLang({'et': 'Oota.', 'en': 'Wait.'}, 'en'), 'Wait.');
    expect(pickLang({'et': 'Oota.'}, 'ru'), 'Oota.');
    expect(pickLang({'et': 'Oota.', 'en': ''}, 'en'), 'Oota.', reason: 'an empty text is a missing one');
    expect(pickLang({'et': ' ', 'en': ''}, 'en'), isNull);
    expect(pickLang('Invalid code', 'et'), isNull, reason: 'a plain server string is never shown');
  });
}
