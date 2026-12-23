import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/calendar.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/desk-calendar.json: desks and what haldus.html's Kalender and visit form show on them,
/// written by the page's own methods (functions/test/toolaud-kopia.test.js). These are the same questions asked of the
/// Dart copies.
final _fixture =
    jsonDecode(File('../functions/test/fixtures/desk-calendar.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang, [String? country]) =>
    (key, [vars = const {}]) => _texts.get(key, lang, vars, country);

List<Map<String, dynamic>> _list(Object? v) => (v as List).cast<Map<String, dynamic>>();

List<String> _ids(List<Map<String, dynamic>> list) => [for (final b in list) '${b['id']}'];

Map<String, dynamic> _form(DeskView v, VisitDraft f) => {
  'orderId': f.orderId,
  'bookingId': f.bookingId,
  'customerName': f.customerName,
  'currentStart': f.currentStart,
  'date': f.date,
  'time': f.time,
  'durationMin': f.durationMin,
  'serviceId': f.serviceId,
  'note': f.note,
  'title': v.visitTitle(f),
  'subtitle': v.visitSubtitle(f),
};

/// Kalender for one desk and one view, in the fixture's shape
Map<String, dynamic> _view(Map<String, dynamic> desk, Map<String, dynamic> view) {
  final v = DeskView(
    me: desk['me'] as Map<String, dynamic>,
    lang: view['lang'] as String,
    now: DateTime.parse(view['now'] as String),
    t: _tr(view['lang'] as String, ((desk['me'] as Map)['provider'] as Map?)?['country'] as String?),
  );
  final month = view['month'] as String;
  final cells = v.calCells(month);
  final visits = <String, dynamic>{};
  for (final c in cells) {
    for (final b in c.items) {
      visits['${b['id']}'] = {
        'chip': v.chipClass(b),
        'name': v.firstName(b['customerName']),
        'time': v.fmtTime(b['scheduledAt'] as String?),
        'street': v.streetTitle(b),
        'meta': v.visitRowMeta(b, false),
        'metaOwn': v.visitRowMeta(b, true),
        'side': v.visitRowSide(b),
        'live': v.visitIsLive(b),
        'past': v.visitIsPast(b),
        'form': _form(v, v.openVisitModal(booking: b)),
      };
    }
  }
  return {
    'todayStr': v.todayStr,
    'monthLabel': v.calMonthLabel(month),
    'weekdays': v.calDays,
    'activeCustomers': _ids(v.activeCustomers),
    'cells': [
      for (final c in cells)
        {
          'date': c.date,
          'day': c.date.isEmpty ? '' : c.day,
          'items': _ids(c.items),
          'holiday': c.holiday,
          'label': c.date.isEmpty ? null : v.cellLabel(c),
        },
    ],
    'visits': visits,
    'forms': [
      for (final f in _list(desk['forms']))
        _form(v, v.openVisitModal(date: f['date'] as String?, orderId: f['orderId'] as String?)),
    ],
    'prices': [
      for (final p in _list(desk['prices']))
        {
          'price': v.syncVisitPrice(p['orderId'] as String, p['serviceId'] as String, p['price'] as String),
          'applies': v.priceApplies(p, p['serviceId']),
          'own': v.ownClientOrder(p['orderId']),
        },
    ],
    'isPast': [for (final m in _list(desk['moments'])) v.isPastStart(m['date'] as String, m['time'] as String)],
    'holidays': [for (final d in (desk['days'] as List)) v.holidayName(d as String)],
    'services': [for (final s in v.catalogue) v.svcName(s)],
  };
}

void main() {
  setUpAll(initDates);

  test('Kalender and the visit form answer as haldus.html does on every desk of the fixture', () {
    final desks = _list(_fixture['desks']);
    final views = desks.expand((d) => _list(d['views'])).toList();
    // Every list has a floor: an emptied list would pass on both sides
    expect(desks.length, greaterThanOrEqualTo(4));
    expect(views.length, greaterThanOrEqualTo(10));
    expect(views.expand((v) => (v['want']['visits'] as Map).keys).length, greaterThanOrEqualTo(40));
    for (final code in languageCodes) {
      expect(views.any((v) => v['lang'] == code), isTrue, reason: 'a view in $code');
    }
    for (final desk in desks) {
      for (final view in _list(desk['views'])) {
        expect(_view(desk, view), view['want'], reason: '${desk['name']}, ${view['lang']} ${view['now']} ${view['month']}');
      }
    }
  });

  test('Easter and the holidays of a year fall where the page puts them', () {
    final easterWant = (_fixture['easter'] as Map).cast<String, String>();
    expect(easterWant.length, greaterThanOrEqualTo(60));
    easterWant.forEach((y, want) => expect(easter(int.parse(y)).toIso8601String().substring(0, 10), want, reason: y));
    (_fixture['holidays'] as Map).forEach((y, want) => expect(holidays(int.parse(y as String)), want, reason: y));
  });

  test('the month heading reads as the page writes it in every language', () {
    final labels = _list(_fixture['monthLabels']);
    expect(labels.length, 12 * languageCodes.length);
    for (final c in labels) {
      expect(monthTitle(c['month'] as String, c['lang'] as String), c['want'], reason: '${c['lang']} ${c['month']}');
    }
  });
}
