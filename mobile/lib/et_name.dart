/// The Estonian cases of a given name the family's screens use: a copy of functions/lib/et-name.js (the web's nameIn,
/// minu.html:1905). The stems follow Argo Mund, „Õpetusi eestlaste eesnimede käänajale“
/// (Oma Keel 2/2016) and EKK. Both read the same cases: functions/test/fixtures/et-name.json.
library;

final _vowelEnd = RegExp(r'[aeiouõäöüy]$', caseSensitive: false);
final _vowels = RegExp(r'[aeiouõäöü]+', caseSensitive: false);

/// Genitive stems Mund or EKK give outright, including the stem vowel
const _stem = {
  'aksel': 'Aksli',
  'aleksander': 'Aleksandri',
  'endel': 'Endli',
  'kaarel': 'Kaarli',
  'mihkel': 'Mihkli',
  'pärtel': 'Pärtli',
  'sander': 'Sandri',
  'valter': 'Valtri',
  'peeter': 'Peetri',
  'ott': 'Oti',
  'epp': 'Epu',
  'hepp': 'Hepu',
  'jaak': 'Jaagu',
  'priit': 'Priidu',
  'tiit': 'Tiidu',
  'art': 'Ardi',
  'hart': 'Hardi',
  'gert': 'Gerdi',
  'mart': 'Mardi',
  'märt': 'Märdi',
  'pent': 'Pendi',
  'mark': 'Margi',
  'frank': 'Frangi',
  'ann': 'Anni',
  'mall': 'Malle',
  'liis': 'Liisi',
  'laas': 'Laasi',
  'prits': 'Pritsu',
  'karl': 'Karli',
  'lembit': 'Lembitu',
};

int _syllables(String word) => _vowels.allMatches(word).length;

String _matchCase(String sample, String stem) {
  if (sample.isEmpty || stem.isEmpty) return stem;
  return sample[0] == sample[0].toLowerCase() ? stem[0].toLowerCase() + stem.substring(1) : stem;
}

bool _ends(String raw, String pattern) => RegExp('$pattern\$', caseSensitive: false).hasMatch(raw);

String etGenitive(String? name) {
  final raw = (name ?? '').trim();
  if (raw.isEmpty) return '';
  final cut = raw.lastIndexOf('-');
  if (cut > 0 && cut < raw.length - 1) return raw.substring(0, cut + 1) + etGenitive(raw.substring(cut + 1));
  final listed = _stem[raw.toLowerCase()];
  if (listed != null) return _matchCase(raw, listed);
  final cutLast = raw.substring(0, raw.length - 1);
  if (_ends(raw, 'ke') && _syllables(raw) >= 3) return '${raw.substring(0, raw.length - 2)}kese';
  if (_ends(raw, 'pp')) return '${cutLast}u';
  if (_ends(raw, 'tt')) return '${cutLast}i';
  if (_ends(raw, 'kk')) return '${cutLast}u';
  if (_vowelEnd.hasMatch(raw)) return raw;
  if (_syllables(raw) == 1 && _ends(raw, r'([aeiouõäöü])\1k')) return '${cutLast}gu';
  if (_syllables(raw) == 1 && _ends(raw, r'([aeiouõäöü])\1t')) return '${cutLast}du';
  if (_ends(raw, '[aeiouõäöü]s') && _syllables(raw) > 1) return '${raw}e';
  return '${raw}i';
}

/// „Kristile“: the genitive stem and -le; an empty name stays empty
String etAllative(String? name) {
  final stem = etGenitive(name);
  return stem.isEmpty ? '' : '${stem}le';
}

/// „Kokkulepe Kristiga“: the genitive stem and -ga
String etComitative(String? name) {
  final stem = etGenitive(name);
  return stem.isEmpty ? '' : '${stem}ga';
}

/// „Kristil“: the genitive stem and -l
String etAdessive(String? name) {
  final stem = etGenitive(name);
  return stem.isEmpty ? '' : '${stem}l';
}

/// Short names whose partitive is not built from the genitive
const _partitive = {'ott': 'Otti', 'epp': 'Eppu', 'hepp': 'Heppu', 'jaak': 'Jaaku', 'priit': 'Priitu', 'tiit': 'Tiitu'};

/// „Soovita Kristit“: Toomast and Andrest from the nominative, Marti from -rt with a -di genitive, Peetrit from the
/// genitive
String etPartitive(String? name) {
  final raw = (name ?? '').trim();
  if (raw.isEmpty) return '';
  final cut = raw.lastIndexOf('-');
  if (cut > 0 && cut < raw.length - 1) return raw.substring(0, cut + 1) + etPartitive(raw.substring(cut + 1));
  final listed = _partitive[raw.toLowerCase()];
  if (listed != null) return _matchCase(raw, listed);
  final gen = etGenitive(raw);
  if (_ends(raw, '[aeiouõäöü]s') && _syllables(raw) > 1 && gen.toLowerCase() == '${raw}e'.toLowerCase()) return '${raw}t';
  if (_vowelEnd.hasMatch(raw)) return '${raw}t';
  if (_ends(raw, 'rt') && _ends(gen, 'di')) return '${raw.substring(0, raw.length - 1)}ti';
  if (_ends(gen, 'u')) return gen;
  if (_ends(gen, 'i') || _ends(gen, 'e')) return '${gen}t';
  return gen;
}
