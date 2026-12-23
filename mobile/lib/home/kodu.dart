import 'package:flutter/widgets.dart' show StringCharacters;

import '../address.dart';
import '../dates.dart' hide formatTime;
import '../dates.dart' as dates show formatTime;
import '../desk/today.dart' show Tr;
import '../et_name.dart';
import '../riik.dart';

/// JavaScript truthiness, for the web's `a || b`.
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));

/// The web's String(v || '').
String _str(Object? v) => _truthy(v) ? '$v' : '';
List<Map<String, dynamic>> _maps(Object? v) => v is List ? [for (final x in v) if (x is Map<String, dynamic>) x] : const [];
Map<String, dynamic> _map(Object? v) => v is Map<String, dynamic> ? v : const {};

/// A cut can end inside an emoji: its half would not store, so it goes
String wholeText(String text) {
  if (text.isEmpty) return text;
  final last = text.codeUnitAt(text.length - 1);
  return last >= 0xD800 && last <= 0xDBFF ? text.substring(0, text.length - 1).trimRight() : text;
}

// minu.html errText's list: a sentence with any of these is technical, or one of the server's English defaults. Longer
// than the desk's (today.dart _technical): the resident page also hides „failed“ and the request handlers' defaults.
final _technical = RegExp(
  r'exception|firestore|undefined|token|unauthorized|forbidden|server error|too many requests|not found|'
  r'method not allowed|failed|inactive home|invalid category|invalid preferreddate|unknown service|unknown action',
  caseSensitive: false,
);

/// minu.html failText through errText: the server's sentence in the page's language, or as it is when short and plain;
/// otherwise `fallback`, and errMany for a 429 without its own sentence
String homeErrText(Object? data, int status, String lang, Tr t, String fallback) {
  final e = data is Map ? data['error'] : null;
  final fb = status == 429 ? t('home.errMany') : fallback;
  if (e is Map) {
    for (final v in [e[lang], e['et']]) {
      if (_truthy(v)) return '$v';
    }
    return fb;
  }
  if (e is String && e.isNotEmpty && e.length < 200 && !_technical.hasMatch(e)) return e;
  return fb;
}

/// kodu.js FAILED_SUB: a subscription the bank did not pay
const _failedSub = {'past_due', 'unpaid', 'incomplete', 'incomplete_expired'};

/// One card of Kodu (kodu.js pickNextThing's answer). `action2`, `kind2` and `away` are null where the web's object has
/// no such key.
class NextThing {
  const NextThing({
    required this.kind,
    this.refId = '',
    this.pending = false,
    required this.eyebrow,
    required this.title,
    required this.body,
    required this.action,
    this.action2,
    this.kind2,
    this.away,
    this.thenLine = '',
  });

  final String kind, refId, eyebrow, title, body, action, thenLine;
  final bool pending;
  final String? action2, kind2;
  final bool? away;

  Map<String, dynamic> toJson() => {
    'kind': kind,
    'refId': refId,
    'pending': pending,
    'eyebrow': eyebrow,
    'title': title,
    'body': body,
    if (away != null) 'away': away,
    'action': action,
    if (action2 != null) 'action2': action2,
    if (kind2 != null) 'kind2': kind2,
    'thenLine': thenLine,
  };
}

/// The resident's Kodu and Ajad: minu.html's methods and kodu.js's pickNextThing under their own names, over GET /api/me
/// and GET /api/me/extras at one moment. functions/test/kodu-kopia.test.js runs functions/test/fixtures/kodu-next.json
/// on the page and mobile/test/kodu_test.dart on these, so a web change the app misses turns the Node test red
/// (plan osa 6a).
class HomeView {
  HomeView({required this.me, required this.extras, required this.lang, required this.now, required this.t})
    : zone = knownZone(_str(_map(me['order'])['timeZone']));

  /// GET /api/me: viewer, order, bookings
  final Map<String, dynamic> me;

  /// GET /api/me/extras; null until it has come (the web's extrasLoaded false)
  final Map<String, dynamic>? extras;
  final String lang;
  final DateTime now;
  final Tr t;

  /// The home's zone (loadProfile's useZone): every day and clock is read in it
  final String zone;

  bool get extrasLoaded => extras != null;
  Map<String, dynamic> get order => _map(me['order']);
  Map<String, dynamic> get viewer => _map(me['viewer']);
  late final List<Map<String, dynamic>> bookings = _maps(me['bookings']);
  late final List<Map<String, dynamic>> requests = _maps(extras?['requests']);
  late final List<Map<String, dynamic>> away = _maps(extras?['away']);

  /// The web's new Date().toISOString(): the lists compare ISO strings
  late final String _nowIso = DateTime.fromMillisecondsSinceEpoch(now.millisecondsSinceEpoch, isUtc: true).toIso8601String();

  // ---- minu.html getters ----

  List<String?> get pendingRescheduleIds => [for (final r in pendingReschedules) r['targetBookingId'] as String?];
  List<Map<String, dynamic>> get pendingReschedules =>
      [for (final r in requests) if (r['type'] == 'reschedule' && r['status'] == 'requested') r];

  bool get hasCleaner => _truthy(order['provider']) || _truthy(extras?['provider']);
  bool get showProvider => extras?['showProvider'] == true;
  bool get homeInEstonia => order['country'] == null || order['country'] == 'EE';

  /// The order's developer brand with the extras' over it
  Map<String, dynamic>? get brand {
    final a = order['brand'], b = extras?['brand'];
    return _truthy(a) || _truthy(b) ? {..._map(a), ..._map(b)} : null;
  }

  bool isNotCovered(Map<String, dynamic>? r) =>
      r != null && r['status'] == 'declined' && (r['outcome'] == 'not_covered' || (!_truthy(r['outcome']) && r['kind'] == 'issue'));

  late final List<Map<String, dynamic>> upcomingBookings = () {
    final ids = pendingRescheduleIds;
    final list = [
      for (final b in bookings)
        if ((b['status'] == 'confirmed' || b['status'] == 'scheduled') &&
            b['scheduledAt'] is String &&
            (b['scheduledAt'] as String).compareTo(_nowIso) > 0 &&
            !ids.contains(b['id']))
          b,
    ];
    return list..sort((a, b) => (a['scheduledAt'] as String).compareTo(b['scheduledAt'] as String));
  }();

  late final List<Map<String, dynamic>> pastBookings = () {
    bool ahead(Map<String, dynamic> b) => b['scheduledAt'] is String && (b['scheduledAt'] as String).compareTo(_nowIso) > 0;
    bool due(Map<String, dynamic> b) => b['scheduledAt'] is String && (b['scheduledAt'] as String).compareTo(_nowIso) <= 0;
    final list = [
      for (final b in bookings)
        if ((due(b) || b['status'] == 'completed' || b['status'] == 'cancelled') && !(b['status'] == 'cancelled' && ahead(b))) b,
    ];
    // The web's `a < b ? 1 : -1` never says equal: V8 sorts a list this short by insertion, so visits at the same
    // moment come last-first
    final order = [for (var i = 0; i < list.length; i++) i];
    order.sort((x, y) {
      final c = _str(list[y]['scheduledAt']).compareTo(_str(list[x]['scheduledAt']));
      return c != 0 ? c : y.compareTo(x);
    });
    return [for (final i in order) list[i]];
  }();

  /// The most recent visit that actually happened
  Map<String, dynamic>? get lastVisit => pastBookings.where((b) => b['status'] != 'cancelled').firstOrNull;

  /// The street and house number; a home with no address keeps the first name, so the title is never empty
  String homeTitle() {
    final address = _str(_truthy(order['customerAddress']) ? order['customerAddress'] : order['address']).trim();
    if (address.isNotEmpty) return shortAddress(address);
    final raw = _truthy(viewer['name']) ? viewer['name'] : order['customerName'];
    final name = _str(raw).trim().split(RegExp(r'\s+')).first;
    return name.isNotEmpty ? t('home.hello') + name : t('home.tabKodu');
  }

  /// The confirmed next visit. A time still waiting for a yes stays on the plain card.
  Map<String, dynamic>? homeVisit() {
    final n = nextThing;
    if (n.kind != 'visit' || n.pending) return null;
    return upcomingBookings.where((b) => b['id'] == n.refId).firstOrNull;
  }

  String cleanerFirst(Map<String, dynamic>? b) {
    final name = _truthy(b?['providerName']) ? b!['providerName'] : _map(order['provider'])['name'];
    return _str(name).trim().split(RegExp(r'\s+')).first;
  }

  String visitLabel(Map<String, dynamic>? b) =>
      b?['kind'] == 'extra' && _truthy(b?['serviceName']) ? '${b!['serviceName']}' : t('home.cleaning');

  // ---- minu.html dates, in the home's zone ----

  /// „teisipäev, 8. detsember“, the year only when it is not this year
  String formatDate(Object? iso) => _truthy(iso) ? formatLongDate(iso, lang, now: now, zone: zone) : '';

  /// The visit card's line: the weekday and the day with a capital, never the year
  String homeWeekdayDate(Object? iso) =>
      _truthy(iso) ? _capFirst(formatLongDate(iso, lang, year: false, now: now, zone: zone)) : '';

  /// The home's country, for its clock
  String? get country => order['country'] as String?;

  String clock(String time) => clockText(time, country);

  String formatTime(Object? iso) {
    final at = toDate(iso);
    return at == null ? '' : clock(dates.formatTime(at, zone));
  }

  /// Upcoming: „homme 10:00“, „R 11. detsember 14:00“; once the day has passed, „2. detsember 14:32“. `time: false`
  /// leaves the clock out (minu.html:2027)
  String whenMid(Object? v, [bool? time]) {
    final at = toDate(v);
    if (at == null) return '';
    final day = v is String && v.length == 10 ? v : getDateString(at, zone);
    if (day.compareTo(getDateString(now, zone)) >= 0) return formatUpcoming(v, lang, time: time, now: now, zone: zone, country: country);
    return formatRecord(v, lang, year: 'auto', clock: time != false, now: now, zone: zone, country: country);
  }

  String whenLine(Object? v, [bool? time]) => _capFirst(whenMid(v, time));

  // ---- osa 6c: „Muuda aega“ ----

  /// minu.html minRequestDate: the home's tomorrow, the earliest day a new time can be asked for
  String get minRequestDate => shiftDateString(getDateString(now, zone), 1);

  /// openPropose (minu.html:1520–1532): the visit's day in the home, or tomorrow for a visit before it, and its clock
  ({String date, String time}) newTimeStart(Map<String, dynamic> b) {
    final at = toDate(b['scheduledAt']);
    final day = at == null ? '' : getDateString(at, zone);
    final min = minRequestDate;
    return (date: day.isNotEmpty && day.compareTo(min) >= 0 ? day : min, time: at == null ? '' : dates.formatTime(at, zone));
  }

  /// The visit's own time is not a new time: asking for it would only cancel the visit
  bool isOwnTime(Map<String, dynamic> b, String date, String time) {
    final at = toDate(b['scheduledAt']);
    return at != null && getDateString(at, zone) == date && dates.formatTime(at, zone) == time;
  }

  /// The line over the fields (minu.html:2587): „Täna 16:00 jääb ära.“
  String newTimeLine(Map<String, dynamic> b) => whenLine(b['scheduledAt']) + t('home.dropsAway');

  /// A day the family picked, as the desk writes a day: „12. detsember“. A calendar day, so it is read at noon UTC: in
  /// the home's zone a home east of UTC+12 (Auckland in summer) would show the day after. „This year“ is the home's
  /// year, also on New Year's Eve in New York and New Year's morning in Auckland.
  String pickedDay(String day) =>
      formatRecord(day, lang, year: 'auto', now: DateTime.parse('${getDateString(now, zone)}T12:00:00Z'), zone: 'UTC');

  /// A record: „14. märts 2026“
  String listDate(Object? v) => _truthy(v) ? formatRecord(v, lang, year: 'auto', now: now, zone: zone) : '';

  String awayRange(Map<String, dynamic> p) =>
      listDate(p['from']) + (_truthy(p['to']) && p['to'] != p['from'] ? ' – ${listDate(p['to'])}' : '');

  // ---- osa 7c: Olen eemal ----

  /// The Konto row's side (minu.html awayRowValue): the periods the extras hold, or „Lisa kuupäevad“
  String get awayRowValue => away.isEmpty ? t('home.awayAddDates') : away.map(awayRange).join(', ');

  /// The home's today (minu.html todayStr): the first day either calendar offers
  String get todayStr => getDateString(now, zone);

  /// The longest period the server takes (extras.maxAwayDays, haldus-core MAX_AWAY_DAYS): the end's calendar stops there
  int get maxAwayDays => extras?['maxAwayDays'] is num ? (extras!['maxAwayDays'] as num).toInt() : 180;

  /// presetAwayMonth: „See kuu“ (0) is today to the month's last day, „Järgmine kuu“ (1) the whole next month; the
  /// month is the home's, as Date.UTC counts it past December
  ({String from, String to}) awayPreset(int offset) {
    final today = todayStr;
    final y = int.parse(today.substring(0, 4)), m = int.parse(today.substring(5, 7));
    String iso(DateTime d) => d.toIso8601String().substring(0, 10);
    return (from: offset == 0 ? today : iso(DateTime.utc(y, m + offset, 1)), to: iso(DateTime.utc(y, m + offset + 1, 0)));
  }

  /// addAway's sentence: how many cleans the period cancelled, then the visits it kept (an extra, a partner's) with
  /// their day and clock
  String awaySavedText(Map<String, dynamic> data) {
    final n = data['cancelled'] is List ? (data['cancelled'] as List).length : 0;
    final kept = _maps(data['kept']);
    final said = n == 0 ? t('home.awaySavedNone') : n == 1 ? t('home.awaySavedOne') : t('home.awaySavedMany', {'n': '$n'});
    if (kept.isEmpty) return said;
    return '$said ${t('home.awayKept', {'list': kept.map((b) => '${visitLabel(b)} ${whenMid(b['scheduledAt'])}').join(', ')})}';
  }

  /// removeAway's sentence, with „back on the schedule“ when the server brought visits back
  String awayRemovedText(Map<String, dynamic> data) =>
      t('home.awayRemoved') + ((num.tryParse('${data['restored']}') ?? 0) > 0 ? ' ${t('home.awayRestored')}' : '');

  /// The body of POST /api/me/away, as addAway sends it (minu.html:571): an empty end is the start. The note is trimmed
  /// and kept to the server's 300 UTF-16 units, its last sign whole, so the mail has no broken half of an emoji
  static Map<String, dynamic> awayBody(String from, String to, String note) {
    final text = note.trim();
    return {'from': from, 'to': to.isEmpty ? from : to, 'note': wholeText(text.length > 300 ? text.substring(0, 300) : text)};
  }

  String askedLabel(Map<String, dynamic>? request) => _capFirst(_askedWhen(request));

  // ---- minu.html markup ----

  bool get titleShown => nextThing.kind != 'loading';
  bool get nextShown => homeVisit() == null && nextThing.kind != 'loading';
  bool get calendarShown =>
      nextThing.kind != 'loading' &&
      nextThing.kind != 'away' &&
      !(nextThing.kind == 'visit' && nextThing.pending) &&
      (upcomingBookings.isNotEmpty || pastBookings.isNotEmpty);
  /// „Avarii 24h“: the developer's number, which only the extras' brand carries
  String get emergencyPhone => _str(brand?['emergencyPhone']);
  /// Its call link as the web writes it (minu.html:2248): the number without spaces
  String get emergencyHref => emergencyPhone.isEmpty ? '' : 'tel:${emergencyPhone.replaceAll(RegExp(r'\s+'), '')}';
  String get pendingLine => '${t('home.pendingTitle')}. ${t('home.pendingDroppedShort')}';
  bool get timesEmpty => upcomingBookings.isEmpty && pendingReschedules.isEmpty;
  String bookingMeta(Map<String, dynamic> b) => [visitLabel(b), _str(b['price'])].where((s) => s.isNotEmpty).join(' · ');

  // ---- the thread (minu.html 1226–1240, 1507–1512, 1410, 1439 and its dialog 2516–2570; osa 6b) ----

  /// threadMessages: the messages with a text; a thread without any shows the wish's note and the specialist's message
  List<Map<String, dynamic>> threadMessages(Map<String, dynamic>? r) {
    if (r == null) return const [];
    final msgs = [for (final m in _maps(r['messages'])) if (_truthy(m['text'])) m];
    if (msgs.isNotEmpty) return msgs;
    final answered = [r['answeredAt'], r['confirmedAt'], r['completedAt'], r['declinedAt']].where(_truthy);
    return [
      if (_truthy(r['note'])) {'id': 'note', 'by': 'client', 'name': _str(r['customerName']), 'text': r['note'], 'at': r['createdAt']},
      if (_truthy(r['providerMessage']))
        {'id': 'pm', 'by': 'provider', 'name': _str(r['providerName']), 'text': r['providerMessage'], 'at': answered.isEmpty ? null : answered.first},
    ];
  }

  static const _statusKeys = {
    'requested': 'home.statusRequested',
    'confirmed': 'home.statusConfirmed',
    'completed': 'home.statusCompleted',
    'answered': 'home.statusAnswered',
    'declined': 'home.statusDeclined',
    'cancelled': 'home.statusCancelled',
  };

  /// requestStatusLabel: a declined issue with no outcome was reviewed, as one declined not_covered
  String requestStatusLabel(Map<String, dynamic>? r) {
    final status = r?['status'];
    if (status == 'declined' && r != null && (r['outcome'] == 'not_covered' || (!_truthy(r['outcome']) && r['kind'] == 'issue'))) {
      return t('home.statusReviewed');
    }
    // A new time that was confirmed is confirmed: the visit itself is still to come
    if (status == 'completed' && r?['type'] == 'reschedule') return t('home.statusConfirmed');
    final key = _statusKeys[status];
    return key != null ? t(key) : _str(status);
  }

  /// shortName: „Arco Vara järelteenindus“ → „Arco Vara“, „Kodulahe Haldus · tehnik“ → „Kodulahe Haldus“
  static String shortName(Object? name) {
    final first = _str(name).split(' · ').first.trim();
    final words = first.split(RegExp(r'\s+'));
    return words.length > 2 ? words.take(2).join(' ') : first;
  }

  // ---- osa 6d: a note to the housekeeper (minu.html:723–737, 1243–1275, 1327, 1449–1460, 2227–2241, 2303) ----

  /// Kodu's card under the next thing: the last visit that happened, to leave feedback on
  bool get showLastVisit => lastVisit != null && nextThing.kind != 'loading';

  /// Kodu's „Kirjuta Kristile“: the housekeeper of the next visit, else the home's
  bool get showWriteTo => cleanerFirst(homeVisit()).isNotEmpty && nextThing.kind != 'loading';

  /// The last visit's line: „2. detsember · Jäta tagasiside“ (homeDay is listDate)
  String lastVisitLine(Map<String, dynamic> b) => '${listDate(b['scheduledAt'])} · ${t('home.feedbackShort')}';

  /// cleanerTo: the first name in the Estonian allative; the other languages keep it as written
  String cleanerTo() {
    final visit = cleanerFirst(homeVisit()), name = visit.isNotEmpty ? visit : cleanerFirst(null);
    return name.isEmpty || lang != 'et' ? name : etAllative(name);
  }

  /// Ajad's „Tagasiside“ on a done visit: not on a cancelled one, and only where the home has a housekeeper
  bool canLeaveFeedback(Map<String, dynamic> b) => b['status'] != 'cancelled' && hasCleaner;

  /// recordDate: „8. detsember 2026“, always with the year, in the home's zone
  String recordDate(Object? v) => _truthy(v) ? formatRecord(v, lang, now: now, zone: zone) : '';

  /// A category the server marks unorderable has no one for it: with no housekeeper, a note is only interest
  bool isOrderable(String category) {
    final c = _maps(extras?['categories']).where((x) => x['id'] == category).firstOrNull;
    return c == null || c['orderable'] != false;
  }

  String partnerNameFor(String category) =>
      _str(_maps(extras?['categories']).where((x) => x['id'] == category).firstOrNull?['partnerName']);

  String get providerFace {
    final provider = _map(extras?['provider'])['name'], own = _map(order['provider'])['name'];
    final partners = _maps(extras?['partners']);
    return shortName(_truthy(provider) ? provider : (_truthy(own) ? own : (partners.isEmpty ? '' : partners.first['name'])));
  }

  /// The note screen's eyebrow: „Sõnum“, and the partner's short name where the home sees its partners
  String get noteEyebrow {
    final partner = showProvider ? partnerNameFor('cleaning') : '';
    return t('home.nounMessage') + (partner.isNotEmpty ? ' · ${shortName(partner)}' : '');
  }

  /// Feedback on a visit, or a plain message to the housekeeper
  String noteTitle(Map<String, dynamic>? visit) => t(visit != null ? 'home.feedbackTitle' : 'home.cleanerMsgTitle');

  String noteLead(Map<String, dynamic>? visit) => _truthy(visit?['scheduledAt'])
      ? '${t('home.feedbackVisitRef', {'date': listDate(visit!['scheduledAt'])})}. ${t('home.feedbackLead')}'
      : t(visit != null ? 'home.feedbackLead' : 'home.msgLead');

  /// The field's example: feedback on the visit, or something to pass on
  String notePlaceholder(Map<String, dynamic>? visit) => t(visit != null ? 'home.phCleaningNote' : 'home.phMessage');

  /// „Saada sõnum“; with no housekeeper „Soovin seda“
  String get noteButton =>
      isOrderable('cleaning') ? t('home.sendNoun', {'noun': t('home.nounMessage').toLowerCase()}) : t('home.wantThis');

  /// Empty where the lead already says who answers and where
  String get noteFoot => isOrderable('cleaning') ? '' : t('home.footInterest');

  /// The note as the server keeps it (haldus.js `str(note, 500)`): the visit's day as a tag (minu.html:1454), the text
  /// trimmed, 500 UTF-16 units with no half emoji, and trimmed again, so the server's own trim leaves it as it is
  String noteText(Map<String, dynamic>? visit, String raw) {
    final full = ((_truthy(visit?['scheduledAt']) ? '[${recordDate(visit!['scheduledAt'])}] ' : '') + raw.trim()).trim();
    return wholeText((full.length > 500 ? full.substring(0, 500) : full).trim()).trim();
  }

  /// The body of POST /api/me/requests for a note, as submitRequest sends it (minu.html:1461–1468)
  static Map<String, dynamic> noteBody(String note) =>
      {'serviceId': 'cleaning-note', 'preferredDate': null, 'timeWindow': 'any', 'note': note, 'access': '', 'urgent': false};

  /// The web's requestNoteTooShort: under five characters once trimmed
  static bool noteShort(String text) => text.trim().length < 5;

  /// requestDoneBody for a question: who answers, where the home sees its partners
  String noteDoneBody(Object? providerName) {
    final named = showProvider ? shortName(providerName) : '';
    final name = named.isNotEmpty || !showProvider ? named : providerFace;
    return name.isNotEmpty ? t('home.questionNamed', {'name': name}) : t('home.questionIn');
  }

  /// partnerDot: the colour class of the wish's category; the screen draws the token it names
  static String partnerDot(Object? category) => switch (category) {
    'cleaning' => 'bg-black',
    'warranty' => 'bg-accent',
    'handyman' => 'bg-muted',
    _ => 'bg-muted-light',
  };

  /// formatMsgTime: „2. detsember 14:32“
  String formatMsgTime(Object? iso) => _truthy(iso) ? formatRecord(iso, lang, year: 'auto', clock: true, now: now, zone: zone, country: country) : '';

  bool canReplyTo(Map<String, dynamic>? r) => r != null && r['status'] != 'cancelled';
  /// A declined wish can be put away too („Peida“): it stood first on Kodu with no way off it. One paid by card stays
  /// until it is agreed in the thread what happens to the money
  bool canWithdraw(Map<String, dynamic>? r) => r?['status'] == 'requested' || (r?['status'] == 'declined' && r?['paid'] != true);

  /// The dialog's eyebrow: the status and, where the specialist is shown, her short name
  String threadEyebrow(Map<String, dynamic> r) =>
      requestStatusLabel(r) + (showProvider && _truthy(r['providerName']) ? ' · ${shortName(r['providerName'])}' : '');
  String threadTitle(Map<String, dynamic> r) => r['serviceName'] == null ? '' : '${r['serviceName']}';
  String? threadWhen(Map<String, dynamic> r) => _truthy(r['scheduledAt']) ? whenLine(r['scheduledAt']) : null;
  String? threadPrice(Map<String, dynamic> r) => _truthy(r['price']) ? '${r['price']}' : null;
  String? threadAccess(Map<String, dynamic> r) => _truthy(r['access']) ? '${r['access']}' : null;

  /// Who wrote a message: the family by its name or „Sina“, the specialist by hers or „SUKODA“ where she is not shown
  String messageName(Map<String, dynamic> m, Map<String, dynamic> r) {
    if (m['by'] == 'client') return _truthy(m['name']) ? '${m['name']}' : t('home.youShort');
    if (!showProvider) return 'SUKODA';
    return _truthy(m['name']) ? '${m['name']}' : _str(r['providerName']);
  }

  /// „ · 2. detsember 14:32“, nothing for a message with no moment
  /// The specialist's message stands in a box (minu.html: `m.by === 'provider'`)
  static bool messageBoxed(Map<String, dynamic> m) => m['by'] == 'provider';

  String messageTime(Map<String, dynamic> m) => _truthy(m['at']) ? ' · ${formatMsgTime(m['at'])}' : '';

  // ---- kodu.js ----

  static String _capFirst(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);

  String _reqTitle(Map<String, dynamic>? r) {
    if (r == null) return t('home.replyTitle');
    final named = _map(r['serviceNames'])[lang];
    return _truthy(named) ? '$named' : (_truthy(r['serviceName']) ? '${r['serviceName']}' : t('home.replyTitle'));
  }

  String _askedWhen(Map<String, dynamic>? request) {
    if (request == null || !_truthy(request['preferredDate'])) return '';
    final raw = '${request['preferredDate']}';
    final iso = raw.length == 10 ? '${raw}T12:00:00' : raw;
    final date = formatDate(iso);
    return _truthy(request['preferredTime']) ? '$date ${clock('${request['preferredTime']}')}' : date;
  }

  String _thenVisit() {
    final visit = upcomingBookings.firstOrNull;
    if (visit == null) return '';
    return t('home.thenVisit', {'when': formatDate(visit['scheduledAt']), 'time': formatTime(visit['scheduledAt'])});
  }

  Map<String, dynamic>? _waitingQuestion() => requests
      .where((r) => r['status'] == 'requested' && (r['kind'] == 'question' || r['kind'] == 'issue'))
      .firstOrNull;

  // kodu.js dayOf: the first ten characters of the ISO moment, its UTC day
  static String _dayOf(Object? iso) {
    final s = _str(iso);
    return s.length < 10 ? s : s.substring(0, 10);
  }

  bool _awayCovers(String day) {
    if (day.isEmpty) return false;
    return away.any((p) {
      final from = _str(p['from']);
      final to = _truthy(p['to']) ? '${p['to']}' : from;
      return from.isNotEmpty && from.compareTo(day) <= 0 && day.compareTo(to) <= 0;
    });
  }

  /// One card. Money first, then a reply the resident must act on, then the next visit, then a question still waiting,
  /// then away, then calm.
  late final NextThing nextThing = _pick();

  NextThing _pick() {
    final eyebrow = t('home.nextEyebrow');
    final pay = _failedSub.contains(order['subscriptionStatus'])
        ? 'failed'
        : order['status'] == 'pending'
        ? 'pending'
        : '';
    if (pay.isNotEmpty) {
      final failed = pay == 'failed';
      return NextThing(
        kind: 'unpaid',
        eyebrow: eyebrow,
        title: t(failed ? 'home.unpaidFailedTitle' : 'home.unpaidPendingTitle'),
        body: t(failed ? 'home.unpaidFailedBody' : 'home.unpaidPendingBody'),
        action: t('home.checkAgain'),
        action2: '',
        thenLine: _thenVisit(),
      );
    }

    // The specialist offered a time. It comes before a pending new time, because the offer may be the answer to exactly
    // that; an offer whose start has passed is no longer a card.
    final offered = !extrasLoaded
        ? null
        : requests.where((r) {
            final start = toDate(_map(r['proposal'])['startAt']);
            return r['status'] == 'requested' && _truthy(r['proposal']) && start != null && start.isAfter(now);
          }).firstOrNull;
    if (offered != null) {
      final who = _str(offered['providerName']).trim().split(' ').first;
      final proposal = _map(offered['proposal']);
      final price = _truthy(proposal['price']) ? proposal['price'] : offered['price'];
      return NextThing(
        kind: 'proposal',
        refId: _str(offered['id']),
        eyebrow: who.isNotEmpty ? t('home.proposalEyebrow', {'name': who}) : t('home.proposalEyebrowAny'),
        title: '${_capFirst(formatDate(proposal['startAt']))}, ${formatTime(proposal['startAt'])}',
        body: [_reqTitle(offered), _str(price)].where((s) => s.isNotEmpty).join(' · '),
        action: t('home.proposalFits'),
        action2: t('home.proposalOther'),
        kind2: 'proposalOther',
      );
    }

    final pendingReq = !extrasLoaded ? null : pendingReschedules.firstOrNull;
    final pendingId = _truthy(pendingReq?['targetBookingId'])
        ? '${pendingReq!['targetBookingId']}'
        : _str(pendingRescheduleIds.firstOrNull);
    if (pendingReq != null || pendingId.isNotEmpty) {
      final asked = pendingReq != null ? askedLabel(pendingReq) : '';
      return NextThing(
        kind: 'visit',
        refId: pendingId,
        pending: true,
        eyebrow: eyebrow,
        title: t('home.pendingTitle'),
        body: asked.isNotEmpty ? t('home.pendingDropped', {'asked': asked}) : t('home.pendingDroppedShort'),
        action: t('home.seeCalendar'),
      );
    }

    final declined = !extrasLoaded ? null : requests.where((r) => r['status'] == 'declined').firstOrNull;
    if (declined != null) {
      final notCovered = isNotCovered(declined);
      return NextThing(
        kind: 'request',
        refId: _str(declined['id']),
        eyebrow: eyebrow,
        title: _reqTitle(declined),
        body: t(notCovered ? 'home.notCoveredBody' : 'home.needsNewTime'),
        action: t(notCovered ? 'home.openReply' : 'home.suggestDay'),
        thenLine: _thenVisit(),
      );
    }

    final visit = upcomingBookings.firstOrNull;
    if (visit != null) {
      final who = showProvider ? _str(_truthy(visit['providerName']) ? visit['providerName'] : _map(order['provider'])['name']) : '';
      final whenBits = [formatTime(visit['scheduledAt']), visitLabel(visit), who].where((s) => s.isNotEmpty).join(' · ');
      final isAway = _awayCovers(_dayOf(visit['scheduledAt']));
      var body = whenBits.isNotEmpty ? '$whenBits. ${t('home.visitDo')}' : t('home.visitDo');
      if (isAway) body += ' ${t('home.visitAway')}';
      final waiting = extrasLoaded ? _waitingQuestion() : null;
      return NextThing(
        kind: 'visit',
        refId: _str(visit['id']),
        eyebrow: eyebrow,
        title: _capFirst(formatDate(visit['scheduledAt'])),
        body: body,
        away: isAway,
        action: t('home.reschedule'),
        thenLine: waiting != null ? t('home.alsoWaiting', {'name': _reqTitle(waiting)}) : '',
      );
    }

    final answer = !extrasLoaded ? null : requests.where((r) => r['status'] == 'answered').firstOrNull;
    if (answer != null) {
      return NextThing(
        kind: 'request',
        refId: _str(answer['id']),
        eyebrow: eyebrow,
        title: _reqTitle(answer),
        body: t('home.replyReadyBody'),
        action: t('home.openReply'),
      );
    }

    final waiting = !extrasLoaded ? null : _waitingQuestion();
    if (waiting != null) {
      return NextThing(
        kind: 'request',
        refId: _str(waiting['id']),
        eyebrow: eyebrow,
        title: _reqTitle(waiting),
        body: t('home.waitingReply'),
        action: t('home.openIt'),
      );
    }

    if (extrasLoaded && away.isNotEmpty) {
      return NextThing(
        kind: 'away',
        eyebrow: eyebrow,
        title: t('home.awayTitle'),
        body: t('home.awayBody', {'range': away.map(awayRange).join(' · ')}),
        action: t('home.editAway'),
      );
    }

    if (!extrasLoaded) {
      return NextThing(kind: 'loading', eyebrow: eyebrow, title: t('home.loadingTitle'), body: t('home.loadingBody'), action: '');
    }

    // loadProfile merges the order's profile over the page's empty one, so the card asks whenever a field is empty
    final hp = _map(order['homeProfile']);
    final wantsCleanSetup = hasCleaner &&
        !(showProvider && order['source'] == 'manual' && order.containsKey('schedule') && order['schedule'] == null);
    if (wantsCleanSetup) {
      // A home outside Estonia has no flower field to fill (minu.html homeInEstonia, lõik 5.1), so it is not asked for
      final fields = homeInEstonia ? ['linens', 'flowerPreference', 'access'] : ['linens', 'access'];
      if (fields.any((k) => _str(hp[k]).trim().isEmpty)) {
        final two = fields.length == 2;
        return NextThing(
          kind: 'profile',
          eyebrow: eyebrow,
          title: t(two ? 'home.firstOpenTitleTwo' : 'home.firstOpenTitle'),
          body: t(two ? 'home.firstOpenBodyTwo' : 'home.firstOpenBody'),
          action: t('home.firstOpenAction'),
        );
      }
    }

    return NextThing(
      kind: 'calm',
      eyebrow: eyebrow,
      title: t('home.allClearTitle'),
      body: t('home.allClearOrderBody'),
      action: t('home.orderService'),
    );
  }

  // ---- osa 7a: Konto (minu.js:137–292) and its getters (minu.html) ----

  /// The extras' upkeep, or the page's own before the extras (minu.html:1319); 7a reads its reminders and its housekeeper
  Map<String, dynamic> get maintenance {
    final m = extras?['maintenance'];
    return _truthy(m) ? _map(m) : const {'items': [], 'suggestions': [], 'intervals': [1, 2, 3, 6, 12, 24], 'homeType': null, 'remindersEnabled': true};
  }

  bool get remindersOn => maintenance['remindersEnabled'] != false;
  String get notifyState => t(maintenance['remindersEnabled'] == false ? 'home.notifyOff' : 'home.notifyOn');

  /// minu.html:1326: split(' '), so a name with a space first gives nothing and nameIn takes the order's
  String get providerFirstName {
    final upkeep = _map(maintenance['provider'])['name'], own = _map(extras?['provider'])['name'];
    return _str(_truthy(upkeep) ? upkeep : own).split(' ').first;
  }

  /// minu.html nameIn: the housekeeper's first name in an Estonian case; the other languages keep it
  String nameIn(String kind) {
    final first = providerFirstName;
    final name = first.isNotEmpty ? first : cleanerFirst(null);
    if (name.isEmpty || lang != 'et') return name;
    return switch (kind) {
      'ga' => etComitative(name),
      't' => etPartitive(name),
      'l' => etAdessive(name),
      'le' => etAllative(name),
      _ => name,
    };
  }

  /// The title of a Konto screen (minu.html:1930)
  String minePaneTitle(String pane) {
    switch (pane) {
      case 'deal':
        final ga = nameIn('ga');
        return ga.isEmpty ? t('home.dealPlain') : t('home.dealWith', {'name': ga});
      case 'share':
        final part = nameIn('t');
        return part.isEmpty ? t('home.recommendPlain') : t('home.recommendName', {'name': part});
      case 'notes':
        return t('home.profileTitle');
      case 'away':
        return t('home.awayRow');
      case 'notify':
        return t('home.notifyRow');
      case 'lang':
        return t('home.langLabel');
      case 'people':
        return t('home.whoNotified');
      case 'partners':
        return t('home.homePeopleTitle');
      case 'upkeep':
        return t('home.upkeep');
      case 'handover':
        return t('home.handoverTitle');
      case 'delete':
        return t('home.deleteTitle');
    }
    return t('home.tabMine');
  }

  /// Everyone who comes to this home (minu.html:1441): the server's list, else the housekeeper the order names
  List<Map<String, dynamic>> get partners {
    final list = _maps(extras?['partners']);
    if (list.isNotEmpty) return list;
    final p = order['provider'];
    return _truthy(p) ? [{'category': 'cleaning', 'label': t('home.cleaning'), ..._map(p)}] : const [];
  }

  /// Roles the household can invite its own person into (minu.html:818)
  List<Map<String, dynamic>> get invitableRoles => [
    for (final c in _maps(extras?['categories']))
      if (const ['cleaning', 'handyman', 'childcare', 'pets', 'garden'].contains(c['id']) && c['orderable'] == false) c,
  ];

  bool get _hasViewer => _truthy(me['viewer']);
  bool get _primary => _truthy(viewer['primary']);

  /// Which Konto rows the web shows (minu.js:148–196); the screen draws the ones whose screen the app has
  Map<String, bool> get mineRows => {
    'deal': hasCleaner,
    'people': true,
    'away': order['status'] == 'paid',
    'notes': true,
    'share': hasCleaner,
    'notify': true,
    'lang': true,
    'partners': partners.isNotEmpty || (_primary && invitableRoles.isNotEmpty),
    'upkeep': true,
    'handover': _primary,
    'delete': _hasViewer,
  };

  /// The third group (Inimesed, Hooldus, Anna kodu üle, Kustuta konto)
  bool get mineThird => partners.isNotEmpty || _primary || _hasViewer;

  /// The family's card at the top of Konto
  // A whole character, where the web's charAt(0) takes one UTF-16 unit: half an emoji would throw when drawn
  String get accountInitial => (_truthy(order['customerName']) ? '${order['customerName']}' : '?').characters.first;
  String get accountName => _str(order['customerName']);
  String get accountAddress => _str(_truthy(order['customerAddress']) ? order['customerAddress'] : order['address']);

  /// minu.html:1837: the package's name, else the schedule's rhythm, else „Kokkuleppel“
  String getPackageName(Object? pkg) {
    final names = {'once': t('home.pkgOnce'), 'twice': t('home.pkgTwice'), 'weekly': t('home.pkgWeekly')};
    final named = names[pkg];
    if (named != null) return named;
    final s = _map(order['schedule']);
    final f = s['active'] != false ? s['frequency'] : null;
    return {'weekly': names['weekly'], 'biweekly': names['twice'], 'monthly': names['once']}[f] ?? t('home.pkgAgreed');
  }

  Map<String, dynamic>? get _cleaningCategory => _maps(extras?['categories']).where((c) => c['id'] == 'cleaning').firstOrNull;

  /// Kokkulepe's rhythm: the schedule's frequency, its weekday and its time (minu.html:1948)
  String get dealRhythm {
    final s = order['schedule'];
    if (s is! Map<String, dynamic> || s['active'] == false || !_truthy(s['frequency'])) return getPackageName(order['package']);
    final freq = switch (s['frequency']) {
      'weekly' => t('home.rhythmWeek'),
      'biweekly' => t('home.rhythmTwo'),
      'monthly' => t('home.rhythmMonth'),
      'once' => t('home.rhythmOnce'),
      _ => '',
    };
    var day = '';
    final wd = s['weekday'];
    if (wd is int) {
      // 4 January 2026 is a Sunday, the web's weekday 0
      day = weekdayName(DateTime.utc(2026, 1, 4 + wd).toIso8601String().substring(0, 10), lang);
    }
    final when = [day, clock(_str(s['time']))].where((x) => x.isNotEmpty).join(' ');
    final out = [freq, when].where((x) => x.isNotEmpty).join(', ');
    return out.isEmpty ? t('home.pkgAgreed') : out[0].toUpperCase() + out.substring(1);
  }

  /// The schedule's price a visit, else the cleaning price line the server gives
  String get dealPrice {
    final amount = _map(order['schedule'])['price'];
    if (_truthy(amount)) return t('home.pricePerVisit', {'amount': '$amount'});
    return _str(_map(_cleaningCategory?['priceLabel'])['text']);
  }

  /// A quota, or a price line the server marked as included; a visit note is not the price
  String get dealIncludes {
    final c = _cleaningCategory;
    final quota = _map(c?['terms'])['quota'];
    if (_truthy(quota)) return '$quota';
    final label = _map(c?['priceLabel']);
    return _truthy(label['included']) && _truthy(label['text']) ? '${label['text']}' : '';
  }

  String get dealWrite {
    final to = nameIn('le');
    return to.isEmpty ? t('home.writeIfChangesPlain') : t('home.writeIfChanges', {'name': to});
  }

  /// Soovita (minu.js:266–286)
  String get shareLead {
    final at = nameIn('l');
    return at.isEmpty ? t('home.recommendLeadPlain') : t('home.recommendLead', {'name': at});
  }

  String get shareInitial => (providerFirstName.isEmpty ? '?' : providerFirstName).characters.first;

  String get shareName {
    final own = _map(extras?['provider'])['name'];
    return _str(_truthy(own) ? own : _map(order['provider'])['name']);
  }

  /// „Soovitab Mari“, when the order has the family's name
  String get recommendsLine =>
      _truthy(order['customerName']) ? t('home.recommendsLine', {'name': '${order['customerName']}'}) : '';

  String get inviteUrl => _str(_map(extras?['provider'])['inviteUrl']);

  // ---- osa 7b: Juhised (minu.js:303–337) and its getters (minu.html:106–136, :1588) ----

  /// loadProfile: the page's empty fields under the order's (minu.html:106, :341)
  Map<String, dynamic> get homeProfile => {for (final k in profileKeys) k: '', ..._map(order['homeProfile'])};

  /// The fields of the profile in the web's order; flowers only in Estonia (lõik 5.1)
  List<ProfileField> get profileFields => [
    ProfileField('access', t('home.pfAccess'), t('home.pfAccessHint'), long: true),
    ProfileField('pets', t('home.pfPets'), t('home.pfPetsHint')),
    ProfileField('allergies', t('home.pfAllergies'), t('home.pfAllergiesHint')),
    if (homeInEstonia) ProfileField('flowerPreference', t('home.flowers'), t('home.pfFlowerHint')),
    ProfileField('linens', t('home.pfLinens'), t('home.pfLinensHint')),
    ProfileField('towels', t('home.pfTowels'), t('home.pfTowelsHint')),
    ProfileField('specialRequests', t('home.pfSpecial'), t('home.pfSpecialHint'), long: true),
  ];

  List<ProfileField> get profileFilled => [for (final f in profileFields) if (_str(homeProfile[f.key]).trim().isNotEmpty) f];

  /// What the read view says of a field: the door code stays off the screen
  String profileText(String key) => key == 'access' ? t('home.accessSaved') : _str(homeProfile[key]);

  /// The segments: a developer's home has its type from the developer (minu.js x-show="!brand")
  bool get homeTypeShown => brand == null;

  String homeTypeLabel(String kind) => switch (kind) {
    'apartment' => t('home.homeFlat'),
    'house' => t('home.homeHouse'),
    'summer' => t('home.homeCottage'),
    _ => '',
  };

  /// The type the server holds: the extras' upkeep once they have come, the order's profile before them. A saved
  /// profile keeps it (index.js:1306), so the body carries it
  String? get savedHomeType {
    final kind = extrasLoaded ? maintenance['homeType'] : homeProfile['homeType'];
    return homeTypes.contains(kind) ? kind as String : null;
  }

  /// POST /api/me/home-profile's body: a field changed on the screen goes as typed, an untouched one as the last load
  /// has it, so a field or a type another member changed meanwhile is not written back. Each is cut to the server's
  /// length without half an emoji and not trimmed, as the web sends it.
  Map<String, dynamic> profileBody(Map<String, String> typed, Map<String, String> base) {
    final now = homeProfile;
    return {
      for (final k in profileKeys)
        k: _cut(typed.containsKey(k) && typed[k] != (base[k] ?? '') ? typed[k]! : _str(now[k]), k == 'access' || k == 'specialRequests' ? 500 : 300),
      'homeType': ?savedHomeType,
    };
  }

  static String _cut(String text, int max) => text.length > max ? wholeText(text.substring(0, max)) : text;

  // ---- osa 7d: Pere (minu.js:461–510) and Kes sinu kodu eest hoolitseb (:434–458) ----

  /// The household's contacts as GET /api/me gives them (minu.html:339)
  List<Map<String, dynamic>> get contacts => _maps(order['contacts']);

  /// The Pere row's side (minu.html:1973): the names, none when there are none
  String get peopleRowValue => contacts.map((c) => _str(c['name'])).where((n) => n.isNotEmpty).join(', ');

  /// The owner's card: „Omanik“ for a member or a tenant, „Sina“ for the owner (minu.js:469)
  String get ownerBadge => t(viewer['primary'] == false ? 'home.ownerBadge' : 'home.youShort');
  String get ownerEmail => _str(order['customerEmail']);

  /// A contact's card (minu.js:472–478): „Sina“ on a member's own card, the address in any case
  String contactName(Map<String, dynamic> c) => _truthy(c['name']) ? '${c['name']}' : t('home.newPerson');
  String contactInitial(Map<String, dynamic> c) => (_truthy(c['name']) ? '${c['name']}' : '?').characters.first;
  String contactLine(Map<String, dynamic> c) {
    final line = [_str(c['email']), _str(c['phone'])].where((x) => x.isNotEmpty).join(' · ');
    return line.isEmpty ? t('home.sameTimes') : line;
  }

  String contactBadge(Map<String, dynamic> c) {
    final mine = _str(viewer['email']).toLowerCase();
    if (_hasViewer && !_primary && mine.isNotEmpty && _str(c['email']).toLowerCase() == mine) return t('home.youShort');
    return t(c['role'] == 'tenant' ? 'home.tenantOn' : 'home.household');
  }

  /// „Märgi üürnikuks“ on a household card, „Pere“ on a tenant's (minu.js:494)
  String roleLink(String role) => t(role == 'tenant' ? 'home.household' : 'home.makeTenant');

  /// Only the owner adds, changes and saves (minu.js:503, haldus.js:6427)
  bool get peopleButtons => _primary;

  /// Kustuta konto's sentence: the owner's or a member's and tenant's (minu.js:533)
  String get deleteBody => t(_primary ? 'home.deleteOwnerBody' : 'home.deleteMemberBody');

  /// „Lisa inimene“ rests at the server's six (minu.js:504)
  int get maxContacts => extras?['maxContacts'] is int ? extras!['maxContacts'] as int : 6;

  /// POST /api/me/contacts's body (minu.html:530): a card with a name or an address, as typed (the server trims). A new
  /// card goes without an id, so the server gives it one: the web sends its own „new-…“ and the server keeps that
  static Map<String, dynamic> contactsBody(List<Map<String, dynamic>> cards) => {
    'contacts': [
      for (final c in cards)
        if (_str(c['name']).isNotEmpty || _str(c['email']).isNotEmpty)
          {
            if (_str(c['id']).isNotEmpty) 'id': c['id'],
            'name': _str(c['name']),
            'email': _str(c['email']),
            'phone': _str(c['phone']),
            'notify': c['notify'] != false,
            'role': c['role'] == 'tenant' ? 'tenant' : 'household',
          },
    ],
  };

  /// A specialist's line (minu.js:441–442): the name with the company, and the phone and address
  String partnerLine(Map<String, dynamic> p) => _str(p['name']) + (_truthy(p['businessName']) ? ' · ${p['businessName']}' : '');
  String partnerContact(Map<String, dynamic> p) => [_str(p['phone']), _str(p['email'])].where((x) => x.isNotEmpty).join(' · ');

  /// „Eemalda“ for the owner, where the server allows it (haldus.js:6048)
  bool canDisconnect(Map<String, dynamic> p) => _primary && p['canDisconnect'] == true;

  /// „Kes sinu kodus veel käib?“ for the owner with work nobody holds (minu.js:449)
  bool get inviteShown => _primary && invitableRoles.isNotEmpty;

  /// What the share sheet sends and „Kopeeri“ copies (minu.html:857, :865)
  String inviteText(String url) => '${t('home.inviteShareText')} $url';

  // ---- osa 7e: Hooldus (minu.js:339–432, minu.html:715–719, :1318–1394) ----

  List<Map<String, dynamic>> get maintItems => _maps(maintenance['items']);

  /// Only what the household itself has to do counts as due for the household
  int get maintenanceDue => maintItems.where((i) => i['state'] != 'ok' && i['doneBy'] != 'provider').length;
  List<Map<String, dynamic>> get maintHomeItems => [for (final i in maintItems) if (i['doneBy'] != 'provider') i];
  List<Map<String, dynamic>> get maintProviderItems => [for (final i in maintItems) if (i['doneBy'] == 'provider') i];

  /// Where the home sees its housekeeper, the two checks a developer's warranty covers are not offered
  List<Map<String, dynamic>> get upkeepSuggestions {
    final list = _maps(maintenance['suggestions']);
    if (!showProvider) return list;
    return [for (final s in list) if (s['id'] != 'warranty-inspection' && s['id'] != 'sealant-check') s];
  }

  /// „Hooldusrida veel ei ole…“: no row, once the extras have said so
  bool get upkeepNothing => maintItems.isEmpty && extrasLoaded;

  /// The suggestions' „Lisa“ / „Peida“ over them, where the home has rows; without rows they are listed open
  String? suggestToggle(bool open) => maintItems.isEmpty ? null : t(open ? 'home.hideIt' : 'home.fromList');
  bool suggestionsListed(bool open) => open || maintItems.isEmpty;

  /// The pane's lead: „2 ootel“, or what the pane is for
  String get upkeepLead => maintenanceDue > 0 ? '$maintenanceDue${t('home.dueSuffix')}' : t('home.upkeepLead');

  /// The rhythms a row can have: the server's, or the page's own before the extras
  List<int> get maintIntervals {
    final list = maintenance['intervals'];
    return list is List && list.isNotEmpty ? [for (final m in list) if (m is num) m.toInt()] : const [1, 2, 3, 6, 12, 24];
  }

  /// The home's today as the server counts it, the latest a row can be done on
  String get maintToday => _truthy(maintenance['today']) ? '${maintenance['today']}' : todayStr;

  String intervalLabel(Object? m) => switch (m) {
    1 => t('home.intervalMonth'),
    12 => t('home.intervalYear'),
    24 => t('home.intervalTwoYears'),
    _ => t('home.intervalEvery', {'n': '$m'}),
  };

  String dueLabel(Map<String, dynamic> item) {
    final s = listDate(item['nextDueAt']);
    if (item['state'] == 'overdue') return t('home.overdueOn', {'date': s});
    if (item['state'] == 'due') return t('home.dueOn', {'date': s});
    return s;
  }

  /// The colour of the due date: text-err, text-accent or text-muted
  String dueTone(Map<String, dynamic> item) => item['state'] == 'overdue' ? 'err' : item['state'] == 'due' ? 'accent' : 'muted';

  String lastDoneLabel(Map<String, dynamic> item) =>
      _truthy(item['lastDoneAt']) ? t('home.lastDoneOn', {'date': recordDate(item['lastDoneAt'])}) : '';

  /// The household row's „Viimati …“ under its rhythm, the first letter a capital (first-letter:uppercase)
  String lastDoneLine(Map<String, dynamic> item) => _capFirst(lastDoneLabel(item));

  /// formatDate(nextDueAt + 'T12:00:00Z', { month: 'long', year: 'numeric' }): the month of that noon in the home's zone
  String nextLabel(Map<String, dynamic> item) {
    final at = DateTime.tryParse('${item['nextDueAt']}T12:00:00Z');
    return at == null ? '' : monthYear(getDateString(at, zone).substring(0, 7), lang);
  }

  /// A housekeeper's row opened: „Viimati … · järgmine …“, the first letter a capital (first-letter:uppercase)
  String providerItemLine(Map<String, dynamic> item) =>
      _capFirst((_truthy(item['lastDoneAt']) ? '${lastDoneLabel(item)} · ' : '') + t('home.nextPrefix') + nextLabel(item));

  /// The heading over the housekeeper's rows
  String get upkeepProviderTitle => showProvider && providerFirstName.isNotEmpty ? providerFirstName : t('home.housekeeper');

  /// „Teeb Kristi“ on a household row, where the home sees a housekeeper and a partner does not do it
  String? giveToProvider(Map<String, dynamic> item) =>
      showProvider && _truthy(maintenance['provider']) && item['doer'] != 'partner' ? t('home.doneByPrefix') + providerFirstName : null;

  /// The third link of a household upkeep row (minu.js:370), where the home's catalogue has its service: Telli's form
  /// for it (osa 7f2). A warranty defect (kind issue) comes with the request dialog later
  String? upkeepOrderLabel(Map<String, dynamic> item) {
    final id = _str(item['serviceId']);
    if (id.isEmpty || id == 'warranty-claim' || serviceById(id) == null) return null;
    if (!_truthy(item['orderable'])) return t('home.wantDoer');
    return t(item['doerCategory'] == 'warranty' ? 'home.agreeTime' : 'home.orderVerb');
  }

  /// The Telli form an upkeep row's service opens: Remondimees for small repairs, else the service's own
  static String upkeepOpen(Map<String, dynamic> item) {
    final id = _str(item['serviceId']);
    return id == 'small-repairs' ? 'fix' : id;
  }

  /// POST /api/me/maintenance's body for each press, as the web's methods send it
  static Map<String, dynamic> maintAddSuggestion(String catalogId) => {'action': 'add', 'catalogId': catalogId};
  static Map<String, dynamic> maintAddOwn(String name, int months, String lastDoneAt) =>
      {'action': 'add', 'name': name, 'intervalMonths': months, 'lastDoneAt': lastDoneAt.isEmpty ? null : lastDoneAt};
  static Map<String, dynamic> maintDone(String id, [String date = '']) => {'action': 'done', 'itemId': id, 'date': date.isEmpty ? null : date};
  static Map<String, dynamic> maintInterval(String id, int months) => {'action': 'update', 'itemId': id, 'intervalMonths': months};
  static Map<String, dynamic> maintAssign(String id, String doneBy) => {'action': 'update', 'itemId': id, 'doneBy': doneBy};
  static Map<String, dynamic> maintRemove(String id) => {'action': 'remove', 'itemId': id};

  /// An own row's press as the server keeps the row: the name trimmed and cut at 80 UTF-16 units
  /// (haldus-core.js:1466), and the rhythm. Null for any other press
  static ({String name, Object? months})? maintOwnKey(Map<String, dynamic> body) {
    if (body['action'] != 'add' || _truthy(body['catalogId'])) return null;
    final name = '${body['name'] ?? ''}'.trim();
    return (name: name.length > 80 ? name.substring(0, 80) : name, months: body['intervalMonths']);
  }

  /// How many own rows of that name and rhythm the list holds
  static int maintOwnCount(List<Map<String, dynamic>> items, ({String name, Object? months}) key) =>
      items.where((i) => !_truthy(i['catalogId']) && i['name'] == key.name && i['intervalMonths'] == key.months).length;

  /// After a lost answer: whether these rows show the press landed. `before` are the rows at the press. A done row
  /// without a date is done on the server's today, which may be past the midnight of the rows read before: a last day
  /// that moved counts too
  bool maintLanded(Map<String, dynamic> body, List<Map<String, dynamic>> before) {
    final items = maintItems;
    Map<String, dynamic>? row(List<Map<String, dynamic>> list) => list.where((i) => i['id'] == body['itemId']).firstOrNull;
    final it = row(items);
    switch (body['action']) {
      case 'add':
        if (_truthy(body['catalogId'])) return items.any((i) => i['catalogId'] == body['catalogId']);
        final key = maintOwnKey(body)!;
        return maintOwnCount(items, key) > maintOwnCount(before, key);
      case 'done':
        if (it == null || !_truthy(it['lastDoneAt'])) return false;
        if (_truthy(body['date'])) return it['lastDoneAt'] == body['date'];
        return it['lastDoneAt'] == maintToday || it['lastDoneAt'] != row(before)?['lastDoneAt'];
      case 'update':
        if (it == null) return false;
        return body.containsKey('intervalMonths') ? it['intervalMonths'] == body['intervalMonths'] : it['doneBy'] == body['doneBy'];
      case 'remove':
        return it == null;
    }
    return false;
  }

  // ---- osa 7f: Telli (telli.js, minu.html:615–1114) ----

  /// History: done, answered in writing, or withdrawn (minu.html:615)
  List<Map<String, dynamic>> get pastRequests =>
      [for (final r in requests) if (const ['completed', 'answered', 'cancelled'].contains(r['status'])) r];

  List<Map<String, dynamic>> get catalogue => _maps(extras?['catalogue']);

  /// The housekeeper's line about her prices, under the offers' eyebrow
  String get telliPriceNote => _str(_map(extras?['provider'])['priceNote']);

  /// Services the cleaner named herself (minu.html:669): ordered as other, with her name and price on the row
  List<Map<String, dynamic>> get ownServiceRows => [
    for (final o in _maps(_map(extras?['provider'])['ownServices']))
      {
        'id': o['id'], 'name': o['name'], 'description': '', 'kind': 'visit', 'category': 'cleaning', 'own': true,
        'priceLabel': _truthy(o['priceLabel']) ? o['priceLabel'] : (_truthy(o['price']) ? {'text': o['price']} : null),
      },
  ];

  Map<String, dynamic>? serviceById(Object? id) =>
      catalogue.where((s) => s['id'] == id).firstOrNull ?? ownServiceRows.where((s) => s['id'] == id).firstOrNull;

  /// isOrderable(service) (minu.html:630): no service, or a category the server does not mark unorderable
  bool serviceOrderable(Map<String, dynamic>? s) => s == null || isOrderable(_str(s['category']));

  /// The first day the housekeeper takes a new clean (minu.html:674): her lead, 14 days without one
  String get telliDateMin {
    final saved = _map(extras?['provider'])['leadDays'];
    final lead = saved is num && saved == saved.roundToDouble() ? saved.toInt() : 14;
    return shiftDateString(todayStr, lead);
  }

  /// euro (minu.html:687): „45 €“, „45,50 €“
  static String euro(Object? cents) {
    final n = (cents is num ? cents : num.tryParse('${cents ?? 0}') ?? double.nan) / 100;
    if (!n.isFinite || n < 0) return '';
    final text = (n * 100).round() % 100 == 0 ? '${n.round()}' : n.toStringAsFixed(2).replaceAll('.', ',');
    return '$text €';
  }

  /// The quote's sum the resident pays (minu.html:703)
  static String telliSumAmount(Map<String, dynamic>? q) =>
      q == null || _truthy(q['unpriced']) || !_truthy(q['residentCents']) ? '' : euro(q['residentCents']);

  /// isFloorPrice (minu.html:708): a price that starts „alates“, „from“ or „от“. The web's \b is ASCII, so „от 50 €“ is
  /// not one there either
  static bool isFloorPrice(Object? text) =>
      RegExp(r'^(alates|from|от)\b', caseSensitive: false).hasMatch('${_truthy(text) ? text : ''}'.trim());

  static bool quoteHasFloor(Map<String, dynamic>? q) =>
      _maps(q?['lines']).any((line) => !_truthy(line['covered']) && isFloorPrice(line['hint']));

  List<Map<String, dynamic>> _services(List<String> ids, bool Function(Map<String, dynamic> s) keep) =>
      [for (final id in ids) if (serviceById(id) case final s? when keep(s)) s];

  /// The housekeeper's extras on the first list, then the services she named (minu.html:741)
  List<Map<String, dynamic>> get telliPrimaryExtras => [
    ..._services(const ['windows', 'deep-clean', 'fridge-oven', 'appliance-care', 'flowers'], (s) => !showProvider || serviceOrderable(s)),
    ...ownServiceRows,
  ];

  /// Under „Rohkem lisateenuseid“ (minu.html:745). A home that pays by card sends „Muu soov“ to the cleaner instead of
  /// the catalogue's unpriced one
  List<Map<String, dynamic>> get telliMoreExtras => _services(
    const ['linens', 'ironing', 'laundry', 'rugs', 'away-care', 'other'],
    (s) => (!showProvider || serviceOrderable(s)) && !(s['id'] == 'other' && !showProvider && hasCleaner),
  );

  List<Map<String, dynamic>> get telliConnectedPartnerServices => _services(const [
    'babysitting', 'after-school', 'dog-walk', 'pet-sitting', 'hang-mount', 'assembly', 'lawn', 'hedge', 'outdoor-wash', 'seasonal-garden',
  ], serviceOrderable);

  /// The Remondimees row (telli.js): where the home does not see its partners, or one does small repairs
  bool get telliFixRow => !showProvider || serviceOrderable(serviceById('small-repairs'));

  bool get canOrderCleanRow {
    final s = serviceById('extra-clean');
    return s != null && (!showProvider || serviceOrderable(s));
  }

  /// cleanShelfPrice (minu.html:693): the clean's hint as written, the price of its row
  String get cleanShelfPrice => _str(serviceById('extra-clean')?['priceHint']).trim();

  /// telliAddonRows (minu.html:216): the clean's add-ons in the web's order
  static const telliAddonOrder = ['flowers', 'windows', 'linens', 'appliance-care'];

  /// visibleTelliAddonRows (minu.html:738): those in the home's catalogue
  List<String> get telliAddonRows => [for (final id in telliAddonOrder) if (serviceById(id) != null) id];

  /// telliAddonIds (minu.html:679): the chosen ones in the web's order
  static List<String> telliAddonIds(Set<String> on) => [for (final id in telliAddonOrder) if (on.contains(id)) id];

  /// includedCleanLine (minu.html:1092): terms with a spoken quota of cleans order one at a time, no rhythm shown
  String get includedCleanLine {
    final quota = _map(_cleaningCategory?['terms'])['quota'];
    return _truthy(quota) ? '$quota' : '';
  }

  /// cleanShownPrice (minu.html:893), the clean form's sum on its bar. A SUKODA home sees the quote's sum; the
  /// housekeeper's own client sees her row's price, as the list: the quote is SUKODA's guide price, which the server
  /// keeps from such a home (showPrices, haldus.js:6025)
  String cleanShownPrice(Map<String, dynamic>? quote) {
    if (showProvider) return cleanShelfPrice;
    final sum = telliSumAmount(quote);
    return sum.isNotEmpty && !quoteHasFloor(quote) ? sum : cleanShelfPrice;
  }

  /// cleanButtonText (minu.html:897) once it is not sending
  String cleanButtonText(Map<String, dynamic>? quote) {
    if (telliGathering('clean')) return t('home.wantIt');
    final sum = telliSumAmount(quote);
    if (!showProvider && _truthy(quote?['cardRequired']) && sum.isNotEmpty) return t('home.confirmPay', {'amount': sum});
    // „Telli“, as every other form: the housekeeper confirms the time, not the family
    return t('home.confirmOrder');
  }

  /// giftCovers (telli.js:279): a priced clean the card does not pay
  static bool telliGift(Map<String, dynamic>? quote) => quote != null && !_truthy(quote['unpriced']) && !_truthy(quote['cardRequired']);

  /// The bouquet's sum a form starts with: the first number of the flowers' price (5–500), else 35 (decided Nov 2026).
  /// The web reads flowerShownPrice (minu.html:910), which on the clean form is the clean's sum: the flowers' own price
  /// here, so a bouquet is not bought for the clean's 140 €
  int get flowerSumStart {
    final m = RegExp(r'\d+').firstMatch(addonPrice('flowers'));
    final n = m == null ? 35 : int.parse(m.group(0)!);
    return n >= 5 && n <= 500 ? n : 35;
  }

  /// addonName (minu.html:961): the catalogue's name of an add-on
  String addonName(String id) {
    final name = _str(serviceById(id)?['name']);
    if (name.isNotEmpty) return name;
    return t(id == 'flowers' ? 'home.addonFlowers' : id == 'windows' ? 'home.addonWindows' : 'home.orderClean');
  }

  /// flowerButtonText (minu.html:903) once it is not sending
  String flowerButtonText(int sum) => telliGathering('flowers') ? t('home.wantIt') : t('home.orderFlowersPriced', {'amount': '$sum €'});

  /// flowerStep (minu.html:920): 5 € a step, from 5 to 500
  static int flowerStep(int sum, int delta) => (sum + delta).clamp(5, 500);

  /// „{nimi} kinnitab aja“ under the clean's sum, „{nimi} toob kimbu …“ under the flowers' button (telli.js:303, :360):
  /// the housekeeper's own client is told who answers; '' elsewhere
  String telliConfirms(String open) {
    final first = providerFirstName;
    if (!showProvider || first.isEmpty) return '';
    return t(open == 'clean' ? 'home.confirmsTime' : 'home.confirmsFlowers', {'name': first});
  }

  /// flowerChoice (minu.html:986): the words of „Oma valik“, else the seasonal bouquet
  String flowerChoice(String mode, String tone) => mode == 'tone' ? tone.trim() : t('home.addonSeason');

  /// The next clean that is not an extra (minu.html:1097), and its day as the web slices it: the UTC date of the ISO
  /// string, not the home's
  Map<String, dynamic>? get nextCleanVisit => upcomingBookings.where((b) => b['kind'] != 'extra').firstOrNull;
  String get nextCleanDay {
    final visit = nextCleanVisit;
    return visit != null && _truthy(visit['scheduledAt']) ? _day10(visit['scheduledAt']) : '';
  }

  /// An extra that can come with the next clean (minu.html:773)
  bool canAttachToNextClean(String open) {
    final cat = _str(serviceById(open)?['category']);
    return nextCleanDay.isNotEmpty &&
        open.isNotEmpty &&
        (cat == 'cleaning' || cat == 'flowers') &&
        !const ['clean', 'fix', 'warranty', 'away-care', 'note'].contains(open);
  }

  String get nextCleanShort => nextCleanDay.isEmpty ? '' : whenMid(nextCleanDay, false);

  String telliEffectiveDate(String open, String timing, String date) =>
      canAttachToNextClean(open) && timing == 'next' ? nextCleanDay : date;

  static const _placeholders = {
    'appliance-care': 'home.phApplianceCare', 'laundry': 'home.phLaundry', 'rugs': 'home.phRugs', 'away-care': 'home.phAwayCare',
    'other': 'home.phOther', 'flowers': 'home.phFlowers', 'babysitting': 'home.phBabysitting', 'after-school': 'home.phBabysitting',
    'dog-walk': 'home.phDogWalk', 'pet-sitting': 'home.phDogWalk', 'lawn': 'home.phGarden', 'hedge': 'home.phGarden',
    'outdoor-wash': 'home.phGarden', 'seasonal-garden': 'home.phGarden', 'hang-mount': 'home.phSmallRepairs', 'assembly': 'home.phSmallRepairs',
  };
  String telliExtraPlaceholder(String id) => t(_placeholders[id] ?? 'home.phDefault');

  /// The catalogue id a form sends (minu.html:805)
  static String telliServiceId(String open) {
    if (open.isEmpty || open == 'clean') return 'extra-clean';
    final mapped = const {'warranty': 'warranty-claim', 'fix': 'small-repairs', 'note': 'cleaning-note'}[open];
    if (open.startsWith('own-')) return 'other';
    return mapped ?? open;
  }

  /// No one for this service yet: the press records interest, it does not book a visit (minu.html:812)
  bool telliGathering(String open) {
    if (open.isEmpty || open == 'warranty' || open == 'note') return false;
    final service = serviceById(telliServiceId(open));
    return service != null && !serviceOrderable(service);
  }

  String telliInviteRole(String open) {
    final cat = _str(serviceById(telliServiceId(open))?['category']);
    return const ['cleaning', 'handyman', 'childcare', 'pets', 'garden'].contains(cat) ? cat : '';
  }

  /// Only the home's owner may invite; a member or tenant keeps the „Soovin“ path
  bool telliInvitable(String open) => _primary && telliInviteRole(open).isNotEmpty;

  bool telliNoted(String open, String done) {
    if (!telliGathering(open)) return false;
    if (done.isNotEmpty) return true;
    return (extras?['interests'] is List ? extras!['interests'] as List : const []).contains(telliServiceId(open));
  }

  String telliButtonLabel(String open, Map<String, dynamic>? quote) {
    if (open == 'note') return t('home.sendWord');
    if (showProvider || quoteHasFloor(quote)) return t('home.confirmOrder');
    final sum = telliSumAmount(quote);
    if (sum.isNotEmpty && _truthy(quote?['cardRequired'])) return t('home.confirmPay', {'amount': sum});
    return t('home.confirmOrder');
  }

  String telliScreenTitle(String open) {
    if (open == 'clean') return t(nextCleanVisit != null ? 'home.extraCleanRow' : 'home.cleanOnce');
    if (open == 'fix') return t('home.orderFix');
    if (open == 'note') return t('home.otherWish');
    final name = _str(serviceById(open)?['name']);
    return name.isNotEmpty ? name : t('home.tabServices');
  }

  /// The price on an offer's row (minu.html:971): the label's text, else the hint
  String addonPrice(String id) {
    final row = serviceById(id);
    final label = row?['priceLabel'];
    final text = label is Map && _truthy(label['text']) ? label['text'] : row?['priceHint'];
    return _str(_truthy(text) ? text : '').trim();
  }

  String offerBlurb(String id) {
    if (id == 'note' || id == 'other') {
      final name = cleanerTo();
      return name.isNotEmpty ? t('home.blurbOther', {'name': name}) : t('home.blurbOtherPlain');
    }
    // The app orders one clean at a time, so it does not promise the web's rhythm
    final key = const {'extra-clean': 'app.blurbClean', 'windows': 'home.blurbWindows', 'flowers': 'home.blurbFlowers'}[id];
    if (key != null) return t(key);
    return _str(serviceById(id)?['description']);
  }

  /// The first day a form offers (minu.html:1012, 1027): the housekeeper's lead for a clean, else tomorrow
  String telliMinDay(String open) {
    final cleanLead = open == 'clean' || serviceById(telliServiceId(open))?['category'] == 'cleaning';
    return cleanLead ? telliDateMin : minRequestDate;
  }

  /// The five days from the first one, each with its weekday's letter (minu.html:1027)
  List<({String iso, String label, String letter})> telliSoonDays(String open) {
    final letters = t('home.weekDays').split(' ');
    final first = telliMinDay(open);
    return List.generate(5, (i) {
      final iso = shiftDateString(first, i);
      final wd = DateTime.parse('${iso}T12:00:00Z').weekday - 1;
      return (iso: iso, label: '${int.parse(iso.substring(8))}', letter: wd < letters.length ? letters[wd] : '');
    });
  }

  /// A day the calendar takes (minu.html:1012): from the first day, and the next clean's day before it
  bool telliDayAllowed(String open, String iso) {
    final min = telliMinDay(open);
    return min.isEmpty || iso.compareTo(min) >= 0 || iso == nextCleanDay;
  }

  /// Sinu teenused (minu.html:1049): the next clean, the extras booked, the wishes still in play
  List<({String id, String name, String meta, String status, Map<String, dynamic>? request})> get serviceRows {
    final visit = nextCleanVisit;
    // A confirmed wish and its visit are one row, and the row opens the wish's thread
    final joined = <Object?>{};
    Map<String, dynamic>? wishOf(Map<String, dynamic> b) {
      final r = requests.where((r) => r['status'] == 'confirmed' && r['bookingId'] == b['id']).firstOrNull;
      if (r != null) joined.add(r['id']);
      return r;
    }

    return [
      if (visit != null)
        (id: 'visit-${visit['id']}', name: _orStr(visitLabel(visit), t('home.orderClean')), meta: whenLine(visit['scheduledAt']),
          status: t('home.statusConfirmed'), request: wishOf(visit)),
      for (final b in upcomingBookings)
        if (b['kind'] == 'extra' && !(visit != null && b['id'] == visit['id']))
          (id: 'visit-${b['id']}', name: visitLabel(b), meta: whenLine(b['scheduledAt']), status: t('home.statusConfirmed'), request: wishOf(b)),
      for (final r in requests)
        if (const ['requested', 'confirmed', 'declined', 'answered'].contains(r['status']) && !joined.contains(r['id']))
          (
            id: 'req-${r['id']}',
            name: _str(r['serviceName']),
            meta: _truthy(r['preferredDate']) ? whenLine(_day10(r['preferredDate']), false) : '',
            status: requestStatusLabel(r),
            request: r,
          ),
    ];
  }

  static String _orStr(String a, String b) => a.isNotEmpty ? a : b;

  /// String(v).slice(0, 10)
  static String _day10(Object? v) {
    final s = _str(v);
    return s.length > 10 ? s.substring(0, 10) : s;
  }

  /// The server's str(v, max) (haldus.js:99): trimmed, then cut at `max` UTF-16 units. The field counts letters, so a
  /// long text of emoji is cut before it goes, its cut half left out, as the note of osa 6d
  static String serverCut(String v, int max) {
    final t = v.trim();
    return wholeText(t.length > max ? t.substring(0, max) : t);
  }

  /// The note of a Telli wish as the server keeps it (haldus.js:6481): an own service's name before it
  String telliNoteKept(String open, String note) {
    final sent = serverCut(note, 500);
    if (!open.startsWith('own-')) return sent;
    return serverCut([_str(serviceById(open)?['name']).trim(), serverCut(sent, 400)].where((x) => x.isNotEmpty).join('. '), 500);
  }

  /// The door code goes only with a clean and the flowers, as the web's request dialog (minu.html:642) and the hint of
  /// Juhised promise („remondimehelt ja garantiilt küsitakse eraldi“, minu.js:79); submitTelli sends it with every wish
  bool telliTakesAccess(String open) => const ['cleaning', 'flowers'].contains(serviceById(telliServiceId(open))?['category']);

  /// The body of POST /api/me/requests as submitTelli sends it (minu.html:1115–1162); „Muu soov“ goes as the note of
  /// osa 6d. The clean always goes as the web's openPaidClean leaves it: once, with `pay` (osa 7f2)
  Map<String, dynamic> telliBody({
    required String open,
    required String note,
    required String date,
    required String window,
    required String timing,
    Set<String> addons = const {},
    String flowerMode = 'season',
    String flowerTone = '',
    int flowerAmount = 0,
  }) {
    final withNext = canAttachToNextClean(open) && timing == 'next';
    final access = telliTakesAccess(open) ? _str(_map(order['homeProfile'])['access']).trim() : '';
    final ids = open == 'clean' ? telliAddonIds(addons) : <String>[];
    final flowers = open == 'flowers' || ids.contains('flowers');
    final flowerBit = flowers ? t('home.flowerLine', {'choice': flowerChoice(flowerMode, flowerTone)}) : '';
    final names = [for (final id in ids) _str(serviceById(id)?['name'])].where((x) => x.isNotEmpty).toList();
    final said = switch (open) {
      'clean' => [t('home.telliNoteOnce'), if (names.isNotEmpty) t('home.telliNoteExtras', {'list': names.join(', ')}), flowerBit]
          .where((x) => x.isNotEmpty)
          .join(' '),
      'flowers' => flowerBit,
      _ => note,
    };
    return {
      'serviceId': telliServiceId(open),
      'preferredDate': telliGathering(open) ? null : (open == 'fix' || open == 'clean' ? date : telliEffectiveDate(open, timing, date)),
      'timeWindow': withNext ? 'with-visit' : (window.isEmpty ? 'any' : window),
      'note': serverCut(said, 500),
      'access': access.isNotEmpty ? access : t('home.telliHome'),
      'urgent': false,
      'addonIds': ids,
      if (open == 'clean') 'pay': true,
      if (flowers) 'flowerAmount': flowerAmount,
      if (open.startsWith('own-')) 'ownServiceId': open,
    };
  }

  /// What a form waits for before it sends (telli.js :disabled): its words, its day, a price where the card pays
  bool telliCanSend({
    required String open,
    required String note,
    required String date,
    required String timing,
    Map<String, dynamic>? quote,
    Set<String> addons = const {},
    String flowerMode = 'season',
    String flowerTone = '',
  }) {
    final short = note.trim().length < 5;
    // The server asks five letters of „Muu soov“ before it takes an interest (haldus.js:6485); the web lets it go
    if (open == 'note' || open == 'other') {
      if (short) return false;
      if (open == 'note') return true;
    }
    final gathering = telliGathering(open);
    final unpriced = quote != null && _truthy(quote['unpriced']) && !showProvider;
    if (open == 'fix') return !short && (gathering || (date.isNotEmpty && !unpriced));
    // „Oma valik“ takes two letters (telli.js:307, :357)
    final toneShort = flowerMode == 'tone' && flowerTone.trim().length < 2;
    if (open == 'clean') return gathering || (date.isNotEmpty && !unpriced && !(addons.contains('flowers') && toneShort));
    // The bouquet is asked also when it gathers (minu.html:1122)
    if (open == 'flowers') return !toneShort && (gathering || (telliEffectiveDate(open, timing, date).isNotEmpty && !unpriced));
    return gathering || (telliEffectiveDate(open, timing, date).isNotEmpty && !(open == 'other' && short) && !unpriced);
  }

  /// The line after an answer that took the wish (minu.html:1163)
  String telliDoneText(String open, Map<String, dynamic> data) {
    if (_truthy(data['interest'])) return t('home.noted');
    if (open == 'note') return t('home.noteSentCleaner');
    final face = providerFace;
    return showProvider && face.isNotEmpty ? t('home.telliSentNamed', {'name': face}) : t('home.telliSent');
  }
}

/// The seven fields of the home's profile, in the server's order (index.js:1290)
const profileKeys = ['access', 'pets', 'allergies', 'flowerPreference', 'linens', 'towels', 'specialRequests'];

/// The segments' kinds (minu.js:319)
const homeTypes = ['apartment', 'house', 'summer'];

/// A field of Juhised: `long` is the web's textarea of 500, the others a line of 300
class ProfileField {
  const ProfileField(this.key, this.label, this.hint, {this.long = false});
  final String key, label, hint;
  final bool long;
}
