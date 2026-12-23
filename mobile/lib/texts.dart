import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

import 'us_words.dart';

/// Every text the app shows, from assets/texts.json: { "key": { "et": …, "en": …, "ru": … } }.
/// A key named like a web key (shell.*, desk.*, home.*) carries the web's text word for word; keeled.test.js holds them
/// equal. app.* keys exist only in the app and go through /keelekontroll.
class Texts {
  Texts(this.rows);

  final Map<String, Map<String, String>> rows;

  static Future<Texts> load() async => parse(await rootBundle.loadString('assets/texts.json'));

  static Texts parse(String json) {
    final raw = jsonDecode(json) as Map<String, dynamic>;
    return Texts({
      for (final e in raw.entries) e.key: {for (final v in (e.value as Map).entries) '${v.key}': '${v.value}'},
    });
  }

  /// The row in `lang`, else Estonian, else the key, in the words of `country` and with {name} placeholders filled: the
  /// web's t().
  String get(String key, String lang, [Map<String, String> vars = const {}, String? country]) {
    final row = rows[key];
    var text = countryWords(row?[lang] ?? row?['et'] ?? key, lang, country);
    vars.forEach((name, value) => text = text.replaceAll('{$name}', value));
    return text;
  }
}

/// A server text in three languages ({et, en, ru}): the reader's in the words of `country`, else Estonian, else null.
String? pickLang(Object? value, String lang, [String? country]) {
  if (value is! Map) return null;
  for (final v in [value[lang], value['et']]) {
    if (v is String && v.trim().isNotEmpty) return countryWords(v, lang, country);
  }
  return null;
}
