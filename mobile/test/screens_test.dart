import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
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
    s.deskData = {'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}};
    return SukodaApp(state: s);
  },
  'home': (s) {
    s.phase = Phase.home;
    return SukodaApp(state: s);
  },
  'desk account': (s) {
    s.phase = Phase.desk;
    s.deskData = {'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}};
    return MaterialApp(home: DeskAccount(state: s, backKey: 'desk.tabToday'));
  },
  'language': (s) => MaterialApp(home: LanguageScreen(state: s, ns: 'desk', backKey: 'desk.tabAccount')),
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
};

Future<void> show(WidgetTester tester, Widget app, double width) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 640 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(app);
  await tester.pump();
}

void main() {
  for (final width in [320.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru']) {
      for (final entry in screens.entries) {
        testWidgets('no screen overflows at $width px in $lang: ${entry.key}', (tester) async {
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          await show(tester, entry.value(rig.state), width);
          await actions[entry.key]?.call(tester, rig.state);
          await tester.pump();
          // An overflow is reported as an exception: the test fails on it
          expect(tester.takeException(), isNull);
          expect(find.byType(PGo).evaluate().length, lessThanOrEqualTo(1), reason: 'no screen has more than one PGo');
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
}
