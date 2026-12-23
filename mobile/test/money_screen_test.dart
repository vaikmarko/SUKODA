import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:plugin_platform_interface/plugin_platform_interface.dart';
import 'package:share_plus/share_plus.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/homes_screen.dart';
import 'package:sukoda/desk/money.dart';
import 'package:sukoda/desk/money_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/shells.dart';
import 'package:sukoda/widgets.dart';
import 'package:url_launcher_platform_interface/link.dart';
import 'package:url_launcher_platform_interface/url_launcher_platform_interface.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskInvoices, deskKonto, deskMoney, show;

/// Konto's money rows, Kuu kokkuvõte, Pakett and Kutsu kolleeg through the screen (plan osa 5c). The answers are those
/// of desk-money.json's copies; here is what a tap does.

/// The desk on deskMorning against a server that keeps the marks. `gate` holds the mark's answer.
Future<Rig> onKonto(WidgetTester tester, {Map<String, dynamic>? me, int earned = 1250, Completer<void>? gate, String lang = 'et', TestClock? clock}) async {
  final data = me ?? deskMoney();
  final provider = data['provider'] as Map<String, dynamic>;
  final rig = Rig(
    session: Session('m' * 40, desk: true),
    prefs: {AppState.langKey: lang},
    clock: (clock ?? TestClock(deskMorning)).call,
    answer: (req) async {
      switch (req.url.path) {
        case '/api/haldus/auth/validate':
          return json(200, {'valid': true});
        case '/api/haldus/me':
          return json(200, jsonDecode(jsonEncode(data)) as Map<String, dynamic>);
        case '/api/haldus/earned':
          return json(200, {'cents': earned});
        case '/api/haldus/billing/invoices':
          return json(200, {'invoices': deskInvoices});
        case '/api/haldus/invoices/mark':
          if (gate != null) await gate.future;
          final b = jsonDecode(req.body) as Map<String, dynamic>;
          final months = provider['invoicedMonths'] = Map<String, dynamic>.of((provider['invoicedMonths'] as Map?)?.cast<String, dynamic>() ?? {});
          months[b['month'] as String] = {...((months[b['month']] as List?) ?? const []), b['orderId']}.toList();
          return json(200, {'success': true, 'invoiced': true, 'invoicedMonths': months});
      }
      return json(404, {'error': 'Not found'});
    },
  );
  await show(tester, SukodaApp(state: rig.state), 390, height: 900);
  await tester.runAsync(rig.state.start);
  await tester.pumpAndSettle();
  await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
  await tester.runAsync(settle);
  await tester.pumpAndSettle();
  return rig;
}

Future<void> tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text).first);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).first);
  await tester.pumpAndSettle();
}

/// The row whose name is `name`: its side
String? sideOf(WidgetTester tester, String name) => tester.widget<PRow>(find.ancestor(of: find.text(name), matching: find.byType(PRow))).side;

PStepper stepper(WidgetTester tester, String label) => tester.widget<PStepper>(find.byWidgetPredicate((w) => w is PStepper && w.label == label));

void main() {
  testWidgets('Konto shows the month, Teenitud, Pakett and Kutsu kolleeg with their sides, and reads Teenitud and the invoices as it opens', (tester) async {
    final rig = await onKonto(tester);
    final t = rig.state.t;
    expect(find.byType(DeskAccount), findsOneWidget);
    expect(rig.paths, containsAll(['GET /api/haldus/earned', 'GET /api/haldus/billing/invoices']));
    expect(sideOf(tester, 'Detsembri kokkuvõte'), '560 €');
    expect(find.text(t('desk.earned')), findsOneWidget);
    expect(find.text('12,50 €'), findsOneWidget);
    expect(sideOf(tester, t('desk.planLabel')), 'Makse ei õnnestunud, proovime uuesti');
    expect(sideOf(tester, t('desk.colleagueTitle')), t('desk.colleagueSub'));
    // Teenitud does not open
    expect(find.ancestor(of: find.text(t('desk.earned')), matching: find.byType(InkWell)), findsNothing);
    expect(rig.state.desk!.invoices, hasLength(2));
  });

  testWidgets('Konto with no own home, nothing earned and no colleague link has none of those rows', (tester) async {
    final me = deskKonto();
    for (final c in me['customers'] as List) {
      c['ownHome'] = false;
    }
    final rig = await onKonto(tester, me: me, earned: 0);
    final t = rig.state.t;
    expect(find.textContaining('kokkuvõte'), findsNothing);
    expect(find.text(t('desk.earned')), findsNothing);
    expect(find.text(t('desk.colleagueTitle')), findsNothing);
    expect(find.text(t('desk.planLabel')), findsOneWidget);
  });

  testWidgets('Kuu kokkuvõte opens on this month; the arrows step and rest at the ends; each home its sum and its mark', (tester) async {
    final rig = await onKonto(tester);
    final t = rig.state.t;
    await tapText(tester, 'Detsembri kokkuvõte');
    expect(find.text('Detsember 2026'), findsOneWidget);
    expect(find.text('560 €'), findsOneWidget);
    expect(find.text('13 visiiti · 3 kodu'), findsOneWidget);
    expect(stepper(tester, t('desk.nextMonth')).onTap, isNull);
    expect(find.text('11 korda · lilled'), findsOneWidget);
    expect(find.text('hind kokkuleppel'), findsOneWidget);
    // Kristiina's to mark, Jaan Kask's sent, the home with no orderId neither
    expect(find.text(t('desk.markInvoicedLong')), findsOneWidget);
    expect(find.text(t('desk.invoiceSentDone')), findsOneWidget);
    await tester.tap(find.bySemanticsLabel(t('desk.prevMonth')));
    await tester.pumpAndSettle();
    expect(find.text('November 2026'), findsOneWidget);
    expect(stepper(tester, t('desk.prevMonth')).onTap, isNull);
    expect(find.text(t('desk.markInvoicedLong')), findsNWidgets(2));
    await tester.tap(find.bySemanticsLabel(t('desk.nextMonth')));
    await tester.pumpAndSettle();
    expect(find.text('Detsember 2026'), findsOneWidget);
  });

  testWidgets('Märgi arve saadetuks says Märgin… with the rest resting, then Arve saadetud, with invoiced: true', (tester) async {
    final gate = Completer<void>();
    final rig = await onKonto(tester, gate: gate);
    final t = rig.state.t;
    await tapText(tester, 'Detsembri kokkuvõte');
    rig.calls.clear();
    await tester.tap(find.text(t('desk.markInvoicedLong')));
    await tester.pump();
    expect(find.text(t('desk.saving')), findsOneWidget);
    expect(stepper(tester, t('desk.prevMonth')).onTap, isNull);
    expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
    gate.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(rig.paths, ['POST /api/haldus/invoices/mark']);
    expect(rig.body(0), {'month': '2026-12', 'orderId': 'o1', 'invoiced': true});
    expect(find.text(t('desk.markInvoicedLong')), findsNothing);
    expect(find.text(t('desk.invoiceSentDone')), findsNWidgets(2));
    expect(stepper(tester, t('desk.prevMonth')).onTap, isNotNull);
  });

  testWidgets('a mark in November rests the next month\'s arrow and the other home\'s link too', (tester) async {
    final gate = Completer<void>();
    final rig = await onKonto(tester, gate: gate);
    final t = rig.state.t;
    await tapText(tester, 'Detsembri kokkuvõte');
    await tester.tap(find.bySemanticsLabel(t('desk.prevMonth')));
    await tester.pumpAndSettle();
    expect(find.text(t('desk.markInvoicedLong')), findsNWidgets(2));
    rig.calls.clear();
    await tester.tap(find.text(t('desk.markInvoicedLong')).first);
    await tester.pump();
    expect(find.text(t('desk.saving')), findsOneWidget);
    expect(stepper(tester, t('desk.nextMonth')).onTap, isNull);
    final other = find.byWidgetPredicate((w) => w is PLink && w.label == t('desk.markInvoicedLong'));
    expect(tester.widget<PLink>(other).onPressed, isNull);
    gate.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(rig.body(0), {'month': '2026-11', 'orderId': 'o1', 'invoiced': true});
    expect(stepper(tester, t('desk.nextMonth')).onTap, isNotNull);
    expect(tester.widget<PLink>(other).onPressed, isNotNull);
  });

  testWidgets('a load that no longer has the open month opens the newest', (tester) async {
    final clock = TestClock(deskMorning);
    final rig = await onKonto(tester, clock: clock);
    final t = rig.state.t;
    await tapText(tester, 'Detsembri kokkuvõte');
    await tester.tap(find.bySemanticsLabel(t('desk.prevMonth')));
    await tester.pumpAndSettle();
    expect(find.text('November 2026'), findsOneWidget);
    // January: the server's months are now December and January
    final me = deskMoney();
    final months = (me['invoice'] as Map)['months'] as List;
    months[0]['month'] = '2026-12';
    months[1]['month'] = '2027-01';
    clock.at = DateTime.utc(2027, 1, 5, 9);
    rig.state.desk!.me = me;
    rig.state.desk!.tick();
    await tester.pumpAndSettle();
    expect(find.text('Jaanuar 2027'), findsOneWidget);
    expect(stepper(tester, t('desk.nextMonth')).onTap, isNull);
  });

  testWidgets('at the turn of a month the open month stays and the new one comes after it', (tester) async {
    final clock = TestClock(DateTime.utc(2026, 12, 31, 21));
    final rig = await onKonto(tester, clock: clock);
    final t = rig.state.t;
    await tapText(tester, 'Detsembri kokkuvõte');
    expect(stepper(tester, t('desk.nextMonth')).onTap, isNull);
    // 00:30 on 1 January in Tallinn
    clock.at = DateTime.utc(2026, 12, 31, 22, 30);
    rig.state.desk!.tick();
    await tester.pumpAndSettle();
    expect(find.text('Detsember 2026'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel(t('desk.nextMonth')));
    await tester.pumpAndSettle();
    expect(find.text('Jaanuar 2027'), findsOneWidget);
    expect(find.text(t('desk.monthEmpty')), findsOneWidget);
    expect(find.byType(PGo), findsNothing);
  });

  testWidgets('Laadi väljavõte alla shares the month as sukoda-YYYY-MM.csv and the file is gone after; a failure says so', (tester) async {
    final rig = await onKonto(tester);
    final t = rig.state.t;
    final was = shareFiles;
    addTearDown(() => shareFiles = was);
    ShareParams? seen;
    List<int>? bytes;
    var fail = false;
    shareFiles = (params) async {
      seen = params;
      bytes = await File(params.files!.single.path).readAsBytes();
      if (fail) throw PlatformException(code: 'x');
      return const ShareResult('', ShareResultStatus.dismissed);
    };
    await tapText(tester, 'Detsembri kokkuvõte');
    Future<void> download() async {
      seen = null;
      await tester.runAsync(() async {
        await tester.tap(find.text(t('desk.downloadStatement')));
        // The file goes a moment before the line of a failure comes
        bool done() => seen != null && !File(seen!.files!.single.path).parent.existsSync() && (!fail || rig.state.desk!.toast.isNotEmpty);
        for (var i = 0; i < 2000 && !done(); i++) {
          await Future<void>.delayed(const Duration(milliseconds: 5));
        }
      });
      await tester.pumpAndSettle();
    }

    await download();
    final file = seen!.files!.single;
    expect(file.path.split('/').last, 'sukoda-2026-12.csv');
    expect(file.mimeType, 'text/csv');
    // An iPad opens the sheet from the button; without it share_plus refuses
    expect(seen!.sharePositionOrigin?.isEmpty, isFalse);
    final v = rig.state.desk!.view;
    // Bytes: a decoder drops the byte-order mark the spreadsheet needs
    expect(bytes, utf8.encode(v.statement(v.monthBlock(1)).text));
    expect(File(file.path).existsSync(), isFalse);
    expect(rig.state.desk!.toast, '');
    fail = true;
    await download();
    expect(File(seen!.files!.single.path).existsSync(), isFalse);
    expect(File(seen!.files!.single.path).parent.existsSync(), isFalse);
    expect(find.text(t('desk.actionFailed')), findsOneWidget);
  });

  test('a statement folder left by an app closed while sharing goes at the next start; nothing else does', () async {
    final root = await Directory.systemTemp.createTemp('t');
    addTearDown(() => root.delete(recursive: true));
    final left = await Directory('${root.path}/sukoda-csv-AbC123').create();
    await File('${left.path}/sukoda-2026-11.csv').writeAsString('x');
    final other = await Directory('${root.path}/sukodaother').create();
    final file = await File('${root.path}/sukoda-csv-note').writeAsString('x');
    await sweepStatements(root);
    expect(left.existsSync(), isFalse);
    expect(other.existsSync(), isTrue);
    expect(file.existsSync(), isTrue);
    // A folder that is not there, or a root that is not, is no error
    await sweepStatements(Directory('${root.path}/none'));
  });

  test('the statement file is UTF-8 with its byte-order mark, written in a folder of its own and deleted after', () async {
    final was = shareFiles;
    addTearDown(() => shareFiles = was);
    late List<int> bytes;
    late String path;
    shareFiles = (params) async {
      path = params.files!.single.path;
      bytes = await File(path).readAsBytes();
      return const ShareResult('', ShareResultStatus.success);
    };
    expect(await shareStatement((name: 'sukoda-2026-11.csv', text: '\uFEFF"Kuu";"Ä";"Дом"'), null), isTrue);
    expect(bytes.take(3), [0xEF, 0xBB, 0xBF]);
    expect(bytes, utf8.encode('\uFEFF"Kuu";"Ä";"Дом"'));
    expect(File(path).parent.existsSync(), isFalse);
    expect(File(path).parent.path.split('/').last, startsWith('sukoda-csv-'));
  });

  testWidgets('Pakett shows the line and the paid invoices, a PDF link only where there is one, and nothing to buy even if the server sent plans', (tester) async {
    final was = UrlLauncherPlatform.instance;
    final opened = _Launcher();
    UrlLauncherPlatform.instance = opened;
    addTearDown(() => UrlLauncherPlatform.instance = was);
    final me = deskMoney();
    (me['billing'] as Map<String, dynamic>)
      ..['plans'] = [
        {'id': 'pro', 'name': 'Pro', 'price': 9, 'blurb': 'Piiramatult kodusid', 'names': {'et': 'Pro'}},
      ]
      ..['purchase'] = true;
    final rig = await onKonto(tester, me: me);
    final t = rig.state.t;
    await tapText(tester, t('desk.planLabel'));
    expect(find.text('Pro · 21 kodu · Lõpeb 20. jaan 2027 · makse ei õnnestunud, proovime uuesti'), findsOneWidget);
    expect(find.text('5. dets · in_1QxYzAbCdEfGhIjK'), findsOneWidget);
    expect(find.text('5. nov · SUK-0001'), findsOneWidget);
    expect(find.text('9,00 €'), findsOneWidget);
    expect(find.text('PDF'), findsOneWidget);
    // A touch target, though the word is short
    expect(tester.getSize(find.ancestor(of: find.text('PDF'), matching: find.byType(PLink))).width, greaterThanOrEqualTo(44));
    expect(find.byType(PGo), findsNothing);
    expect(find.byType(PGo2), findsNothing);
    expect(find.textContaining('Piiramatult'), findsNothing);
    expect(find.text('9'), findsNothing);
    await tester.tap(find.text('PDF'));
    await tester.pumpAndSettle();
    expect(opened.urls, ['https://pay.stripe.com/invoice/acct_1/test_2/pdf']);
  });

  testWidgets('Pakett with no invoices stands at the page\'s edge, as every Konto page', (tester) async {
    // A short line: a long one fills the width and would stand at the edge anyway
    final me = deskMoney()
      ..['billing'] = {
        'plan': 'free', 'planName': 'Tasuta', 'planNames': {'et': 'Tasuta', 'en': 'Free', 'ru': 'Бесплатный', 'es': 'Gratis'},
        'grantUntil': null, 'homes': 2, 'limit': 5, 'status': null, 'periodEnd': null, 'cancelAtPeriodEnd': false,
        'hasSubscription': false, 'purchase': false, 'plans': [],
      };
    final rig = await onKonto(tester, me: me);
    final t = rig.state.t;
    rig.state.desk!.invoices = const [];
    await tapText(tester, t('desk.planLabel'));
    expect(tester.getTopLeft(find.text(t('desk.planLabel'))).dx, 17);
    expect(rig.state.desk!.view.planLine, 'Tasuta · 2 / 5 kodu');
    expect(tester.getTopLeft(find.text(rig.state.desk!.view.planLine)).dx, 17);
  });

  testWidgets('Kutsu kolleeg copies with its own toast, Jaga copies when the sheet fails, one black button, and who came', (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
      return null;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    final was = shareSheet;
    addTearDown(() => shareSheet = was);
    final shared = <String>[];
    var opens = true;
    shareSheet = (url, origin) async {
      shared.add(url);
      return opens;
    };
    final rig = await onKonto(tester);
    final t = rig.state.t;
    const url = 'https://sukoda.ee/haldus?alusta&kolleeg=SK-AB12CD34';
    await tapText(tester, t('desk.colleagueTitle'));
    expect(find.text('sukoda.ee/haldus?alusta&kolleeg=SK-AB12CD34'), findsOneWidget);
    expect(find.byType(PGo), findsOneWidget);
    // The black card is no button
    expect(find.ancestor(of: find.text(t('desk.colleagueGift')), matching: find.byType(InkWell)), findsNothing);
    expect(find.text('Liitus · tasuta kuu on sinu'), findsOneWidget);
    expect(find.text('Ootab esimest klienti'), findsOneWidget);
    await tester.tap(find.text(t('desk.copyWord')));
    await tester.pumpAndSettle();
    expect(copied, url);
    expect(find.text(t('desk.colleagueCopied')), findsOneWidget);
    copied = null;
    await tapText(tester, t('desk.shareLink'));
    expect(shared, [url]);
    expect(copied, isNull);
    opens = false;
    rig.state.desk!.say('');
    await tapText(tester, t('desk.shareLink'));
    expect(copied, url);
    expect(rig.state.desk!.toast, t('desk.colleagueCopied'));
  });

  // .h-month-title and .h-big-sum on a narrow phone: the longest months and a sum with thousands stay on one line
  for (final width in [320.0, 390.0]) {
    for (final lang in ['es', 'ru']) {
      testWidgets('Kuu kokkuvõte fits September and a large sum at $width px in $lang', (tester) async {
        final me = deskMoney();
        final months = (me['invoice'] as Map)['months'] as List;
        months[0]['month'] = '2026-09';
        months[0]['cents'] = 1234550;
        months[1]['month'] = '2026-10';
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        rig.state.phase = Phase.desk;
        final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => DateTime.utc(2026, 10, 5, 9))
          ..me = me;
        await show(tester, SukodaApp(state: rig.state), width);
        tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => MonthScreen(state: rig.state, desk: desk)));
        await tester.pumpAndSettle();
        await tester.tap(find.bySemanticsLabel(rig.state.t('desk.prevMonth')));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text(lang == 'es' ? 'Septiembre de 2026' : 'Сентябрь 2026 г.'), findsOneWidget);
        expect(find.text('12\u00a0345,50 €'), findsOneWidget);
        // Whole: a Text kept to one line would cut the end off silently
        for (final s in [lang == 'es' ? 'Septiembre de 2026' : 'Сентябрь 2026 г.', '12\u00a0345,50 €']) {
          final p = tester.renderObject<RenderParagraph>(find.descendant(of: find.text(s), matching: find.byType(RichText)));
          expect(p.didExceedMaxLines, isFalse, reason: '$s is whole');
        }
        // The title stays between its arrows
        final title = tester.getRect(find.text(lang == 'es' ? 'Septiembre de 2026' : 'Сентябрь 2026 г.'));
        expect(title.left, greaterThanOrEqualTo(tester.getRect(find.bySemanticsLabel(rig.state.t('desk.prevMonth'))).right));
        expect(title.right, lessThanOrEqualTo(tester.getRect(find.bySemanticsLabel(rig.state.t('desk.nextMonth'))).left));
      });
    }
  }
}

class _Launcher extends UrlLauncherPlatform with MockPlatformInterfaceMixin {
  final urls = <String>[];

  @override
  LinkDelegate? get linkDelegate => null;

  @override
  Future<bool> canLaunch(String url) async => true;

  @override
  Future<bool> launchUrl(String url, LaunchOptions options) async {
    urls.add(url);
    return true;
  }
}
