import '../dates.dart';
import '../riik.dart';
import 'requests.dart';
import 'today.dart';

/// The rows of a home's profile in the order haldus.html homeProfileFields lists them, with their labels
const homeProfileFields = ['access', 'pets', 'allergies', 'flowerPreference', 'linens', 'towels', 'specialRequests'];
const _profileLabels = {
  'access': 'desk.access',
  'pets': 'desk.pets',
  'allergies': 'desk.allergies',
  'flowerPreference': 'desk.flowerPreference',
  'linens': 'desk.linens',
  'towels': 'desk.towels',
  'specialRequests': 'desk.specialRequests',
};

// today.dart, requests.dart and calendar.dart keep these private: JavaScript truthiness for the web's `a || b`
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
String _str(Object? v) => _truthy(v) ? '$v' : '';
String _two(int n) => n.toString().padLeft(2, '0');
List<Map<String, dynamic>> _maps(Object? v) => v is List ? [for (final x in v) if (x is Map<String, dynamic>) x] : const [];

/// JavaScript's toISOString, which nextVisitFor compares the visit's start with as text
String _isoOf(DateTime at) {
  final u = at.toUtc();
  return '${u.year.toString().padLeft(4, '0')}-${_two(u.month)}-${_two(u.day)}T${_two(u.hour)}:${_two(u.minute)}:'
      '${_two(u.second)}.${u.millisecond.toString().padLeft(3, '0')}Z';
}

const _freqKeys = {'weekly': 'desk.schedWeek', 'biweekly': 'desk.schedTwo', 'monthly': 'desk.schedMonth'};
const _roleKeys = {
  'warranty': 'desk.routeWarranty',
  'handyman': 'desk.roleHandyman',
  'childcare': 'desk.roleChildcare',
  'pets': 'desk.rolePets',
  'building': 'desk.roleBuilding',
  'garden': 'desk.roleGarden',
  'cleaning': 'desk.roleCleaning',
};

/// One month of a home's invoice (haldus.html homeInvoice)
class InvoiceBlock {
  const InvoiceBlock(this.month, this.cents, this.lines);
  final String month;
  final Object? cents;
  final List<Map<String, dynamic>> lines;
}

/// Kodud, a home's card and the invite link: haldus.html's methods and template conditions with the same names,
/// pinned to the page by functions/test/fixtures/desk-homes.json (functions/test/toolaud-kopia.test.js and
/// mobile/test/homes_test.dart). Plan: docs/plaanid/2026-12-10-mobiilirakendus.md, osa 4b.
extension Homes on DeskView {
  /// filteredCustomers: the name or the address holds the search, whatever the case; spaces around it do not count
  List<Map<String, dynamic>> filteredCustomers(String search) {
    final q = search.trim().toLowerCase();
    return customers
        .where((c) => q.isEmpty || _str(c['name']).toLowerCase().contains(q) || _str(c['address']).toLowerCase().contains(q))
        .toList();
  }

  /// The line under an empty list: the search found nothing, or there is no home yet
  String homesEmptyLine(String search) => t(search.isNotEmpty ? 'desk.homesNoMatch' : 'desk.homesEmpty');

  String? get inviteUrl => _truthy(provider?['inviteUrl']) ? '${provider!['inviteUrl']}' : null;
  String get inviteCode => _str(provider?['inviteCode']);

  /// The invite link as the page shows it, without its scheme
  String linkText(String? url) => (url ?? '').replaceFirst(RegExp(r'^https?://'), '');

  Map<String, dynamic>? customer(Object? id) => customers.where((c) => c['id'] == id).firstOrNull;

  /// customerUpcoming: a home's visits still to come, by their start
  List<Map<String, dynamic>> customerUpcoming(Object? orderId) {
    final iso = _isoOf(now);
    final rows = liveBookings.where((b) => b['orderId'] == orderId && '${b['scheduledAt']}'.compareTo(iso) > 0).indexed.toList()
      ..sort((a, b) {
        final c = '${a.$2['scheduledAt']}'.compareTo('${b.$2['scheduledAt']}');
        return c != 0 ? c : a.$1 - b.$1;
      });
    return [for (final r in rows) r.$2];
  }

  Map<String, dynamic>? nextVisitFor(Object? orderId) => customerUpcoming(orderId).firstOrNull;

  String roleLabel(Object? role) => _roleKeys[role] == null ? '' : t(_roleKeys[role]!);

  /// listDate: „2. detsember“, the year only when it is not this year
  String listDate(Object? v) => _truthy(v) ? formatRecord(v, lang, year: 'auto', now: now, zone: zone, country: country) : '';

  /// awayLabel: away today, or from a day at most 14 days ahead
  String awayLabel(Map<String, dynamic> c) {
    final ps = _maps(c['awayPeriods']);
    if (ps.isEmpty) return '';
    final today = todayStr;
    double? daysTo(Object? from) {
      final a = DateTime.tryParse('${from}T00:00:00Z'), b = DateTime.tryParse('${today}T00:00:00Z');
      return a == null || b == null ? null : a.difference(b).inHours / 24;
    }

    final p = ps.where((x) => '${x['from']}'.compareTo(today) <= 0 && today.compareTo('${x['to']}') <= 0).firstOrNull ??
        ps.where((x) => '${x['from']}'.compareTo(today) > 0 && (daysTo(x['from']) ?? 99) <= 14).firstOrNull;
    if (p == null) return '';
    return t('desk.awayRange', {'range': listDate(p['from']) + (p['to'] != p['from'] ? ' – ${listDate(p['to'])}' : '')});
  }

  /// homeWhen: the second line of a home's row, the next visit or the rhythm, then ended and away
  String homeWhen(Map<String, dynamic> c) {
    final parts = <String>[];
    final role = c['role'];
    if (_truthy(role) && role != 'cleaning') parts.add(roleLabel(role));
    final next = nextVisitFor(c['id']);
    final s = c['schedule'];
    final freqKey = c['status'] == 'paid' && s is Map && s['active'] != false ? _freqKeys[s['frequency']] : null;
    if (next != null) {
      parts.add(whenMid('${next['scheduledAt']}'));
    } else if (freqKey != null) {
      parts.add(t(freqKey).toLowerCase());
    } else if (role == 'cleaning' && c['status'] == 'paid') {
      parts.add(t('desk.needsTime'));
    }
    if (c['status'] != 'paid') parts.add(t('desk.archived'));
    final away = awayLabel(c);
    if (away.isNotEmpty) parts.add(away);
    return capFirst(parts.where((p) => p.isNotEmpty).join(' · '));
  }

  /// clientSource: the developer's project and name, else her own client or one SUKODA sent
  String clientSource(Map<String, dynamic> c) {
    final brand = c['brand'];
    if (_truthy(brand) && brand is Map) {
      final s = [brand['project'], brand['name']].where(_truthy).join(' · ');
      return s.isNotEmpty ? s : t('desk.sukodaClient');
    }
    return _truthy(c['ownHome']) ? t('desk.ownClient') : t('desk.sukodaClient');
  }

  String sizeLabel(Object? s) {
    const keys = {'small': 'desk.sizeSmall', 'medium': 'desk.sizeMed', 'large': 'desk.sizeLarge'};
    return keys[s] != null ? t(keys[s]!) : _str(s);
  }

  /// The status line of the card
  String statusText(Map<String, dynamic> c) =>
      c['status'] != 'paid' ? t('desk.clientEnded') : (_truthy(c['pausedAt']) ? t('desk.clientPaused') : t('desk.clientActive'));

  /// scheduleLabel: „Iga 2 nädala tagant, teisipäev kell 10:00 · 180 min · 60 €“
  String scheduleLabel(Object? s) {
    if (s is! Map || s['active'] == false) return t('desk.noSchedule');
    final freqKey = _freqKeys[s['frequency']];
    final f = freqKey != null ? t(freqKey) : _str(s['frequency']);
    final anchor = _str(s['anchorDate']);
    final y = int.tryParse(anchor.split('-').first) ?? 0;
    final dow = y != 0 && RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(anchor) ? weekdayName(anchor, lang) : '';
    final base = '$f, $dow ${t('desk.atTime')} ${clock('${s['time'] ?? ''}')} · ${s['durationMin'] ?? ''} ${t('desk.minutes')}';
    return _truthy(s['price']) ? '$base · ${s['price']}' : base;
  }

  bool inEstonia(Object? country) => country == null || country == 'EE';

  bool hasHomeProfile(Map<String, dynamic> c) {
    final hp = c['homeProfile'];
    return hp is Map && hp.values.any(_truthy);
  }

  /// visibleHomeProfileFields: never the door code; another trade sees only pets, allergies and wishes; flowers are
  /// an Estonian service
  List<String> visibleHomeProfileFields(Map<String, dynamic> c) {
    final role = _truthy(c['role']) ? c['role'] : 'cleaning';
    final fields = role == 'cleaning'
        ? homeProfileFields
        : homeProfileFields.where((k) => const ['pets', 'allergies', 'specialRequests'].contains(k));
    return fields.where((k) => k != 'access' && (k != 'flowerPreference' || inEstonia(c['country']))).toList();
  }

  /// The profile rows the card shows: the visible fields that hold something
  List<(String, String)> profileRows(Map<String, dynamic> c) {
    final hp = c['homeProfile'];
    if (hp is! Map) return const [];
    return [for (final k in visibleHomeProfileFields(c)) if (_truthy(hp[k])) (t(_profileLabels[k]!), '${hp[k]}')];
  }

  String rhythmLine(Map<String, dynamic> c) => [for (final it in _maps(c['maintenance'])) maintName(it)].join(', ');

  String awayLine(Map<String, dynamic> c) {
    final ps = _maps(c['awayPeriods']);
    if (ps.isEmpty) return t('desk.noAway');
    return ps.map((p) => recordDate(_str(p['from'])) + (p['to'] != p['from'] ? ' – ${recordDate(_str(p['to']))}' : '')).join(', ');
  }

  String contactsLine(Map<String, dynamic> c) => [
        c['email'],
        for (final ct in _maps(c['contacts'])) if (ct['notify'] != false) _truthy(ct['name']) ? ct['name'] : ct['email'],
      ].where(_truthy).join(', ');

  // The card's blocks, as the page's x-show conditions
  bool homeRows(Map<String, dynamic> c) => _truthy(c['canEditHome']);
  bool scheduleRows(Map<String, dynamic> c) => _truthy(c['canEditHome']) && c['status'] == 'paid';
  bool canAddVisit(Map<String, dynamic> c) => c['status'] == 'paid';
  bool canResend(Map<String, dynamic> c) => c['source'] == 'manual' && _truthy(c['canEditHome']);
  bool canEnd(Map<String, dynamic> c) => c['status'] == 'paid' && (c['source'] == 'manual' || !_truthy(c['canEditHome']));

  List<InvoiceBlock> homeInvoice(Object? orderId) {
    final inv = me['invoice'];
    return [
      for (final block in _maps(inv is Map ? inv['months'] : null))
        for (final home in _maps(block['homes']).where((h) => h['orderId'] == orderId).take(1))
          InvoiceBlock('${block['month']}', home['cents'], _maps(home['lines'])),
    ];
  }

  String invoiceMonthLabel(String month) => month.length < 7 ? '' : monthYear(month, lang);

  /// sumLabel: „120,00 €“
  String sumLabel(Object? cents) {
    final n = cents is num ? cents : num.tryParse('$cents') ?? 0;
    return moneyText(n, currency, withCents: true);
  }

  /// A month with no sum: „Hinnas sees“ when every line is in her price, otherwise the price is still to agree
  String sumWord(InvoiceBlock b) =>
      t(b.lines.isNotEmpty && b.lines.every((l) => _truthy(l['included'])) ? 'desk.includedPrice' : 'desk.agreedPrice');

  String invoiceSum(InvoiceBlock b) => _truthy(b.cents) ? sumLabel(b.cents) : sumWord(b);

  /// invoiceLine: „2. detsember · Koristus · 60 €“
  String invoiceLine(Map<String, dynamic> line) {
    final name = nameOf(line).isNotEmpty ? nameOf(line) : t('desk.svcSignCleaning');
    final price = _truthy(line['cents'])
        ? (_truthy(line['price']) ? '${line['price']}' : sumLabel(line['cents']))
        : t(_truthy(line['included']) ? 'desk.includedPrice' : 'desk.agreedPrice');
    return [listDate(line['at']), name, price].where((s) => s.isNotEmpty).join(' · ');
  }
}
