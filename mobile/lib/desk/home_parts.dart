import '../dates.dart';
import 'calendar.dart';
import 'homes.dart';
import 'requests.dart';
import 'today.dart';

// today.dart, requests.dart and homes.dart keep these private: JavaScript truthiness for the web's `a || b`
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
String _str(Object? v) => _truthy(v) ? '$v' : '';
final _isDay = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// A home's schedule form, the web's detail.scheduleForm
class ScheduleForm {
  ScheduleForm({
    required this.active,
    required this.frequency,
    required this.anchorDate,
    required this.time,
    required this.durationMin,
    required this.price,
  });
  bool active;
  String frequency, anchorDate, time, price;
  int durationMin;

  Map<String, dynamic> toJson() => {
        'active': active,
        'frequency': frequency,
        'anchorDate': anchorDate,
        'time': time,
        'durationMin': durationMin,
        'price': price,
      };
}

/// Kodu rütm's own row, the web's detail.maintForm: a name and how often (6 months when the screen opens)
class MaintForm {
  String name = '';
  int intervalMonths = 6;

  Map<String, dynamic> toJson() => {'name': name, 'intervalMonths': intervalMonths};
}

/// Eemalolek's form, the web's detail.awayForm: the end may stay empty, the start is then sent as the end
class AwayForm {
  String from = '', to = '', note = '';

  Map<String, dynamic> toJson() => {'from': from, 'to': to, 'note': note};
}

/// A row of „Kes saab teated“: the contact as the server keeps it (id, phone, role stay as they were) and what the form
/// edits. `key` is the web's _k, never sent.
class ContactRow {
  ContactRow(this.key, this.saved) : name = _str(saved['name']), email = _str(saved['email']), notify = saved['notify'] != false;

  /// Lisa rida: an empty row that gets the notices
  ContactRow.blank(String key) : this(key, {'name': '', 'email': '', 'phone': '', 'notify': true});
  final String key;
  final Map<String, dynamic> saved;
  String name, email;
  bool notify;
}

/// The forms behind a home's card: haldus.html's methods with the same names, pinned to the page by
/// functions/test/fixtures/desk-homeparts.json (functions/test/toolaud-kopia.test.js and mobile/test/home_parts_test.dart).
/// Plan: docs/plaanid/2026-12-10-mobiilirakendus.md, osa 4d.
extension HomeParts on DeskView {
  /// openDetailView('schedule'): the saved schedule while it is on, else every two weeks from a week ahead at 10:00
  ScheduleForm scheduleFormFor(Map<String, dynamic> c) {
    final s = c['schedule'];
    if (s is Map && s['active'] != false) {
      return ScheduleForm(
        active: true,
        frequency: _str(s['frequency']),
        anchorDate: _str(s['anchorDate']),
        time: _str(s['time']),
        durationMin: s['durationMin'] is num ? (s['durationMin'] as num).toInt() : 180,
        price: _str(s['price']),
      );
    }
    return ScheduleForm(
      active: false,
      frequency: 'biweekly',
      anchorDate: shiftDateString(todayStr, 7),
      time: '10:00',
      durationMin: 180,
      price: '',
    );
  }

  /// schedulePreview: the rule in a sentence, in the desk's language
  String schedulePreview(ScheduleForm s) {
    if (!_isDay.hasMatch(s.anchorDate) || s.time.isEmpty) return '';
    final p = s.anchorDate.split('-').map(int.parse).toList();
    final jsDow = DateTime.utc(p[0], p[1], p[2], 12).weekday % 7;
    final nth = (p[2] / 7).ceil();
    final monthly = s.frequency == 'monthly';
    final other = s.frequency == 'weekly' ? 'desk.schedPreviewWeek' : 'desk.schedPreviewTwo';
    String week(String dow) => t(other, {'dow': dow, 'time': clock(s.time), 'from': listDate(s.anchorDate)});
    if (lang == 'en') {
      final dow = weekdayName(s.anchorDate, 'en');
      final ord = '$nth${['th', 'st', 'nd', 'rd'][(nth % 10 > 3 || (nth % 100) ~/ 10 == 1) ? 0 : nth % 10]}';
      return monthly ? t('desk.schedPreviewMonth', {'nth': ord, 'dow': dow, 'time': clock(s.time)}) : week(dow);
    }
    if (lang == 'ru') {
      final dow = weekdayName(s.anchorDate, 'ru');
      return monthly ? t('desk.schedPreviewMonth', {'nth': ruWeekdayOrdinal(nth, jsDow), 'dow': dow, 'time': clock(s.time)}) : week(dow);
    }
    if (lang != 'et') {
      // A language added after ru: the weekday and a bare day number; Spanish says it in words before the weekday
      final dow = weekdayName(s.anchorDate, lang);
      final ord = lang == 'es' ? const ['primer', 'segundo', 'tercer', 'cuarto', 'quinto'][nth - 1] : '$nth';
      return monthly ? t('desk.schedPreviewMonth', {'nth': ord, 'dow': dow, 'time': clock(s.time)}) : week(dow);
    }
    // haldus.html WEEKDAYS: the same words as dates.dart's Estonian weekdays
    final dow = weekdayName(s.anchorDate, 'et');
    if (monthly) return t('desk.schedPreviewMonth', {'nth': '$nth', 'dow': dow, 'time': clock(s.time)});
    return week(dow.replaceFirst(RegExp(r'päev$'), 'päeval').replaceFirst(RegExp(r'^reede$'), 'reedel'));
  }

  /// ruWeekdayOrdinal: the Russian ordinal agrees with the weekday's gender (haldus-core.js has the same rule)
  String ruWeekdayOrdinal(int nth, int weekday) {
    if (nth < 1) return '';
    final suffix = weekday == 0 ? 'е' : (weekday == 3 || weekday == 5 || weekday == 6) ? 'я' : 'й';
    return '$nth-$suffix';
  }

  /// saveSchedule's toast: the new times, the removed ones, and whether the client got a mail
  String scheduleSavedText(Map<String, dynamic> r) {
    final created = r['created'] is List ? (r['created'] as List).length : 0;
    final removed = _truthy(r['removed']) ? t('desk.scheduleRemovedN', {'n': '${r['removed']}'}) : '';
    return t(r['notified'] == false ? 'desk.scheduleSavedQuiet' : 'desk.scheduleSavedN', {'created': '$created', 'removed': removed});
  }

  /// openDetailView('contacts'): the saved contacts as form rows
  List<ContactRow> contactRowsFor(Map<String, dynamic> c, String Function() key) => [
        for (final ct in (c['contacts'] is List ? c['contacts'] as List : const []))
          if (ct is Map<String, dynamic>) ContactRow(key(), Map<String, dynamic>.of(ct)),
      ];

  /// saveContacts's body: the rows with a name or an e-mail, as the server keeps them, without the form's key
  List<Map<String, dynamic>> contactsBody(List<ContactRow> rows) => [
        for (final r in rows)
          if (r.name.isNotEmpty || r.email.isNotEmpty) {...r.saved, 'name': r.name, 'email': r.email, 'notify': r.notify},
      ];

  // ---------- Kodu rütm and Eemalolek (osa 4e) ----------

  /// The rhythms a row can have: /me's maintenanceIntervals, else the page's own list (haldus.html:1895, 2026)
  List<int> get maintenanceIntervals => me['maintenanceIntervals'] is List
      ? [for (final m in me['maintenanceIntervals'] as List) if (m is num) m.toInt()]
      : const [1, 2, 3, 6, 12, 24];

  String maintIntervalLabel(Object? m) => m == 1
      ? t('desk.intMonthly')
      : m == 12
          ? t('desk.intYearly')
          : m == 24
              ? t('desk.intTwoYears')
              : t('desk.intEvery', {'n': '$m'});

  String maintDueLabel(Map<String, dynamic> it) {
    final date = listDate(it['nextDueAt']);
    final s = it['state'];
    return t(s == 'overdue' ? 'desk.dueOverdue' : s == 'due' ? 'desk.dueSoon' : 'desk.dueNext', {'date': date});
  }

  /// A row's second line (haldus.html:1212): when it is due, how often, and when it was last done and by whom
  String maintMeta(Map<String, dynamic> it) {
    final last = _truthy(it['lastDoneAt'])
        ? ' · ${t('desk.lastDone', {'date': recordDate(_str(it['lastDoneAt']))})}${it['lastDoneBy'] == 'home' ? ' (${t('desk.clientWord')})' : ''}'
        : '';
    return '${maintDueLabel(it)} · ${maintIntervalLabel(it['intervalMonths'])}$last';
  }

  /// The row's dot (haldus.html:1207): late, due within 14 days, or later
  String maintTone(Map<String, dynamic> it) => it['state'] == 'overdue' ? 'err' : it['state'] == 'due' ? 'accent' : 'line';

  /// After the name: who does it
  String maintWho(Map<String, dynamic> it) => '· ${t(it['doneBy'] == 'provider' ? 'desk.byMe' : 'desk.byClient')}';

  /// The link that hands the row over: hers goes to the client, the client's comes to her
  String maintSwitchLabel(Map<String, dynamic> it) => t(it['doneBy'] == 'provider' ? 'desk.giveToClient' : 'desk.takeOver');

  /// A catalogue chip: the job and how often
  String maintChipLabel(Map<String, dynamic> m) => '${svcName(m)} · ${maintIntervalLabel(m['intervalMonths'])}';

  /// Catalogue jobs this home does not have yet; the ones a housekeeper usually does come first, each group in the
  /// catalogue's order (the web's stable sort)
  List<Map<String, dynamic>> maintSuggestionsFor(Map<String, dynamic> c) {
    final have = {for (final i in (c['maintenance'] is List ? c['maintenance'] as List : const [])) if (i is Map && _truthy(i['catalogId'])) i['catalogId']};
    final left = maintenanceCatalogue.where((m) => !have.contains(m['id']));
    return [...left.where((m) => m['byProvider'] == true), ...left.where((m) => m['byProvider'] != true)];
  }

  /// A period's dates, the start alone when it is one day
  String awayRange(Map<String, dynamic> p) =>
      recordDate(_str(p['from'])) + (p['to'] != p['from'] ? ' – ${recordDate(_str(p['to']))}' : '');

  /// A period's second line (haldus.html:1248): who wrote it down, and its note
  String awayMeta(Map<String, dynamic> p) =>
      [p['createdBy'] == 'provider' ? t('desk.addedByYou') : t('desk.addedByClient'), p['note']].where(_truthy).join(' · ');

  /// maintAction's toast after „Tehtud täna“
  String rhythmDoneText(Map<String, dynamic> r) => t(_truthy(r['notified']) ? 'desk.rhythmDoneNotified' : 'desk.rhythmDone');

  /// addCustomerAway's toast: how many visits the period cancelled
  String awaySavedText(Map<String, dynamic> r) {
    final n = r['cancelled'] is List ? (r['cancelled'] as List).length : 0;
    return n > 0 ? t('desk.awaySavedN', {'n': '$n'}) : t('desk.awaySavedNone');
  }

  /// removeCustomerAway's toast: how many times came back
  String awayRemovedText(Map<String, dynamic> r) => t('desk.awayRemovedN', {'n': '${_truthy(r['restored']) ? r['restored'] : 0}'});
}
