import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/confirm_screen.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/done_screen.dart';
import 'package:sukoda/desk/propose_screen.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/desk/today_screen.dart';
import 'package:sukoda/desk/visit_screen.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/shells.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';

/// Every screen of slice 1 in a given state. A long address, the error line and the open language list are the
/// worst case the person can reach.
final screens = <String, Widget Function(AppState s)>{
  'sign-in e-mail': (s) {
    s.phase = Phase.signedOut;
    s.email = 'kristiina.tammekivi-lepasaar@example.test';
    s.signError = s.t('shell.mailFail');
    return SukodaApp(state: s);
  },
  'sign-in code': (s) {
    s.phase = Phase.signedOut;
    s.step = SignStep.code;
    s.email = 'kristiina.tammekivi-lepasaar@example.test';
    s.signError = s.t('shell.codeFail');
    return SukodaApp(state: s);
  },
  'failed': (s) {
    s.phase = Phase.failed;
    s.failText = s.t('app.loadFail');
    return SukodaApp(state: s);
  },
  'desk': (s) {
    s.phase = Phase.desk;
    s.desk = DeskState(api: s.api, lang: () => s.lang, t: s.t)..me = {'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}};
    return SukodaApp(state: s);
  },
  'home': (s) {
    s.phase = Phase.home;
    return SukodaApp(state: s);
  },
  'desk account': (s) {
    s.phase = Phase.desk;
    s.desk = DeskState(api: s.api, lang: () => s.lang, t: s.t)..me = {'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}};
    return MaterialApp(home: DeskAccount(state: s, backKey: 'desk.tabToday'));
  },
  'language': (s) => MaterialApp(home: LanguageScreen(state: s, ns: 'desk', backKey: 'desk.tabAccount')),
  'tööd': (s) => _desk(s, deskDay()),
  'tööd, nothing today': (s) => _desk(s, deskMe([visit('v3', deskMorning.add(const Duration(days: 1)))])),
  'visit card': (s) => _desk(s, deskDay()),
  'tehtud': (s) => _desk(s, deskDay()),
  'jäi ära': (s) => _desk(s, deskDay()),
  'soovid': (s) => _desk(s, deskWishes()),
  'vasta': (s) => _desk(s, deskWishes()),
  'kinnita, overlap': (s) => _desk(s, deskWishes()),
  'paku, overlap': (s) => _desk(s, deskWishes()),
  'sign-in code, languages open': (s) {
    s.phase = Phase.signedOut;
    s.step = SignStep.code;
    s.email = 'kristiina.tammekivi-lepasaar@example.test';
    s.signError = s.t('shell.codeFail');
    return SukodaApp(state: s);
  },
  'home account': (s) {
    s.phase = Phase.home;
    return SukodaApp(state: s);
  },
};

/// What the person does on a screen before it is measured
final actions = <String, Future<void> Function(WidgetTester tester, AppState s)>{
  'sign-in code, languages open': (tester, s) async {
    await tester.ensureVisible(find.text(languageName(s.lang)));
    await tester.pump();
    await tester.tap(find.text(languageName(s.lang)));
    await tester.pump();
    expect(find.byType(PRows), findsOneWidget, reason: 'the list is open');
  },
  'home account': (tester, s) => tester.tap(find.text(s.t('home.tabMine')).last),
  'visit card': (tester, s) => _push(tester, VisitScreen(state: s, desk: s.desk!, id: 'v1')),
  'tehtud': (tester, s) {
    final d = s.desk!;
    final b = d.view.todayVisits.first;
    d.done = d.view.doneInfo(b, {'success': true, 'notified': true}, d.view);
    return _push(tester, DoneScreen(state: s, desk: d));
  },
  'jäi ära': (tester, s) async {
    await tester.ensureVisible(find.text(s.t('desk.didNotHappen')));
    await tester.pumpAndSettle();
    await tester.tap(find.text(s.t('desk.didNotHappen')));
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsOneWidget);
  },
  'soovid': (tester, s) => _tapText(tester, s.t('desk.tabWishes')),
  'vasta': (tester, s) async {
    await _tapText(tester, s.t('desk.tabWishes'));
    await _tapText(tester, s.t('desk.reply'));
    expect(find.byType(BottomSheet), findsOneWidget);
  },
  'kinnita, overlap': (tester, s) async {
    await _push(tester, ConfirmScreen(state: s, desk: s.desk!, r: s.desk!.wish('w1')!));
    await _tapText(tester, s.t('desk.confirmNotify'));
    expect(find.text(s.t('desk.confirmAnyway')), findsOneWidget);
  },
  'paku, overlap': (tester, s) async {
    await _push(tester, ProposeScreen(state: s, desk: s.desk!, r: s.desk!.wish('w1')!));
    await _tapText(tester, '11:00');
    await tester.tap(find.byType(PChoice).first);
    await tester.pumpAndSettle();
    await _tapText(tester, s.t('desk.proposeSend', {'when': s.desk!.view.whenMid('2026-12-11', '11:00')}));
    expect(find.text(s.t('desk.proposeAnyway')), findsOneWidget);
  },
};

/// What the fake server answers on a screen: an overlap for Kinnita and Paku, as functions/haldus.js gives it
final answers = <String, http.Response? Function(http.Request req)>{
  'kinnita, overlap': (req) => req.method == 'POST' ? json(409, _overlap) : null,
  'paku, overlap': (req) => req.method == 'POST' ? json(409, _overlap) : null,
};

const _overlap = {
  'code': 'CONFLICT',
  'error': 'Kattub',
  'conflicts': [
    {'id': 'v2', 'customerName': 'Kristiina Tammekivi-Lepasaar', 'scheduledAt': '2026-12-12T08:00:00.000Z', 'endTime': '2026-12-12T10:00:00.000Z'},
    {'id': 'b9', 'customerName': 'Jaan Kask', 'scheduledAt': '2026-12-12T10:00:00.000Z', 'endTime': '2026-12-12T12:00:00.000Z', 'labels': {'et': 'Pühapäeval puhkan', 'en': 'Sunday off', 'ru': 'В воскресенье отдыхаю', 'es': 'Domingo libre'}},
  ],
};

Future<void> _tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text).first);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).first);
  await tester.pumpAndSettle();
}

/// The desk signed in on deskMorning with `me`
Widget _desk(AppState s, Map<String, dynamic> me) {
  s.phase = Phase.desk;
  s.desk = DeskState(api: s.api, lang: () => s.lang, t: s.t, clock: () => deskMorning)..me = me;
  return SukodaApp(state: s);
}

Future<void> _push(WidgetTester tester, Widget screen) async {
  tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => screen));
  await tester.pumpAndSettle();
}

Future<void> show(WidgetTester tester, Widget app, double width, {double height = 640}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, height * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(app);
  await tester.pump();
}

void main() {
  for (final width in [320.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru']) {
      for (final entry in screens.entries) {
        testWidgets('no screen overflows at $width px in $lang: ${entry.key}', (tester) async {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[entry.key]?.call(req) ?? json(200, {}));
          await show(tester, entry.value(rig.state), width);
          await actions[entry.key]?.call(tester, rig.state);
          await tester.pump();
          // An overflow is reported as an exception: the test fails on it
          expect(tester.takeException(), isNull);
          // Counted on the top route: a sheet over Tööd has its own
          final sheet = find.byType(BottomSheet);
          final gos = sheet.evaluate().isEmpty ? find.byType(PGo) : find.descendant(of: sheet, matching: find.byType(PGo));
          // Soovid has one on every waiting wish, as the web's cards (haldus.html:476)
          if (entry.key != 'soovid') expect(gos.evaluate().length, lessThanOrEqualTo(1), reason: 'no screen has more than one PGo');
        });
      }
    }
  }

  testWidgets('the shells switch their view from the dock and the desk opens Konto from its icon', (tester) async {
    final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {}));
    await show(tester, screens['desk']!(rig.state), 390);
    // The dock sits at the bottom of the screen (.p-dock is fixed there), not under the content
    expect(tester.getBottomLeft(find.byType(PDock)).dy, 640);
    expect(find.text('Tööd'), findsNWidgets(2));
    await tester.tap(find.text('Soovid'));
    await tester.pump();
    expect(find.text('Soovid'), findsNWidgets(2));
    await tester.tap(find.bySemanticsLabel('Konto'));
    await tester.pumpAndSettle();
    expect(find.text('Kristiina Tammekivi-Lepasaar'), findsOneWidget);
    expect(find.text('Logi välja'), findsOneWidget);
    await tester.tap(find.text('Keel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Русский'));
    await tester.pumpAndSettle();
    // Every word on the open screen follows the new language, the way back too
    expect(find.text('Язык'), findsOneWidget);
    expect(find.text('Аккаунт'), findsOneWidget);
    expect(find.text('Konto'), findsNothing);
    await tester.tap(find.text('Аккаунт'));
    await tester.pumpAndSettle();
    expect(find.text('Заявки'), findsOneWidget, reason: 'Konto names the view it returns to: Soovid');
  });

  testWidgets('the sixth digit of the code sends it once', (tester) async {
    final reply = Completer<http.Response>();
    final rig = Rig(prefs: {AppState.pendingKey: 'kodu@example.test'}, answer: (_) => reply.future);
    await rig.state.start();
    await show(tester, SukodaApp(state: rig.state), 390);
    await tester.enterText(find.byType(TextField), '12345');
    await tester.pump();
    expect(rig.calls, isEmpty);
    await tester.enterText(find.byType(TextField), '123 456');
    await tester.pump();
    // Busy: the button says so and a tap on it sends nothing
    await tester.tap(find.text('Kontrollin…'));
    await tester.pump();
    reply.complete(json(400, {'error': 'Invalid code'}));
    await tester.pumpAndSettle();
    expect(rig.paths, ['POST /api/haldus/login/verify']);
    expect(rig.body(0)['code'], '123456');
    expect(find.text('Kood ei sobi. Kontrolli kirja või küsi uus.'), findsOneWidget);
    expect(find.text('Sisene'), findsOneWidget, reason: 'the button comes back, so the code can be retyped');
  });

  testWidgets('the language rows open in view on the code step, with the keyboard up', (tester) async {
    // The emulator's screen and its keyboard
    tester.view.devicePixelRatio = 2.625;
    tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
    tester.view.viewInsets = const FakeViewPadding(bottom: 290 * 2.625);
    addTearDown(tester.view.reset);
    final rig = Rig(prefs: {AppState.pendingKey: 'kodu@example.test'}, answer: (_) async => json(200, {}));
    await rig.state.start();
    await tester.pumpWidget(SukodaApp(state: rig.state));
    await tester.pump();
    expect(tester.testTextInput.isVisible, isTrue, reason: 'the code field takes the keyboard');
    await tester.tap(find.text('Eesti'));
    await tester.pumpAndSettle();
    expect(tester.testTextInput.isVisible, isFalse, reason: 'opening the list closes the keyboard');
    final barTop = tester.getTopLeft(find.byType(PGo)).dy - 16;
    expect(tester.getBottomLeft(find.text('Русский')).dy, lessThanOrEqualTo(barTop), reason: 'the last row is above the bar');
  });

  testWidgets('a text area is one field for a screen reader, named by its label', (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: PArea(controller: TextEditingController(), label: 'Märkus kliendile', hint: 'Aknad on pestud.'))));
    expect(find.bySemanticsLabel(RegExp('Märkus kliendile')), findsOneWidget);
    expect(tester.getSemantics(find.byType(EditableText)), isSemantics(isTextField: true, hasTapAction: true, label: 'Märkus kliendile\nAknad on pestud.'));
    semantics.dispose();
  });

  testWidgets('the e-mail field is named for a screen reader', (tester) async {
    final rig = Rig(answer: (_) async => json(200, {}));
    await rig.state.start();
    await show(tester, SukodaApp(state: rig.state), 390);
    expect(tester.getSemantics(find.byType(TextField)), isSemantics(label: 'E-post', isTextField: true));
  });

  testWidgets('the phone\'s own words (Paste) follow the app\'s language', (tester) async {
    final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (_) async => json(200, {}));
    await rig.state.start();
    await show(tester, SukodaApp(state: rig.state), 390);
    BuildContext ctx() => tester.element(find.byType(TextField));
    expect(MaterialLocalizations.of(ctx()).pasteButtonLabel, 'Вставить');
    await rig.state.setSignInLang('et');
    await tester.pump();
    expect(MaterialLocalizations.of(ctx()).pasteButtonLabel, 'Kleebi');
  });

  testWidgets('„Logi välja“ in the desk\'s Konto closes Konto and shows sign-in', (tester) async {
    final token = 'a' * 40;
    final rig = Rig(
      session: Session(token, desk: true),
      answer: (req) async => req.url.path == '/api/haldus/me' ? json(200, {'provider': {'name': 'Mari'}}) : json(200, {}),
    );
    await show(tester, SukodaApp(state: rig.state), 390);
    await tester.runAsync(rig.state.start);
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Konto'));
    await tester.pumpAndSettle();
    expect(find.byType(DeskAccount), findsOneWidget);
    await tester.tap(find.text('Logi välja'));
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(rig.state.phase, Phase.signedOut);
    expect(find.byType(DeskAccount), findsNothing);
    expect(find.text('Saada kood'), findsOneWidget);
  });

  group('Tööd', () {
    /// The desk on deskMorning against a server that keeps deskDay() and marks visits done
    Future<Rig> signedIn(
      WidgetTester tester, {
      TestClock? clock,
      bool unmarked = true,
      Completer<void>? gate,
      bool lost = false,
      int moreUnmarked = 0,
    }) async {
      final me = deskDay();
      if (!unmarked) (me['bookings'] as List).removeWhere((b) => b['id'] == 'v0');
      for (var i = 0; i < moreUnmarked; i++) {
        (me['bookings'] as List).add(visit('u$i', deskMorning.subtract(Duration(days: i + 2)), orderId: 'o2'));
      }
      final rig = Rig(
        session: Session('t' * 40, desk: true),
        clock: (clock ?? TestClock(deskMorning)).call,
        answer: (req) async {
          final done = RegExp(r'^/api/haldus/visits/(\w+)/done$').firstMatch(req.url.path);
          if (done != null) {
            // A slow network: the answer waits for the test
            if (gate != null) await gate.future;
            for (final b in me['bookings'] as List) {
              if (b['id'] == done[1]) b['status'] = 'completed';
            }
            // The visit is done, the answer is lost on the way
            if (lost) throw const SocketException('lost');
            return json(200, {'success': true, 'notified': true, 'rhythm': []});
          }
          return req.url.path == '/api/haldus/me' ? json(200, me) : json(200, {'valid': true});
        },
      );
      // An iPhone's height: what the person sees without scrolling
      await show(tester, SukodaApp(state: rig.state), 390, height: 844);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      return rig;
    }

    testWidgets('the first visit is a card with Tehtud, the rest are rows', (tester) async {
      final rig = await signedIn(tester);
      final v = rig.state.desk!.view;
      final first = v.todayVisits.first;
      final card = find.ancestor(of: find.text(v.streetTitle(first)), matching: find.byType(PSheet));
      expect(find.descendant(of: card, matching: find.widgetWithText(PGo, 'Tehtud')), findsOneWidget);
      expect(find.descendant(of: card, matching: find.text(v.visitJobLine(first))), findsOneWidget, reason: 'the flowers ride along on the card');
      expect(v.todayVisits.map((b) => b['id']), ['v1', 'v2'], reason: 'the flowers are not a visit of their own');
      expect(find.text('Hiljem täna'.toUpperCase()), findsOneWidget);
      expect(find.text(v.laterMeta(v.todayVisits[1])), findsOneWidget);
      expect(find.text('Homme'.toUpperCase()), findsOneWidget);
      expect(find.text(v.unmarkedLine(v.unmarkedPast.single)), findsOneWidget);
    });

    testWidgets('the door code shows only inside its window', (tester) async {
      // 06:00 in Tallinn: the first visit is at 10:00, the window opens at 08:00
      final clock = TestClock(deskMorning.subtract(const Duration(hours: 3)));
      final rig = await signedIn(tester, clock: clock);
      expect(find.text(deskDayCode), findsNothing);
      clock.at = deskMorning;
      // The desk's own 30 s clock opens the window, nobody pulls
      await tester.pump(const Duration(seconds: 30));
      expect(find.text(deskDayCode), findsOneWidget, reason: 'on the first card, PLATVORMIPLAAN_2026.md §2.2');
      expect(rig.state.desk, isNotNull);
    });

    testWidgets('opening → Tehtud is one tap', (tester) async {
      // A morning with yesterday marked; unmarked visits stand above the card, as on the web
      final rig = await signedIn(tester, unmarked: false);
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsOneWidget);
      expect(rig.paths.where((p) => p.startsWith('POST /api/haldus/visits')), ['POST /api/haldus/visits/v1/done']);
      expect(find.text('+100 €'), findsOneWidget, reason: 'the day of an own client goes into the month: the clean and the flowers');
      expect(find.widgetWithText(PGo, rig.state.desk!.view.nextHomeLabel(rig.state.desk!.view.nextHomeVisit!)), findsOneWidget);
    });

    testWidgets('system back from the visit card and Tehtud returns to Tööd', (tester) async {
      final rig = await signedIn(tester, unmarked: false);
      final v = rig.state.desk!.view;
      await tester.tap(find.text(v.streetTitle(v.todayVisits.first)).first);
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsOneWidget);
      expect(find.text(deskDayCode), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsNothing);
      expect(find.byType(TodayView), findsOneWidget);

      await tester.tap(find.text(v.streetTitle(v.todayVisits.first)).first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.widgetWithText(PGo, 'Tehtud'));
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsOneWidget);
      expect(find.byType(VisitScreen), findsNothing, reason: 'Tehtud takes the visit card\'s place');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsNothing);
      expect(find.byType(TodayView), findsOneWidget);
    });

    testWidgets('Tööd shows the first unmarked visits, and their Tehtud says a toast instead of a screen', (tester) async {
      final rig = await signedIn(tester, moreUnmarked: 6);
      final v = rig.state.desk!.view;
      expect(v.unmarkedPast.length, 7);
      final shown = v.unmarkedPast.where((b) => find.text(v.unmarkedLine(b)).evaluate().isNotEmpty).length;
      expect(shown, unmarkedShown);
      await tester.tap(find.widgetWithText(PLink, 'Tehtud').first);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsNothing);
      expect(find.text(rig.state.t('desk.markedDone')), findsOneWidget);
      expect(rig.state.desk!.view.unmarkedPast.length, 6);
    });

    testWidgets('a lost answer for a done visit opens the Tehtud screen without the notice row', (tester) async {
      final rig = await signedIn(tester, unmarked: false, lost: true);
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      final desk = rig.state.desk!;
      expect(find.byType(DoneScreen), findsOneWidget);
      expect(find.text(desk.view.doneNotice(desk.done!)), findsNothing, reason: 'it is not known whether the client was told');
      expect(find.text('+100 €'), findsOneWidget);
    });

    testWidgets('back from the visit card while Tehtud saves keeps Tööd under the Tehtud screen', (tester) async {
      final gate = Completer<void>();
      final rig = await signedIn(tester, unmarked: false, gate: gate);
      final v = rig.state.desk!.view;
      await tester.tap(find.text(v.streetTitle(v.todayVisits.first)).first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.widgetWithText(PGo, 'Tehtud'));
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsNothing);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsOneWidget);
      await tester.tap(find.text(rig.state.t('desk.backToDay')));
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsNothing);
      expect(find.byType(TodayView), findsOneWidget, reason: 'never a blank screen');
    });

    testWidgets('another visit opened while Tehtud saves: „Tagasi päeva juurde“ still goes to Tööd', (tester) async {
      final gate = Completer<void>();
      final rig = await signedIn(tester, unmarked: false, gate: gate);
      final v = rig.state.desk!.view;
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.pump();
      await tester.ensureVisible(find.text(v.laterMeta(v.todayVisits[1])));
      await tester.tap(find.text(v.laterMeta(v.todayVisits[1])));
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsOneWidget);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsOneWidget);
      await tester.tap(find.text(rig.state.t('desk.backToDay')));
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsNothing);
      expect(find.byType(TodayView), findsOneWidget);
    });

    testWidgets('the same visit opened while Tehtud saves stays read only under the Tehtud screen', (tester) async {
      final gate = Completer<void>();
      final rig = await signedIn(tester, unmarked: false, gate: gate);
      final v = rig.state.desk!.view;
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.pump();
      await tester.tap(find.text(v.streetTitle(v.todayVisits.first)).first);
      await tester.pumpAndSettle();
      expect(find.byType(VisitScreen), findsOneWidget);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(DoneScreen), findsNothing);
      expect(find.byType(VisitScreen), findsOneWidget);
      expect(find.widgetWithText(PGo, 'Tehtud'), findsNothing, reason: 'the visit is done: no second Tehtud');
      expect(find.text(rig.state.t('desk.noEntry')), findsNothing);
    });

    testWidgets('a sign-out while Tehtud saves opens no Tehtud screen over the sign-in', (tester) async {
      final gate = Completer<void>();
      final rig = await signedIn(tester, unmarked: false, gate: gate);
      await tester.tap(find.widgetWithText(PGo, 'Tehtud'));
      await tester.pump();
      await tester.runAsync(rig.state.signOut);
      await tester.pumpAndSettle();
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.state.phase, Phase.signedOut);
      expect(find.byType(DoneScreen), findsNothing, reason: 'the closed desk\'s client and money stay hidden');
      expect(find.text('+100 €'), findsNothing);
    });
  });

  group('Soovid', () {
    /// The desk on Soovid against a fake server that keeps every POST and answers `post`
    Future<Rig> onWishes(WidgetTester tester, {http.Response Function(http.Request req, Map<String, dynamic> me)? post, void Function(Map<String, dynamic> me)? edit}) async {
      final me = deskWishes();
      edit?.call(me);
      final rig = Rig(
        session: Session('t' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        answer: (req) async {
          if (req.url.path.startsWith('/api/haldus/requests/')) return post?.call(req, me) ?? json(200, {'success': true});
          return req.url.path == '/api/haldus/me' ? json(200, me) : json(200, {'valid': true});
        },
      );
      await show(tester, SukodaApp(state: rig.state), 390, height: 844);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      await _tapText(tester, 'Soovid');
      return rig;
    }

    Finder cardOf(String text) => find.ancestor(of: find.text(text).first, matching: find.byType(PSheet)).first;

    Future<void> tapIn(WidgetTester tester, String card, String text) async {
      final target = find.descendant(of: cardOf(card), matching: find.text(text)).first;
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    testWidgets('three groups in the web\'s order, the dot on the dock, no Paku on an issue, the time now on a time change', (tester) async {
      final rig = await onWishes(tester);
      final t = rig.state.t;
      final v = rig.state.desk!.view;
      expect(v.pendingRequests.map((r) => r['id']), ['w1', 'w2', 'w3', 'w4']);
      expect(find.byWidgetPredicate((w) => w is Semantics && w.properties.hint == t('app.wishesDot', {'n': '4'})), findsOneWidget, reason: 'the dot is read out');
      double top(String key) => tester.getTopLeft(find.text(t(key).toUpperCase()).first).dy;
      expect(top('desk.wishesWaiting') < top('desk.proposedWaiting'), isTrue);
      final issue = cardOf('Kraan lekib');
      expect(find.descendant(of: issue, matching: find.text(t('desk.confirmShort'))), findsOneWidget);
      expect(find.descendant(of: issue, matching: find.text(t('desk.proposeTime'))), findsNothing, reason: 'the server answers an issue in writing');
      expect(find.descendant(of: issue, matching: find.text(t('desk.notWarranty'))), findsOneWidget);
      final question = cardOf('Küsimus');
      expect(find.descendant(of: question, matching: find.widgetWithText(PGo, t('desk.reply'))), findsOneWidget);
      expect(find.descendant(of: question, matching: find.text(t('desk.confirmShort'))), findsNothing);
      expect(find.descendant(of: question, matching: find.byType(PLink)), findsNothing, reason: 'a question is answered in writing only');
      final move = cardOf('Koristus');
      expect(find.descendant(of: move, matching: find.text(t('app.wishWas', {'when': v.whenMid(deskMorning.add(const Duration(hours: 25)).toIso8601String())}))), findsOneWidget);
      await tester.scrollUntilVisible(find.text(t('desk.proposeEdit')), 300);
      expect(find.text(t('desk.proposedLine', {'when': v.whenMid('2026-12-14', '11:00')})), findsOneWidget);
      await tester.scrollUntilVisible(find.text(v.requestStatusLabel('declined', rig.state.desk!.wish('w7')).toUpperCase()), 300);
      expect(top('desk.proposedWaiting') < top('desk.handled'), isTrue);
      expect(find.text(t('desk.newMessage').toUpperCase()), findsOneWidget, reason: 'the client wrote after the answer');
      // An answered wish opens one at a time, with „Kirjuta kliendile“
      expect(find.text(t('desk.writeClient')), findsNothing);
      await _tapText(tester, '${v.nameOf(rig.state.desk!.wish('w8'))} · Kristiina Tammekivi-Lepasaar');
      expect(find.text(t('desk.writeClient')), findsOneWidget);
      expect(find.textContaining('Siis järgmisel korral palun.', findRichText: true), findsWidgets);
    });

    testWidgets('Kinnita opens with the wish\'s day and hour and sends them', (tester) async {
      final rig = await onWishes(tester);
      final t = rig.state.t;
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.confirmShort'));
      expect(find.byType(ConfirmScreen), findsOneWidget);
      expect(find.text('10:15'), findsOneWidget, reason: 'the asked time, though not on the half hour');
      await _tapText(tester, t('desk.confirmNotify'));
      final sent = rig.calls.where((c) => c.url.path.startsWith('/api/haldus/requests/')).single;
      expect(sent.url.path, '/api/haldus/requests/confirm');
      final body = jsonDecode(sent.body) as Map<String, dynamic>;
      expect([body['requestId'], body['date'], body['time'], body['force']], ['w1', '2026-12-12', '10:15', false]);
      expect(find.byType(ConfirmScreen), findsNothing, reason: 'back on Soovid');
    });

    testWidgets('Paku is locked until a day and an hour, and with an overlap until „Paku siiski“', (tester) async {
      var overlap = true;
      final rig = await onWishes(tester, post: (req, me) {
        if (!overlap) return json(200, {'success': true});
        overlap = false;
        return json(409, _overlap);
      });
      final t = rig.state.t;
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.proposeTime'));
      PGo go() => tester.widget<PGo>(find.byType(PGo));
      expect(go().onPressed, isNull);
      await _tapText(tester, '11:00');
      expect(go().onPressed, isNull, reason: 'no day yet');
      await tester.tap(find.byType(PChoice).first);
      await tester.pumpAndSettle();
      expect(go().onPressed, isNotNull);
      await tester.ensureVisible(find.byType(PGo));
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      expect(find.text('Pühapäeval puhkan'), findsOneWidget, reason: 'an overlap says its own words where it has them');
      expect(go().onPressed, isNull, reason: 'the overlap waits for „siiski“');
      await _tapText(tester, t('desk.proposeAnyway'));
      expect(go().onPressed, isNotNull);
      // Another day after „siiski“: its overlaps were never seen, so the tick goes with the old ones
      await tester.tap(find.byType(PChoice).at(1));
      await tester.pumpAndSettle();
      expect(find.text('Pühapäeval puhkan'), findsNothing);
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      final sent = [for (final c in rig.calls) if (c.url.path.startsWith('/api/haldus/requests/')) jsonDecode(c.body) as Map<String, dynamic>];
      expect(sent.map((b) => [b['date'], b['time'], b['force']]), [
        ['2026-12-11', '11:00', false],
        ['2026-12-12', '11:00', false],
      ]);
      expect(find.byType(ProposeScreen), findsNothing);
    });

    testWidgets('Paku waits for an hour when the day is chosen first', (tester) async {
      final rig = await onWishes(tester);
      final t = rig.state.t;
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.proposeTime'));
      PGo go() => tester.widget<PGo>(find.byType(PGo));
      await tester.tap(find.byType(PChoice).first);
      await tester.pumpAndSettle();
      expect(go().onPressed, isNull, reason: 'no hour yet');
      await _tapText(tester, '11:00');
      expect(go().onPressed, isNotNull);
    });

    testWidgets('Kinnita with an overlap sends again with force after „Kinnita siiski“', (tester) async {
      var overlap = true;
      final rig = await onWishes(tester, post: (req, me) {
        if (!overlap) return json(200, {'success': true});
        overlap = false;
        return json(409, _overlap);
      });
      final t = rig.state.t;
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.confirmShort'));
      await _tapText(tester, t('desk.confirmNotify'));
      expect(find.text('Pühapäeval puhkan'), findsOneWidget);
      await _tapText(tester, t('desk.confirmAnyway'));
      await _tapText(tester, t('desk.confirmNotify'));
      expect([for (final c in rig.calls) if (c.url.path == '/api/haldus/requests/confirm') (jsonDecode(c.body) as Map)['force']], [false, true]);
      expect(find.byType(ConfirmScreen), findsNothing);
    });

    testWidgets('Kinnita sends her list price in her own client\'s home, and nothing where the price is included', (tester) async {
      for (final included in [false, true]) {
        final rig = await onWishes(tester, edit: (me) {
          (me['provider'] as Map)['availability'] = {
            'extraPrices': {'windows': '45 €'},
            'includedExtras': [if (included) 'windows'],
          };
        });
        final t = rig.state.t;
        await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.confirmShort'));
        expect(find.text(t('desk.includedPrice')), included ? findsOneWidget : findsNothing);
        await _tapText(tester, t('desk.confirmNotify'));
        final body = jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/requests/confirm').body) as Map;
        expect([body['price'], body['durationMin']], [included ? '' : '45 €', 60]);
        rig.state.desk!.pause();
      }
    });

    testWidgets('a wish answered meanwhile closes Kinnita with the server\'s sentence', (tester) async {
      final rig = await onWishes(tester, post: (req, me) {
        ((me['requests'] as List).first as Map)['status'] = 'confirmed';
        return json(400, {'error': 'Juba kinnitatud'});
      });
      final t = rig.state.t;
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.confirmShort'));
      await _tapText(tester, t('desk.confirmNotify'));
      expect(find.byType(ConfirmScreen), findsNothing);
      expect(find.text('Juba kinnitatud'), findsOneWidget);
    });

    testWidgets('what she typed for „Vasta“ never fills „Ütle ära“', (tester) async {
      final rig = await onWishes(tester);
      final t = rig.state.t;
      Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.reply'));
      await tester.enterText(find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField)), 'Tulen laupäeval');
      await _tapText(tester, t('desk.cancel'));
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.decline'));
      expect(inSheet('Tulen laupäeval'), findsNothing);
      await _tapText(tester, t('desk.cancel'));
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.reply'));
      expect(inSheet('Tulen laupäeval'), findsOneWidget);
    });

    testWidgets('a screen reader can tap the date, a day and „siiski“', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await onWishes(tester, post: (req, me) => json(409, _overlap));
      final t = rig.state.t;
      bool taps(Finder f) => tester.getSemantics(f).getSemanticsData().hasAction(SemanticsAction.tap);
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.confirmShort'));
      expect(taps(find.byType(PSelect).first), isTrue);
      await _tapText(tester, t('desk.confirmNotify'));
      expect(taps(find.byType(PCheck)), isTrue);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await tapIn(tester, 'Laupäev sobib, kell kümme või hiljem.', t('desk.proposeTime'));
      expect(taps(find.byType(PChoice).first), isTrue);
      handle.dispose();
    });

    testWidgets('no dot on the dock with no wish waiting', (tester) async {
      final rig = await onWishes(tester, edit: (me) => me['requests'] = <Map<String, dynamic>>[]);
      final dot = rig.state.t('app.wishesDot', {'n': ''});
      expect(find.byWidgetPredicate((w) => w is Semantics && (w.properties.hint ?? '').startsWith(dot)), findsNothing);
    });

    testWidgets('Pole garantii needs a reason, Ütle ära on a visit does not', (tester) async {
      final rig = await onWishes(tester);
      final t = rig.state.t;
      for (final (card, label, needs) in [('Kraan lekib', t('desk.notWarranty'), true), ('Laupäev sobib, kell kümme või hiljem.', t('desk.decline'), false)]) {
        await tapIn(tester, card, label);
        final send = find.descendant(of: find.byType(BottomSheet), matching: find.byType(PGo));
        expect(tester.widget<PGo>(send).onPressed == null, needs);
        await tester.tap(find.text(t('desk.cancel')));
        await tester.pumpAndSettle();
      }
    });
  });
}
