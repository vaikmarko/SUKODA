import '../dates.dart';
import 'today.dart';

/// What „Kinnita“ opens with (haldus.html openConfirmRequest's confirmModal), and the clock list it offers.
class ConfirmDraft {
  const ConfirmDraft({
    required this.date,
    required this.time,
    required this.durationMin,
    required this.price,
    required this.timeOptions,
  });
  final String date;
  final String time;
  final int durationMin;
  final String price;
  final List<String> timeOptions;
}

/// One day button of „Paku teist aega“: the day, its short weekday in the desk's language, its number.
class ProposeDay {
  const ProposeDay({required this.date, required this.wd, required this.day});
  final String date;
  final String wd;
  final int day;
}

/// haldus.html:1935
const durationOptions = [30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360];

/// haldus.html:1945
const proposeClocks = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];

/// haldus.html:1934 timeOptions: 06:00 to 20:30 every half hour
final timeOptions = [
  for (var i = 0; i < 30; i++) '${(6 + i ~/ 2).toString().padLeft(2, '0')}:${i.isOdd ? '30' : '00'}',
];

final _clock = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');

// today.dart keeps these private: JavaScript truthiness for the web's `a || b`, and String(v || '')
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
Object? _or(Object? a, Object? b) => _truthy(a) ? a : b;
String _str(Object? v) => _truthy(v) ? '$v' : '';

List _listOf(Object? v) => v is List ? v : const [];

/// The desk's Soovid logic: haldus.html's own methods under their own names, over the same GET /api/haldus/me body as
/// Tööd. functions/test/toolaud-kopia.test.js runs functions/test/fixtures/desk-requests.json on the page's methods and
/// mobile/test/requests_test.dart on these, so a web change the app misses turns the Node test red.
extension Wishes on DeskView {
  List<Map<String, dynamic>> get _catalogue => [for (final s in _listOf(me['catalogue'])) s as Map<String, dynamic>];

  Map? get _availability => provider?['availability'] as Map?;

  // A wish with an open offer waits for the client, not for her: it leaves the dock's dot and the first list
  List<Map<String, dynamic>> get pendingRequests =>
      requests.where((r) => r['status'] == 'requested' && !_truthy(r['proposal'])).toList();

  List<Map<String, dynamic>> get proposedRequests =>
      requests.where((r) => r['status'] == 'requested' && _truthy(r['proposal'])).toList();

  List<Map<String, dynamic>> get handledRequests => requests.where((r) => r['status'] != 'requested').take(30).toList();

  /// The chip's tone: 'ok', 'neutral' or 'warn' (the web's p-badge-ok, p-badge-neutral, p-badge-warn)
  String requestChip(Object? s) =>
      const {
        'confirmed': 'ok',
        'completed': 'ok',
        'answered': 'ok',
        'declined': 'neutral',
        'cancelled': 'neutral',
      }[s] ??
      'warn';

  /// The portal's and the e-mails' words; a declined wish „Vajab uut aega“
  String requestStatusLabel(Object? s, [Map? r]) {
    // A new time she confirmed is confirmed: the visit itself is still to come
    if (s == 'completed' && r?['type'] == 'reschedule') return t('desk.statusConfirmed');
    final key = const {
      'requested': 'desk.statusWaiting',
      'confirmed': 'desk.statusConfirmed',
      'completed': 'desk.statusDone',
      'declined': 'desk.statusNewTime',
      'answered': 'desk.statusAnswered',
      'cancelled': 'desk.statusCancelled',
    }[s];
    return key != null ? t(key) : _str(s);
  }

  /// A wish's conversation; one from before `messages` is its note and her answer
  List<Map<String, dynamic>> threadMessages(Map? r) {
    if (r == null) return [];
    final messages = r['messages'];
    if (messages is List && messages.isNotEmpty) return [for (final m in messages) m as Map<String, dynamic>];
    return [
      if (_truthy(r['note']))
        {'id': 'n', 'by': 'client', 'name': r['customerName'], 'text': r['note'], 'at': r['createdAt']},
      if (_truthy(r['providerMessage']))
        {
          'id': 'p',
          'by': 'provider',
          'name': '',
          'text': r['providerMessage'],
          'at': _or(_or(_or(r['answeredAt'], r['confirmedAt']), r['declinedAt']), null),
        },
    ];
  }

  String lastThreadText(Map? r) {
    final m = threadMessages(r);
    return m.isEmpty ? '' : _str(m.last['text']);
  }

  /// The household wrote after she last acted: the badge on a handled wish. Moments compare as ISO text, as on the web.
  bool hasNewClientMessage(Map? r) {
    final msgs = _listOf(r?['messages']);
    final last = msgs.isEmpty ? null : msgs.last;
    if (last is! Map || last['by'] != 'client' || !_truthy(last['at'])) return false;
    String? latest(Iterable<Object?> xs) {
      final s = [for (final x in xs.where(_truthy)) '$x']..sort();
      return s.isEmpty ? null : s.last;
    }

    final acted = latest([r!['answeredAt'], r['confirmedAt'], r['completedAt'], r['declinedAt']]);
    final lastProvider = latest([
      for (final m in msgs)
        if (m is Map && m['by'] == 'provider' && _truthy(m['at'])) m['at'],
    ]);
    final ref = latest([acted, lastProvider]);
    return ref == null || '${last['at']}'.compareTo(ref) > 0;
  }

  /// Included by her own „Hinnas sees“ tick: what the client was shown
  bool priceIncluded(Map? r) {
    if (r == null) return false;
    // Her own service is ordered as "other": the tick sits on its row in her saved list. A wish made before she ticked
    // it carries the price the client was shown, and keeps it.
    final own = r['ownService'];
    if (_truthy(own)) {
      final id = own is Map ? own['id'] : null;
      return !_truthy(r['price']) &&
          _listOf(_availability?['ownServices']).any((o) => o is Map && o['id'] == id && o['included'] == true);
    }
    return _truthy(r['serviceId']) && _listOf(_availability?['includedExtras']).contains(r['serviceId']);
  }

  /// Her list price. The web reads availForm.extraPrices, which outside the Tööaeg form is
  /// availFormFrom(provider.availability).
  String listPriceFor(Object? serviceId) {
    if (!_truthy(serviceId) || _listOf(_availability?['includedExtras']).contains(serviceId)) return '';
    final prices = _availability?['extraPrices'];
    return prices is Map ? _str(prices[serviceId]) : '';
  }

  bool _chosenPrice(Map r) => _truthy(r['price']) && (r['serviceId'] == 'flowers' || _truthy(r['ownService']));

  /// The price field's first value: the amount the client chose (flowers, her own service), „hinnas sees“, or her list
  /// price
  String requestPriceShown(Map r) {
    if (_chosenPrice(r)) return _str(r['price']);
    if (priceIncluded(r)) return t('desk.termsIncluded');
    return listPriceFor(r['serviceId']);
  }

  /// What is sent: nothing where the price is included (the client already sees „hinnas sees“), never an invented one
  String requestPriceSent(Map r, String shown) => priceIncluded(r) && !_chosenPrice(r) ? '' : shown;

  /// „neljapäev, 10. detsember“: a YYYY-MM-DD day, or a moment's day in the desk's zone, as the day heading writes it
  String fmtDateLong(String? v) {
    if (v == null || v.isEmpty) return '';
    return dayHeading(v.length == 10 ? v : dateOf(v), lang, country: country);
  }

  /// „14. märts 2026“
  String recordDate(String? v) => v == null || v.isEmpty ? '' : formatRecord(v, lang, now: now, zone: zone, country: country);

  /// A server text in every language: the desk's, else Estonian, else `fallback`
  String inLang(Object? texts, Object? fallback) =>
      _str(_or(texts is Map ? _or(texts[lang], texts['et']) : null, fallback));

  /// „Kinnita“'s first values. The web adds the asked or the same-day clean's clock to its list for the rest of the
  /// session (this.timeOptions); here each wish starts from the plain list.
  ConfirmDraft openConfirmRequest(Map r) {
    final svc = _catalogue.where((s) => s['id'] == r['serviceId']).firstOrNull;
    final times = [...timeOptions];
    void offer(String clock) {
      if (clock.isEmpty || times.contains(clock)) return;
      times
        ..add(clock)
        ..sort();
    }

    final asked = _clock.hasMatch(_str(r['preferredTime'])) ? _str(r['preferredTime']) : '';
    offer(asked);
    var date = _str(_or(r['preferredDate'], shiftDateString(todayStr, 1)));
    if (date.compareTo(todayStr) < 0) date = shiftDateString(todayStr, 1);
    final sameDayClean = r['timeWindow'] == 'with-visit'
        ? liveBookings
              .where((b) => b['orderId'] == r['orderId'] && b['kind'] != 'extra' && dateOf(b['scheduledAt']) == date)
              .firstOrNull
        : null;
    final cleanClock = sameDayClean == null ? '' : clockOf(_str(sameDayClean['scheduledAt']));
    offer(cleanClock);
    final time = asked.isNotEmpty
        ? asked
        : (cleanClock.isNotEmpty
              ? cleanClock
              : (const {'morning': '10:00', 'afternoon': '13:00'}[r['timeWindow']] ?? '10:00'));
    // A move keeps its visit's length; a visit gone from the loaded range is 180, as on the web
    num? dur;
    if (r['type'] == 'reschedule' && _truthy(r['targetBookingId'])) {
      final b = bookings.where((x) => x['id'] == r['targetBookingId']).firstOrNull;
      final start = toDate(b?['scheduledAt']), end = toDate(b?['endTime']);
      dur = b == null
          ? 180
          : (start == null || end == null ? null : (end.difference(start).inMilliseconds / 60000).round());
    } else {
      final n = svc?['durationMin'];
      dur = n is num && n != 0 ? n : 60;
    }
    return ConfirmDraft(
      date: date,
      time: time,
      durationMin: durationOptions.contains(dur) ? dur!.toInt() : 60,
      price: requestPriceShown(r),
      timeOptions: times,
    );
  }

  /// The next ten days from tomorrow; an offer for today would give the client no time to answer
  List<ProposeDay> get proposeDays => [
    for (final date in [for (var i = 1; i <= 10; i++) shiftDateString(todayStr, i)])
      ProposeDay(date: date, wd: _weekdayShort(date), day: int.parse(date.substring(8, 10))),
  ];

  // Intl's { weekday: 'short' } („N“, „Thu“, „чт“, „jue“), read off formatUpcoming's „R 11. detsember“ two days ahead:
  // dates.dart keeps its weekday table private, and a copy here could drift from it
  String _weekdayShort(String day) => formatUpcoming(
    day,
    lang,
    time: false,
    now: DateTime.parse('${shiftDateString(day, -2)}T12:00:00Z'),
    country: country,
  ).split(' ').first.replaceFirst(RegExp(r',$'), '');

  /// „Paku teist aega“'s lead: what the client asked for
  String proposeWished(Map r) {
    final name = _str(r['customerName']).split(' ').first;
    if (!_truthy(r['preferredDate'])) return t('desk.proposeWishedAny', {'name': name});
    final time = _truthy(r['preferredTime']) ? ', ${clock(_str(r['preferredTime']))}' : '';
    return t('desk.proposeWished', {'name': name, 'when': fmtDateLong(_str(r['preferredDate'])) + time});
  }

  /// „Paku teist aega“'s first choice: the open offer when its day is still one of the ten, else nothing chosen
  ({String date, String time}) openPropose(Map r) {
    final p = r['proposal'];
    final kept = p is Map && proposeDays.any((d) => d.date == p['date']);
    return kept ? (date: _str(p['date']), time: _str(p['time'])) : (date: '', time: '');
  }

  // ---- The template expressions the screens repeat (haldus.html:446–527, 587, 1320) ----

  /// A waiting wish's line: the asked day or „esimesel võimalusel“, the clock, „koos koristusega“, the flowers'
  /// price; '' for a question
  String wishMeta(Map r) {
    if (r['kind'] == 'question') return '';
    final date = _str(r['preferredDate']);
    return [
      date.isNotEmpty ? t('desk.wishDate', {'date': fmtDateLong(date)}) : t('desk.earliest'),
      if (_truthy(r['preferredTime'])) clock(_str(r['preferredTime'])),
      if (!_truthy(r['preferredTime']) && r['timeWindow'] == 'with-visit') t('desk.withVisitTag'),
      if (r['serviceId'] == 'flowers' && _truthy(r['price'])) '${t('desk.flowersWord')} ${r['price']}',
      if (_truthy(r['flowerPrice'])) '${t('desk.flowersWord')} ${r['flowerPrice']}',
    ].join(' · ');
  }

  /// Who wrote a message of the thread: the client by name, else the wish's name; hers by name, else „Sina“
  String speakerOf(Map m, Map r) =>
      _str(m['by'] == 'client' ? _or(m['name'], r['customerName']) : _or(m['name'], t('desk.you')));

  /// A handled wish's day: its visit with the clock, else the day it was answered, done, declined, cancelled or sent
  String handledWhen(Map r) {
    if (_truthy(r['scheduledAt'])) return whenLine(_str(r['scheduledAt']));
    final at = _or(_or(_or(_or(r['answeredAt'], r['completedAt']), r['declinedAt']), r['cancelledAt']), r['createdAt']);
    return whenLine(_str(at), false);
  }

  /// A visit the chosen time overlaps: the server's line in the desk's language, else its clock and the client
  String conflictLine(Map c) {
    final line = inLang(c['labels'], c['label']);
    if (line.isNotEmpty) return line;
    return '${fmtTime(_str(c['scheduledAt']))}–${fmtTime(_str(c['endTime']))} · ${_str(c['customerName'])}';
  }

  String customerAddress(Map r) => _str(r['customerName']) + (_truthy(r['address']) ? ' · ${r['address']}' : '');
}
