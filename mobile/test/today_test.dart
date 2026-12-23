import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/desk-today.json: desks and what haldus.html shows on them, written by the page's own methods
/// (functions/test/toolaud-kopia.test.js). These are the same questions asked of the Dart copies.
final _fixture =
    jsonDecode(File('../functions/test/fixtures/desk-today.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang, [String? country]) =>
    (key, [vars = const {}]) => _texts.get(key, lang, vars, country);

List<Map<String, dynamic>> _list(Object? v) => (v as List).cast<Map<String, dynamic>>();

DeskView _view(Map<String, dynamic> me, String lang, String now, {DoneInfo? done}) =>
    DeskView(me: me, lang: lang, now: DateTime.parse(now), t: _tr(lang, (me['provider'] as Map?)?['country'] as String?), done: done);

/// What Tööd, the visit card and „Jäi ära“ show for one visit, in the fixture's shape
Map<String, dynamic> _visit(DeskView v, Map<String, dynamic> b) => {
  'eyebrow': v.visitEyebrow(b),
  'street': v.streetTitle(b),
  'jobLine': v.visitJobLine(b),
  'rows': [
    for (final r in v.visitRows(b)) {'key': r.key, 'label': r.label, 'value': r.value},
  ],
  'code': v.entranceCode(b),
  'time': v.fmtTime(b['scheduledAt'] as String?),
  'when': v.visitWhen(b),
  'whenLine': v.whenLine(b['scheduledAt'] as String?),
  'laterMeta': v.laterMeta(b),
  'unmarkedLine': v.unmarkedLine(b),
  'canMark': v.canMark(b),
  'cancelSubtitle': v.cancelSubtitle(b),
  'phone': v.residentPhone(b) ?? '',
  'address': v.addressFor(b) ?? '',
  'tel': v.telHref(v.residentPhone(b)),
};

List<String> _ids(List<Map<String, dynamic>> list) => [for (final b in list) '${b['id']}'];

void main() {
  setUpAll(initDates);

  test('Tööd and the visit card answer as haldus.html does on every desk of the fixture', () {
    final desks = _list(_fixture['desks']);
    // Every list has a floor: an emptied list would pass on both sides
    expect(desks.length, greaterThanOrEqualTo(11));
    expect(desks.expand((d) => d['views'] as List).length, greaterThanOrEqualTo(29));
    for (final desk in desks) {
      final me = desk['me'] as Map<String, dynamic>;
      for (final view in _list(desk['views'])) {
        final v = _view(me, view['lang'] as String, view['now'] as String);
        final want = view['want'] as Map<String, dynamic>;
        final where = '${desk['name']}, ${view['lang']} ${view['now']}';
        expect(
          {
            'todayStr': v.todayStr,
            'todayHeading': v.todayHeading,
            'hasCustomers': v.hasCustomers,
            'isCleaningProvider': v.isCleaningProvider,
            'todayVisits': _ids(v.todayVisits),
            'tomorrowVisits': _ids(v.tomorrowVisits),
            'unmarkedPast': _ids(v.unmarkedPast),
            'unmarkedShown': _ids(v.unmarkedPast.take(unmarkedShown).toList()),
          },
          {
            for (final k in want.keys)
              if (k != 'visits') k: want[k],
          },
          reason: where,
        );
        final visits = want['visits'] as Map<String, dynamic>;
        final listed = [...v.unmarkedPast, ...v.todayVisits, ...v.tomorrowVisits];
        expect(_ids(listed).toSet(), visits.keys.toSet(), reason: where);
        for (final b in listed) {
          expect(_visit(v, b), visits[b['id']], reason: '$where, ${b['id']}');
        }
      }
    }
  });

  test('Tehtud on the card answers as markTodayDone does: the money before the reload, the next time after it', () {
    var cases = 0;
    for (final desk in _list(_fixture['desks'])) {
      final me = desk['me'] as Map<String, dynamic>;
      for (final done in _list(desk['done'] ?? const [])) {
        final lang = done['lang'] as String, now = done['now'] as String;
        final before = _view(me, lang, now);
        final after = _view({...me, 'bookings': done['after']}, lang, now);
        final b = before.bookings.firstWhere((o) => o['id'] == done['visit']);
        final info = before.doneInfo(b, done['res'] as Map<String, dynamic>, after);
        final shown = _view(after.me, lang, now, done: info);
        final next = shown.nextHomeVisit;
        expect(
          {
            'doneInfo': {
              'id': info.id,
              'orderId': info.orderId,
              'street': info.street,
              'name': info.name,
              'firstName': info.firstName,
              'cents': info.cents,
              'notified': info.notified,
              'next': info.next,
            },
            'subtitle': shown.doneSubtitle(info),
            'notice': shown.doneNotice(info),
            'cents': shown.doneCents(info),
            'nextHome': next?['id'],
            'nextHomeLabel': next == null ? '' : shown.nextHomeLabel(next),
          },
          done['want'],
          reason: '${desk['name']}, Tehtud on ${done['visit']}',
        );
        cases++;
      }
    }
    expect(cases, greaterThanOrEqualTo(4));
  });

  test('Tehtud on an unmarked row picks the toast completeVisit picks', () {
    final v = _view({}, 'et', '2026-12-10T09:00:00Z');
    expect(_list(_fixture['toasts']).length, greaterThanOrEqualTo(7));
    for (final c in _list(_fixture['toasts'])) {
      expect(v.markedToast(c['res'] as Map<String, dynamic>), 'desk.${c['want']}', reason: jsonEncode(c['res']));
    }
  });

  test('Juhata kohale opens Apple Maps on iOS and Google Maps elsewhere, with the address as the web encodes it', () {
    final v = _view({}, 'et', '2026-12-10T09:00:00Z');
    expect(_list(_fixture['maps']).length, greaterThanOrEqualTo(5));
    for (final c in _list(_fixture['maps'])) {
      final address = c['address'] as String;
      expect([v.mapsHref(address, ios: true), v.mapsHref(address, ios: false)], c['want'], reason: address);
    }
  });

  test('a server error reads as the desk\'s failText writes it', () {
    expect(_list(_fixture['errors']).length, greaterThanOrEqualTo(21));
    for (final e in _list(_fixture['errors'])) {
      final lang = e['lang'] as String;
      final t = _tr(lang);
      final fallback = e['fallback'] == null ? '' : t('desk.${e['fallback']}');
      expect(
        deskErrText(e['data'] as Map<String, dynamic>?, e['status'] as int, lang, e['country'] as String?, t, fallback),
        e['want'],
        reason: jsonEncode(e),
      );
    }
  });

  test('a service reads in the desk\'s language as nameOf writes it: serviceNames, names, serviceName, name', () {
    final cases = _list(_fixture['names']);
    expect(cases.length, greaterThanOrEqualTo(9));
    for (final c in cases) {
      final v = _view({}, c['lang'] as String, '2026-12-10T09:00:00Z');
      expect(v.nameOf(c['x'] as Map?), c['want'], reason: jsonEncode(c));
    }
  });
}
