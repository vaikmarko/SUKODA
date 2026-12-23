/// What a country changes on the screen: its currency, its clock and its week. The same rules as functions/lib/riik.js,
/// held to it by functions/test/fixtures/riik.json; its words are in us_words.dart. Everything not named here is as in
/// Estonia: euros, the 24-hour clock, the week from Monday.
library;

/// The currency a housekeeper in [country] charges in. SUKODA's own prices and card payments are always in euros
String currencyOf(String? country) => switch (country) {
  'US' => 'USD',
  'GB' => 'GBP',
  _ => 'EUR',
};

String _grouped(String digits, String by) => digits.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => by);

/// A sum as the desk writes it: „1 200 €“, „$1,200“, „£45.50“; [withCents] always shows the cents („45,00 €“)
String moneyText(num value, String currency, {bool withCents = false}) {
  final n = value / 100;
  final digits = !withCents && n == n.truncate() ? '${n.truncate()}' : n.toStringAsFixed(2);
  final sign = switch (currency) {
    'USD' => r'$',
    'GBP' => '£',
    _ => null,
  };
  if (sign == null) return '${_grouped(digits.replaceFirst('.', ','), '\u00a0')} €';
  final parts = digits.split('.');
  return '$sign${_grouped(parts.first, ',')}${parts.length > 1 ? '.${parts.last}' : ''}';
}

/// A typed price in dollars or pounds as cents, or null when it is not one plain sum (riik.js foreignCents)
int? foreignCents(String? text, String currency) {
  final marks = switch (currency) {
    'USD' => [RegExp(r'^usd|usd$', caseSensitive: false), RegExp(r'^(?:us)?\$|\$$', caseSensitive: false)],
    'GBP' => [RegExp(r'^gbp|gbp$', caseSensitive: false), RegExp(r'^£|£$')],
    _ => null,
  };
  if (marks == null) return null;
  final bare = marks.fold((text ?? '').trim(), (s, mark) => s.replaceFirst(mark, '').trim());
  if (!RegExp(r'^(?:\d+|\d{1,3}(?:,\d{3})+)(?:[.,]\d{1,2})?$').hasMatch(bare)) return null;
  final n = double.parse(bare.replaceAll(RegExp(r',(?=\d{3}(?:\D|$))'), '').replaceFirst(',', '.'));
  return n > 0 && n <= 10000 ? (n * 100).round() : null;
}

/// „14:30“ as the country reads it: „2:30 PM“ in the US, unchanged elsewhere. The stored and compared time stays „14:30“
String clockText(String time, String? country) {
  final m = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(time);
  if (country != 'US' || m == null) return time;
  final h = int.parse(m[1]!);
  return '${h % 12 == 0 ? 12 : h % 12}:${m[2]}\u00a0${h < 12 ? 'AM' : 'PM'}';
}

/// A day and its clock, both as the country writes them. A comma parts „December 11“ from „2:30 PM“ in the US, where the
/// day ends in a number
String dayAndClock(String day, String clock, String? country) =>
    '$day${country == 'US' && RegExp(r'\d$').hasMatch(day) ? ',' : ''} $clock';

/// Seven weekdays given from Monday, in the order the country's calendar shows them: from Sunday in the US
List<T> weekOrder<T>(List<T> days, String? country) => country == 'US' ? [days[6], ...days.take(6)] : days;

/// How many empty cells stand before a month whose first day is [weekday] (0 Sunday … 6 Saturday, as the web's Date)
int cellsBefore(int weekday, String? country) => country == 'US' ? weekday : (weekday + 6) % 7;
