import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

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
import 'package:sukoda/desk/propose_screen.dart';
import 'package:sukoda/desk/requests.dart' show proposeClocks;
import 'package:sukoda/home/konto_screen.dart';
import 'package:sukoda/home/new_time_screen.dart';
import 'package:sukoda/home/note_screen.dart';
import 'package:sukoda/home/thread_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/shells.dart';
import 'package:sukoda/theme.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';
import 'screens_test.dart' show pickAnotherDay, actions, answers, alreadyAsked, fiveOpen, deskInvoices, deskMoney, deskServices, expectWholeNames, screens, show, wordOf;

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
  // „Luba teavitused“ beside „Hiljem“ (osa 8c): under each other when a word would break in its half
  testWidgets('the card of notices keeps whole words at every width, language and text size', (tester) async {
    final wrong = <String>[];
    for (final desk in [true, false]) {
      for (final width in [320.0, 360.0, 390.0]) {
        for (final lang in ['et', 'en', 'ru', 'es']) {
          for (final scale in [1.0, 1.12, 1.3]) {
            tester.platformDispatcher.textScaleFactorTestValue = scale;
            addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}), messaging: FakeMessaging());
            await show(tester, MaterialApp(home: Scaffold(body: Padding(padding: const EdgeInsets.symmetric(horizontal: pageSide), child: PushCard(state: rig.state, desk: desk)))), width);
            final texts = find.descendant(of: find.byType(PushCard), matching: find.byType(RichText)).evaluate();
            expect(texts, hasLength(4));
            for (final e in texts) {
              final p = e.renderObject! as RenderParagraph;
              if (p.constraints.maxWidth < wordOf(p) - 0.01) wrong.add('$desk $width $lang ×$scale „${p.text.toPlainText()}“');
            }
            if ((lang, width, scale) == ('et', 390.0, 1.0)) {
              expect(tester.getTopLeft(find.byType(PGo2)).dy, tester.getTopLeft(find.byType(PGo)).dy, reason: 'beside each other, as on the web');
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    expect(wrong, isEmpty);
  });
  testWidgets('„Paku teist aega“ keeps every day and clock whole in the largest text', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (width, scale) in [(390.0, 1.0), (390.0, 2.0), (320.0, 1.0), (320.0, 1.3), (320.0, 2.0)]) {
      for (final lang in ['et', 'en', 'ru', 'es']) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        rig.state.phase = Phase.desk;
        final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)..me = deskWishes();
        await show(tester, SukodaApp(state: rig.state), width, height: 3000);
        unawaited(tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => ProposeScreen(state: rig.state, desk: desk, r: desk.wish('w1')!))));
        await tester.pumpAndSettle();
        expect(find.byType(PChoice), findsNWidgets(10 + proposeClocks.length));
        for (final e in find.descendant(of: find.byType(PChoice), matching: find.byType(RichText)).evaluate()) {
          final p = e.renderObject! as RenderParagraph;
          expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$width ×$scale $lang ${p.text.toPlainText()}');
        }
        if ((width, scale) == (390.0, 1.0)) {
          expect({for (final c in proposeClocks.take(4)) tester.getTopLeft(find.text(c)).dy}, hasLength(1), reason: 'four a row, as on the web');
        }
        await tester.pumpWidget(const SizedBox());
      }
    }
  });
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
  // A button's sum is one word, as it is drawn (osa 7f2): „Maksa 229,50 / €“ would leave the sign alone
  test('the longest word of a button\'s label keeps the sum and its „€“ together, as the no-break space draws it', () {
    final label = goLabel('Maksa 229,50 €');
    final whole = TextPainter(text: TextSpan(text: '229,50\u00a0€', style: Txt.go), textDirection: TextDirection.ltr)..layout();
    expect(longestWord(label, Txt.go, TextScaler.noScaling), closeTo(whole.width, 0.01));
    whole.dispose();
  });

  // Kokkulepe's way back from the flowers (osa 7f2): one word wider than the line is drawn smaller, not cut
  testWidgets('a one-word way back wider than its line is drawn whole and smaller at ×1.94, a long name is still cut at its end', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.platformDispatcher.textScaleFactorTestValue = 1.94;
    await show(tester, MaterialApp(home: Scaffold(body: Padding(padding: const EdgeInsets.symmetric(horizontal: 24), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const PBack(label: 'Договорённость'),
      const PBack(label: 'Kuuse 41 korter Tallinna vanalinnas mere ääres'),
    // 290 px: the word (242 px) is wider than its line (222 px), as Kokkulepe's frame and bold text make it at 320
    ])))), 290);
    final word = tester.renderObject<RenderParagraph>(find.descendant(of: find.text('Договорённость'), matching: find.byType(RichText)));
    expect(word.didExceedMaxLines, isFalse);
    expect(tester.getRect(find.text('Договорённость')).right, lessThanOrEqualTo(290 - 24 + 4 + 0.01));
    final long = tester.renderObject<RenderParagraph>(find.descendant(of: find.text('Kuuse 41 korter Tallinna vanalinnas mere ääres'), matching: find.byType(RichText)));
    expect(long.didExceedMaxLines, isTrue, reason: 'a home\'s name keeps its size and is cut at its end');
  });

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

  testWidgets('Ajad: „Muuda aega“ stands on the right of a visit ahead, on its first line, where the price fits whole and the day in two lines beside it; else under them', (tester) async {
    for (final (lang, width, beside) in [
      ('et', 390.0, true),
      ('en', 390.0, true),
      ('ru', 390.0, true),
      ('es', 390.0, true),
      ('et', 320.0, true),
      ('en', 320.0, false),
      ('ru', 320.0, true),
      ('es', 320.0, true),
    ]) {
      {
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        await show(tester, screens['ajad, every row']!(rig.state), width);
        await actions['ajad, every row']!(tester, rig.state);
        expect(tester.takeException(), isNull);
        final v = rig.state.home!.view, b = v.upcomingBookings.first;
        final link = find.text(rig.state.t('home.reschedule'));
        final day = find.text(v.whenLine(b['scheduledAt']));
        // The price never cut off, the day on at most two lines
        final meta = tester.renderObject<RenderParagraph>(find.descendant(of: find.text(v.bookingMeta(b)), matching: find.byType(RichText)));
        expect(meta.didExceedMaxLines, isFalse, reason: '$lang $width „${meta.text.toPlainText()}“');
        final dayP = tester.renderObject<RenderParagraph>(find.descendant(of: day, matching: find.byType(RichText)));
        expect(dayP.size.height, lessThan(16 * 17 / 16 * 1.5 * 2.5), reason: '$lang $width „${dayP.text.toPlainText()}“ on two lines at most');
        if (!beside) {
          expect(tester.getTopLeft(link).dx, rowSide, reason: '$lang $width under the words');
          expect(tester.getTopLeft(link).dy, greaterThan(tester.getBottomLeft(find.text(v.bookingMeta(b))).dy - 1));
          await tester.pumpWidget(const SizedBox());
          continue;
        }
        expect(tester.getBottomRight(link).dx, width - rowSide, reason: '$lang $width');
        // Their first lines share a baseline (items-baseline); the day may take two lines next to the link
        double baseline(Finder f) {
          final p = tester.renderObject<RenderParagraph>(find.descendant(of: f, matching: find.byType(RichText)));
          return p.localToGlobal(Offset.zero).dy + p.computeDistanceToActualBaseline(TextBaseline.alphabetic);
        }

        expect(baseline(link), closeTo(baseline(day), 0.5), reason: '$lang $width on the day\'s line');
        for (final f in [link, day]) {
          final p = tester.renderObject<RenderParagraph>(find.descendant(of: f, matching: find.byType(RichText)));
          expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$lang $width „${p.text.toPlainText()}“');
        }
        await tester.pumpWidget(const SizedBox());
      }
    }
  });

  testWidgets('Ajad: where the price would be cut, or the day take more than two lines beside it, „Muuda aega“ stands under the words', (tester) async {
    Finder row(Finder f) => find.ancestor(of: f, matching: find.byWidgetPredicate((w) => w.runtimeType.toString() == '_UpcomingRow'));
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final width in [320.0, 360.0, 390.0]) {
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        await show(tester, screens['ajad, a long service and a long day']!(rig.state), width);
        await actions['ajad, a long service and a long day']!(tester, rig.state);
        expect(tester.takeException(), isNull);
        final v = rig.state.home!.view;
        final placed = <String, bool>{};
        for (final b in v.upcomingBookings) {
          final why = '$lang $width ${b['id']}';
          final day = find.text(v.whenLine(b['scheduledAt']));
          final link = find.descendant(of: row(day), matching: find.text(rig.state.t('home.reschedule')));
          RenderParagraph para(Finder f) => tester.renderObject<RenderParagraph>(find.descendant(of: f, matching: find.byType(RichText)));
          final meta = para(find.descendant(of: row(day), matching: find.text(v.bookingMeta(b))));
          final dayP = para(day);
          final beside = placed[b['id'] as String] = tester.getTopLeft(link).dx > rowSide;
          // Beside the link the price is whole; under it the line has the row's whole width and ends as the web's
          // `truncate` where even that is too narrow (320 px)
          if (beside) expect(meta.didExceedMaxLines, isFalse, reason: '$why the price whole');
          expect((dayP.size.height / dayP.getFullHeightForCaret(const TextPosition(offset: 0))).round(), lessThanOrEqualTo(2), reason: '$why the day');
          expect(dayP.constraints.maxWidth, greaterThanOrEqualTo(wordOf(dayP) - 0.01), reason: '$why no word cut');
        }
        // The long service stands under at every width; the short one beside it where its day fits two lines
        expect(placed['b1'], isFalse, reason: '$lang $width the long service');
        if (width == 390) expect(placed['b3'], isTrue, reason: '$lang $width the short one');
        await tester.pumpWidget(const SizedBox());
      }
    }
  });

  testWidgets('with bold text on the phone, the Ajad link still stands under where the day would take three lines or the price be cut', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: true);
    final wrong = <String>[];
    for (final key in ['ajad, every row', 'ajad, a long service and a long day']) {
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (var width = 300.0; width <= 440; width += 3) {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens[key]!(rig.state), width, height: 1200);
          await actions[key]!(tester, rig.state);
          final v = rig.state.home!.view;
          for (final b in v.upcomingBookings) {
            final day = find.text(v.whenLine(b['scheduledAt']));
            final row = find.ancestor(of: day, matching: find.byWidgetPredicate((w) => w.runtimeType.toString() == '_UpcomingRow'));
            if (tester.getTopLeft(find.descendant(of: row, matching: find.text(rig.state.t('home.reschedule')))).dx <= 49) continue;
            final dayP = tester.renderObject<RenderParagraph>(find.descendant(of: day, matching: find.byType(RichText)));
            final meta = tester.renderObject<RenderParagraph>(
              find.descendant(of: find.descendant(of: row, matching: find.text(v.bookingMeta(b))), matching: find.byType(RichText)),
            );
            final lines = (dayP.size.height / dayP.getFullHeightForCaret(const TextPosition(offset: 0))).round();
            if (lines > 2 || meta.didExceedMaxLines) wrong.add('$key $lang $width ${b['id']} lines $lines');
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(wrong, isEmpty);
  });

  testWidgets('with bold text on the phone and a refusal\'s line shown, „Saada“ and „Loobu“ beside it stay above the keyboard', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: true);
    final wrong = <String>[];
    for (final scale in [1.0, 1.12]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 324.0, 336.0, 348.0, 360.0]) {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => req.method == 'POST' ? json(409, {'error': alreadyAsked}) : json(200, {}));
          await show(tester, screens['uus aeg, sent']!(rig.state), width, height: 568);
          await tester.pump();
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(
            builder: (_) => NewTimeScreen(state: rig.state, home: rig.state.home!, booking: rig.state.home!.view.bookings.first, back: 'home.tabCalendar'),
          ));
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byType(PGo));
          await tester.pumpAndSettle();
          await tester.tap(find.byType(PGo));
          await tester.pumpAndSettle();
          tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
          await tester.showKeyboard(find.byType(TextField));
          await tester.pumpAndSettle();
          await tester.enterText(find.byType(TextField), 'Tere');
          await tester.pumpAndSettle();
          // „Saada“: beside it „Loobu“ ends on the same line; stacked, the second may be under the keyboard (the plan)
          final lowest = tester.getRect(find.byType(PGo)).bottom;
          if (lowest > 568 - 260 + 0.01) wrong.add('$lang ×$scale $width ${lowest - 308}');
          tester.view.resetViewInsets();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(wrong, isEmpty);
  });

  testWidgets('„Muuda aega“ at the phone\'s larger text sizes: „Saada“ and „Loobu“ keep whole words on one line each, and the Ajad link no word cut', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final width in [320.0, 360.0, 390.0]) {
        for (final scale in [1.12, 1.24, 1.35, 1.5, 1.65, 1.8, 1.94]) {
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['ajad, every row']!(rig.state), width, height: 900);
          await actions['ajad, every row']!(tester, rig.state);
          expect(tester.takeException(), isNull, reason: 'Ajad $lang $width ×$scale');
          for (final e in find.byType(RichText).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            if (p.maxLines == 1 || !p.attached) continue;
            if (p.text.toPlainText() != rig.state.t('home.reschedule') && !p.text.toPlainText().contains(RegExp(r'\d{4}'))) continue;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: 'Ajad $lang $width ×$scale „${p.text.toPlainText()}“');
          }
          await tester.pumpWidget(const SizedBox());
          final reply = Completer<http.Response>();
          final rig2 = Rig(prefs: {AppState.langKey: lang}, answer: (req) => req.method == 'POST' ? reply.future : Future.value(json(200, {})));
          await show(tester, screens['uus aeg, sent']!(rig2.state), width, height: 900);
          await tester.pump();
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(
            builder: (_) => NewTimeScreen(state: rig2.state, home: rig2.state.home!, booking: rig2.state.home!.view.bookings.first, back: 'home.tabCalendar'),
          ));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'uus aeg $lang $width ×$scale');
          for (final b in [find.byType(PGo), find.byType(PGo2)]) {
            for (final e in find.descendant(of: b, matching: find.byType(RichText)).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$lang $width ×$scale „${p.text.toPlainText()}“');
              expect(p.size.height, lessThan(15 * scale * 1.2 * 1.8), reason: '$lang $width ×$scale „${p.text.toPlainText()}“ on one line');
            }
          }
          await pickAnotherDay(tester, rig2.state);
          await tester.ensureVisible(find.byType(PGo));
          await tester.pumpAndSettle();
          await tester.tap(find.byType(PGo));
          await tester.pump();
          expect(find.text(rig2.state.t('home.telliSending')), findsOneWidget);
          for (final e in find.descendant(of: find.byType(PGo), matching: find.byType(RichText)).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: 'sending $lang $width ×$scale „${p.text.toPlainText()}“');
            expect(p.size.height, lessThan(15 * scale * 1.2 * 1.8), reason: 'sending $lang $width ×$scale „${p.text.toPlainText()}“ on one line');
          }
          reply.complete(json(429, {'error': 'Too many requests'}));
          await tester.pumpAndSettle();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('the visit card\'s „Muuda aega“ keeps its label off the button\'s edges when a large text size wraps it', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final lang in ['en', 'ru', 'es', 'et']) {
      for (final scale in [1.0, 1.6, 2.0]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        await show(tester, screens['kodu, the visit card']!(rig.state), 320, height: 1600);
        final button = tester.getRect(find.byType(PGo2));
        final label = tester.getRect(find.descendant(of: find.byType(PGo2), matching: find.byType(RichText)));
        expect(label.top - button.top, greaterThanOrEqualTo(8), reason: '$lang $scale');
        expect(button.bottom - label.bottom, greaterThanOrEqualTo(8), reason: '$lang $scale');
        await tester.pumpWidget(const SizedBox());
      }
    }
  });

  testWidgets('„Muuda aega“: the title, the fields, „Saada“ and „Loobu“ and the check keep every word whole; „Saadan…“ keeps its width', (tester) async {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final width in [320.0, 390.0]) {
        final reply = Completer<http.Response>();
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) => req.method == 'POST' ? reply.future : Future.value(json(200, {})));
        await show(tester, screens['uus aeg, sent']!(rig.state), width);
        await tester.pump();
        tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(
          builder: (_) => NewTimeScreen(state: rig.state, home: rig.state.home!, booking: rig.state.home!.view.bookings.first, back: 'home.tabCalendar'),
        ));
        await tester.pumpAndSettle();
        void whole() {
          expect(tester.takeException(), isNull);
          for (final e in find.descendant(of: find.byType(NewTimeScreen), matching: find.byType(RichText)).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            if (p.maxLines == 1) continue;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$lang $width „${p.text.toPlainText()}“');
          }
        }

        whole();
        await pickAnotherDay(tester, rig.state);
        await tester.ensureVisible(find.byType(PGo));
        await tester.pumpAndSettle();
        final before = [tester.getRect(find.byType(PGo)), tester.getRect(find.byType(PGo2))];
        expect(before[0].top, before[1].top, reason: '$lang $width: one row');
        await tester.tap(find.byType(PGo));
        await tester.pump();
        expect(find.text(rig.state.t('home.telliSending')), findsOneWidget);
        expect([tester.getRect(find.byType(PGo)), tester.getRect(find.byType(PGo2))], before, reason: '$lang $width');
        for (final b in [find.byType(PGo), find.byType(PGo2)]) {
          for (final e in find.descendant(of: b, matching: find.byType(RichText)).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            expect(p.size.height, lessThan(15 * 1.2 * 1.8), reason: '$lang $width „${p.text.toPlainText()}“ on one line');
          }
        }
        reply.complete(json(200, {'success': true}));
        await tester.pumpAndSettle();
        expect(find.text(rig.state.t('home.doneRequest')), findsOneWidget);
        whole();
        // text-center: the check, the title and the line stand in the middle of the screen, each line of them
        for (final f in [find.byType(DoneMark), find.text(rig.state.t('home.doneRequest')), find.text(rig.state.t('home.proposeQuiet'))]) {
          final o = f.evaluate().single.renderObject!;
          if (o is RenderParagraph) {
            final left = o.localToGlobal(Offset.zero).dx;
            final tp = TextPainter(text: o.text, textAlign: o.textAlign, textDirection: TextDirection.ltr, textScaler: o.textScaler)
              ..layout(minWidth: o.size.width, maxWidth: o.size.width);
            for (final line in tp.computeLineMetrics()) {
              expect(left + line.left + line.width / 2, closeTo(width / 2, 1), reason: '$lang $width $f');
            }
          } else {
            expect(tester.getCenter(f).dx, closeTo(width / 2, 1), reason: '$lang $width');
          }
        }
        await tester.pumpWidget(const SizedBox());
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
  // „Kinnitan…“ counts too: at 320 px it would break by a fraction, and „Подтверждение…“ and „Confirmando…“ need more than half of 320
  testWidgets('the offer\'s buttons stand side by side where both labels fit, one under the other where one would break', (tester) async {
    for (final (lang, width, stacked) in [('et', 390.0, false), ('en', 390.0, false), ('ru', 390.0, true), ('es', 390.0, false), ('et', 320.0, false), ('es', 320.0, true), ('ru', 320.0, true)]) {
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

  // Osa 6d: the note over the keyboard, the Kodu cards, the done row's link
  // The line being typed stays over the keyboard at every size: the room kept under it is capped by the space there
  testWidgets('the note\'s line being typed stays over the keyboard at every size, also after a refusal and after deleting lines', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    for (final (w, h, kb) in [(320.0, 568.0, 260.0), (390.0, 844.0, 336.0)]) {
      for (final bold in [false, true]) {
        tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
        for (final scale in [1.0, 1.35, 1.65, 1.94]) {
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          for (final lang in ['et', 'ru']) {
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => req.method == 'POST' ? json(429, {'error': fiveOpen}) : json(200, {}));
            await show(tester, screens['sõnum and the error']!(rig.state), w, height: h);
            await actions['sõnum and the error']!(tester, rig.state);
            expect(find.text(fiveOpen[lang]!), findsOneWidget);
            tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
            await tester.showKeyboard(find.byType(TextField));
            await tester.pumpAndSettle();
            for (final text in ['Tere', 'Üks\nkaks\nkolm\nneli\nviis', 'Tere']) {
              await tester.enterText(find.byType(TextField), text);
              await tester.pumpAndSettle();
              final re = tester.state<EditableTextState>(find.byType(EditableText)).renderEditable;
              final caret = MatrixUtils.transformRect(re.getTransformTo(null), re.getLocalRectForCaret(TextPosition(offset: text.length)));
              if (caret.top < -0.01 || caret.bottom > h - kb + 0.01) {
                wrong.add('$w $lang bold:$bold ×$scale „${text.split('\n').last}“ ${caret.top.toStringAsFixed(0)}…${caret.bottom.toStringAsFixed(0)}');
              }
            }
            tester.view.resetViewInsets();
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    expect(wrong, isEmpty);
  });

  // Where it fits, „Saada sõnum“ stays over the keyboard too. On the smallest phone (320×568, 308 px over the keyboard)
  // that is the usual size without a refusal's line; on 375×667 a refusal's line up to ×1.12; on a common one (390×844)
  // a refusal's line and up to ×1.35, bold too. Larger, the button is reached by scrolling (the plan's limit, as 6b's)
  testWidgets('„Saada sõnum“ stays above the keyboard: a small phone at the usual size, a common one with a refusal up to ×1.35', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    for (final (w, h, kb, refused, bolds, scales) in [
      (320.0, 568.0, 260.0, false, [false], [1.0]),
      // Here the room counts the field's lines by the phone's text size: at 16 px they would leave the button under
      (375.0, 667.0, 260.0, true, [false], [1.0, 1.12]),
      (390.0, 844.0, 336.0, true, [false, true], [1.0, 1.12, 1.24, 1.35]),
    ]) {
      for (final bold in bolds) {
        tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
        for (final scale in scales) {
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          for (final lang in ['et', 'en', 'ru', 'es']) {
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => req.method == 'POST' ? json(429, {'error': fiveOpen}) : json(200, {}));
            await show(tester, screens['sõnum and the error']!(rig.state), w, height: h);
            if (refused) {
              await actions['sõnum and the error']!(tester, rig.state);
              expect(find.text(fiveOpen[lang]!), findsOneWidget);
            } else {
              tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(
                builder: (_) => NoteScreen(state: rig.state, home: rig.state.home!, visit: rig.state.home!.view.lastVisit, back: 'home.tabKodu'),
              ));
              await tester.pumpAndSettle();
            }
            tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
            await tester.showKeyboard(find.byType(TextField));
            await tester.pumpAndSettle();
            await tester.enterText(find.byType(TextField), 'Tere');
            await tester.pumpAndSettle();
            final lowest = tester.getRect(find.byType(PGo)).bottom;
            if (lowest > h - kb + 0.01) wrong.add('$w $lang bold:$bold ×$scale ${(lowest - h + kb).toStringAsFixed(1)}');
            tester.view.resetViewInsets();
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    expect(wrong, isEmpty);
  });

  // On the smallest phone (320×568, 315 px over a 253 px keyboard) at the usual size, and in Estonian at ×1.3. The
  // Russian hint wraps past the field's four lines at ×1.3: there the button is reached by scrolling, as Kodu's note's
  testWidgets('Telli „Muu soov“: „Saada“ stays above the keyboard on the smallest phone, as Kodu\'s note (osa 7f)', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    for (final (scale, langs) in [(1.0, ['et', 'en', 'ru', 'es']), (1.3, ['et'])]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final lang in langs) {
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => json(200, {}));
        await show(tester, screens['telli, the list open']!(rig.state), 320, height: 568);
        await tester.tap(find.text(rig.state.t('home.tabServices')).last);
        await tester.pumpAndSettle();
        final wish = find.text(rig.state.t('home.otherWish')).last;
        await tester.ensureVisible(wish);
        await tester.pumpAndSettle();
        await tester.tap(wish);
        await tester.pumpAndSettle();
        tester.view.viewInsets = const FakeViewPadding(bottom: 253 * 3);
        await tester.showKeyboard(find.byType(TextField));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), 'Palun too uued kotid');
        await tester.pumpAndSettle();
        final lowest = tester.getRect(find.byType(PGo)).bottom;
        if (lowest > 568 - 253 + 0.01) wrong.add('$lang ×$scale ${(lowest - 568 + 253).toStringAsFixed(1)}');
        tester.view.resetViewInsets();
        await tester.pumpWidget(const SizedBox());
      }
    }
    expect(wrong, isEmpty);
  });

  testWidgets('the note\'s button keeps its whole label inside it at any size: a wrapped label makes it taller', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final scale in [1.0, 1.35, 1.65, 1.8, 1.94]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          for (final name in ['sõnum and the error', 'sõnum, no housekeeper']) {
            final why = '$name $lang $width ×$scale';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
            await show(tester, screens[name]!(rig.state), width, height: 2000);
            tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(
              builder: (_) => NoteScreen(state: rig.state, home: rig.state.home!, visit: rig.state.home!.view.lastVisit, back: 'home.tabKodu'),
            ));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: why);
            final box = tester.getRect(find.byType(PGo));
            expect(box.height, greaterThanOrEqualTo(56), reason: why);
            final p = tester.renderObject<RenderParagraph>(find.descendant(of: find.byType(PGo), matching: find.byType(RichText)));
            // The lines as drawn: a box too low clamps the paragraph's size, not its lines
            final lines = TextPainter(text: p.text, textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout(maxWidth: p.constraints.maxWidth);
            expect(p.size.height, greaterThanOrEqualTo(lines.height - 0.01), reason: '$why „${p.text.toPlainText()}“ cut');
            lines.dispose();
            final text = MatrixUtils.transformRect(p.getTransformTo(null), Offset.zero & p.size);
            expect(text.top, greaterThanOrEqualTo(box.top), reason: '$why „${p.text.toPlainText()}“');
            expect(text.bottom, lessThanOrEqualTo(box.bottom), reason: '$why „${p.text.toPlainText()}“');
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
  });

  testWidgets('Ajad: „Tagasiside“ stands beside a visit done where its line fits whole, else under it; never a word cut', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var beside = 0, under = 0;
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.35, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['ajad, two visits done']!(rig.state), width, height: 900);
          await actions['ajad, two visits done']!(tester, rig.state);
          expect(tester.takeException(), isNull, reason: why);
          final v = rig.state.home!.view;
          for (final b in v.pastBookings) {
            final day = find.text(v.listDate(b['scheduledAt'])), meta = find.text(v.bookingMeta(b));
            final row = find.ancestor(of: day, matching: find.byType(LayoutBuilder)).first;
            final link = find.descendant(of: row, matching: find.text(rig.state.t('home.leaveFeedback')));
            expect(link, findsOneWidget, reason: why);
            final p = tester.renderObject<RenderParagraph>(find.descendant(of: link, matching: find.byType(RichText)));
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            if (tester.getTopLeft(link).dy > tester.getBottomLeft(meta).dy - 1) {
              under++;
              expect(tester.getTopLeft(link).dx, rowSide, reason: '$why under the words');
              continue;
            }
            beside++;
            // Beside: the line is whole and the link ends at the row's edge
            final m = tester.renderObject<RenderParagraph>(find.descendant(of: meta, matching: find.byType(RichText)));
            expect(m.didExceedMaxLines, isFalse, reason: '$why „${m.text.toPlainText()}“');
            expect(tester.getBottomRight(link).dx, width - rowSide, reason: why);
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(beside, greaterThan(0));
    expect(under, greaterThan(0));
  });

  testWidgets('Kodu\'s cards and the note\'s check at larger sizes and bold: no word cut, „Ava“ and „Selge“ on one line each', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.35, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['kodu, the last visit and a message']!(rig.state), width, height: 1400);
          expect(tester.takeException(), isNull, reason: why);
          final v = rig.state.home!.view;
          for (final words in [v.lastVisitLine(v.lastVisit!), rig.state.t('home.writeTo', {'name': v.cleanerTo()})]) {
            final p = tester.renderObject<RenderParagraph>(find.descendant(of: find.text(words), matching: find.byType(RichText)));
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „$words“');
          }
          await tester.pumpWidget(const SizedBox());
          final rig2 = Rig(
            prefs: {AppState.langKey: lang},
            answer: (req) async => req.method == 'POST' ? json(200, {'success': true, 'request': {'id': 'n1', 'serviceId': 'cleaning-note'}, 'providerName': 'Kristiina Tammekivi-Lepasaar'}) : json(200, {}),
          );
          await show(tester, screens['sõnum, sent']!(rig2.state), width, height: 1400);
          await actions['sõnum, sent']!(tester, rig2.state);
          expect(tester.takeException(), isNull, reason: why);
          expect(find.byType(NoteScreen), findsOneWidget);
          for (final b in [find.byType(PGo), find.byType(PGo2)]) {
            expect(b, findsOneWidget, reason: why);
            for (final e in find.descendant(of: b, matching: find.byType(RichText)).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              expect(p.size.height, lessThan(15 * scale * 1.2 * 1.8), reason: '$why „${p.text.toPlainText()}“ on one line');
              expect(p.didExceedMaxLines, isFalse);
            }
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('Konto of the home, Kokkulepe, Soovita, Teavitused, Juhised, Olen eemal, Pere and Inimesed at larger sizes and bold: no word cut, the error line too', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    // 320 px at the phone's text size and bold; 390 also at 130 % and 150 %. On 320 at 130 % „Порекомендовать“ alone is
    // wider than its row: a limit, as on the web
    for (final (width, scale, bold) in [(320.0, 1.0, false), (320.0, 1.0, true), (390.0, 1.0, false), (390.0, 1.3, false), (390.0, 1.5, false), (390.0, 1.0, true)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        {
          for (final key in [
            'konto (pere), every row',
            'kokkulepe, every line',
            'soovita, the link copied',
            'teavitused and the error',
            'juhised, read',
            'juhised, the form and the error',
            'olen eemal, the periods, the dates and the error',
            'olen eemal, saved with kept visits',
            'pere, the form and the error',
            'pere, a member reads it',
            'inimesed, the link',
            'inimesed, a refusal',
          ]) {
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 1400);
            await actions[key]!(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            var seen = 0;
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              // truncate: the card's name and address and the link keep one line with an ellipsis, as the web's
              if (p.maxLines == 1) continue;
              seen++;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            }
            expect(seen, greaterThanOrEqualTo(3), reason: why);
            // Teavitused' side: beside the name where its word fits, as the web; under it where „Выключены“ would be cut,
            // with its chevron
            if (key == 'konto (pere), every row' && scale == 1.0 && !bold && (lang, width) == ('et', 390.0)) {
              expect(tester.getCenter(find.text('Väljas')).dy, tester.getCenter(find.text('Teavitused')).dy, reason: why);
              expect(tester.getTopLeft(find.text('Väljas')).dx, greaterThan(tester.getTopRight(find.text('Teavitused')).dx), reason: why);
            }
            if (key == 'konto (pere), every row' && scale == 1.0 && !bold && (lang, width) == ('ru', 320.0)) {
              expect(tester.getTopLeft(find.text('Выключены')).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.text('Уведомления')).dy), reason: why);
              expect(find.descendant(of: find.widgetWithText(PRow, 'Уведомления'), matching: find.byType(Icon24)), findsOneWidget, reason: '$why: the chevron');
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
  });

  testWidgets('Anna kodu üle and Kustuta konto keep every word whole at 320 and 390 px up to ×1.94 and bold: the rows, the fields, the question with a 41-letter address and the sign-in line (osa 7h1)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          for (final key in [
            'konto (pere), the owner',
            'anna kodu üle, the fields and the error',
            'anna kodu üle, the question',
            'kustuta konto (pere), the code and the error',
            'sign-in, the home handed over',
          ]) {
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 1400);
            await actions[key]?.call(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            if (key == 'konto (pere), the owner') {
              expect(find.text(rig.state.t('home.handoverTitle')), findsOneWidget, reason: why);
              expect(find.text(rig.state.t('home.deleteTitle')), findsOneWidget, reason: why);
            }
            // The question's address is one word: it breaks where the dialog has no room, as the web's
            final address = find.textContaining('aleksandra.konstantinopolskaja@').evaluate();
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              if (p.maxLines == 1) continue;
              if (address.isNotEmpty && p.text.toPlainText().contains('aleksandra.konstantinopolskaja@')) continue;
              // On 320 at ×1.94 „окончательно“ and „definitivamente“ alone are wider than the button, as the desk's same
              // button: a limit, as on the web
              if (width == 320 && scale > 1.9 && p.text.toPlainText() == rig.state.t('home.deleteGo')) continue;
              // On Konto the two new rows: the others' limits are in the test above
              if (key == 'konto (pere), the owner' && !{rig.state.t('home.handoverTitle'), rig.state.t('home.deleteTitle')}.contains(p.text.toPlainText())) {
                continue;
              }
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
  });

  testWidgets('Kodud keeps every word whole at 320 and 390 px up to ×1.94 and bold: „Ava see kodu“ beside the address as the web\'s, under it only where its label would not fit (osa 7h2)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var under = 0;
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          const key = 'konto (pere), Kodud';
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
          await show(tester, screens[key]!(rig.state), width, height: 2400);
          await actions[key]!(tester, rig.state);
          await tester.pump();
          expect(tester.takeException(), isNull, reason: why);
          final card = find.ancestor(of: find.text(rig.state.t('home.homesTitle')), matching: find.byType(PRows));
          for (final e in find.descendant(of: card, matching: find.byType(RichText)).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            if (p.maxLines == 1) continue;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
          }
          final go = find.widgetWithText(PGo2, rig.state.t('home.openThisHome')).last;
          final address = find.text('Suur-Ameerika 75-12, Kesklinna linnaosa, 10122 Tallinn');
          final below = tester.getTopLeft(go).dy >= tester.getBottomLeft(address).dy;
          if (below) under++;
          // At 390 and the phone's own size the button stands beside the address in every language, as the web's shrink-0.
          // On 320 „Открыть этот дом“ would leave the address four letters, so it goes under
          if (scale == 1.0 && !bold && width == 390) expect(below, isFalse, reason: why);
          // The 65 % rule: on 320 at the phone's own size Russian goes under (0.74 of the row) and Estonian stays beside (0.56)
          if (scale == 1.0 && !bold && width == 320 && (lang == 'ru' || lang == 'et')) expect(below, lang == 'ru', reason: why);
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(under, greaterThan(0), reason: 'on 320 at the largest text it goes under');
  });

  testWidgets('Hooldus keeps every word whole at 320 and 390 px up to ×1.94 and bold: the day row and „Lisa“ / „Loobu“ stand one under the other where side by side would break a word (osa 7e)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var stacked = 0;
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          for (final key in ['hooldus, a row open and the error', 'hooldus, the form and the error']) {
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 1400);
            await actions[key]!(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              if (p.maxLines == 1) continue;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            }
            final pair = key.contains('form') ? (find.byType(PGo), find.byType(PGo2)) : (find.byType(PSelect).last, find.byType(PGo2));
            if (tester.getTopLeft(pair.$2).dy >= tester.getBottomLeft(pair.$1).dy) stacked++;
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    // Side by side where it fits: one under the other only on the narrow and the large
    expect(stacked, inExclusiveRange(0, 40));
  });

  testWidgets('Telli keeps every word whole at 320 and 390 px up to ×1.94 and bold: a price or a state that would cut a name\'s word goes under it, the days and the time of day stay whole (osa 7f)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var under = 0;
    // On 320 at ×1.94 „Pesupesemine“ alone is wider than its row and „приглашение“ than its button: a limit, as on the
    // web. „Süvapuhastus“ fits there without its chevron
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          for (final key in ['telli, the list open', 'telli, a form and the error', 'telli, the owner\'s invite']) {
            if (key == 'telli, the owner\'s invite' && width == 320 && scale > 1.9) continue;
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 2400);
            await actions[key]!(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            // A row's inside: its card less the border and the row's padding
            final rows = find.byType(PRows);
            final inner = rows.evaluate().isEmpty ? double.infinity : tester.getSize(rows.first).width - 42;
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              if (p.maxLines == 1 || wordOf(p) > inner) continue;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            }
            if (key == 'telli, a form and the error') {
              // The five days stand as one row: one height, as the web's grid, even where each shrinks to its digits
              final days = [for (final e in find.byWidgetPredicate((w) => w is PChoice && w.height == 68).evaluate()) tester.getRect(find.byWidget(e.widget))];
              expect(days.length, 5, reason: why);
              expect({for (final r in days) (r.top, r.bottom)}.length, 1, reason: '$why: $days');
            }
            if (key == 'telli, the list open') {
              // The price of a row beside its name, or under it at the name's start
              final name = find.text('Süvapuhastus').last, price = find.text('alates 120 €');
              if ((tester.getTopLeft(price).dx - tester.getTopLeft(name).dx).abs() < 0.5) under++;
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    // Beside the name where it fits: under it only on the narrow and the large
    expect(under, inExclusiveRange(0, 40));
  });

  testWidgets('Telli\'s clean and flowers keep every word whole from 320 to 390 px up to ×1.94 and bold in four languages: the bar\'s button beside the sum or under it, „500 €“ whole, the bouquet\'s choices and the longest add-on (osa 7f2)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    // The server's longest add-on name (es)
    const long = 'Mantenimiento de electrodomésticos';
    var beside = 0, under = 0;
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.94, false), (1.94, true)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 360.0, 390.0]) {
          for (final key in ['telli, the clean with everything and the error', 'telli, the flowers on a day and the error']) {
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            final app = screens[key]!(rig.state);
            for (final c in (rig.state.home!.extras!['catalogue'] as List).cast<Map<String, dynamic>>()) {
              if (c['id'] == 'appliance-care') c['name'] = long;
            }
            await show(tester, app, width, height: 2400);
            await actions[key]!(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              if (p.maxLines == 1) continue;
              expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
            }
            // The sum on one line, drawn whole between − and +
            final sum = tester.renderObject<RenderParagraph>(find.descendant(of: find.text('500 €'), matching: find.byType(RichText)).first);
            expect(sum.didExceedMaxLines, isFalse, reason: why);
            expect(sum.size.width, greaterThanOrEqualTo(sum.getMaxIntrinsicWidth(double.infinity) - 0.01), reason: why);
            // The bar's button inside the screen; the clean's beside its sum, or under it the whole width
            final go = tester.getRect(find.byType(PGo).last);
            expect((go.left >= 0, go.right <= width + 0.01), (true, true), reason: why);
            if (key.contains('clean')) {
              final price = tester.getRect(find.text('60 €').last);
              if (go.left > price.right) {
                beside++;
              } else {
                under++;
                expect(go.top, greaterThan(price.bottom), reason: why);
                expect(go.width, closeTo(width - 2 * pageSide, 0.5), reason: why);
              }
            }
            if (key.contains('clean') && lang == 'es') expect(find.text(long), findsOneWidget, reason: why);
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    // Beside the sum where it fits: under it only on the narrow and the large
    expect((beside > 0, under > 0), (true, true));
  });

  testWidgets('Telli\'s times of day stand side by side at one height where one label takes two lines, as the web\'s grid (osa 7f)', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    const key = 'telli, a form and the error';
    final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
    await show(tester, screens[key]!(rig.state), 390, height: 2400);
    await actions[key]!(tester, rig.state);
    await tester.pump();
    final t = rig.state.t;
    final times = [
      for (final k in ['home.orderMorning', 'home.orderAfternoon', 'home.orderAny'])
        tester.getRect(find.byWidgetPredicate((w) => w is PChoice && w.label == t(k))),
    ];
    expect({for (final r in times) r.top}, hasLength(1), reason: 'side by side');
    expect({for (final r in times) r.height}, hasLength(1));
  });

  testWidgets('Telli draws a catalogue word wider than its row a size smaller and keeps a price under the name whole; the title and the five days fit (osa 7f)', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    const long = 'Mantenimiento de electrodomésticos', side = 'цена по договорённости', meta = 'Использованное посудомоечной';
    for (final (scale, bold) in [(1.0, false), (1.5, false), (1.94, false), (1.94, true)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'es']) {
        for (final width in [320.0, 360.0, 390.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers['telli, the list open']?.call(req) ?? json(200, {}));
          final app = screens['telli, the list open']!(rig.state);
          // The server's longest names (es, ru) on rows of the list and of „Rohkem“
          for (final c in (rig.state.home!.extras!['catalogue'] as List).cast<Map<String, dynamic>>()) {
            if (c['id'] == 'appliance-care') c['name'] = long;
            if (c['id'] == 'rugs') c['priceHint'] = side;
            if (c['id'] == 'laundry') c['description'] = meta;
          }
          await show(tester, app, width, height: 2400);
          await actions['telli, the list open']!(tester, rig.state);
          await tester.pump();
          expect(tester.takeException(), isNull, reason: why);
          expect(find.text(long), findsOneWidget, reason: why);
          for (final e in find.byType(RichText).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            if (p.maxLines == 1) continue;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('Kokkulepe keeps every word whole up to ×1.94 from 320 to 430 px; where label and value do not fit side by side the value stands under it', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.65, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 375.0, 390.0, 430.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['kokkulepe, every line']!(rig.state), width, height: 1400);
          await actions['kokkulepe, every line']!(tester, rig.state);
          expect(tester.takeException(), isNull, reason: why);
          for (final e in find.byType(RichText).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
          }
          // 320 ×1.65 in Spanish: „Frecuencia“ and „Miércoles“ would both be cut beside each other
          if (lang == 'es' && width == 320 && scale == 1.65) {
            final label = tester.getRect(find.text(rig.state.t('home.rhythmWord')));
            final value = tester.getRect(find.text(rig.state.home!.view.dealRhythm));
            expect(value.top, greaterThan(label.bottom), reason: why);
            // Stacked, the label and the value start where every line's label does
            final price = tester.getRect(find.text(rig.state.t('home.priceWord')));
            expect((label.left, value.left), (price.left, price.left), reason: why);
          }
          // .p-go-2 wide: a label the larger text wraps stays off the button's border
          final write = find.widgetWithText(PGo2, rig.state.home!.view.dealWrite);
          final words = tester.getRect(find.descendant(of: write, matching: find.byType(RichText)));
          expect(words.top - tester.getRect(write).top, greaterThanOrEqualTo(7.99), reason: why);
          if (scale == 1.0 && !bold) {
            final label = tester.getRect(find.text(rig.state.t('home.priceWord')));
            final value = tester.getRect(find.text(rig.state.home!.view.dealPrice));
            expect(value.top, lessThan(label.bottom), reason: '$why: side by side, as the web');
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('Soovita\'s link row keeps the button inside the card at the largest sizes: the link stands over it where it would take half the row', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async => null);
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    for (final (scale, bold) in [(1.0, false), (1.5, false), (1.94, false), (2.0, true), (2.35, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 375.0, 390.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['soovita, the link copied']!(rig.state), width, height: 2400);
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => ShareScreen(state: rig.state, home: rig.state.home!)));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: why);
          final before = tester.getRect(find.byType(PGo2));
          await tester.tap(find.byType(PGo2));
          await tester.pumpAndSettle();
          expect(find.text(rig.state.t('home.copiedWord')), findsOneWidget, reason: why);
          expect(tester.takeException(), isNull, reason: why);
          final copy = tester.getRect(find.byType(PGo2));
          // Beside the link the button grows with its word, as the web's shrink-0; under it, it keeps the card's width.
          // Either way the layout does not change on the tap
          final stacked = tester.getRect(find.text(_link)).bottom <= copy.top;
          expect((copy.right, copy.top), (before.right, before.top), reason: '$why: the layout stays on the tap');
          // Under the link the button keeps the card's width; „Скопировано“ wider than the whole card (320 ×1.94 ru) takes
          // a second line there, a limit
          if (stacked) expect((copy.left, copy.width), (before.left, before.width), reason: why);
          // The title's letters get smaller only down to the body's 16
          final title = tester.widget<Text>(find.text(rig.state.home!.view.minePaneTitle('share')));
          expect(title.style!.fontSize, greaterThanOrEqualTo(16), reason: why);
          final sheet = tester.getRect(find.ancestor(of: find.byType(PGo2), matching: find.byType(PSheet)));
          expect(copy.right, lessThanOrEqualTo(sheet.right), reason: why);
          final link = tester.getRect(find.text(_link));
          expect(link.width, greaterThanOrEqualTo(72), reason: '$why: the link stays readable');
          if (scale == 1.0) expect(stacked, isFalse, reason: '$why: side by side at the phone\'s text size, as the web');
          if (lang == 'ru' && width == 320 && scale >= 1.5) expect(stacked, isTrue, reason: '$why: the link over the button');
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('at the phone\'s text size every line keeps its label and value side by side, as the web: Tehtud, the visit card and Kokkulepe', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    for (final bold in [false, true]) {
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 360.0, 390.0]) {
          for (final key in ['tehtud', 'visit card', 'kokkulepe, every line']) {
            final why = '$key $lang $width bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 1400);
            await actions[key]!(tester, rig.state);
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: why);
            final lines = tester.widgetList<PLine>(find.byType(PLine)).where((l) => (l.value ?? '').isNotEmpty && l.trailing == null).toList();
            expect(lines, isNotEmpty, reason: why);
            for (final l in lines) {
              final label = tester.getRect(find.descendant(of: find.byWidget(l), matching: find.text(l.label)));
              final value = tester.getRect(find.descendant(of: find.byWidget(l), matching: find.text(l.value!)));
              expect(value.top, lessThan(label.bottom), reason: '$why „${l.label} | ${l.value}“ on one row');
              for (final e in find.descendant(of: find.byWidget(l), matching: find.byType(RichText)).evaluate()) {
                final p = e.renderObject! as RenderParagraph;
                expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
              }
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
  });

  testWidgets('a line whose value goes under its label starts at the card\'s padding, as every other line, even when both are short', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var stacked = 0;
    for (final scale in [1.65, 1.94, 2.35]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final width in [320.0, 360.0]) {
        final why = '$width ×$scale';
        await show(tester, MaterialApp(theme: sukodaTheme(), home: const Scaffold(body: Padding(padding: EdgeInsets.all(20), child: PRows(children: [
          PLine(label: 'Rütm', value: 'Kokkuleppel'),
          PLine(label: 'Hind', value: '45 €'),
        ])))), width);
        final label = tester.getRect(find.text('Rütm'));
        final value = tester.getRect(find.text('Kokkuleppel'));
        final other = tester.getRect(find.text('Hind'));
        expect(label.left, other.left, reason: why);
        if (value.top >= label.bottom) {
          stacked++;
          expect(value.left, label.left, reason: why);
        }
        await tester.pumpWidget(const SizedBox());
      }
    }
    expect(stacked, greaterThan(0), reason: 'some size puts „Kokkuleppel“ under „Rütm“');
  });

  // Osa 7b: Juhised' segments and its fields over the keyboard
  Future<void> openNotes(WidgetTester tester, AppState s, double width, double height) async {
    await show(tester, screens['juhised, the form and the error']!(s), width, height: height);
    tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => HomeNotesScreen(state: s, home: s.home!, edit: true)));
    await tester.pumpAndSettle();
  }

  testWidgets('Juhised\' segments: side by side as the web at the phone\'s text size, under each other where „Квартира“ would be cut, one height for the three', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var stackedSeen = 0;
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.94, false)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 390.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await openNotes(tester, rig.state, width, 1400);
          final segs = find.byType(PChoice);
          final rects = [for (var i = 0; i < 3; i++) tester.getRect(segs.at(i))];
          final stacked = rects[1].top >= rects[0].bottom;
          if (stacked) stackedSeen++;
          // At the phone's text size: three in a row as the web
          if (scale == 1.0 && !bold) expect(stacked, isFalse, reason: why);
          if (stacked) {
            expect([for (final r in rects) r.width], everyElement(rects[0].width), reason: '$why: full width');
          } else {
            expect([for (final r in rects) (r.top, r.height)], everyElement((rects[0].top, rects[0].height)), reason: '$why: one row, one height');
          }
          for (final e in find.descendant(of: segs, matching: find.byType(RichText)).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(wordOf(p) - 0.01), reason: '$why „${p.text.toPlainText()}“');
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(stackedSeen, greaterThan(0));
  });

  testWidgets('Juhised\' segments at 430 px in Spanish: side by side, „Casa de campo“ on two lines, one height for the three', (tester) async {
    final rig = Rig(prefs: {AppState.langKey: 'es'}, answer: (_) async => json(200, {}));
    await openNotes(tester, rig.state, 430, 1400);
    final segs = find.byType(PChoice);
    final rects = [for (var i = 0; i < 3; i++) tester.getRect(segs.at(i))];
    expect(rects[1].top, lessThan(rects[0].bottom), reason: 'side by side');
    final casa = tester.renderObject<RenderParagraph>(find.descendant(of: segs.at(2), matching: find.byType(RichText)));
    expect(casa.size.height, greaterThan(tester.renderObject<RenderParagraph>(find.descendant(of: segs.at(1), matching: find.byType(RichText))).size.height), reason: 'two lines');
    expect([for (final r in rects) (r.top, r.height)], everyElement((rects[0].top, rects[0].height)));
  });

  testWidgets('Juhised\' field being typed stays over the keyboard on a small phone up to ×1.94, and „Salvesta“ is reached by scrolling', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    const w = 320.0, h = 568.0, kb = 260.0;
    for (final bold in [false, true]) {
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final scale in [1.0, 1.35, 1.65, 1.94]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        for (final lang in ['et', 'ru']) {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await openNotes(tester, rig.state, w, h);
          tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
          for (final i in [0, 3, 6]) {
            final field = find.byType(TextField).at(i);
            await tester.showKeyboard(field);
            await tester.pumpAndSettle();
            const text = 'Üks\nkaks\nkolm';
            await tester.enterText(field, text);
            await tester.pumpAndSettle();
            final re = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText))).renderEditable;
            final caret = MatrixUtils.transformRect(re.getTransformTo(null), re.getLocalRectForCaret(const TextPosition(offset: text.length)));
            if (caret.top < -0.01 || caret.bottom > h - kb + 0.01) wrong.add('$lang bold:$bold ×$scale field $i ${caret.top.toStringAsFixed(0)}…${caret.bottom.toStringAsFixed(0)}');
          }
          // The keyboard stays open: the button is reached by scrolling and takes the press
          await tester.drag(find.byType(SingleChildScrollView).last, const Offset(0, -4000));
          await tester.pumpAndSettle();
          final go = tester.getRect(find.byType(PGo));
          if (go.bottom > h - kb + 0.01) wrong.add('$lang bold:$bold ×$scale Salvesta ${go.bottom.toStringAsFixed(0)}');
          tester.view.resetViewInsets();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(wrong, isEmpty);
  });

  // Osa 7c: Olen eemal's note over the keyboard
  testWidgets('Olen eemal\'s note being typed stays over the keyboard on a small phone up to ×1.94, and „Märgi eemalolek“ is reached by scrolling', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    const w = 320.0, h = 568.0, kb = 260.0;
    for (final bold in [false, true]) {
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final scale in [1.0, 1.35, 1.65, 1.94]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        for (final lang in ['et', 'ru', 'es']) {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['olen eemal, the periods, the dates and the error']!(rig.state), w, height: h);
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => HomeAwayScreen(state: rig.state, home: rig.state.home!)));
          await tester.pumpAndSettle();
          tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
          final field = find.byType(TextField);
          await tester.showKeyboard(field);
          await tester.pumpAndSettle();
          await tester.enterText(field, 'Oleme maal');
          await tester.pumpAndSettle();
          final re = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText))).renderEditable;
          final caret = MatrixUtils.transformRect(re.getTransformTo(null), re.getLocalRectForCaret(const TextPosition(offset: 10)));
          if (caret.top < -0.01 || caret.bottom > h - kb + 0.01) wrong.add('$lang bold:$bold ×$scale note ${caret.top.toStringAsFixed(0)}…${caret.bottom.toStringAsFixed(0)}');
          await tester.drag(find.byType(SingleChildScrollView).last, const Offset(0, -4000));
          await tester.pumpAndSettle();
          final go = tester.getRect(find.byType(PGo));
          if (go.bottom > h - kb + 0.01) wrong.add('$lang bold:$bold ×$scale Märgi eemalolek ${go.bottom.toStringAsFixed(0)}');
          tester.view.resetViewInsets();
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(wrong, isEmpty);
  });

  // Osa 7c: on the emulator at 320 px and the phone's ×2 text „декабря“ broke inside the word beside „Удалить“
  testWidgets('Olen eemal\'s periods keep every word whole from 320 to 430 px up to ×1.94 and bold; where the days\' longest word does not fit beside „Eemalda“ the link stands under them', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.5, false), (1.65, false), (1.94, false), (1.94, true)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 375.0, 390.0, 430.0]) {
          final why = '$lang $width ×$scale bold:$bold';
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, screens['olen eemal, the periods, the dates and the error']!(rig.state), width, height: 2400);
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => HomeAwayScreen(state: rig.state, home: rig.state.home!)));
          await tester.pumpAndSettle();
          final home = rig.state.home!;
          for (final p in home.view.away) {
            final range = find.text(home.view.awayRange(p));
            final p0 = tester.renderObject<RenderParagraph>(find.descendant(of: range, matching: find.byType(RichText)));
            if (p0.constraints.maxWidth < wordOf(p0) - 0.01) wrong.add('$why „${p0.text.toPlainText()}“ ${p0.constraints.maxWidth.toStringAsFixed(0)} < ${wordOf(p0).toStringAsFixed(0)}');
          }
          // The days and „Eemalda“ side by side where they fit, as the web's flex line
          if ((lang, width, scale, bold) == ('et', 390.0, 1.0, false)) {
            final first = find.text(home.view.awayRange(home.view.away.first));
            final link = find.text(rig.state.t('home.docRemove')).first;
            if (tester.getTopLeft(link).dx < tester.getTopRight(first).dx) wrong.add('$why: „Eemalda“ is not beside the days');
          }
          if ((lang, width, scale) == ('ru', 320.0, 1.94)) {
            final first = find.text(home.view.awayRange(home.view.away.first));
            final link = find.text(rig.state.t('home.docRemove')).first;
            if (tester.getTopLeft(link).dy < tester.getBottomLeft(first).dy - 0.01) wrong.add('$why: „Удалить“ is not under the days');
          }
          await tester.pumpWidget(const SizedBox());
        }
      }
    }
    expect(wrong, isEmpty);
  });

  // Osa 7d: Pere's form and Inimesed' rows on the smallest phone at the largest text: the role links and „Eemalda“ wrap,
  // a specialist's lines stand over „Eemalda“ where both do not fit, and no word is cut
  testWidgets('Pere\'s form and Inimesed\' rows keep every word whole from 320 to 430 px up to ×1.94 and bold; „Eemalda“ beside a specialist where it fits, else under', (tester) async {
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final wrong = <String>[];
    for (final (scale, bold) in [(1.0, false), (1.0, true), (1.3, false), (1.65, false), (1.94, false), (1.94, true)]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(boldText: bold);
      for (final lang in ['et', 'en', 'ru', 'es']) {
        for (final width in [320.0, 375.0, 430.0]) {
          for (final key in ['pere, the form and the error', 'pere, a member reads it', 'inimesed, the link']) {
            final why = '$key $lang $width ×$scale bold:$bold';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            await show(tester, screens[key]!(rig.state), width, height: 2400);
            await actions[key]!(tester, rig.state);
            if (tester.takeException() case final e?) wrong.add('$why: $e');
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              if (p.maxLines == 1) continue;
              if (p.constraints.maxWidth < wordOf(p) - 0.01) wrong.add('$why „${p.text.toPlainText()}“ ${p.constraints.maxWidth.toStringAsFixed(0)} < ${wordOf(p).toStringAsFixed(0)}');
            }
            // A name keeps its longest word: the badge goes under the lines where both do not fit. A word wider than the
            // lines' whole width (a double surname at ×1.94 on 320 px) is cut at its end, as the web's truncate
            for (final name in ['Kristiina Tammekivi-Lepasaar', 'Jaan Maasikas', 'Liisa-Marie Tammekivi-Lepasaar']) {
              for (final e in find.text(name).evaluate()) {
                final p = e.renderObject is RenderParagraph ? e.renderObject! as RenderParagraph : null;
                if (p == null) continue;
                final person = find.ancestor(of: find.byWidget(e.widget), matching: find.byWidgetPredicate((w) => '${w.runtimeType}' == '_Person'));
                if (person.evaluate().isEmpty) continue;
                final dot = tester.getSize(find.descendant(of: person, matching: find.byType(Container)).first).width;
                final whole = tester.getSize(person).width - dot - 12;
                final need = math.min(wordOf(p), whole);
                if (p.constraints.maxWidth < need - 0.01) wrong.add('$why: „$name“ ${p.constraints.maxWidth.toStringAsFixed(0)} < ${need.toStringAsFixed(0)}');
              }
            }
            // The initial's line fits its circle
            if (key.startsWith('pere')) {
              for (final letter in ['K', 'J', 'L']) {
                for (final e in find.text(letter).evaluate()) {
                  final p = e.renderObject! as RenderParagraph;
                  final circle = tester.getSize(find.ancestor(of: find.byWidget(e.widget), matching: find.byType(Container)).first);
                  // The letter's own height, not its box's, which the circle would clamp
                  final tall = p.getMaxIntrinsicHeight(double.infinity);
                  if (tall > circle.height + 0.01) wrong.add('$why: „$letter“ ${tall.toStringAsFixed(0)} in ${circle.height.toStringAsFixed(0)}');
                }
              }
            }
            if (key == 'inimesed, the link') {
              final t = rig.state.t;
              // The phone shows whole: „Eemalda“ goes under rather than cut it, and wider than the whole row it breaks at
              // its spaces
              final phone = tester.renderObject<RenderParagraph>(find.descendant(of: find.text('+372 5000 0001'), matching: find.byType(RichText)));
              if (phone.didExceedMaxLines) wrong.add('$why: the phone is cut');
              // With an address the line is „phone · address“ while it fits, else the phone has its own line
              final withMail = find.textContaining('+372 5000 0002');
              expect(withMail, findsOneWidget, reason: why);
              if (tester.renderObject<RenderParagraph>(find.descendant(of: withMail, matching: find.byType(RichText))).didExceedMaxLines) {
                wrong.add('$why: the phone with an address is cut');
              }
              final name = find.text('Toomas Tamm · Tamm OÜ');
              final link = find.text(t('home.docRemove')).last;
              if ((lang, width, scale, bold) == ('et', 375.0, 1.0, false) && tester.getTopLeft(link).dx < tester.getTopRight(name).dx) {
                wrong.add('$why: „Eemalda“ is not beside the specialist');
              }
              if (tester.getRect(link).right > width + 0.01) wrong.add('$why: „${t('home.docRemove')}“ past the edge');
            }
            await tester.pumpWidget(const SizedBox());
          }
        }
      }
    }
    expect(wrong, isEmpty);
  });
}

/// Where a line in a card starts: the page's side, the card's border, the row's padding
const rowSide = pageSide + 1 + 20;
const _link ='https://sukoda.ee/lunasta?code=KRISTIINA-TAMMEKIVI-LEPASAAR-2026';
