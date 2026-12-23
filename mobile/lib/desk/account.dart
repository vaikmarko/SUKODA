import 'dart:math';

import '../dates.dart';
import '../riik.dart';
import 'calendar.dart';
import 'today.dart';

// today.dart keeps these private: JavaScript truthiness for the web's `a || b`
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
String _str(Object? v) => _truthy(v) ? '$v' : '';

/// JSON's Number.isInteger: 14 and 14.0 are whole numbers
int? _whole(Object? v) => v is int ? v : (v is double && v == v.roundToDouble() ? v.toInt() : null);

/// The catalogue rows a cleaner offers when nothing is saved (haldus.html availFormFrom), in the order Teenused ja
/// hinnad lists them (cleanerExtraRows, the same list)
const defaultOfferedExtras = [
  'windows', 'deep-clean', 'fridge-oven', 'appliance-care', 'linens', 'ironing', 'laundry', 'rugs', 'away-care', 'flowers', 'extra-clean',
];

/// A catalogue row's „Hinnas sees“ box (haldus.html:607): the clean is the visit itself and the client picks the flower
/// amount, so not on those two (the server drops them too, haldus-core.js sanitizeAvailability)
bool includable(Object? id) => id != 'extra-clean' && id != 'flowers';

/// Minu andmed's chips (haldus.html editableServices): the trade and its word
const editableServices = [
  ('cleaning', 'desk.svcSignCleaning'),
  ('handyman', 'desk.svcSignHandyman'),
  ('garden', 'desk.svcSignGarden'),
  ('childcare', 'desk.svcSignChildcare'),
  ('pets', 'desk.svcSignPets'),
];

/// Tööaeg's form, the web's availForm (haldus.html availFormFrom): the saved availability with its defaults. Tööaeg
/// edits the days, hours, limits, districts and price line; the rest goes back as it was saved, because the server
/// writes the whole availability and gives a missing field its default (haldus-core.js sanitizeAvailability; only
/// includedExtras stays as stored, availabilityUpdate).
class AvailForm {
  AvailForm.from(Object? saved) {
    final av = saved is Map ? saved : const {};
    leadDays = _whole(av['leadDays']) ?? 14;
    maxPerDay = _whole(av['maxPerDay']) ?? 4;
    final d = av['days'];
    days = d is List && d.isNotEmpty ? [for (final x in d) if (_whole(x) != null) _whole(x)!] : [1, 2, 3, 4, 5];
    final h = av['hours'];
    final ok = h is Map && _truthy(h['start']) && _truthy(h['end']);
    start = ok ? '${h['start']}' : '08:00';
    end = ok ? '${h['end']}' : '17:00';
    final ds = av['districts'];
    districtsText = ds is List ? ds.map(_str).join(', ') : '';
    priceNote = _str(av['priceNote']);
    bio = _str(av['bio']);
    openForNewClients = av['openForNewClients'] == true;
    final o = av['offeredExtras'];
    offeredExtras = o is List ? [for (final x in o) '$x'] : [...defaultOfferedExtras];
    final p = av['extraPrices'];
    extraPrices = p is Map ? {for (final e in p.entries) '${e.key}': e.value} : {};
    final i = av['includedExtras'];
    includedExtras = i is List ? [for (final x in i) '$x'] : [];
    final own = av['ownServices'];
    ownServices = own is List ? [for (final x in own) if (x is Map) {for (final e in x.entries) '${e.key}': e.value}] : [];
  }

  /// What Tööaeg does not edit: it sends these as the last load has them, not as the form opened
  static const serviceKeys = ['bio', 'openForNewClients', 'offeredExtras', 'extraPrices', 'includedExtras', 'ownServices'];

  /// What Teenused ja hinnad edits (osa 5b): it sends the rest as the last load has them
  static const priceKeys = ['offeredExtras', 'extraPrices', 'includedExtras', 'ownServices'];

  late int leadDays, maxPerDay;
  late List<int> days;
  late String start, end, districtsText, priceNote, bio;
  late bool openForNewClients;
  late List<String> offeredExtras, includedExtras;
  late Map<String, dynamic> extraPrices;
  late List<Map<String, dynamic>> ownServices;

  /// toggleWorkDay: a day on or off; the last one stays, and the days keep the week's order
  void toggleDay(int n) {
    if (days.contains(n)) {
      if (days.length > 1) days.remove(n);
    } else {
      days = [...days, n]..sort();
    }
  }

  /// toggleOfferedExtra (haldus.html:3429): a row taken off loses its „Hinnas sees“ tick, so it comes back unticked;
  /// its typed price stays in the form, as on the web. A row added goes last. New lists, so nothing else shares them
  void toggleExtra(String id) {
    if (offeredExtras.contains(id)) {
      offeredExtras = [for (final x in offeredExtras) if (x != id) x];
      includedExtras = [for (final x in includedExtras) if (x != id) x];
    } else {
      offeredExtras = [...offeredExtras, id];
    }
  }

  /// The „Hinnas sees“ box of a catalogue row, as the web's x-model on the array: ticked goes last
  void toggleIncluded(String id) =>
      includedExtras = includedExtras.contains(id) ? [for (final x in includedExtras) if (x != id) x] : [...includedExtras, id];

  /// addOwnService (haldus.html:3394): an empty row with an id the server takes (own-[a-z0-9]{4,16}, haldus-core.js)
  Map<String, dynamic> addOwn([Random? random]) {
    final r = random ?? Random();
    const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final row = <String, dynamic>{'id': 'own-${String.fromCharCodes([for (var i = 0; i < 8; i++) abc.codeUnitAt(r.nextInt(abc.length))])}', 'name': '', 'price': ''};
    ownServices = [...ownServices, row];
    return row;
  }

  /// The form in the web's shape, for the copy test
  Map<String, dynamic> toJson() => {
        'leadDays': leadDays,
        'maxPerDay': maxPerDay,
        'days': days,
        'hours': {'start': start, 'end': end},
        'districtsText': districtsText,
        'priceNote': priceNote,
        'bio': bio,
        'openForNewClients': openForNewClients,
        'offeredExtras': offeredExtras,
        'extraPrices': extraPrices,
        'includedExtras': includedExtras,
        'ownServices': ownServices,
      };

  /// saveAvailability's body: districts from the text by its commas, an own service with no name left out
  Map<String, dynamic> body() => {
        'leadDays': leadDays,
        'maxPerDay': maxPerDay,
        'days': days,
        'hours': {'start': start, 'end': end},
        'districts': [for (final s in districtsText.split(',')) if (s.trim().isNotEmpty) s.trim()],
        'priceNote': priceNote,
        'bio': bio,
        'openForNewClients': openForNewClients,
        'offeredExtras': offeredExtras,
        'extraPrices': extraPrices,
        'includedExtras': includedExtras,
        'ownServices': [for (final o in ownServices) if (_str(o['name']).trim().isNotEmpty) o],
      };
}

/// Minu andmed's form, the web's profileForm (haldus.html loadData)
class ProfileForm {
  ProfileForm.from(Object? provider) {
    final p = provider is Map ? provider : const {};
    name = _str(p['name']);
    businessName = _str(p['businessName']);
    phone = _str(p['phone']);
    city = _str(p['city']);
    notifyEmail = _str(p['notifyEmail']);
    // Only what the chips can show: a flowers service saved before it was dropped must not count as a choice
    final s = p['services'];
    final shown = [for (final id in s is List ? s : const []) if (editableServices.any((e) => e.$1 == id)) '$id'];
    services = shown.isEmpty ? ['cleaning'] : shown;
  }

  late String name, businessName, phone, city, notifyEmail;
  late List<String> services;

  /// toggleProfileService: on or off; the last one stays
  void toggle(String id) {
    if (services.contains(id)) {
      if (services.length > 1) services.remove(id);
    } else {
      services = [...services, id];
    }
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'businessName': businessName,
        'phone': phone,
        'city': city,
        'notifyEmail': notifyEmail,
        // A copy: after a 200 the sent body goes on the desk, and toggle takes a chip off this list in place
        'services': [...services],
      };
}

/// Konto (haldus.html 653–706) and its screens
extension Account on DeskView {
  /// Tööaeg as saved, as the web's availForm outside its own view (decision 8)
  AvailForm get savedWork => AvailForm.from(provider?['availability']);

  /// cleanerExtraRows (haldus.html:3425): the cleaner's catalogue rows in the web's order, those this desk's catalogue
  /// has. Flowers come only to a cleaner in Estonia (haldus.js GET me)
  List<Map<String, dynamic>> get cleanerExtraRows => [
        for (final id in defaultOfferedExtras) ...catalogue.where((s) => s['id'] == id).take(1),
      ];

  /// offeredRows (3390): the rows she offers, Koristus first, the price every home starts from
  List<Map<String, dynamic>> offeredRows(AvailForm f) {
    final rows = cleanerExtraRows.where((s) => f.offeredExtras.contains(s['id'])).toList();
    return [...rows.where((s) => s['id'] == 'extra-clean'), ...rows.where((s) => s['id'] != 'extra-clean')];
  }

  /// addableRows (3401): the rows she does not offer yet
  List<Map<String, dynamic>> addableRows(AvailForm f) => cleanerExtraRows.where((s) => !f.offeredExtras.contains(s['id'])).toList();

  /// svcHint (2272): the catalogue's price hint in the desk's language, else the Estonian
  String svcHint(Map s) {
    final key = 'priceHint${lang.substring(0, 1).toUpperCase()}${lang.substring(1)}';
    return _str(_truthy(s[key]) ? s[key] : s['priceHint']);
  }

  /// svcSumHint: the price field's example, the hint's sum alone („alates 35 €“ → „35 €“)
  String svcSumHint(Map s) => RegExp(r'\d+\s?€(/[hч])?').firstMatch(svcHint(s))?[0] ?? pricePh;

  List<Map<String, dynamic>> get myAwayPeriods => [
        for (final x in (provider?['awayPeriods'] as List?) ?? const []) if (x is Map<String, dynamic>) x,
      ];

  /// fmtDateShort in the desk's zone and language
  String fmtDateShort(Object? v) => _truthy(v) ? formatShort(v, lang, now: now, zone: zone, country: country) : '';

  /// The card's second line (haldus.html:658): the trade and the districts, for a cleaner only
  String get accountMeta =>
      isCleaningProvider ? [t('desk.svcSignCleaning'), savedWork.districtsText].where(_truthy).join(' · ') : '';

  /// Tööaeg's row side (673): the saved hours
  String get workSide {
    final w = savedWork;
    return '${clock(w.start)}–${clock(w.end)}';
  }

  /// Eemalolek's row side (694): each period short, its end after a dash
  String get awaySide => myAwayPeriods
      .map((ap) => fmtDateShort(ap['from']) + (_truthy(ap['to']) && ap['to'] != ap['from'] ? '–${fmtDateShort(ap['to'])}' : ''))
      .join(', ');

  /// A period's row on its screen (746): the dash between spaces
  String awayLine(Map<String, dynamic> ap) =>
      fmtDateShort(ap['from']) + (_truthy(ap['to']) && ap['to'] != ap['from'] ? ' – ${fmtDateShort(ap['to'])}' : '');

  /// allWeekdayChoices: the short label of calWeekdays, the whole name for a screen reader, in the order of the country's
  /// week. 1.1.2024 was a Monday.
  List<({int n, String label, String long})> get weekdayChoices {
    final labels = t('desk.calWeekdays').split(',');
    return [for (final n in weekOrder(const [1, 2, 3, 4, 5, 6, 7], country)) (n: n, label: labels[n - 1], long: weekdayName('2024-01-0$n', lang))];
  }
}
