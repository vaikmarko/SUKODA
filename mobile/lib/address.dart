/// A copy of functions/lib/aadress.js: the short form of an address that names a home on the desk and in the resident
/// app. The cases are functions/test/fixtures/short-address.json, read by haldus-core.test.js and address_test.dart.
library;

// A house number standing alone: „45“, „12B“, „5-3“, „12/2“. Five digits are a postal code („12618 Tallinn“).
final _houseNumber = RegExp(r'^\d{1,4}[A-Za-z]?(?:[-/]\d{1,4}[A-Za-z]?)?$');
final _digit = RegExp(r'\d');
// Brazil writes the neighbourhood after a spaced dash in the same part: „Rua Augusta, 1200 - Consolação“
final _spacedDash = RegExp(r'\s+-\s+');

/// The part before the first comma. Where that part has no number and the next part is only the house number, as
/// Spain and Brazil write it („Calle de Alcalá, 45, 2º“), the number stays with the street.
String shortAddress(String? address) {
  final parts = (address ?? '').split(',').map((s) => s.trim()).toList();
  final number = parts.length > 1 ? parts[1].split(_spacedDash).first : '';
  if (!_digit.hasMatch(parts[0]) && _houseNumber.hasMatch(number)) return '${parts[0]}, $number';
  return parts[0];
}
