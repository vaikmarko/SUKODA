import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/desk/money.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/desk-money.json: desks and what haldus.html's Konto rows, Kuu kokkuvõte with its statement,
/// Pakett and Kutsu kolleeg show on them, written by the page's own methods and markup
/// (functions/test/toolaud-kopia.test.js). The same questions asked of the Dart copies. Plan osa 5c.
final _fixture = jsonDecode(File('../functions/test/fixtures/desk-money.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang, [String? country]) => (key, [vars = const {}]) => _texts.get(key, lang, vars, country);

/// Everything the page answered, in the fixture's shape
Map<String, dynamic> _view(Map<String, dynamic> me, Map<String, dynamic> k) {
  final v = DeskView(me: me, lang: k['lang'] as String, now: DateTime.parse(k['now'] as String), t: _tr(k['lang'] as String, (me['provider'] as Map?)?['country'] as String?));
  final invoices = [for (final x in (k['invoices'] as List?) ?? const []) x as Map<String, dynamic>];
  final n = v.monthChoices.length;
  return {
    'konto': {
      'month': v.customers.isNotEmpty ? {'label': v.monthRowLabel, 'side': v.sumShort(v.currentMonthCents)} : null,
      'plan': v.planRowText,
      'colleague': v.colleagueUrl != null ? v.t('desk.colleagueSub') : null,
    },
    'opens': v.monthPos(-1),
    'months': [
      for (var i = 0; i < n; i++)
        () {
          final block = v.monthBlock(i);
          final month = '${block['month']}';
          final homes = v.monthHomes(block);
          final s = homes.isEmpty ? null : v.statement(block);
          return {
            'month': month,
            'title': v.invoiceMonthLabel(month),
            'prevOff': v.monthPos(i) <= 0,
            'nextOff': v.monthPos(i) >= n - 1,
            'total': v.sumShort((block['cents'] as num).round()),
            'count': homes.isEmpty ? null : v.monthCountLine(block),
            'empty': homes.isEmpty,
            'homes': [
              for (final h in homes)
                {
                  'name': '${h['customerName']}',
                  'meta': v.homeCountLine(h),
                  'sum': v.homeSum(block, h),
                  'sent': v.homeSent(month, h),
                  'mark': v.homeToMark(month, h),
                },
            ],
            // The web's Blob holds the text; its type is what the share sheet is told
            'statement': s == null ? null : {'text': s.text, 'type': 'text/csv;charset=utf-8', 'name': s.name},
          };
        }(),
    ],
    'plan': {
      'line': v.planLine,
      'invoices': [
        for (final inv in invoices) {'line': v.invoiceRow(inv), 'amount': v.invoiceAmount(inv), 'href': v.invoicePdf(inv)},
      ],
    },
    'colleague': {
      'link': v.linkText(v.colleagueUrl),
      'rows': [for (final c in v.colleagues) {'name': '${c['name']}', 'side': v.colleagueSide(c)}],
    },
  };
}

void main() {
  final desks = [for (final d in _fixture['desks'] as List) d as Map<String, dynamic>];

  test('the fixture has its floor', () {
    final cases = [for (final d in desks) ...(d['cases'] as List).cast<Map<String, dynamic>>()];
    expect(desks.length, greaterThanOrEqualTo(10));
    expect(cases.length, greaterThanOrEqualTo(36));
    expect((_fixture['placeholders'] as List).length, greaterThanOrEqualTo(12));
    expect((_fixture['counts'] as List).length, greaterThanOrEqualTo(180));
    for (final lang in ['et', 'en', 'ru', 'es']) {
      expect(cases.any((c) => c['lang'] == lang && (c['want']['months'] as List).any((m) => m['statement'] != null)), isTrue, reason: lang);
      expect(cases.any((c) => c['lang'] == lang && (c['want']['plan']['invoices'] as List).isNotEmpty), isTrue, reason: lang);
      expect(cases.any((c) => c['lang'] == lang && ((c['invoices'] as List?) ?? const []).any((i) => i['pdf'] == null)), isTrue, reason: 'no PDF in $lang');
    }
  });

  for (final desk in desks) {
    for (final k in (desk['cases'] as List).cast<Map<String, dynamic>>()) {
      test('${desk['name']}: ${k['name']}', () {
        final me = jsonDecode(jsonEncode(desk['me'])) as Map<String, dynamic>;
        final want = jsonDecode(jsonEncode(k['want'])) as Map<String, dynamic>;
        // The one answer the app gives otherwise: an invoice with no PDF links nothing, where the web links Stripe's
        // invoice page (plan osa 5c, Veebist erineb)
        final invoices = (k['invoices'] as List?) ?? const [];
        for (var i = 0; i < invoices.length; i++) {
          if (invoices[i]['pdf'] == null) want['plan']['invoices'][i]['href'] = null;
        }
        expect(jsonDecode(jsonEncode(_view(me, k))), want);
      });
    }
  }

  test('an empty price field\'s example is in what she charges in', () {
    for (final c in (_fixture['placeholders'] as List).cast<Map<String, dynamic>>()) {
      final me = {'provider': {if (c['currency'] != null) 'currency': c['currency']}};
      final v = DeskView(me: me, lang: c['lang'] as String, now: DateTime.utc(2026), t: _tr(c['lang'] as String, (me['provider'] as Map?)?['country'] as String?));
      final want = c['want'] as Map<String, dynamic>;
      expect([v.pricePh, v.pricePh, v.sumShort(6500), v.sumShort(6500), v.sumShort(2000), v.priceNotePh],
          [for (final k in ['visit', 'confirm', 'client', 'schedule', 'own', 'note']) want[k]], reason: '$c');
    }
  });

  test('countWord: the number and its word in every language', () {
    for (final c in (_fixture['counts'] as List).cast<Map<String, dynamic>>()) {
      final v = DeskView(me: const {}, lang: c['lang'] as String, now: DateTime.utc(2026), t: _tr(c['lang'] as String));
      expect(v.countWord(c['n'] as int, c['kind'] as String), c['want'], reason: '$c');
    }
  });

  test('an invoice without its PDF has no link: Stripe\'s invoice page is not linked (plan osa 5c, question 1)', () {
    final v = DeskView(me: const {}, lang: 'et', now: DateTime.utc(2026, 12, 11), t: _tr('et'));
    expect(v.invoicePdf({'id': 'in_9', 'pdf': null, 'url': 'https://invoice.stripe.com/i/x'}), isNull);
    expect(v.invoicePdf({'id': 'in_9', 'pdf': 'https://pay.stripe.com/invoice/x/pdf'}), 'https://pay.stripe.com/invoice/x/pdf');
  });
}
