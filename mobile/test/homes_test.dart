import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/desk-homes.json: desks and what haldus.html's Kodud, a home's card and the invite link show
/// on them, written by the page's own methods and markup (functions/test/toolaud-kopia.test.js). These are the same
/// questions asked of the Dart copies.
final _fixture = jsonDecode(File('../functions/test/fixtures/desk-homes.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang, [String? country]) =>
    (key, [vars = const {}]) => _texts.get(key, lang, vars, country);

/// Kodud for one desk and one view, in the fixture's shape
Map<String, dynamic> _view(Map<String, dynamic> desk, Map<String, dynamic> view) {
  final v = DeskView(
    me: desk['me'] as Map<String, dynamic>,
    lang: view['lang'] as String,
    now: DateTime.parse(view['now'] as String),
    t: _tr(view['lang'] as String, ((desk['me'] as Map)['provider'] as Map?)?['country'] as String?),
  );
  final homes = <String, dynamic>{};
  for (final c in v.customers) {
    homes['${c['id']}'] = {
      'when': v.homeWhen(c),
      'source': v.clientSource(c),
      'size': v.sizeLabel(c['size']),
      'status': v.statusText(c),
      'profile': v.hasHomeProfile(c) ? [for (final r in v.profileRows(c)) [r.$1, r.$2]] : null,
      'rows': v.homeRows(c),
      'schedule': v.scheduleRows(c) ? v.scheduleLabel(c['schedule']) : null,
      'rhythm': v.scheduleRows(c) ? v.rhythmLine(c) : null,
      'away': v.scheduleRows(c) ? v.awayLine(c) : null,
      'contacts': v.homeRows(c) ? v.contactsLine(c) : null,
      'invoice': [
        for (final b in v.homeInvoice(c['id']))
          {'month': v.invoiceMonthLabel(b.month), 'sum': v.invoiceSum(b), 'lines': [for (final l in b.lines) v.invoiceLine(l)]},
      ],
      'upcoming': [for (final b in v.customerUpcoming(c['id'])) '${b['id']}'],
      'addVisit': v.canAddVisit(c),
      'resend': v.canResend(c),
      'end': v.canEnd(c),
    };
  }
  return {
    'todayStr': v.todayStr,
    'search': v.hasCustomers,
    'invite': v.inviteUrl != null,
    'inviteUrl': v.linkText(v.inviteUrl),
    'searches': [
      for (final q in desk['searches'] as List)
        () {
          final list = v.filteredCustomers(q as String);
          return {'q': q, 'homes': [for (final c in list) '${c['id']}'], 'empty': list.isEmpty ? v.homesEmptyLine(q) : ''};
        }(),
    ],
    'homes': homes,
  };
}

void main() {
  test('the app\'s copies of the desk\'s Kodud logic answer as haldus.html does', () {
    expect(homeProfileFields, _fixture['homeProfileFields'].map((f) => f['key']).toList());
    final desks = (_fixture['desks'] as List).cast<Map<String, dynamic>>();
    final views = [for (final d in desks) ...(d['views'] as List).cast<Map<String, dynamic>>()];
    // Every list has a floor: an emptied list would pass on both sides
    expect(desks.length, greaterThanOrEqualTo(3));
    expect(views.length, greaterThanOrEqualTo(8));
    for (final code in languageCodes) {
      expect(views.any((v) => v['lang'] == code), isTrue, reason: 'a view in $code');
    }
    for (final desk in desks) {
      for (final view in (desk['views'] as List).cast<Map<String, dynamic>>()) {
        expect(_view(desk, view), view['want'], reason: '${desk['name']}, ${view['lang']} ${view['now']}');
      }
    }
  });
}
