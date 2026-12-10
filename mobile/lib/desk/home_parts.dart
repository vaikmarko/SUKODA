import '../dates.dart';
import 'homes.dart';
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
    String week(String dow) => t(other, {'dow': dow, 'time': s.time, 'from': listDate(s.anchorDate)});
    if (lang == 'en') {
      final dow = weekdayName(s.anchorDate, 'en');
      final ord = '$nth${['th', 'st', 'nd', 'rd'][(nth % 10 > 3 || (nth % 100) ~/ 10 == 1) ? 0 : nth % 10]}';
      return monthly ? t('desk.schedPreviewMonth', {'nth': ord, 'dow': dow, 'time': s.time}) : week(dow);
    }
    if (lang == 'ru') {
      final dow = weekdayName(s.anchorDate, 'ru');
      return monthly ? t('desk.schedPreviewMonth', {'nth': ruWeekdayOrdinal(nth, jsDow), 'dow': dow, 'time': s.time}) : week(dow);
    }
    if (lang != 'et') {
      // A language added after ru: the weekday and a bare day number, as its schedPreview texts are written
      final dow = weekdayName(s.anchorDate, lang);
      return monthly ? t('desk.schedPreviewMonth', {'nth': '$nth', 'dow': dow, 'time': s.time}) : week(dow);
    }
    // haldus.html WEEKDAYS: the same words as dates.dart's Estonian weekdays
    final dow = weekdayName(s.anchorDate, 'et');
    if (monthly) return t('desk.schedPreviewMonth', {'nth': '$nth', 'dow': dow, 'time': s.time});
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
}
