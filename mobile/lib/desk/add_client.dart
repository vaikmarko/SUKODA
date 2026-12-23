import '../dates.dart';
import '../riik.dart';
import 'calendar.dart';
import 'requests.dart';
import 'today.dart';

/// Lisa klient's form, the fields of haldus.html blankCustomerForm (plan osa 4c)
class ClientForm {
  String name = '', email = '', phone = '', address = '', size = 'medium', frequency = 'biweekly', oneOffDate = '', time = '10:00';
  String price = '', contact2Name = '', contact2Email = '';

  /// Empty when the server names no language (one from before the language row): the row stays hidden and the server picks
  String lang = '';
  int weekday = 2;
  List<String> services = [];
  bool showContact2 = false, force = false;
}

/// What the form shows once the client is in: the web's customerModal.done, and whether the answer was lost on the way
/// (`unsure`: no link, and a line that says how to send it again)
class ClientDone {
  const ClientDone({
    required this.name,
    required this.email,
    this.when = '',
    this.inviteUrl = '',
    this.welcomeSent = false,
    this.missed = false,
    this.unsure = false,
  });
  final String name, email, when, inviteUrl;
  final bool welcomeSent, missed, unsure;
}

/// The answer of „Lisa klient“: the client is in, an error to show (empty when the session ended), or the server knows
/// a home with this e-mail and the form asks whether this one is new (EXISTING_ORDER)
class ClientAdd {
  const ClientAdd({this.done, this.error = '', this.existing = false});
  final ClientDone? done;
  final String error;
  final bool existing;
}

/// The extras Lisa klient offers and their texts, in haldus.html offerServices's order
const _picks = [
  ('windows', 'desk.svcWindows'),
  ('deep-clean', 'desk.svcDeep'),
  ('mattress', 'desk.svcLinens'),
  ('hood-filter', 'desk.svcHood'),
  ('dishwasher-filter', 'desk.svcDish'),
  ('washer-service', 'desk.svcWasher'),
];

String _two(int n) => n.toString().padLeft(2, '0');
String _ymd(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${_two(d.month)}-${_two(d.day)}';

/// haldus.html Lisa klient (osa 4c), with the web's names
extension AddClient on DeskView {
  /// availForm.days as availFormFrom fills it from provider.availability: Monday to Friday when none are saved
  List<int> get workDays {
    final days = (provider?['availability'] as Map?)?['days'];
    return days is List && days.isNotEmpty ? [for (final d in days) if (d is num) d.toInt()] : const [1, 2, 3, 4, 5];
  }

  /// clientBack: „‹ Tööd“ when the form was opened from the first-day card, else „‹ Kodud“
  String clientBack(String from) => t(from == 'today' ? 'desk.tabToday' : 'desk.tabHomes');

  /// toggleService: a tap ticks an extra or takes it off, in the order tapped
  void toggleService(ClientForm f, String id) => f.services.contains(id) ? f.services.remove(id) : f.services.add(id);

  ClientForm blankCustomerForm() {
    final days = workDays;
    return ClientForm()
      ..weekday = days.contains(2) ? 2 : days.first
      ..frequency = isCleaningProvider ? 'biweekly' : 'once'
      ..oneOffDate = shiftDateString(todayStr, 1)
      ..lang = provider?['clientLang'] as String? ?? '';
  }

  List<(String, String)> get sizeChoices => const [('small', 'desk.sizeSmall'), ('medium', 'desk.sizeMed'), ('large', 'desk.sizeLarge')];

  List<(String, String)> get rhythmChoices => const [
        ('weekly', 'desk.schedWeek'),
        ('biweekly', 'desk.schedTwo'),
        ('monthly', 'desk.schedMonth'),
        ('once', 'desk.schedOnce'),
        ('none', 'desk.schedFlex'),
      ];

  /// In the order of the country's week; the number kept for a day stays (1 Monday … 7 Sunday)
  List<(int, String)> get weekdayChoices {
    final labels = t('desk.calWeekdays').split(',');
    final days = workDays;
    return [for (final n in weekOrder(const [1, 2, 3, 4, 5, 6, 7], country)) if (days.contains(n)) (n, n <= labels.length ? labels[n - 1] : '$n')];
  }

  List<String> get hourChoices => const ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];

  /// Her own extras: the six the form offers that her country's catalogue marks as done by a provider
  List<(String, String)> get offerServices {
    final have = {for (final m in maintenanceCatalogue) if (m['byProvider'] == true) m['id']};
    return [for (final p in _picks) if (have.contains(p.$1)) (p.$1, t(p.$2))];
  }

  /// The template shows the extras to a cleaner only (`isCleaningProvider && offerServices.length`)
  bool get servicesShown => isCleaningProvider && offerServices.isNotEmpty;

  int durationForSize(String size) => const {'small': 120, 'medium': 180, 'large': 240}[size] ?? 180;

  /// The next such weekday after today; today's own weekday is a week away, as the web counts it
  String nextWeekday(int weekday) {
    final base = DateTime.utc(int.parse(todayStr.substring(0, 4)), int.parse(todayStr.substring(5, 7)), int.parse(todayStr.substring(8, 10)), 12);
    var add = (weekday % 7 - base.weekday % 7 + 7) % 7;
    if (add == 0) add = 7;
    return _ymd(base.add(Duration(days: add)));
  }

  /// The same day `n` months on, or the month's last day when it is shorter (31 January + 1 is 28 February)
  String addMonthsStr(String dateStr, int n) {
    final p = dateStr.split('-').map(int.tryParse).toList();
    if (p.length != 3 || p.any((x) => x == null || x == 0)) return dateStr;
    final first = DateTime.utc(p[0]!, p[1]! + n, 1, 12);
    final last = DateTime.utc(first.year, first.month + 1, 0).day;
    return _ymd(DateTime.utc(first.year, first.month, p[2]! < last ? p[2]! : last, 12));
  }

  int intervalOf(String id) {
    final row = maintenanceCatalogue.where((m) => m['id'] == id).firstOrNull;
    final n = row?['intervalMonths'];
    return row == null ? 6 : (n is num ? n.toInt() : 0);
  }

  bool shownDay(ClientForm f) => f.frequency != 'none' && f.frequency != 'once';
  bool shownDate(ClientForm f) => f.frequency == 'once';
  bool shownTime(ClientForm f) => f.frequency != 'none';

  /// The first visit's day: the date of a single visit, the next chosen weekday of a schedule
  String anchorOf(ClientForm f) => f.frequency == 'once' ? (f.oneOffDate.isNotEmpty ? f.oneOffDate : todayStr) : nextWeekday(f.weekday);

  String firstVisitLine(ClientForm f) {
    if (f.frequency == 'none') return '';
    final date = f.frequency == 'once' ? f.oneOffDate : nextWeekday(f.weekday);
    if (date.isEmpty) return '';
    final line = t('desk.firstVisit', {'when': fmtDateLong(date), 'time': clock(f.time), 'hours': '${durationForSize(f.size) ~/ 60}'});
    return f.frequency != 'once' && holidayName(date) != null ? '$line ${t('desk.holidaySkip')}' : line;
  }

  /// saveCustomer's body: the fields as typed (the server trims and lowers the e-mail), the welcome always asked for
  Map<String, dynamic> customerBody(ClientForm f) {
    final once = f.frequency == 'once';
    final schedule = f.frequency != 'none' && !once;
    return {
      'name': f.name.trim(),
      'email': f.email,
      'phone': f.phone,
      'address': f.address.trim(),
      'size': f.size,
      'sendWelcome': true,
      'force': f.force,
      if (f.lang.isNotEmpty) 'lang': f.lang,
      'contacts': [
        if (f.showContact2 && (f.contact2Name.isNotEmpty || f.contact2Email.isNotEmpty))
          {'name': f.contact2Name, 'email': f.contact2Email, 'notify': true},
      ],
      if (schedule)
        'schedule': {'frequency': f.frequency, 'anchorDate': anchorOf(f), 'time': f.time, 'durationMin': durationForSize(f.size), 'price': f.price},
      if (once && f.oneOffDate.isNotEmpty) 'oneOffVisit': {'date': f.oneOffDate, 'time': f.time, 'price': f.price},
    };
  }

  /// The done view's first visit: the first visit the server made, or the schedule's anchor at its clock
  String addedWhen(List<Object?> createdVisits, ClientForm f) {
    final first = createdVisits.isEmpty ? null : createdVisits.first;
    if (first is Map && first['scheduledAt'] is String && (first['scheduledAt'] as String).isNotEmpty) return whenMid(first['scheduledAt'] as String);
    return shownDay(f) ? whenMid(anchorOf(f), f.time) : '';
  }
}
