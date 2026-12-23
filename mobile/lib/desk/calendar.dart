import '../dates.dart';
import '../riik.dart';
import 'requests.dart';
import 'today.dart';

/// One cell of the month grid (haldus.html calCells): no date for the cells before and after the month.
class CalCell {
  const CalCell({this.date = '', this.day = 0, this.items = const [], this.holiday});
  final String date;
  final int day;
  final List<Map<String, dynamic>> items;
  final String? holiday;
}

/// What the visit form opens with (haldus.html openVisitModal's visitModal).
class VisitDraft {
  const VisitDraft({
    required this.orderId,
    required this.date,
    required this.time,
    required this.durationMin,
    required this.serviceId,
    required this.note,
    this.bookingId,
    this.customerName = '',
    this.currentStart,
  });
  final String orderId;
  final String? bookingId;
  final String customerName;
  final String? currentStart;
  final String date, time;
  final int durationMin;
  final String serviceId;
  final String note;
}

// today.dart and requests.dart keep these private: JavaScript truthiness for the web's `a || b`, and String(v || '')
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
Object? _or(Object? a, Object? b) => _truthy(a) ? a : b;
String _str(Object? v) => _truthy(v) ? '$v' : '';
String _two(int n) => n.toString().padLeft(2, '0');

/// JavaScript's toISOString: „2026-12-10T08:00:00.000Z“, milliseconds always and never microseconds
String _isoOf(DateTime at) {
  final u = at.toUtc();
  return '${u.year.toString().padLeft(4, '0')}-${_two(u.month)}-${_two(u.day)}T${_two(u.hour)}:${_two(u.minute)}:'
      '${_two(u.second)}.${u.millisecond.toString().padLeft(3, '0')}Z';
}

String _shift(DateTime d, int days) => d.add(Duration(days: days)).toIso8601String().substring(0, 10);

/// haldus.html easter (the Gregorian computus), at noon UTC.
DateTime easter(int y) {
  final a = y % 19, b = y ~/ 100, c = y % 100, d = b ~/ 4, e = b % 4, f = (b + 8) ~/ 25, g = (b - f + 1) ~/ 3;
  final h = (19 * a + b - d - g + 15) % 30, i = c ~/ 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  final m = (a + 11 * h + 22 * l) ~/ 451;
  final mo = (h + l - 7 * m + 114) ~/ 31 - 1, da = (h + l - 7 * m + 114) % 31 + 1;
  return DateTime.utc(y, mo + 1, da, 12);
}

final _holidayCache = <int, Map<String, String>>{};

/// haldus.html holidays: Estonia's public holidays of a year, by day, named in Estonian in every language as on the web.
Map<String, String> holidays(int y) => _holidayCache.putIfAbsent(y, () {
  final e = easter(y);
  return {
    '$y-01-01': 'Uusaasta',
    '$y-02-24': 'Iseseisvuspäev',
    '$y-05-01': 'Kevadpüha',
    '$y-06-23': 'Võidupüha',
    '$y-06-24': 'Jaanipäev',
    '$y-08-20': 'Taasiseseisvumispäev',
    '$y-12-24': 'Jõululaupäev',
    '$y-12-25': '1. jõulupüha',
    '$y-12-26': '2. jõulupüha',
    _shift(e, -2): 'Suur reede',
    _shift(e, 0): 'Ülestõusmispüha',
    _shift(e, 49): 'Nelipüha',
  };
});

/// The desk's Kalender and visit form logic: haldus.html's own methods under their own names, over the same
/// GET /api/haldus/me body as Tööd. functions/test/toolaud-kopia.test.js runs functions/test/fixtures/desk-calendar.json
/// on the page's methods and mobile/test/calendar_test.dart on these, so a web change the app misses turns the Node
/// test red.
extension Calendar on DeskView {
  /// „Detsember 2026“ for a YYYY-MM month
  String calMonthLabel(String month) => monthTitle(month, lang);

  /// The month from the country's first weekday: empty cells before the first day and after the last, to whole weeks
  List<CalCell> calCells(String month) {
    final y = int.parse(month.substring(0, 4)), m = int.parse(month.substring(5, 7));
    final startDow = cellsBefore(DateTime.utc(y, m, 1, 12).weekday % 7, country);
    final days = DateTime.utc(y, m + 1, 0, 12).day;
    final cells = <CalCell>[for (var i = 0; i < startDow; i++) const CalCell()];
    for (var d = 1; d <= days; d++) {
      final date = '$y-${_two(m)}-${_two(d)}';
      cells.add(CalCell(date: date, day: d, items: dayVisits(date), holiday: holidayName(date)));
    }
    while (cells.length % 7 != 0) {
      cells.add(const CalCell());
    }
    return cells;
  }

  /// A desk outside Estonia has no Estonian holidays; a desk from before the country was stored is Estonian
  String? holidayName(String? dateStr) {
    if (dateStr == null || dateStr.length < 10) return null;
    final country = provider?['country'];
    if (provider != null && country != null && country != 'EE') return null;
    return holidays(int.parse(dateStr.substring(0, 4)))[dateStr];
  }

  /// The day's visits that are not cancelled, by time
  List<Map<String, dynamic>> dayVisits(String date) {
    final rows = (visitsByDay[date] ?? const <Map<String, dynamic>>[]).indexed.toList()
      ..sort((a, b) {
        final c = '${a.$2['scheduledAt']}'.compareTo('${b.$2['scheduledAt']}');
        return c != 0 ? c : a.$1 - b.$1;
      });
    return [for (final r in rows) r.$2];
  }

  /// The chip's tone: done is ok, an extra is warn, the rest the accent tint (haldus.html chipClass)
  String chipClass(Map b) {
    if (b['status'] == 'completed') return 'ok';
    if (b['kind'] == 'extra') return 'warn';
    return 'accent';
  }

  bool visitIsLive(Map b) => b['status'] == 'scheduled' || b['status'] == 'confirmed';

  /// The visit has ended by the desk's clock (the web reads the real one). The web compares the ISO texts as the server
  /// writes them, and so does this
  bool visitIsPast(Map b) {
    final v = _or(b['endTime'], b['scheduledAt']);
    return v is String && v.compareTo(_isoOf(now)) < 0;
  }

  /// The row under the time: the client (not on the client's own card, nor when the street is the name), the job and
  /// the flowers
  String visitRowMeta(Map<String, dynamic> b, bool own) {
    final job = visitJobLine(b);
    final flowers = b['serviceId'] == 'flowers' ? t('desk.cardFlowers') : '';
    final who = own || b['customerName'] == streetTitle(b) ? '' : _str(b['customerName']);
    final parts = [who, job, flowers].where((p) => p.isNotEmpty).toList();
    return [
      for (final (i, p) in parts.indexed) i == 0 ? p : p.substring(0, 1).toLowerCase() + p.substring(1),
    ].join(' · ');
  }

  /// „Tehtud · 45 €“, „Märkimata“
  String visitRowSide(Map b) {
    final status = b['status'] == 'completed' ? t('desk.cardDone') : (visitIsPast(b) ? t('desk.cardUnmarked') : '');
    return [status, _str(b['price'])].where((p) => p.isNotEmpty).join(' · ');
  }

  /// The chip's name: the first word of the client's name
  String firstName(Object? n) => _str(n).trim().split(RegExp(r'\s+')).first;

  /// The weekday row, in the order of the country's week
  List<String> get calDays => weekOrder(t('desk.calWeekdays').split(','), country);

  /// What a screen reader says for a day: „teisipäev, 1. detsember · Jõululaupäev“
  String cellLabel(CalCell c) => c.date.isEmpty ? '' : fmtDateLong(c.date) + (c.holiday != null ? ' · ${c.holiday}' : '');

  /// The form's title (haldus.html:890): a time that has passed is added as done
  String visitTitle(VisitDraft v, {bool past = false}) =>
      v.bookingId != null ? t('desk.visitChange') : (past ? t('desk.visitDoneAdd') : t('desk.addVisit'));

  /// „Mari Tamm · praegu homme 10:00“ under the title of a time change
  String visitSubtitle(VisitDraft v) =>
      v.bookingId == null ? '' : '${v.customerName} · ${t('desk.nowAt')} ${whenMid(v.currentStart)}';

  /// The homes a visit can be added to
  List<Map<String, dynamic>> get activeCustomers => customers.where((c) => c['status'] == 'paid').toList();

  /// The visit types of the form: the server's catalogue for this desk
  List<Map<String, dynamic>> get catalogue => [
    for (final s in (me['catalogue'] is List ? me['catalogue'] as List : const [])) s as Map<String, dynamic>,
  ];

  /// A catalogue row's name in the desk's language, else the Estonian (haldus.html ownField)
  String svcName(Map s) {
    final key = 'name${lang.substring(0, 1).toUpperCase()}${lang.substring(1)}';
    return _str(_or(s[key], s['name']));
  }

  /// The form's first values: a visit keeps its day, clock and length; a new one takes the home's schedule, else the
  /// length its size needs (120, 180, 240), 60 in another trade, and 10:00
  VisitDraft openVisitModal({String? date, String? orderId, Map<String, dynamic>? booking}) {
    final c = _truthy(orderId) ? customers.where((x) => x['id'] == orderId).firstOrNull : null;
    final schedule = c?['schedule'] is Map ? c!['schedule'] as Map : null;
    int? dur;
    if (booking != null) {
      final s = toDate(booking['scheduledAt']), e = toDate(booking['endTime']);
      dur = s == null || e == null ? null : (e.difference(s).inMilliseconds / 60000).round();
    } else if (isCleaningProvider) {
      final d = _or(_or(schedule?['durationMin'], const {'small': 120, 'medium': 180, 'large': 240}[c?['size']]), 180);
      dur = d is num ? d.toInt() : null;
    } else {
      dur = 60;
    }
    final scheduleTime = _str(schedule?['time']);
    var time = booking != null ? clockOf(_str(booking['scheduledAt'])) : (scheduleTime.isNotEmpty ? scheduleTime : '10:00');
    if (!RegExp(r'^\d\d:\d\d$').hasMatch(time)) time = '10:00';
    final cat = catalogue;
    return VisitDraft(
      orderId: _str(_or(booking?['orderId'], orderId)),
      bookingId: booking == null ? null : _str(booking['id']),
      customerName: _str(booking?['customerName']),
      currentStart: booking == null ? null : _str(booking['scheduledAt']),
      date: booking != null ? dateOf(booking['scheduledAt']) : (_truthy(date) ? date! : todayStr),
      time: time,
      durationMin: dur != null && durationOptions.contains(dur) ? dur : (isCleaningProvider ? 180 : 60),
      serviceId: isCleaningProvider ? '' : (cat.isEmpty ? '' : _str(cat.first['id'])),
      note: _str(booking?['note']),
    );
  }

  /// The form's clocks: the half hours, and the form's own clock where it is not one of them (a schedule's 09:15)
  List<String> visitTimes(String time) => timeOptions.contains(time) ? timeOptions : ([...timeOptions, time]..sort());

  /// The form's lengths, and a visit's own length where it is not one of them
  List<int> visitLengths(int min) => durationOptions.contains(min) ? durationOptions : ([...durationOptions, min]..sort());

  /// openVisitModal, but „Muuda aega“ keeps the visit's own length: the web makes a 100-minute visit 180 minutes long
  /// when only its time is changed (plan lõik 4a, „Veebist ei võeta üle“). The server takes 15 to 600 minutes.
  VisitDraft visitFormDraft({String? date, String? orderId, Map<String, dynamic>? booking}) {
    final d = openVisitModal(date: date, orderId: orderId, booking: booking);
    final s = toDate(booking?['scheduledAt']), e = toDate(booking?['endTime']);
    final own = s == null || e == null ? 0 : e.difference(s).inMinutes;
    if (own < 15 || own > 600 || own == d.durationMin) return d;
    return VisitDraft(
      orderId: d.orderId,
      bookingId: d.bookingId,
      customerName: d.customerName,
      currentStart: d.currentStart,
      date: d.date,
      time: d.time,
      durationMin: own,
      serviceId: d.serviceId,
      note: d.note,
    );
  }

  /// The price after the client or the visit type changed (haldus.html syncVisitPrice): an empty field takes her list
  /// price; her list price of a type where none applies any more is taken away
  String syncVisitPrice(String orderId, String serviceId, String price) {
    final list = listPriceFor({'orderId': orderId}, serviceId);
    if (price.isEmpty) return list;
    final prices = (provider?['availability'] as Map?)?['extraPrices'];
    final own = prices is Map ? _str(prices[serviceId]) : '';
    if (list.isEmpty && own.isNotEmpty && price == own) return '';
    return price;
  }

  /// A day and a clock in the desk's zone that have already passed: the visit is added as done (haldus.html saveVisit)
  bool isPastStart(String date, String time) {
    final at = zonedMoment(date, time, zone);
    return at != null && at.isBefore(now);
  }
}
