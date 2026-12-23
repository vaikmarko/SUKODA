import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/desk-requests.json: desks and what haldus.html's Soovid shows on them, written by the page's
/// own methods (functions/test/toolaud-kopia.test.js). These are the same questions asked of the Dart copies.
final _fixture =
    jsonDecode(File('../functions/test/fixtures/desk-requests.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang, [String? country]) =>
    (key, [vars = const {}]) => _texts.get(key, lang, vars, country);

List<Map<String, dynamic>> _list(Object? v) => (v as List).cast<Map<String, dynamic>>();

List<String> _ids(List<Map<String, dynamic>> list) => [for (final r in list) '${r['id']}'];

/// What Soovid, „Kinnita“ and „Paku teist aega“ show for one wish, in the fixture's shape
Map<String, dynamic> _wish(DeskView v, Map<String, dynamic> r) {
  final confirm = v.openConfirmRequest(r);
  final propose = v.openPropose(r);
  final thread = v.threadMessages(r);
  final shown = v.requestPriceShown(r);
  return {
    'statusLabel': v.requestStatusLabel(r['status'], r),
    'chip': v.requestChip(r['status']),
    'thread': thread,
    'speakers': [for (final m in thread) v.speakerOf(m, r)],
    'lastThreadText': v.lastThreadText(r),
    'hasNewClientMessage': v.hasNewClientMessage(r),
    'termsFor': v.termsFor(r),
    'termsIncluded': v.termsIncluded(r),
    'termsLine': v.termsLine(r),
    'priceIncluded': v.priceIncluded(r),
    'listPrice': v.listPriceFor(r, r['serviceId']),
    'priceApplies': v.priceApplies(r, r['serviceId']),
    'priceShown': shown,
    'priceSent': v.requestPriceSent(r, shown),
    'ownClient': v.ownClientRequest(r),
    'confirm': {
      'date': confirm.date,
      'time': confirm.time,
      'durationMin': confirm.durationMin,
      'price': confirm.price,
      'timeOptions': confirm.timeOptions,
    },
    'propose': {'date': propose.date, 'time': propose.time},
    'proposeWished': v.proposeWished(r),
    'wishMeta': v.wishMeta(r),
    'handledWhen': v.handledWhen(r),
    'customerAddress': v.customerAddress(r),
    'wishDay': v.fmtDateLong(r['preferredDate'] as String?),
  };
}

void main() {
  setUpAll(initDates);

  test('„Kinnita“ offers the lengths and „Paku teist aega“ the hours the page offers', () {
    expect(durationOptions, _fixture['durationOptions']);
    expect(proposeClocks, _fixture['proposeClocks']);
  });

  test('Soovid, „Kinnita“ and „Paku teist aega“ answer as haldus.html does on every desk of the fixture', () {
    final desks = _list(_fixture['desks']);
    final views = desks.expand((d) => _list(d['views'])).toList();
    // Every list has a floor: an emptied list would pass on both sides
    expect(desks.length, greaterThanOrEqualTo(4));
    expect(views.length, greaterThanOrEqualTo(5));
    expect(views.expand((v) => (v['want']['requests'] as Map).keys).length, greaterThanOrEqualTo(98));
    for (final code in languageCodes) {
      expect(views.any((v) => v['lang'] == code), isTrue, reason: 'a view in $code');
    }
    for (final desk in desks) {
      final me = desk['me'] as Map<String, dynamic>;
      for (final view in _list(desk['views'])) {
        final lang = view['lang'] as String;
        final v = DeskView(me: me, lang: lang, now: DateTime.parse(view['now'] as String), t: _tr(lang, (me['provider'] as Map?)?['country'] as String?));
        final want = view['want'] as Map<String, dynamic>;
        final where = '${desk['name']}, $lang ${view['now']}';
        final days = (desk['days'] as List).cast<String>();
        expect(
          {
            'todayStr': v.todayStr,
            'pendingRequests': _ids(v.pendingRequests),
            'proposedRequests': _ids(v.proposedRequests),
            'handledRequests': _ids(v.handledRequests),
            'proposeDays': [
              for (final d in v.proposeDays) {'date': d.date, 'wd': d.wd, 'day': d.day},
            ],
            'conflictLines': [for (final c in _list(desk['conflicts'])) v.conflictLine(c)],
            'fmtDateLong': [for (final d in days) v.fmtDateLong(d)],
            'recordDate': [for (final d in days) v.recordDate(d)],
            'inLang': [for (final x in _list(desk['texts'])) v.inLang(x['texts'], x['fallback'])],
          },
          {
            for (final k in want.keys)
              if (k != 'requests') k: want[k],
          },
          reason: where,
        );
        final requests = want['requests'] as Map<String, dynamic>;
        final listed = [...v.pendingRequests, ...v.proposedRequests, ...v.handledRequests];
        expect(_ids(listed).toSet(), requests.keys.toSet(), reason: where);
        for (final r in listed) {
          expect(_wish(v, r), requests[r['id']], reason: '$where, ${r['id']}');
        }
      }
    }
  });
}
