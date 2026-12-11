import 'dart:async';
import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/account.dart';
import 'package:sukoda/desk/account_screen.dart';
import 'package:sukoda/desk/calendar.dart' show Calendar;
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/money_screen.dart';
import 'package:sukoda/home/thread_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';
import 'screens_test.dart' show actions, deskInvoices, deskMoney, deskServices, expectWholeNames, screens, show, wordOf;

/// The app's own fonts, so a word is as wide as on the phone. The other screen tests keep the test font, whose square
/// letters are wider than Inter: there a word that fits fits on the phone too, but a row's name would break where the
/// phone's does not.
Future<void> _loadFonts() async {
  for (final (family, files) in [
    ('Inter', ['Inter-400.ttf', 'Inter-500.ttf', 'Inter-600.ttf']),
    ('InterCyrillic', ['InterCyrillic-400.ttf', 'InterCyrillic-500.ttf', 'InterCyrillic-600.ttf']),
    ('CormorantGaramond', ['CormorantGaramond-500.ttf']),
    ('CormorantGaramondCyrillic', ['CormorantGaramondCyrillic-500.ttf']),
  ]) {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File('assets/fonts/$f').readAsBytesSync().buffer)));
    }
    await l.load();
  }
}

void main() {
  setUpAll(_loadFonts);
  // .p-row (osa 5a): the name keeps its longest word whatever the side holds, five periods beside „Puhkus või eemalolek“ too,
  // and the failed payment beside „Pakett“ (osa 5c)
  for (final width in [320.0, 360.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final bold in [false, true]) {
      testWidgets('Konto\'s row names keep whole words at $width px in $lang${bold ? ', bold text' : ''}', (tester) async {
        if (bold) tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(boldText: true);
        addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        rig.state.phase = Phase.desk;
        rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)..me = deskMoney();
        await show(tester, SukodaApp(state: rig.state), width);
        await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
        await tester.pumpAndSettle();
        expectWholeNames(tester);
      });
      }
    }
  }
  // Kuu kokkuvõte and Kutsu kolleeg (osa 5c): a home's name and its side keep their longest words whenever the two fit
  // on the line together, and a colleague's name whenever its side keeps 30 %, as a Konto row's. At the phone's text
  // size, bold, and 130 %; „Отметить счёт отправленным“ and „цена по договорённости“ are the longest sides.
  for (final width in [320.0, 360.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false)]) {
        testWidgets('Kuu kokkuvõte and Kutsu kolleeg keep whole words at $width px in $lang, text ×$scale${bold ? ', bold' : ''}', (tester) async {
          if (bold) tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(boldText: true);
          addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          rig.state.phase = Phase.desk;
          final me = deskMoney();
          // December: the long name at a price with its link, so the side holds „123,50 €“ beside a name too long to sit whole
          final aleksandra = (((me['invoice'] as Map)['months'] as List)[1]['homes'] as List)[1] as Map<String, dynamic>
            ..['orderId'] = 'o3'
            ..['cents'] = 12350;
          (aleksandra['lines'] as List).single['cents'] = 12350;
          final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)
            ..me = me;
          await show(tester, SukodaApp(state: rig.state), width, height: 2000);
          final nav = tester.state<NavigatorState>(find.byType(Navigator).first);
          var lines = 0;
          void homeLines() {
            for (final row in find.byWidgetPredicate((w) => w.runtimeType.toString() == '_HomeLine').evaluate()) {
              final texts = [
                for (final t in find.descendant(of: find.byWidget(row.widget), matching: find.byType(RichText)).evaluate()) t.renderObject! as RenderParagraph,
              ];
              lines++;
              // The name is the first text; the side's stand right of the name's column
              final name = texts.first;
              final edge = name.localToGlobal(Offset.zero).dx + name.constraints.maxWidth;
              final side = [for (final p in texts) if (p.localToGlobal(Offset.zero).dx > edge) p];
              expect(side, isNotEmpty);
              // The sum, first on the side, keeps its line whether or not the words fit: „€“ never alone
              final sum = side.first;
              if (sum.text.toPlainText().endsWith('€')) {
                expect(sum.getMaxIntrinsicWidth(double.infinity), lessThanOrEqualTo(sum.constraints.maxWidth + 0.01), reason: '„${sum.text.toPlainText()}“ on one line');
              }
              // A sum in euros counts whole, as the line measures it
              double unit(RenderParagraph p) => p == sum && p.text.toPlainText().endsWith('€') ? p.getMaxIntrinsicWidth(double.infinity) : wordOf(p);
              double most(Iterable<RenderParagraph> ps) => ps.map(unit).reduce((a, b) => a > b ? a : b);
              final rowWidth = tester.getSize(find.byWidget(row.widget)).width - 40;
              if (most(texts.where((p) => !side.contains(p))) + 12 + most(side) > rowWidth) continue;
              for (final p in texts) {
                expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '„${p.text.toPlainText()}“ keeps its longest word');
              }
            }
          }

          nav.push(MaterialPageRoute<void>(builder: (_) => MonthScreen(state: rig.state, desk: desk)));
          await tester.pumpAndSettle();
          homeLines();
          await tester.tap(find.bySemanticsLabel(rig.state.t('desk.prevMonth')));
          await tester.pumpAndSettle();
          homeLines();
          // Three homes a month
          expect(lines, 6);
          nav.pop();
          await tester.pumpAndSettle();
          nav.push(MaterialPageRoute<void>(builder: (_) => ColleagueScreen(state: rig.state, desk: desk)));
          await tester.pumpAndSettle();
          final colleagues = find.byType(PSideLine);
          expect(colleagues, findsNWidgets(2));
          for (final e in colleagues.evaluate()) {
            final line = e.widget as PSideLine;
            final p = tester.renderObject<RenderParagraph>(find.descendant(of: find.descendant(of: find.byWidget(line), matching: find.text(line.name)), matching: find.byType(RichText)));
            final rowWidth = tester.getSize(find.byWidget(line)).width - 40;
            if (wordOf(p) > rowWidth * 0.7 - 12) continue;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '„${line.name}“ keeps its longest word');
          }
        });
      }
    }
  }
  // Pakett's „PDF“ in the app's own letters is narrower than a finger: its link keeps 44 px (osa 5c)
  testWidgets('Pakett\'s PDF link is 44 px wide in the app\'s letters', (tester) async {
    final rig = Rig(answer: (_) async => json(200, {}));
    rig.state.phase = Phase.desk;
    final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)
      ..me = deskMoney()
      ..invoices = deskInvoices;
    await show(tester, SukodaApp(state: rig.state), 390);
    tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => PlanScreen(state: rig.state, desk: desk)));
    await tester.pumpAndSettle();
    expect(tester.getSize(find.text('PDF')).width, lessThan(44));
    expect(tester.getSize(find.ancestor(of: find.text('PDF'), matching: find.byType(PLink))).width, greaterThanOrEqualTo(44));
  });

  // Teenused ja hinnad (osa 5b): every service name and „Hinnas sees“ keeps its longest word beside a 104 px price field,
  // or the field goes under them. The overflow matrix cannot see a word broken in the middle: it is no overflow.
  // 368 px: „Süvapuhastus“ fits beside the field in regular letters and only bold text sends the field under it
  for (final width in [320.0, 360.0, 368.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final bold in [false, true]) {
        testWidgets('Teenused ja hinnad keeps whole words at $width px in $lang${bold ? ', bold text' : ''}', (tester) async {
          if (bold) tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(boldText: true);
          addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          rig.state.phase = Phase.desk;
          final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)
            ..me = deskServices();
          await show(tester, SukodaApp(state: rig.state), width, height: 3000);
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => ServicesScreen(state: rig.state, desk: desk)));
          await tester.pumpAndSettle();
          final words = {rig.state.t('desk.includedPrice'), for (final ex in desk.view.offeredRows(desk.view.savedWork)) desk.view.svcName(ex)};
          var seen = 0;
          for (final e in find.byType(RichText).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            final text = p.text.toPlainText();
            if (!words.contains(text)) continue;
            seen++;
            var word = 0.0;
            for (final w in text.split(RegExp(r'\s+'))) {
              final tp = TextPainter(text: TextSpan(text: w, style: p.text.style), textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout();
              word = word > tp.width ? word : tp.width;
              tp.dispose();
            }
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(word - 0.01), reason: '„$text“ keeps its longest word');
          }
          // Nine offered rows and seven boxes (Koristus and flowers have none, linens is ticked and keeps its box)
          expect(seen, greaterThanOrEqualTo(9 + 7));
          for (final f in find.byWidgetPredicate((w) => w is TextField && w.maxLength == 40).evaluate()) {
            expect(tester.getSize(find.byWidget(f.widget)).width, 104);
          }
        });
      }
    }
  }

  // Osa 6b: „Sobib“ and „Paku teist aega“ side by side, „Saada“ and „Võta tagasi“ under the thread's field
  testWidgets('with the keyboard open, „Saada“ and „Võta tagasi“ stay above it at the phone\'s larger text sizes', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (w, h, kb, scales) in [(390.0, 844.0, 336.0, [1.0, 1.12, 1.24, 1.35, 1.65, 1.94]), (320.0, 568.0, 260.0, [1.0, 1.12, 1.24, 1.35])]) {
      for (final lang in ['et', 'ru']) {
        for (final s in scales) {
          tester.platformDispatcher.textScaleFactorTestValue = s;
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['vestlus, waiting with the form']!(rig.state), w, height: h);
          await actions['vestlus, waiting with the form']!(tester, rig.state);
          tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
          await tester.showKeyboard(find.byType(TextField));
          await tester.pumpAndSettle();
          await tester.enterText(find.byType(TextField), 'Tere');
          await tester.pumpAndSettle();
          for (final b in [find.byType(PGo), find.byType(PGo2)]) {
            expect(tester.getBottomLeft(b).dy, lessThanOrEqualTo(h - kb), reason: '$w $lang $s');
          }
          tester.view.resetViewInsets();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('„Saadan…“ and „Võtan tagasi…“ keep their button\'s width and its one row', (tester) async {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final width in [320.0, 390.0]) {
        for (final path in ['/api/me/requests/message', '/api/me/requests/cancel']) {
          final reply = Completer<http.Response>();
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) => req.url.path == path ? reply.future : Future.value(json(200, {})));
          await show(tester, screens['vestlus, waiting with the form']!(rig.state), width);
          await actions['vestlus, waiting with the form']!(tester, rig.state);
          await tester.enterText(find.byType(TextField), 'Tere');
          await tester.pump();
          await tester.ensureVisible(find.byType(PGo2));
          await tester.pumpAndSettle();
          final before = [tester.getRect(find.byType(PGo)), tester.getRect(find.byType(PGo2))];
          if (path.endsWith('message')) {
            await tester.tap(find.byType(PGo));
          } else {
            await tester.tap(find.byType(PGo2));
            await tester.pumpAndSettle();
            await tester.tap(find.text(rig.state.t('home.withdraw')).last);
          }
          await tester.pump();
          expect(find.text(rig.state.t(path.endsWith('message') ? 'home.telliSending' : 'app.withdrawing')), findsOneWidget);
          expect([tester.getRect(find.byType(PGo)), tester.getRect(find.byType(PGo2))], before, reason: '$lang $width $path');
          for (final b in [find.byType(PGo), find.byType(PGo2)]) {
            for (final e in find.descendant(of: b, matching: find.byType(RichText)).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              expect(p.size.height, lessThan(15 * 1.2 * 1.8), reason: '$lang $width „${p.text.toPlainText()}“ on one line');
            }
          }
          reply.complete(json(500, {}));
          await tester.pumpAndSettle();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });
  testWidgets('the thread\'s facts stand two a row where every word fits its column, one a row where one would break', (tester) async {
    for (final (lang, width, two) in [('et', 390.0, true), ('en', 390.0, true), ('es', 390.0, true), ('et', 320.0, true), ('ru', 320.0, false)]) {
      final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
      await show(tester, screens['vestlus, confirmed with every fact']!(rig.state), width);
      await actions['vestlus, confirmed with every fact']!(tester, rig.state);
      final sent = rig.state.t('home.sentLabel').toUpperCase(), when = rig.state.t('home.confirmedTime').toUpperCase();
      expect(tester.getTopLeft(find.text(when)).dy == tester.getTopLeft(find.text(sent)).dy, two, reason: '$lang $width');
      for (final e in find.descendant(of: find.byType(ThreadScreen), matching: find.byType(RichText)).evaluate()) {
        final p = e.renderObject! as RenderParagraph;
        if (p.maxLines == 1) continue;
        expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$lang $width „${p.text.toPlainText()}“');
      }
      await tester.pumpWidget(const SizedBox());
    }
  });
  // „Kinnitan…“ counts too: at 320 px it would break by a fraction, and „Подтверждение…“ and „Confirmando…“ need more than half of 390
  testWidgets('the offer\'s buttons stand side by side where both labels fit, one under the other where one would break', (tester) async {
    for (final (lang, width, stacked) in [('et', 390.0, false), ('en', 390.0, false), ('ru', 390.0, true), ('es', 390.0, true), ('et', 320.0, true), ('ru', 320.0, true)]) {
      final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
      await show(tester, screens['kodu, an offer']!(rig.state), width);
      final yes = tester.getRect(find.byType(PGo)), other = tester.getRect(find.byType(PGo2));
      expect(other.top > yes.bottom, stacked, reason: '$lang $width');
      if (stacked) expect(other.width, yes.width);
      await tester.pumpWidget(const SizedBox());
    }
  });
  for (final width in [320.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final key in ['kodu, an offer', 'vestlus, waiting with the form']) {
        testWidgets('the buttons of $key keep whole words at $width px in $lang', (tester) async {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens[key]!(rig.state), width);
          await actions[key]?.call(tester, rig.state);
          await tester.pump();
          expect(tester.takeException(), isNull);
          for (final b in [find.byType(PGo), find.byType(PGo2)]) {
            for (final e in find.descendant(of: b, matching: find.byType(RichText)).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '„${p.text.toPlainText()}“ keeps its longest word');
            }
          }
        });
      }
    }
  }
}
