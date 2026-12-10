/// A copy of functions/lib/keeled.js: the one list of languages SUKODA speaks.
/// functions/test/keeled.test.js fails when the two lists differ.
class Language {
  const Language(this.code, this.name, this.locale);
  final String code;
  final String name;
  final String locale;
}

const languages = [
  Language('et', 'Eesti', 'et-EE'),
  Language('en', 'English', 'en-GB'),
  Language('ru', 'Русский', 'ru-RU'),
  Language('es', 'Español', 'es-ES'),
];

final List<String> languageCodes = [for (final l in languages) l.code];

String languageName(String code) =>
    languages.firstWhere((l) => l.code == code, orElse: () => languages.first).name;

/// firstLanguage of keeled.js: chosen before, then the link's lang, then Estonian in the Tallinn zone (a phone in
/// Estonia opens in Estonian whatever language it is set to, as the web does), then the phone's languages, then English.
/// The cases are functions/test/fixtures/first-language.json, read by the web test and the app test alike.
String firstLanguage({String? stored, String? url, Object? browser, String? timeZone}) {
  if (languageCodes.contains(stored)) return stored!;
  if (languageCodes.contains(url)) return url!;
  if (timeZone == 'Europe/Tallinn') return 'et';
  final tags = browser is List ? browser : (browser == null ? const [] : [browser]);
  for (final tag in tags) {
    final code = '${tag ?? ''}'.toLowerCase().split('-').first;
    if (languageCodes.contains(code)) return code;
  }
  return 'en';
}
