import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import 'languages.dart';
import 'riik.dart';

/// A copy of assets/js/kuupaev.mjs (formatUpcoming, formatRecord) and of the time helpers of assets/js/main.js
/// (useZone, getDateString, shiftDateString, the desk's fmtTime and todayHeading), in a zone the caller names.
/// Without package:intl: Dart's CLDR tables and Node's ICU write some dates differently, and the web is the rule, so
/// the words are Node's own, one row per language. functions/test/fixtures/dates.json holds the cases that
/// kuupaev.test.js, toolaud-kopia.test.js and mobile/test/dates_test.dart run alike.

const tallinnZone = 'Europe/Tallinn';

/// Loads the zone data once; main.dart calls it before the first frame. The first date loads it too, so a test or a
/// screen that forgot it reads Tallinn's days right instead of throwing.
void initDates() {
  if (tz.timeZoneDatabase.isInitialized) return;
  tzdata.initializeTimeZones();
}

/// main.js useZone: a missing zone, or one this device does not know, is Tallinn.
/// The full database, links included: a browser sends „Europe/Stockholm“ or „America/Indianapolis“, which tzdata keeps
/// only as links, and a desk or a home stores what the browser sent (haldus.js isPlaceZone).
String knownZone(String? zone) {
  initDates();
  if (zone == null || zone.isEmpty) return tallinnZone;
  try {
    tz.getLocation(zone);
    return zone;
  } on tz.LocationNotFoundException {
    return tallinnZone;
  }
}

tz.TZDateTime _inZone(DateTime at, String zone) => tz.TZDateTime.from(at, tz.getLocation(knownZone(zone)));

String _two(int n) => n.toString().padLeft(2, '0');

int _dayNumber(DateTime d) =>
    DateTime.utc(d.year, d.month, d.day).millisecondsSinceEpoch ~/ Duration.millisecondsPerDay;

/// English puts the month first in the US: „December 11“, „January 5, 2027“ (riik.js countryLocale). Null for every other
/// reader, whose words stay in the order of the language
String? _monthFirst(String month, int day, String year, String lang, String? country) =>
    country == 'US' && lang == 'en' ? '$month $day${year.isEmpty ? '' : ', $year'}' : null;

final _isDay = RegExp(r'^\d{4}-\d{2}-\d{2}$');
final _isClock = RegExp(r'^\d\d:\d\d$');

bool _bareDay(Object? v) => v is String && _isDay.hasMatch(v);

/// `new Date(v)` of the web: a bare day is midnight UTC, any other text is read with its own offset; null when the
/// text is not a moment (JavaScript's Invalid Date).
DateTime? toDate(Object? v) {
  if (v is DateTime) return v;
  if (v is! String) return null;
  return _bareDay(v) ? DateTime.parse('${v}T00:00:00Z') : DateTime.tryParse(v);
}

// kuupaev.mjs asDate: a bare day is noon UTC, the same calendar day in every zone from UTC−11 to UTC+11
DateTime? _asDate(Object? v) => _bareDay(v) ? DateTime.parse('${v}T12:00:00Z') : toDate(v);

/// main.js getDateString: the day of `at` in `zone`, as YYYY-MM-DD.
String getDateString(DateTime at, [String zone = tallinnZone]) {
  final d = _inZone(at, zone);
  return '${d.year.toString().padLeft(4, '0')}-${_two(d.month)}-${_two(d.day)}';
}

/// main.js shiftDateString: a YYYY-MM-DD day `days` later, counted at noon UTC so a clock change moves nothing.
String shiftDateString(String day, int days) =>
    DateTime.parse('${day}T12:00:00Z').add(Duration(days: days)).toIso8601String().substring(0, 10);

/// The desk's clockOf (main.js formatTime in et-EE, two-digit hour and minute): „09:30“, „00:30“ in every language and
/// country, for values and comparisons. What a screen shows goes through clockText (riik.dart).
String formatTime(DateTime at, [String zone = tallinnZone]) {
  final d = _inZone(at, zone);
  return '${_two(d.hour)}:${_two(d.minute)}';
}

/// What Intl writes for one language. Lists start on Monday, as DateTime.weekday − 1.
class _Words {
  const _Words(
    this.weekdaysShort,
    this.weekdays,
    this.months,
    this.today,
    this.tomorrow, {
    this.toMonth = ' ',
    this.toYear = ' ',
    this.shortComma = '',
    this.headingComma = ',',
    this.yearSuffix = '',
  });

  final List<String> weekdaysShort, weekdays;

  /// The month as it stands after a day number: Russian in the genitive („10 декабря“)
  final List<String> months;
  final String today, tomorrow;

  /// Between the day and the month („10. detsember“, „10 de diciembre“) and before the year („de 2027“)
  final String toMonth, toYear;

  /// „vie, 11 de diciembre“; „Thursday 10 December“ has no comma after the weekday; „14 марта 2026 г.“
  final String shortComma, headingComma, yearSuffix;
}

// Words split from one line each, so the tables stay as short as Intl's own
final _words = {
  'et': _Words(
    'E T K N R L P'.split(' '),
    'esmaspäev teisipäev kolmapäev neljapäev reede laupäev pühapäev'.split(' '),
    'jaanuar veebruar märts aprill mai juuni juuli august september oktoober november detsember'.split(' '),
    'täna',
    'homme',
    toMonth: '. ',
  ),
  'en': _Words(
    'Mon Tue Wed Thu Fri Sat Sun'.split(' '),
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' '),
    'January February March April May June July August September October November December'.split(' '),
    'today',
    'tomorrow',
    headingComma: '',
  ),
  'ru': _Words(
    'пн вт ср чт пт сб вс'.split(' '),
    'понедельник вторник среда четверг пятница суббота воскресенье'.split(' '),
    'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' '),
    'сегодня',
    'завтра',
    yearSuffix: ' г.',
  ),
  // kuupaev.mjs writes a language after ru as Intl does (dayLabel): „vie, 11 de diciembre“
  'es': _Words(
    'lun mar mié jue vie sáb dom'.split(' '),
    'lunes martes miércoles jueves viernes sábado domingo'.split(' '),
    'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '),
    'hoy',
    'mañana',
    toMonth: ' de ',
    toYear: ' de ',
    shortComma: ',',
  ),
};

/// The languages with a row: a language added to languages.dart needs one (dates_test.dart).
Iterable<String> get dateLanguages => _words.keys;

// keeled.js localeOf: a language outside the list is Estonian
_Words _wordsOf(String lang) => _words[languageCodes.contains(lang) ? lang : 'et'] ?? _words['et']!;

/// kuupaev.mjs formatUpcoming: „täna 10:00“, „homme 10:00“, then „R 11. detsember 14:00“; the year only when it is not
/// this year. Written as inside a sentence; the caller capitalises it at the start of a line. A bare day has no clock
/// unless `time` gives one as HH:MM; `time: false` leaves the clock out. `country` decides how the day and the clock are
/// written: „Fri, December 11, 2:30 PM“ in the US.
String formatUpcoming(Object? dateLike, String lang, {Object? time, DateTime? now, String zone = tallinnZone, required String? country}) {
  final at = dateLike == '' ? null : _asDate(dateLike);
  if (at == null) return '';
  final w = _wordsOf(lang);
  final d = _inZone(at, zone);
  final n = _inZone(now ?? DateTime.now(), zone);
  final ahead = _dayNumber(d) - _dayNumber(n);
  final year = d.year == n.year ? '' : '${d.year}';
  final weekday = w.weekdaysShort[d.weekday - 1], month = w.months[d.month - 1];
  final us = _monthFirst(month, d.day, year, lang, country);
  final day = switch (ahead) {
    0 => w.today,
    1 => w.tomorrow,
    _ when us != null => '$weekday, $us',
    _ => '$weekday${w.shortComma} ${d.day}${w.toMonth}$month${year.isEmpty ? '' : '${w.toYear}$year'}',
  };
  final String clock;
  if (time == false) {
    clock = '';
  } else if (time is String) {
    clock = _isClock.hasMatch(time) ? time : '';
  } else {
    clock = _bareDay(dateLike) ? '' : formatTime(at, zone);
  }
  return clock.isEmpty ? day : dayAndClock(day, clockText(clock, country), country);
}

/// kuupaev.mjs formatRecord: „14. märts 2026“. `year: 'auto'` leaves this year out, `clock` adds the time of a moment:
/// „2. detsember 14:32“.
String formatRecord(
  Object? dateLike,
  String lang, {
  String? year,
  bool clock = false,
  DateTime? now,
  String zone = tallinnZone,
  required String? country,
}) {
  final at = dateLike == '' ? null : _asDate(dateLike);
  if (at == null) return '';
  final w = _wordsOf(lang);
  final d = _inZone(at, zone);
  final withYear = year != 'auto' || d.year != _inZone(now ?? DateTime.now(), zone).year;
  final day = _monthFirst(w.months[d.month - 1], d.day, withYear ? '${d.year}' : '', lang, country) ??
      '${d.day}${w.toMonth}${w.months[d.month - 1]}${withYear ? '${w.toYear}${d.year}${w.yearSuffix}' : ''}';
  return clock && !_bareDay(dateLike) ? dayAndClock(day, clockText(formatTime(at, zone), country), country) : day;
}

/// The desk's day heading (haldus.html todayHeading): „neljapäev, 10. detsember“, „Thursday 10 December“,
/// „четверг, 10 декабря“, „jueves, 10 de diciembre“, „Thursday, December 10“ in the US. The web's CSS capitalises it; here
/// the screen does.
String dayHeading(String day, String lang, {required String? country}) {
  if (day.isEmpty) return '';
  final d = DateTime.parse('${day}T12:00:00Z');
  final w = _wordsOf(lang);
  final us = _monthFirst(w.months[d.month - 1], d.day, '', lang, country);
  if (us != null) return '${w.weekdays[d.weekday - 1]}, $us';
  return '${w.weekdays[d.weekday - 1]}${w.headingComma} ${d.day}${w.toMonth}${w.months[d.month - 1]}';
}

/// minu.html formatDate, the resident's long day: Intl's { weekday: 'long', day: 'numeric', month: 'long' } in the home's
/// zone, the year only when it is not this year: „teisipäev, 15. detsember“, „Tuesday 15 December“, „Tuesday, 5 January
/// 2027“, „вторник, 5 января 2027 г.“, „martes, 5 de enero de 2027“, „Tuesday, January 5, 2027“ in the US; `year: false`
/// never writes it (homeWeekdayDate).
/// '' for a value that is not a date. The value is read as `new Date(v)` reads it: a bare day is midnight UTC (minu.html
/// never passes one).
String formatLongDate(Object? dateLike, String lang, {bool year = true, DateTime? now, String zone = tallinnZone, required String? country}) {
  final at = toDate(dateLike);
  if (at == null) return '';
  final w = _wordsOf(lang);
  final d = _inZone(at, zone);
  final withYear = year && d.year != _inZone(now ?? DateTime.now(), zone).year;
  final us = _monthFirst(w.months[d.month - 1], d.day, withYear ? '${d.year}' : '', lang, country);
  if (us != null) return '${w.weekdays[d.weekday - 1]}, $us';
  // With a year English puts the comma back after the weekday; the others always have it
  final comma = withYear ? ',' : w.headingComma;
  final tail = withYear ? '${w.toYear}${d.year}${w.yearSuffix}' : '';
  return '${w.weekdays[d.weekday - 1]}$comma ${d.day}${w.toMonth}${w.months[d.month - 1]}$tail';
}

// The month on its own, as Intl names it in a month heading: Russian in the nominative („декабрь“)
final _monthsAlone = {
  'et': 'Jaanuar Veebruar Märts Aprill Mai Juuni Juuli August September Oktoober November Detsember'.split(' '),
  'en': _words['en']!.months,
  'ru': 'январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь'.split(' '),
  'es': _words['es']!.months,
};

/// The calendar's month heading (haldus.html calMonthLabel) for a YYYY-MM month: the web's MONTHS in Estonian
/// („Detsember 2026“), Intl's { month: 'long', year: 'numeric' } with a capital letter in the others
/// („December 2026“, „Декабрь 2026 г.“, „Diciembre de 2026“).
String monthTitle(String month, String lang) {
  final y = int.parse(month.substring(0, 4));
  final m = int.parse(month.substring(5, 7));
  final code = _monthsAlone.containsKey(lang) ? lang : 'et';
  final w = _wordsOf(code);
  final s = '${_monthsAlone[code]![m - 1]}${w.toYear}$y${w.yearSuffix}';
  return s[0].toUpperCase() + s.substring(1);
}

/// Intl's { month: 'long' } of a YYYY-MM month on its own, as the desk's monthGenitive takes it outside Estonian:
/// „December“, „декабрь“, „diciembre“
String monthLong(String month, String lang) {
  final code = _monthsAlone.containsKey(lang) ? lang : 'et';
  final s = _monthsAlone[code]![int.parse(month.substring(5, 7)) - 1];
  return code == 'en' ? s : s.toLowerCase();
}

/// haldus.html invoiceMonthLabel: Intl's { month: 'long', year: 'numeric' } as it is, „november 2026“, „November 2026“,
/// „ноябрь 2026 г.“, „noviembre de 2026“: the month heading without its capital letter, English keeps its own.
String monthYear(String month, String lang) {
  final s = monthTitle(month, lang);
  return lang == 'en' ? s : s[0].toLowerCase() + s.substring(1);
}

// The month after a day number in Intl's short form: Russian in the genitive („14 мая“)
final _monthsShort = {
  'et': 'jaan veebr märts apr mai juuni juuli aug sept okt nov dets'.split(' '),
  'en': 'Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec'.split(' '),
  'ru': 'янв. февр. мар. апр. мая июн. июл. авг. сент. окт. нояб. дек.'.split(' '),
  'es': 'ene feb mar abr may jun jul ago sept oct nov dic'.split(' '),
};

/// haldus.html fmtDateShort: Intl's { day: 'numeric', month: 'short' } in the desk's zone, „14. dets“, „14 Dec“,
/// „14 дек.“, „14 dic“, with the year when it is not this year: „4. sept 2027“, „4 сент. 2027 г.“; „Sep 4, 2027“ in the US,
/// where Intl's September has three letters
String formatShort(Object? dateLike, String lang, {DateTime? now, String zone = tallinnZone, required String? country}) {
  final at = dateLike == '' ? null : _asDate(dateLike);
  if (at == null) return '';
  final code = _monthsShort.containsKey(lang) ? lang : 'et';
  final w = _wordsOf(code);
  final d = _inZone(at, zone);
  final thisYear = d.year == _inZone(now ?? DateTime.now(), zone).year;
  final us = _monthFirst(w.months[d.month - 1].substring(0, 3), d.day, thisYear ? '' : '${d.year}', lang, country);
  if (us != null) return us;
  final year = thisYear ? '' : ' ${d.year}${w.yearSuffix}';
  return '${d.day}${code == 'et' ? '. ' : ' '}${_monthsShort[code]![d.month - 1]}$year';
}

/// A YYYY-MM-DD day's weekday as Intl's { weekday: 'long' } writes it: „teisipäev“, „Tuesday“, „вторник“, „martes“.
String weekdayName(String day, String lang) => _wordsOf(lang).weekdays[DateTime.parse('${day}T12:00:00Z').weekday - 1];

/// main.js tallinnDateTimeToIso in the page's zone: a YYYY-MM-DD day and an HH:MM clock in `zone` as a moment; the
/// earlier of two when the clock goes back. Null when the text is not a day and a clock.
DateTime? zonedMoment(String day, String clock, [String zone = tallinnZone]) {
  if (!_isDay.hasMatch(day) || !_isClock.hasMatch(clock)) return null;
  final d = DateTime.parse('${day}T12:00:00Z');
  return tz.TZDateTime(
    tz.getLocation(knownZone(zone)),
    d.year,
    d.month,
    d.day,
    int.parse(clock.substring(0, 2)),
    int.parse(clock.substring(3, 5)),
  ).toUtc();
}
