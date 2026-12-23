import '../address.dart';
import '../dates.dart';
import '../riik.dart';

/// A text by its app key with the prefix (t('desk.nowWord')), in the reader's language, {name} holes filled.
typedef Tr = String Function(String key, [Map<String, String> vars]);

/// One row of the visit card (haldus.html visitRows): door code, job, what to bring, standing note, water, breaker.
class VisitRow {
  const VisitRow(this.key, this.label, this.value);
  final String key, label, value;
}

/// What the Tehtud screen shows (haldus.html markTodayDone's doneInfo).
class DoneInfo {
  const DoneInfo({
    required this.id,
    required this.orderId,
    required this.street,
    required this.name,
    required this.firstName,
    required this.notified,
    required this.next,
    required this.cents,
  });

  final String id;
  final String? orderId;
  final String street, name, firstName;
  final bool notified;

  /// The home's next visit without the flowers, as whenLine writes it; '' when there is none
  final String next;

  /// What goes into her month: the day's prices on an own client's home, 0 on a SUKODA home
  final int cents;
}

/// How many unmarked visits Tööd lists (haldus.html `unmarkedPast.slice(0, 5)`).
const unmarkedShown = 5;

/// JavaScript truthiness, for the web's `a || b`.
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
Object? _or(Object? a, Object? b) => _truthy(a) ? a : b;

/// The web's String(v || '').
String _str(Object? v) => _truthy(v) ? '$v' : '';
String? _orNull(String s) => s.isEmpty ? null : s;
int? _ms(Object? v) => toDate(v)?.millisecondsSinceEpoch;

/// The desk's Tööd logic: haldus.html's own methods under their own names, over one GET /api/haldus/me body, at one
/// moment. functions/test/toolaud-kopia.test.js runs functions/test/fixtures/desk-today.json on the page's methods and
/// mobile/test/today_test.dart on these, so a web change the app misses turns the Node test red.
class DeskView {
  DeskView({required this.me, required this.lang, required this.now, required this.t, this.done})
    : zone = knownZone(_str((me['provider'] as Map?)?['timeZone']));

  final Map<String, dynamic> me;
  final String lang;

  /// The web's nowTick and Date.now(): the screen builds a new view on its 30-second tick
  final DateTime now;
  final Tr t;

  /// The web's doneInfo, which nextHomeVisit leaves out
  final DoneInfo? done;

  /// The desk's zone (provider.timeZone); every day and clock is read in it, as loadData's useZone does
  final String zone;

  // loadData keeps the todayStr it counted while the desk stays open; the app counts it from `now` (plan, "Kell")
  late final String todayStr = getDateString(now, zone);

  Map<String, dynamic>? get provider => me['provider'] as Map<String, dynamic>?;
  List<Map<String, dynamic>> _list(String key) => [
    for (final x in (me[key] as List?) ?? const []) x as Map<String, dynamic>,
  ];
  late final List<Map<String, dynamic>> customers = _list('customers');
  late final List<Map<String, dynamic>> bookings = _list('bookings');
  late final List<Map<String, dynamic>> requests = _list('requests');
  late final List<Map<String, dynamic>> maintenanceCatalogue = _list('maintenanceCatalogue');

  /// todayHeading in Node's form; the screen capitalises it as the web's CSS does
  String get todayHeading => dayHeading(todayStr, lang);

  bool get hasCustomers => customers.isNotEmpty;

  bool get isCleaningProvider {
    final s = _or(provider?['services'], const ['cleaning']);
    return s is List ? s.contains('cleaning') : '$s'.contains('cleaning');
  }

  /// byTime: by the ISO start as text; a tie keeps the server's order, as V8's stable sort does with that comparator
  List<Map<String, dynamic>> _byTime(Iterable<Map<String, dynamic>> list) {
    final rows = list.indexed.toList()
      ..sort((a, b) {
        final c = '${a.$2['scheduledAt']}'.compareTo('${b.$2['scheduledAt']}');
        return c != 0 ? c : a.$1 - b.$1;
      });
    return [for (final r in rows) r.$2];
  }

  String dateOf(Object? iso) {
    final d = _truthy(iso) ? toDate(iso) : null;
    return d == null ? '' : getDateString(d, zone);
  }

  /// The desk's country, for its clock (provider.country)
  String? get country => provider?['country'] as String?;

  /// „14:30“ of a moment, for values and comparisons; fmtTime and clock are what the desk shows („2:30 PM“ in the US)
  String clockOf(String? iso) {
    final d = _truthy(iso) ? toDate(iso) : null;
    return d == null ? '' : formatTime(d, zone);
  }

  String clock(String time) => clockText(time, country);

  String fmtTime(String? iso) => clock(clockOf(iso));

  late final List<Map<String, dynamic>> liveBookings = bookings
      .where((b) => b['status'] == 'scheduled' || b['status'] == 'confirmed')
      .toList();

  /// Extras booked onto the same home's clean (same start, or flowers that day) are part of that card: one Tehtud
  /// closes them all, so they get no row of their own (haldus.html todayVisits).
  late final List<Map<String, dynamic>> todayVisits = () {
    final day = liveBookings.where((b) => dateOf(b['scheduledAt']) == todayStr).toList();
    bool ridesAlong(Map<String, dynamic> b) {
      final start = _ms(b['scheduledAt']);
      return b['kind'] == 'extra' &&
          day.any(
            (o) =>
                o['id'] != b['id'] &&
                o['orderId'] == b['orderId'] &&
                (o['kind'] != 'extra'
                    ? b['serviceId'] == 'flowers' || (start != null && _ms(o['scheduledAt']) == start)
                    // flowers ordered with an extra clean (core.ridesWith)
                    : b['serviceId'] == 'flowers' && o['serviceId'] != 'flowers' && b['requestId'] != null && b['requestId'] == o['requestId']),
          );
    }

    return _byTime(day.where((b) => !ridesAlong(b)));
  }();

  late final List<Map<String, dynamic>> tomorrowVisits = _byTime(
    liveBookings.where((b) => dateOf(b['scheduledAt']) == shiftDateString(todayStr, 1)),
  );

  /// Today had visits and each is done: „Täna sul visiite ei ole“ would be wrong
  late final bool todayAllDone =
      todayVisits.isEmpty && bookings.any((b) => b['status'] == 'completed' && dateOf(b['scheduledAt']) == todayStr);

  /// The visits by day, counted once: the month asks for each of its days
  late final Map<String, List<Map<String, dynamic>>> visitsByDay = () {
    final days = <String, List<Map<String, dynamic>>>{};
    for (final b in bookings) {
      if (b['status'] != 'cancelled') (days[dateOf(b['scheduledAt'])] ??= []).add(b);
    }
    return days;
  }();

  /// „Ei saanud sisse“ moves the visit to the next day at the same hour (functions/haldus.js markNoEntry)
  String noEntryWhen(Map<String, dynamic> b) =>
      whenMid(shiftDateString(dateOf(b['scheduledAt']), 1), clockOf('${b['scheduledAt']}'));

  /// Past-day visits still scheduled; Tööd shows the first [unmarkedShown]
  late final List<Map<String, dynamic>> unmarkedPast = _byTime(
    liveBookings.where((b) => dateOf(b['scheduledAt']).compareTo(todayStr) < 0),
  );

  /// whenMid: today and later „homme 10:00“, the past „2. detsember 14:32“. The web cuts at the clock's day, not at its
  /// todayStr; here both are counted from `now`.
  String whenMid(String? v, [Object? time]) {
    if (v == null || v.isEmpty) return '';
    if ((v.length == 10 ? v : dateOf(v)).compareTo(getDateString(now, zone)) >= 0) {
      return formatUpcoming(v, lang, time: time, now: now, zone: zone, country: country);
    }
    // A day with its own clock time (an offer) keeps the time after the day has passed
    final own = v.length == 10 && time is String && RegExp(r'^\d\d:\d\d$').hasMatch(time) ? ' ${clock(time)}' : '';
    return formatRecord(v, lang, year: 'auto', clock: time != false, now: now, zone: zone, country: country) + own;
  }

  /// The same at the start of a line: „Homme 10:00“
  String whenLine(String? v, [Object? time]) => capFirst(whenMid(v, time));

  Map<String, dynamic>? customerOf(Map<String, dynamic> b) {
    for (final c in customers) {
      if (c['id'] == b['orderId']) return c;
    }
    return null;
  }

  Map _homeProfile(Map<String, dynamic> b) => (customerOf(b)?['homeProfile'] as Map?) ?? const {};

  String visitWhen(Map<String, dynamic> b) {
    final a = fmtTime(b['scheduledAt'] as String?);
    final z = fmtTime(b['endTime'] as String?);
    return z.isNotEmpty ? '$a–$z' : a;
  }

  String visitEyebrow(Map<String, dynamic> b) {
    final start = _ms(b['scheduledAt']);
    final end = _ms(_or(b['endTime'], b['scheduledAt']));
    final n = now.millisecondsSinceEpoch;
    final when = start != null && end != null && n >= start && n <= end
        ? t('desk.nowWord')
        : (dateOf(b['scheduledAt']) == todayStr ? t('desk.todayWord') : whenLine(b['scheduledAt'] as String?, false));
    return '$when · ${visitWhen(b)}';
  }

  /// Flowers ride along with the clean: they are a „Võta kaasa“ line, not a job of their own
  String visitJobLine(Map<String, dynamic> b) {
    final flowerNames = {
      for (final o in bookings)
        if (o['serviceId'] == 'flowers') nameOf(o),
    };
    final first = b['kind'] == 'extra' && _truthy(b['serviceName'])
        ? nameOf(b)
        : (isCleaningProvider ? t('desk.svcSignCleaning') : '');
    final parts = <Object?>{
      first,
      ...todayTasks(b),
    }.where((x) => _truthy(x) && !flowerNames.contains(x)).map((x) => '$x').toList();
    return [for (final (i, p) in parts.indexed) i == 0 ? p : p.substring(0, 1).toLowerCase() + p.substring(1)]
        .join(' · ');
  }

  List<String> todayTasks(Map<String, dynamic> b) {
    final lines = <String>[];
    final day = dateOf(b['scheduledAt']);
    if (b['kind'] == 'extra' && _truthy(b['serviceName'])) lines.add(nameOf(b));
    for (final o in bookings) {
      if (o['id'] == b['id'] || o['orderId'] != b['orderId'] || o['status'] == 'cancelled') continue;
      if (dateOf(o['scheduledAt']) != day) continue;
      if (o['kind'] == 'extra' && _truthy(o['serviceName'])) lines.add(nameOf(o));
    }
    if (!isCleaningProvider) return lines;
    for (final it in (customerOf(b)?['maintenance'] as List?) ?? const []) {
      final due = _truthy(it['nextDueAt']) && '${it['nextDueAt']}'.compareTo(todayStr) <= 0;
      if (it['doneBy'] == 'provider' && due) lines.add(maintName(it as Map));
    }
    return lines;
  }

  /// A catalogue service's name in the desk's language (the server's serviceNames); a name she wrote, or an answer
  /// from before serviceNames, stays as it came
  String nameOf(Map? x) {
    if (x == null) return '';
    final names = _or(x['serviceNames'], x['names']);
    return _str(_or(_or(names is Map ? names[lang] : null, x['serviceName']), x['name']));
  }

  /// A maintenance item's name in the desk's language: the catalogue row has every language (nameEn, nameRu,
  /// nameEs …), a home's own item has the name it was given, else Estonian
  String maintName(Map? it) {
    if (it == null) return '';
    if (lang == 'et') return _str(it['name']);
    final id = it['catalogId'];
    final cat = _truthy(id) ? maintenanceCatalogue.where((m) => m['id'] == id).firstOrNull : null;
    final key = 'name${capFirst(lang)}';
    return _str(_or(_or(cat?[key], it[key]), it['name']));
  }

  String? addressFor(Map<String, dynamic> b) => _orNull(_str(_or(customerOf(b)?['address'], b['address'])).trim());

  String? residentPhone(Map<String, dynamic> b) =>
      _orNull(_str(_or(customerOf(b)?['phone'], b['customerPhone'])).trim());

  String streetTitle(Map<String, dynamic> b) {
    final address = addressFor(b);
    return address == null ? _str(b['customerName']) : shortAddress(address);
  }

  /// tel: with the digits and the plus only; '' when there are none, as the web gives it
  String telHref(String? phone) {
    final n = (phone ?? '').replaceAll(RegExp(r'[^\d+]'), '');
    return n.isEmpty ? '' : 'tel:$n';
  }

  /// Apple Maps on iOS, Google Maps elsewhere (the web asks the browser's user agent)
  String mapsHref(String? address, {required bool ios}) {
    final q = Uri.encodeComponent(address ?? '');
    return ios ? 'https://maps.apple.com/?q=$q' : 'https://www.google.com/maps/search/?api=1&query=$q';
  }

  bool hasAccess(Map<String, dynamic> b) => _str(_homeProfile(b)['access']).trim().isNotEmpty;

  /// The door code shows from 2 hours before the start to 2 hours after the end
  bool accessVisible(Map<String, dynamic> b) {
    if (!hasAccess(b)) return false;
    final start = _ms(b['scheduledAt']);
    final end = _ms(_or(b['endTime'], b['scheduledAt']));
    if (start == null || end == null) return false;
    const windowMs = 2 * 60 * 60 * 1000;
    final n = now.millisecondsSinceEpoch;
    return n >= start - windowMs && n <= (end > start ? end : start) + windowMs;
  }

  /// '' outside the code's window
  String entranceCode(Map<String, dynamic> b) => accessVisible(b) ? _str(_homeProfile(b)['access']).trim() : '';

  /// https only; a cleaner sees it inside the code's window, every other trade always
  String? floorPlanFor(Map<String, dynamic> b) {
    final url = _str(customerOf(b)?['floorPlan']);
    if (!url.startsWith('https://')) return null;
    if (isCleaningProvider && !accessVisible(b)) return null;
    return url;
  }

  Map<String, dynamic>? jobRequest(Map<String, dynamic> b) {
    for (final r in requests) {
      final byRequest = _truthy(b['requestId']) && r['id'] == b['requestId'];
      if (byRequest || (_truthy(r['bookingId']) && r['bookingId'] == b['id'])) return r;
    }
    return null;
  }

  /// The visit's own words: the resident's note, hers and the wish's, each once. On a clean the first is her own message
  /// to the client, so it stays out.
  String jobText(Map<String, dynamic> b) {
    final req = jobRequest(b);
    final bits = <String>[];
    void add(Object? s) {
      final text = _str(s).trim();
      if (text.isNotEmpty && !bits.contains(text)) bits.add(text);
    }

    if (!isCleaningProvider) add(b['customerNote']);
    add(b['note']);
    if (req != null && req['type'] != 'reschedule') add(req['note']); // why a visit was moved is not what to do there
    return bits.join(' · ');
  }

  String httpsUrl(Object? v) {
    if (v is Map) return httpsUrl(_or(v['url'], v['href']));
    if (v is List) return '';
    final s = _str(v).trim();
    return s.startsWith('https://') ? s : '';
  }

  /// The first https photo of the visit, its wish or the home; a cleaner's desk has none
  String? jobPhoto(Map<String, dynamic> b) {
    if (isCleaningProvider) return null;
    final req = jobRequest(b);
    final c = customerOf(b) ?? const <String, dynamic>{};
    for (final item in [b['photo'], b['photoUrl'], req?['photo'], req?['photoUrl'], c['photo'], c['photoUrl']]) {
      final url = httpsUrl(item);
      if (url.isNotEmpty) return url;
    }
    for (final list in [b['photos'], req?['photos'], c['photos']]) {
      if (list is! List) continue;
      for (final item in list) {
        final url = httpsUrl(item);
        if (url.isNotEmpty) return url;
      }
    }
    return null;
  }

  /// The water main or the breaker from the home's profile, passport or facts; a cleaner's desk has none
  String passFact(Map<String, dynamic> b, String kind) {
    if (isCleaningProvider) return '';
    final keys = kind == 'water'
        ? const ['water-main', 'watermain', 'peakraan', 'maintap']
        : const ['breaker', 'kilp', 'panel', 'electricpanel'];
    final c = customerOf(b);
    if (c == null) return '';
    String read(Object? v) => v is Map ? _str(_or(v['value'], v['et'])).trim() : (v is List ? '' : _str(v).trim());
    final hp = (c['homeProfile'] as Map?) ?? const {};
    final passport = c['passport'] is Map ? c['passport'] as Map : const {};
    String norm(Object? s) => _str(s).toLowerCase().replaceAll(RegExp('[^a-z0-9]'), '');
    final wanted = keys.map(norm).toList();
    for (final bag in [hp, passport]) {
      for (final e in bag.entries) {
        if (!wanted.contains(norm(e.key))) continue;
        final direct = read(e.value);
        if (direct.isNotEmpty) return direct;
      }
    }
    final facts = c['facts'] is List
        ? c['facts'] as List
        : (passport['facts'] is List ? passport['facts'] as List : const []);
    for (final fact in facts) {
      if (!wanted.contains(norm(fact is Map ? fact['key'] : null))) continue;
      final value = read(fact is Map ? fact['value'] : null);
      if (value.isNotEmpty) return value;
    }
    return '';
  }

  String standingNote(Map<String, dynamic> b) {
    final hp = _homeProfile(b);
    final bits = [hp['pets'], hp['specialRequests'], if (isCleaningProvider) hp['linens'], hp['allergies']];
    return bits.map((s) => _str(s).trim().replaceFirst(RegExp(r'\.$'), '')).where((s) => s.isNotEmpty).join(' · ');
  }

  /// Only a bouquet the client asked for on this day, with its price and her wish; there are no standing flowers
  String bringLine(Map<String, dynamic> b) {
    if (!isCleaningProvider) return '';
    final day = dateOf(b['scheduledAt']);
    bool dayFlowers(Map<String, dynamic> o) =>
        o['orderId'] == b['orderId'] &&
        o['status'] != 'cancelled' &&
        o['serviceId'] == 'flowers' &&
        dateOf(o['scheduledAt']) == day;
    if (!bookings.any(dayFlowers)) return '';
    final pref = _homeProfile(b)['flowerPreference'];
    final priced = bookings.where((o) => dayFlowers(o) && _truthy(o['price'])).firstOrNull;
    final base = t('desk.bringFlowers') + (priced != null ? ' · ${priced['price']}' : '');
    return _truthy(pref) ? '$base · $pref' : base;
  }

  String bringValue(Map<String, dynamic> b) {
    final line = bringLine(b);
    if (line.isEmpty) return '';
    return [t('desk.flowersWord'), ...line.split(' · ').skip(1)].join(' · ');
  }

  List<VisitRow> visitRows(Map<String, dynamic> b) {
    final rows = <VisitRow>[];
    void add(String key, String label, String value) {
      if (value.trim().isNotEmpty) rows.add(VisitRow(key, label, value));
    }

    final code = entranceCode(b);
    add('access', t('desk.access'), code.isNotEmpty ? code : (hasAccess(b) ? t('desk.accessLaterShort') : ''));
    add('job', t('desk.jobLabel'), [visitJobLine(b), jobText(b)].where((s) => s.isNotEmpty).join(' · '));
    add('bring', t('desk.rowBring'), bringValue(b));
    add('standing', t('desk.standing'), standingNote(b));
    add('water', t('desk.waterMain'), passFact(b, 'water'));
    add('panel', t('desk.breaker'), passFact(b, 'panel'));
    return rows;
  }

  // ---- The template expressions the app repeats (haldus.html:199–341) ----

  /// The „Hiljem täna“ row under the street
  String laterMeta(Map<String, dynamic> b) =>
      [_str(b['customerName']), visitJobLine(b).toLowerCase()].where((s) => s.isNotEmpty).join(' · ');

  /// An unmarked row: the day without its clock and the name
  String unmarkedLine(Map<String, dynamic> b) =>
      '${whenLine(b['scheduledAt'] as String?, false)} · ${b['customerName'] ?? ''}';

  /// The visit card's note and Tehtud: today or earlier
  bool canMark(Map<String, dynamic> b) => dateOf(b['scheduledAt']).compareTo(todayStr) <= 0;

  /// „Jäi ära“'s subtitle (haldus.html cancelVisit): the day with its clock and the name
  String cancelSubtitle(Map<String, dynamic> b) =>
      '${whenLine(b['scheduledAt'] as String?)} · ${b['customerName'] ?? ''}';

  // ---- Tehtud ----

  /// What she charges in; a server from before the field names none, and those desks are in euros
  String get currency => provider?['currency'] as String? ?? 'EUR';

  int priceCents(Object? text) {
    if (currency != 'EUR') return foreignCents(_str(text), currency) ?? 0;
    final m = RegExp(
      r'^(\d+(?:[.,]\d{1,2})?)(?:€|eur)?$',
      caseSensitive: false,
    ).firstMatch(_str(text).replaceAll(RegExp(r'\s'), ''));
    return m == null ? 0 : (double.parse(m[1]!.replaceFirst(',', '.')) * 100).round();
  }

  String sumShort(int cents) => moneyText(cents, currency);

  /// An example price in an empty field: „nt 45 €“
  String get pricePh => t('desk.pricePh', {'sum': sumShort(4500)});
  String get priceNotePh => t('desk.priceNotePh', {'a': sumShort(4500), 'b': sumShort(6000), 'c': sumShort(2500)});

  bool ownClientOrder(Object? orderId) {
    for (final c in customers) {
      if (c['id'] == orderId) return _truthy(c['ownHome']);
    }
    return false;
  }

  /// markTodayDone: the home and its money from this view, before the reload; „next time“ from `after`, the view
  /// built on the reload. `res` is the server's answer to POST /api/haldus/visits/{id}/done.
  DoneInfo doneInfo(Map<String, dynamic> b, Map<String, dynamic> res, DeskView after) {
    final day = dateOf(b['scheduledAt']);
    final sameDay = bookings.where(
      (o) => o['orderId'] == b['orderId'] && o['status'] != 'cancelled' && dateOf(o['scheduledAt']) == day,
    );
    // Only her own client's prices go into her month; a SUKODA home's visit says what the card already took
    final cents = ownClientOrder(b['orderId']) ? sameDay.fold(0, (sum, o) => sum + priceCents(o['price'])) : 0;
    final name = _str(b['customerName']);
    final n = after.now.millisecondsSinceEpoch;
    final next = after
        ._byTime(
          after.liveBookings.where((o) {
            final at = _ms(o['scheduledAt']);
            return o['orderId'] == b['orderId'] && o['serviceId'] != 'flowers' && at != null && at > n;
          }),
        )
        .firstOrNull;
    return DoneInfo(
      id: _str(b['id']),
      orderId: b['orderId'] as String?,
      street: streetTitle(b),
      name: name,
      firstName: name.trim().split(RegExp(r'\s+')).first,
      notified: res['notified'] != false && !_truthy(res['already']),
      next: next == null ? '' : after.whenLine(next['scheduledAt'] as String?),
      cents: cents,
    );
  }

  /// The first visit of the day in another home than the one just done (`done`)
  Map<String, dynamic>? get nextHomeVisit =>
      todayVisits.where((o) => done == null || o['orderId'] != done!.orderId).firstOrNull;

  String doneSubtitle(DoneInfo d) => [d.street, d.name].where((s) => s.isNotEmpty).join(' · ');

  String doneNotice(DoneInfo d) => d.notified ? t('desk.doneNotified', {'name': d.firstName}) : t('desk.doneNoNotice');

  /// The month line's amount; the screen shows the line only when cents > 0
  String doneCents(DoneInfo d) => '+${sumShort(d.cents)}';

  String nextHomeLabel(Map<String, dynamic> b) => t('desk.nextHome', {'street': streetTitle(b)});

  /// The toast of Tehtud on an unmarked row (haldus.html completeVisit), as the key with its desk. prefix
  String markedToast(Map<String, dynamic> res) {
    if (_truthy(res['already'])) return 'desk.alreadyDone';
    if (res['notified'] == false) return 'desk.doneQuiet';
    final rhythm = res['rhythm'];
    return rhythm is List && rhythm.isNotEmpty ? 'desk.markedDoneRhythm' : 'desk.markedDone';
  }
}

/// The web's capFirst: the first letter upper case.
String capFirst(String text) => text.isEmpty ? '' : text.substring(0, 1).toUpperCase() + text.substring(1);

// errText's list: a sentence with any of these is technical, or one of the server's English defaults
final _technical = RegExp(
  r'exception|firestore|undefined|token|unauthorized|forbidden|server error|too many requests|not found|'
  r'method not allowed',
  caseSensitive: false,
);

/// haldus.html errText through failText: the server's {et, en, ru} in the reader's language; a short plain sentence
/// as it is; a technical one, or none, as `fallback` (the screen's own sentence, saveFailed when ''); a 429 without its
/// own sentence as errMany. A dropped connection never gets here: that is netFail.
String deskErrText(Map<String, dynamic>? data, int status, String lang, Tr t, String fallback) {
  final e = data?['error'];
  final fb = status == 429 ? t('desk.errMany') : (fallback.isNotEmpty ? fallback : t('desk.saveFailed'));
  if (e is Map) {
    for (final v in [e[lang], e['et']]) {
      if (_truthy(v)) return '$v';
    }
    return fb;
  }
  if (e is String && e.length < 200 && !_technical.hasMatch(e)) return e;
  return fb;
}
