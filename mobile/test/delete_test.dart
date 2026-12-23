import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskMoney, show, wrongDeleteCode;

/// Konto → Kustuta konto through the screen (plan osa 5d), against a server that deletes as functions/haldus.js does:
/// 654321 deletes and ends every session, so after it each call with the session is a bare 401.
class Server {
  bool gone = false;
  int codes = 0;
  int deletes = 0;

  /// Holds the answer of delete-code, delete or /me
  Completer<void>? codeGate, deleteGate, meGate;

  /// In place of the server's own answer to delete-code or delete
  Future<http.Response> Function()? code, delete;

  Future<http.Response> answer(http.Request req) async {
    if (req.url.path == '/api/haldus/me') await meGate?.future;
    if (gone && req.headers['Authorization'] != null) return json(401, {'error': 'Unauthorized'});
    switch (req.url.path) {
      case '/api/haldus/auth/validate':
        return json(200, {'valid': true});
      case '/api/haldus/me':
        return json(200, deskMoney());
      case '/api/haldus/account/delete-code':
        codes++;
        await codeGate?.future;
        return code?.call() ?? json(200, {'sent': true, 'email': 'mari@example.com'});
      case '/api/haldus/account/delete':
        deletes++;
        await deleteGate?.future;
        if (delete case final d?) return d();
        if (jsonDecode(req.body)['code'] != '654321') return json(401, wrongDeleteCode);
        gone = true;
        return json(200, {'deleted': true});
    }
    return json(200, {});
  }
}

/// Signed in on deskMorning, on Kustuta konto
Future<Rig> onDelete(WidgetTester tester, Server srv, {TestClock? clock}) async {
  final rig = Rig(session: Session('d' * 40, desk: true), prefs: {AppState.pendingKey: 'mari@example.com'}, clock: (clock ?? TestClock(deskMorning)).call, answer: srv.answer);
  await show(tester, SukodaApp(state: rig.state), 390, height: 900);
  await tester.runAsync(rig.state.start);
  await tester.pumpAndSettle();
  await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
  await tester.pumpAndSettle();
  await tap(tester, 'Kustuta konto');
  return rig;
}

Future<void> tap(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text).first);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).first);
  await tester.runAsync(settle);
  await tester.pumpAndSettle();
}

/// The code step with six digits typed
Future<void> toCode(WidgetTester tester, [String digits = '654321']) async {
  await tap(tester, 'Saada kinnituskood');
  await tester.enterText(find.byType(TextField), digits);
  await tester.pumpAndSettle();
}

PGo goButton(WidgetTester tester) => tester.widget<PGo>(find.byType(PGo));
PLink resend(WidgetTester tester) => tester.widget<PLink>(find.widgetWithText(PLink, 'Saada uus kood'));
/// A Keychain whose clear waits for the gate
class GateStore extends MemoryStore {
  GateStore(super.session);
  Completer<void>? gate;

  @override
  Future<void> clear() async {
    await gate?.future;
    session = null;
  }
}

List<String> after(Rig rig, String path) => rig.paths.skipWhile((p) => !p.endsWith(path)).skip(1).toList();

/// On the sign-in screen, with or without „Konto on kustutatud.“, an empty address, and nothing on the phone
void expectSignIn(WidgetTester tester, Rig rig, {required bool line}) {
  expect(rig.state.phase, Phase.signedOut);
  expect(find.text('Konto on kustutatud.'), line ? findsOneWidget : findsNothing);
  expect(rig.store.session, isNull);
  expect(rig.paths, isNot(contains('POST /api/haldus/logout')), reason: 'the server has ended the session');
  if (line) {
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
    expect(rig.prefs.values[AppState.pendingKey], isNull);
  }
}

void main() {
  testWidgets('the row opens it; the code goes to the e-mail; the button waits for six digits, which send nothing by themselves', (tester) async {
    final srv = Server();
    final rig = await onDelete(tester, srv);
    expect(find.text(rig.state.t('desk.deleteDeskBody')), findsOneWidget);
    await tap(tester, 'Saada kinnituskood');
    expect(srv.codes, 1);
    expect(find.text('Saatsime koodi aadressile mari@example.com.'), findsOneWidget);
    // The button the reader pressed is gone: the line says what happened
    expect(tester.getSemantics(find.text('Saatsime koodi aadressile mari@example.com.')).flagsCollection.isLiveRegion, isTrue);
    expect(goButton(tester).label, 'Kustuta lõplikult');
    expect(goButton(tester).onPressed, isNull);
    // The web's tracking-[0.3em]
    expect(tester.widget<TextField>(find.byType(TextField)).style!.letterSpacing, 16 * 0.3);
    await tester.enterText(find.byType(TextField), '65432');
    await tester.pumpAndSettle();
    expect(goButton(tester).onPressed, isNull);
    // The phone fills the code in from the e-mail: six digits, and still nothing goes until the press
    await tester.enterText(find.byType(TextField), '654321');
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(goButton(tester).onPressed, isNotNull);
    // A paste into the empty field: the space goes, the six digits stay
    await tester.enterText(find.byType(TextField), '');
    await tester.enterText(find.byType(TextField), '654 321');
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '654321');
    expect(srv.deletes, 0);
    expect(rig.state.phase, Phase.desk);
  });

  testWidgets('„Saada uus kood“ rests a minute after a code, and its timer goes with the screen', (tester) async {
    final srv = Server();
    await onDelete(tester, srv);
    await tap(tester, 'Saada kinnituskood');
    expect(resend(tester).onPressed, isNull);
    await tester.pump(const Duration(seconds: 59));
    expect(resend(tester).onPressed, isNull);
    await tester.pump(const Duration(seconds: 2));
    expect(resend(tester).onPressed, isNotNull);
    // While it sends: „Saadan…“ and resting; the new code empties the field, as the web's del.code = ''
    await tester.enterText(find.byType(TextField), '12');
    srv.codeGate = Completer();
    await tester.tap(find.text('Saada uus kood'));
    await tester.runAsync(settle);
    await tester.pump();
    expect(tester.widget<PLink>(find.widgetWithText(PLink, 'Saadan…')).onPressed, isNull);
    srv.codeGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(srv.codes, 2);
    expect(resend(tester).onPressed, isNull);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
    // Back to Konto in the minute: a timer left running would fail the test at its end
    await tester.tap(find.text('Konto').first);
    await tester.pumpAndSettle();
    expect(find.text('Saatsime koodi aadressile mari@example.com.'), findsNothing);
    // Open again: the first step, and the server's minute keeps the mail away
    await tap(tester, 'Kustuta konto');
    expect(find.text('Saada kinnituskood'), findsOneWidget);
  });

  testWidgets('a wrong code: the server\'s sentence, the field as typed, and the session stays', (tester) async {
    final srv = Server();
    final rig = await onDelete(tester, srv);
    await toCode(tester, '111111');
    await tap(tester, 'Kustuta lõplikult');
    expect(find.text('Kood ei kehti. Kontrolli numbreid või küsi uus kood.'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '111111');
    expect(rig.state.phase, Phase.desk);
    expect(rig.store.session, isNotNull);
    expect(after(rig, '/account/delete'), isEmpty, reason: 'a wrong code loads nothing');
  });

  testWidgets('the right code: the sign-in screen at once with the line, no /me and no logout after it, even after a return from the background meanwhile', (tester) async {
    final srv = Server()..deleteGate = Completer();
    final clock = TestClock(deskMorning);
    final rig = await onDelete(tester, srv, clock: clock);
    await toCode(tester);
    await tester.tap(find.text('Kustuta lõplikult'));
    await tester.runAsync(settle);
    await tester.pump();
    // Back from the background two minutes later: the reload waits for the deletion's end
    clock.at = deskMorning.add(const Duration(minutes: 2));
    await tester.runAsync(rig.state.resumed);
    srv.deleteGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: true);
    expect(after(rig, '/account/delete'), isEmpty);
    expect(tester.getSemantics(find.text('Konto on kustutatud.')).flagsCollection.isLiveRegion, isTrue);
    // A key, so the language chosen there turns it; the next code takes it away
    await tester.runAsync(() => rig.state.setSignInLang('en'));
    await tester.pumpAndSettle();
    expect(find.text('Your account has been deleted.'), findsOneWidget);
    await tester.runAsync(() => rig.state.sendCode('mari@example.com'));
    await tester.pumpAndSettle();
    expect(find.text('Your account has been deleted.'), findsNothing);
    // Back to the address: the line stays gone
    rig.state.backToEmail();
    await tester.pumpAndSettle();
    expect(find.text('Your account has been deleted.'), findsNothing);
  });

  testWidgets('a deletion that could not take SUKODA off the Apple account says where to do it', (tester) async {
    final srv = Server();
    srv.delete = () async {
      srv.gone = true;
      return json(200, {'deleted': true, 'appleManual': true});
    };
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    expect(rig.state.phase, Phase.signedOut);
    expect(find.text(rig.state.t('app.deletedApple')), findsOneWidget);
  });

  // The Keychain or Keystore clears over several frames: the sign-in screen, which reads the address once, is built
  // after it is emptied
  testWidgets('the right code with a slow store: the field is empty while the store still clears', (tester) async {
    final srv = Server();
    final store = GateStore(Session('d' * 40, desk: true));
    final rig = Rig(session: store.session, store: store, prefs: {AppState.pendingKey: 'mari@example.com'}, clock: TestClock(deskMorning).call, answer: srv.answer);
    await show(tester, SukodaApp(state: rig.state), 390, height: 900);
    await tester.runAsync(rig.state.start);
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
    await tester.pumpAndSettle();
    await tap(tester, 'Kustuta konto');
    store.gate = Completer();
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    expect(rig.state.phase, Phase.signedOut);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
    store.gate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: true);
  });

  testWidgets('a lost answer to a deletion that went through: the load after it hears the bare 401 and says the account is deleted', (tester) async {
    final srv = Server();
    srv.delete = () {
      srv.gone = true;
      return Future.error(http.ClientException('reset'));
    };
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    expect(after(rig, '/account/delete'), ['GET /api/haldus/me']);
    expectSignIn(tester, rig, line: true);
  });

  testWidgets('a lost answer to a deletion that did not land: the line, a good load, and the next press deletes', (tester) async {
    final srv = Server();
    srv.delete = () => Future.error(http.ClientException('reset'));
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    expect(find.text(rig.state.t('desk.netFail')), findsOneWidget);
    expect(rig.state.phase, Phase.desk);
    srv.delete = null;
    await tap(tester, 'Kustuta lõplikult');
    expect(srv.deletes, 2);
    expectSignIn(tester, rig, line: true);
  });

  // The server spends the code first and ends the sessions only after Stripe, the homes and the visits: a load right
  // after a lost answer can still find the account
  testWidgets('a lost answer while the server still deletes: the good load keeps the doubt, and the bare 401 after it is the deletion', (tester) async {
    final srv = Server();
    srv.delete = () => Future.error(http.ClientException('reset'));
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    expect(after(rig, '/account/delete'), ['GET /api/haldus/me']);
    expect(rig.state.phase, Phase.desk);
    srv.gone = true;
    await tap(tester, 'Kustuta lõplikult');
    expectSignIn(tester, rig, line: true);
  });

  testWidgets('a lost answer: back waits for the load that checks, and its 401 is the deletion', (tester) async {
    final srv = Server();
    srv.delete = () {
      srv.gone = true;
      return Future.error(http.ClientException('reset'));
    };
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    srv.meGate = Completer();
    await tester.tap(find.text('Kustuta lõplikult'));
    await tester.runAsync(settle);
    await tester.pump();
    expect(goButton(tester).label, 'Kustutan…');
    await tester.tap(find.text('Konto').first);
    await tester.pumpAndSettle();
    expect(find.text('Saatsime koodi aadressile mari@example.com.'), findsOneWidget);
    srv.meGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: true);
  });

  // A reload already on its way at the press lands after the server ended the sessions and before its 200
  testWidgets('signed out by another call first, then the 200: the line and an empty field', (tester) async {
    final srv = Server()..deleteGate = Completer();
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tester.tap(find.text('Kustuta lõplikult'));
    await tester.runAsync(settle);
    await tester.pump();
    srv.gone = true;
    await tester.runAsync(() => rig.state.desk!.load());
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'mari@example.com');
    srv.gone = false;
    srv.deleteGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: true);
  });

  testWidgets('leaving the screen ends the doubt: a bare 401 later is the plain sign-out', (tester) async {
    final srv = Server();
    srv.delete = () => Future.error(http.ClientException('reset'));
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    await tap(tester, 'Kustuta lõplikult');
    await tester.tap(find.text('Konto').first);
    await tester.pumpAndSettle();
    expect(rig.state.desk?.deleteUnsure, isFalse);
    srv.gone = true;
    await tester.runAsync(() => rig.state.desk!.load());
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: false);
  });

  // Back from the background during the deletion, with the day's session check due: the check waits, as the reload
  // does, so the session the server ends meanwhile is heard only as the deletion
  for (final lost in [false, true]) {
    testWidgets('a return from the background during the deletion does not check the session: the line and an empty field after it${lost ? ', the answer lost' : ''}', (tester) async {
      final srv = Server()..deleteGate = Completer();
      if (lost) {
        srv.delete = () {
          srv.gone = true;
          return Future.error(http.ClientException('reset'));
        };
      }
      final clock = TestClock(deskMorning);
      final rig = await onDelete(tester, srv, clock: clock);
      await toCode(tester);
      await tester.tap(find.text('Kustuta lõplikult'));
      await tester.runAsync(settle);
      await tester.pump();
      srv.gone = true;
      clock.at = deskMorning.add(const Duration(days: 2));
      await tester.runAsync(rig.state.resumed);
      await tester.pump();
      expect(after(rig, '/account/delete'), isEmpty);
      srv.deleteGate!.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expectSignIn(tester, rig, line: true);
    });
  }

  // The number pad has no key that closes it: with six digits typed the button stays above it
  for (final lang in ['et', 'ru']) {
    testWidgets('with the keyboard open, „Kustuta lõplikult“ stays above it on a small phone, $lang', (tester) async {
      final srv = Server();
      final rig = Rig(session: Session('d' * 40, desk: true), prefs: {AppState.langKey: lang}, clock: TestClock(deskMorning).call, answer: srv.answer);
      await show(tester, SukodaApp(state: rig.state), 360, height: 740);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
      await tester.pumpAndSettle();
      await tap(tester, rig.state.t('desk.deleteTitle'));
      await tap(tester, rig.state.t('desk.deleteSendCode'));
      tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 3);
      await tester.showKeyboard(find.byType(TextField));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '654321');
      await tester.pumpAndSettle();
      expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(740 - 300));
      tester.view.resetViewInsets();
    });
  }

  testWidgets('a session ended elsewhere, with no lost answer before: the sign-in screen without the line', (tester) async {
    final srv = Server();
    final rig = await onDelete(tester, srv);
    await toCode(tester);
    srv.gone = true;
    await tester.tap(find.text('Kustuta lõplikult'));
    await tester.runAsync(settle);
    // The screen slides away with no error line on it
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 80));
      expect(find.byType(ErrLine), findsNothing);
    }
    await tester.pumpAndSettle();
    expectSignIn(tester, rig, line: false);
    expect(rig.state.signNote, '');
  });

  testWidgets('the error lines: errMany, the server\'s sentence, deleteFail; only a 5xx with no sentence asks the load', (tester) async {
    final srv = Server();
    final rig = await onDelete(tester, srv);
    final t = rig.state.t;
    for (final (answer, text) in [
      (json(429, {'error': 'Too many requests, please try again later.'}), t('desk.errMany')),
      (json(500, {'error': {'et': 'Kirja ei õnnestunud saata. Proovi uuesti.', 'en': 'The e-mail could not be sent. Try again.'}}), 'Kirja ei õnnestunud saata. Proovi uuesti.'),
      (json(500, {'error': 'Server error'}), t('desk.deleteFail')),
      (null, t('desk.netFail')),
    ]) {
      srv.code = () async => answer ?? (throw http.ClientException('offline'));
      await tap(tester, 'Saada kinnituskood');
      expect(find.text(text), findsOneWidget, reason: text);
    }
    srv.code = null;
    await toCode(tester);
    for (final (answer, text, loads) in [
      (json(500, {'error': {'et': 'Kustutamine jäi pooleli. Küsi uus kood ja proovi uuesti või kirjuta tere@sukoda.ee.'}}), 'Kustutamine jäi pooleli. Küsi uus kood ja proovi uuesti või kirjuta tere@sukoda.ee.', false),
      (http.Response('<html>502</html>', 502), t('desk.deleteFail'), true),
    ]) {
      srv.delete = () async => answer;
      final before = rig.calls.length;
      await tap(tester, 'Kustuta lõplikult');
      expect(find.text(text), findsOneWidget, reason: text);
      expect(rig.paths.skip(before).contains('GET /api/haldus/me'), loads, reason: text);
    }
    expect(rig.state.phase, Phase.desk);
  });

  testWidgets('while it sends: „Saadan…“ and „Kustutan…“, back waits, and a second press sends nothing', (tester) async {
    final srv = Server()..codeGate = Completer();
    final rig = await onDelete(tester, srv);
    await tester.tap(find.text('Saada kinnituskood'));
    await tester.runAsync(settle);
    await tester.pump();
    expect(goButton(tester).label, 'Saadan…');
    expect(goButton(tester).onPressed, isNull);
    await tester.tap(find.text('Konto').first);
    await tester.pumpAndSettle();
    expect(find.text('Saadan…'), findsOneWidget, reason: 'back waits for the answer');
    srv.codeGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(srv.codes, 1);
    srv.deleteGate = Completer();
    await tester.enterText(find.byType(TextField), '111111');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Kustuta lõplikult'));
    await tester.runAsync(settle);
    await tester.pump();
    expect(goButton(tester).label, 'Kustutan…');
    expect(goButton(tester).onPressed, isNull);
    expect(resend(tester).onPressed, isNull);
    await tester.tap(find.text('Kustutan…'));
    await tester.runAsync(settle);
    // A call past the button waits too: DeskState's own lock
    expect(await rig.state.desk!.deleteAccount('654321'), isNull);
    expect(await rig.state.desk!.askDeleteCode(), isNull);
    srv.deleteGate!.complete();
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(srv.deletes, 1);
  });
}
