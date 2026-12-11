import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/account_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/signup.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskServices, show;

/// Ava oma töölaud in the app (plan osa 5e). The copies' cases are functions/test/fixtures/desk-account.json's
/// `signup`, written by haldus.html's own zoneInEstonia and toggleSignupService (functions/test/toolaud-kopia.test.js).
final _signup = (jsonDecode(File('../functions/test/fixtures/desk-account.json').readAsStringSync()) as Map<String, dynamic>)['signup']
    as Map<String, dynamic>;

/// deskServices() as the desk Mari opened: the price step is for the address that signed up
Map<String, dynamic> mariServices() {
  final me = deskServices();
  me['provider'] = {...(me['provider'] as Map<String, dynamic>), 'email': 'mari@example.com'};
  return me;
}

void main() {
  test('a time zone offers the trades as the web decides', () {
    final zones = (_signup['zones'] as List).cast<Map<String, dynamic>>();
    expect(zones.length, greaterThanOrEqualTo(8));
    for (final c in zones) {
      expect(zoneInEstonia(c['zone'] as String?), c['want'], reason: '${c['zone']}');
    }
  });

  test('a tap turns a trade on or off and the last one stays, as the web', () {
    final toggles = (_signup['toggles'] as List).cast<Map<String, dynamic>>();
    expect(toggles.length, greaterThanOrEqualTo(3));
    for (final c in toggles) {
      expect(c['steps'], isNotEmpty);
      expect((c['want'] as List).length, (c['steps'] as List).length);
      final services = ['cleaning'];
      final got = <List<String>>[];
      for (final id in (c['steps'] as List).cast<String>()) {
        toggleTrade(services, id);
        got.add([...services]);
      }
      expect(got, c['want'], reason: '${c['steps']}');
    }
  });

  group('signing up', () {
    const mari = 'mari.maasikas@example.com';
    const lost = {'et': 'Nimi on kohustuslik', 'en': 'Name is required', 'ru': 'Укажите имя', 'es': 'El nombre es obligatorio'};

    /// A server that makes the desk as functions/haldus.js does: `existing` when the address had a desk
    Future<http.Response> Function(http.Request) server({
      bool existing = false,
      List<String> services = const ['cleaning'],
      String email = mari,
      int meStatus = 200,
    }) =>
        (req) async => switch (req.url.path) {
              '/api/haldus/signup' => json(200, {'sent': true, 'codeSent': true, 'existing': existing}),
              '/api/haldus/login/code' => json(200, {'sent': true}),
              '/api/haldus/login/verify' => json(200, {'token': 't' * 40, 'desk': true}),
              '/api/haldus/auth/validate' => json(200, {'valid': true}),
              '/api/haldus/me' => meStatus != 200
                  ? json(meStatus, {'error': 'Server error'})
                  : json(200, {
                      ...deskMe(const []),
                      'provider': {'name': 'Mari Maasikas', 'email': email, 'services': services, 'timeZone': 'Europe/Tallinn'},
                    }),
              _ => json(200, {}),
            };

    Future<void> signUp(Rig rig, {String name = '  Mari Maasikas ', String email = '  Mari.Maasikas@Example.com ', List<String> services = const ['cleaning'], String city = ' Viimsi '}) =>
        rig.state.signUp(name: name, value: email, services: services, city: city);

    test('sends the form as the web, trimmed, the address in small letters, with the phone\'s zone and language', () async {
      final rig = Rig(answer: server(), zone: 'Europe/Tallinn');
      rig.state.openSignup(true);
      await signUp(rig, services: const ['cleaning', 'garden']);
      expect(rig.paths, ['POST /api/haldus/signup']);
      expect(rig.body(0), {
        'name': 'Mari Maasikas',
        'email': mari,
        'services': ['cleaning', 'garden'],
        'city': 'Viimsi',
        'lang': 'et',
        'timeZone': 'Europe/Tallinn',
      });
    });

    test('a phone whose zone cannot be read sends none, and the server stores no zone', () async {
      final rig = Rig(answer: server(), zone: null);
      await signUp(rig);
      expect(rig.body(0).containsKey('timeZone'), isFalse);
    });

    test('a new cleaner gets the code step, and the address is kept for the code and for the price step', () async {
      final rig = Rig(answer: server());
      rig.state.openSignup(true);
      await signUp(rig);
      expect(rig.state.step, SignStep.code);
      expect(rig.state.signup, isTrue, reason: 'its „Saada uus kood“ goes back to the form');
      expect(rig.state.email, mari);
      expect(rig.prefs.values, {AppState.pendingKey: mari, AppState.signupKey: mari});
    });

    test('an address that had a desk, or a trade other than Koristus, gets no price step', () async {
      for (final (existing, services, note) in [(true, ['cleaning'], 'jaan@example.com'), (false, ['handyman'], mari)]) {
        final rig = Rig(answer: server(existing: existing), prefs: {AppState.signupKey: note});
        await signUp(rig, services: services);
        expect(rig.state.step, SignStep.code, reason: '$existing $services');
        expect(rig.prefs.values, {AppState.pendingKey: mari}, reason: '$existing $services');
      }
    });

    test('„Saada uus kood“ goes back to the form, and its resend keeps the price step even when the desk is there', () async {
      final rig = Rig(answer: server());
      rig.state.openSignup(true);
      await signUp(rig);
      rig.state.backToEmail();
      expect((rig.state.signup, rig.state.step), (true, SignStep.email));
      // After 45 s the server answers as for a desk it has (haldus.js:4435): this phone made it
      final later = Rig(answer: server(existing: true), prefs: Map.of(rig.prefs.values));
      await signUp(later);
      expect(later.prefs.values, {AppState.pendingKey: mari, AppState.signupKey: mari});
      expect(later.paths, ['POST /api/haldus/signup']);
    });

    test('a failed signup keeps the form and says why: the server\'s sentence, too many tries, no network, or its own', () async {
      final cases = <(Future<http.Response> Function(), String)>[
        (() async => json(400, {'error': lost}), 'Nimi on kohustuslik'),
        (() async => json(429, {'error': 'Too many requests. Please try again later.'}), texts.get('shell.errMany', 'et')),
        (() => Future<http.Response>.error(http.ClientException('down')), texts.get('shell.netFail', 'et')),
        (() async => json(500, {'error': 'Server error'}), texts.get('desk.signupFailed', 'et')),
      ];
      for (final (answer, want) in cases) {
        final rig = Rig(answer: (_) => answer());
        rig.state.openSignup(true);
        await signUp(rig);
        expect(rig.state.signError, want);
        expect((rig.state.signup, rig.state.step, rig.state.busy), (true, SignStep.email, false));
        expect(rig.prefs.values, isEmpty);
      }
    });

    test('no name, no address or an address without @ sends nothing', () async {
      final rig = Rig(answer: server());
      await signUp(rig, name: '   ');
      await signUp(rig, email: ' ');
      expect(rig.state.signError, '');
      await signUp(rig, email: 'mari.example.com');
      expect(rig.state.signError, texts.get('shell.emailFail', 'et'));
      expect(rig.calls, isEmpty);
    });

    test('a press after a failed one clears the error line before the code step', () async {
      var fail = true;
      final rig = Rig(answer: (req) async => fail ? json(429, {'error': 'Too many requests'}) : server()(req));
      rig.state.openSignup(true);
      await signUp(rig);
      expect(rig.state.signError, isNotEmpty);
      fail = false;
      await signUp(rig);
      expect((rig.state.step, rig.state.signError), (SignStep.code, ''));
    });

    test('a second press while it sends sends nothing', () async {
      final gate = Completer<void>();
      final rig = Rig(answer: (req) async {
        await gate.future;
        return server()(req);
      });
      final first = signUp(rig);
      await signUp(rig);
      gate.complete();
      await first;
      expect(rig.paths, ['POST /api/haldus/signup']);
    });

    test('opening the form or going back clears the error; the deleted account\'s line stays until the code is in', () async {
      final rig = Rig(answer: server());
      rig.state.signError = 'x';
      rig.state.signNote = 'desk.deleteDone';
      rig.state.openSignup(true);
      expect((rig.state.signup, rig.state.signError, rig.state.signNote), (true, '', 'desk.deleteDone'));
      rig.state.signError = 'y';
      rig.state.openSignup(false);
      expect((rig.state.signup, rig.state.signError), (false, ''));
      rig.state.openSignup(true);
      await signUp(rig);
      expect(rig.state.signNote, 'desk.deleteDone', reason: 'a new note would build the screen anew and empty the form');
      await rig.state.verify('123456');
      expect((rig.state.signup, rig.state.signNote), (false, ''));
    });

    test('the code opens the cleaner\'s desk with its price step once, and the note goes', () async {
      final rig = Rig(answer: server());
      await signUp(rig);
      await rig.state.verify('123456');
      expect(rig.state.phase, Phase.desk);
      expect(rig.state.desk!.pricingStep, isTrue);
      expect(rig.prefs.values, isEmpty);
    });

    test('no price step for a desk that is not a cleaner\'s, nor for another desk signing in', () async {
      final other = Rig(answer: server(services: ['handyman']), prefs: {AppState.signupKey: mari, AppState.pendingKey: mari});
      await other.state.verify('123456');
      expect(other.state.desk!.pricingStep, isFalse);
      expect(other.prefs.values, isEmpty);
      const jaan = 'jaan@example.com';
      final someoneElse = Rig(answer: server(email: jaan), prefs: {AppState.signupKey: mari, AppState.pendingKey: jaan});
      await someoneElse.state.verify('123456');
      expect(someoneElse.state.desk!.pricingStep, isFalse);
      expect(someoneElse.prefs.values, isEmpty);
    });

    test('a load that fails after the code keeps the note: „Proovi uuesti“ gets the price step', () async {
      final rig = Rig(answer: server(meStatus: 500), prefs: {AppState.signupKey: mari, AppState.pendingKey: mari});
      await rig.state.verify('123456');
      expect(rig.state.phase, Phase.failed);
      expect(rig.prefs.values, {AppState.signupKey: mari});
      final again = Rig(answer: server(), prefs: Map.of(rig.prefs.values), store: rig.store);
      await again.state.retry();
      expect(again.state.desk!.pricingStep, isTrue);
      expect(again.prefs.values, isEmpty);
    });

    test('an address signed in with capitals is the same desk', () async {
      final rig = Rig(answer: server(email: 'Mari.Maasikas@Example.com'), prefs: {AppState.signupKey: mari});
      await rig.state.sendCode('Mari.Maasikas@Example.COM');
      await rig.state.verify('123456');
      expect(rig.state.desk!.pricingStep, isTrue);
    });

    test('a home opened with the address leaves the note for its desk', () async {
      final rig = Rig(
        answer: (req) async => req.url.path == '/api/haldus/login/verify' ? json(200, {'token': 't' * 40, 'desk': false}) : json(200, {}),
        prefs: {AppState.signupKey: mari, AppState.pendingKey: mari},
      );
      await rig.state.verify('123456');
      expect(rig.state.phase, Phase.home);
      expect(rig.prefs.values[AppState.signupKey], mari);
    });

    test('a phone that closed the app between the signup and the code still gets the price step', () async {
      final first = Rig(answer: server());
      await signUp(first);
      final again = Rig(answer: server(), prefs: Map.of(first.prefs.values));
      expect((again.state.step, again.state.email), (SignStep.code, mari));
      await again.state.verify('123456');
      expect(again.state.desk!.pricingStep, isTrue);
    });

  });

  group('Ava oma töölaud on the phone', () {
    /// The signup, the code, the desk (deskServices, a cleaner) and its saves, as functions/haldus.js answers them
    Future<http.Response> Function(http.Request) server({Future<http.Response> Function()? save, Future<http.Response> Function()? signup}) =>
        (req) async => switch (req.url.path) {
          '/api/haldus/signup' => await (signup?.call() ?? Future.value(json(200, {'sent': true, 'codeSent': true, 'existing': false}))),
          '/api/haldus/login/verify' => json(200, {'token': 't' * 40, 'desk': true}),
          '/api/haldus/me' => json(200, mariServices()),
          '/api/haldus/availability' => await (save?.call() ?? Future.value(json(200, {'availability': jsonDecode(req.body)}))),
          _ => json(200, {}),
        };

    Future<Rig> signInScreen(
      WidgetTester tester, {
      String? zone = 'Europe/Tallinn',
      Future<http.Response> Function()? save,
      Future<http.Response> Function()? signup,
      String note = '',
    }) async {
      final rig = Rig(answer: server(save: save, signup: signup), zone: zone);
      rig.state.signNote = note;
      await show(tester, SukodaApp(state: rig.state), 390, height: 900);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      return rig;
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await tester.ensureVisible(find.text(text).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).first);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
    }

    Future<void> openForm(WidgetTester tester) async {
      await tester.tap(find.text('Uus spetsialist? Ava tasuta töölaud', findRichText: true));
      await tester.pumpAndSettle();
    }

    /// A field by the label its Semantics gives it
    Finder field(String label) => find.descendant(
          of: find.byWidgetPredicate((w) => w is Semantics && w.properties.label == label),
          matching: find.byType(TextField),
        );
    PGo go(WidgetTester tester) => tester.widget<PGo>(find.byType(PGo));

    /// The form filled and sent, the code typed: the desk opens and, for a cleaner, its price step
    Future<void> signUpAndEnter(WidgetTester tester) async {
      await openForm(tester);
      await tester.enterText(field('Nimi'), 'Mari Maasikas');
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tester.pumpAndSettle();
      await tapText(tester, 'Edasi: hinnad');
      expect(find.text('Sisesta kood'), findsOneWidget);
      expect(find.text('Uus spetsialist? Ava tasuta töölaud', findRichText: true), findsNothing, reason: 'not on the code step');
      await tester.enterText(find.byType(TextField), '123456');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
    }

    testWidgets('„Uus spetsialist?“ opens the form, and „Mul on juba ligipääs“ goes back with the fields kept', (tester) async {
      final rig = await signInScreen(tester);
      expect(find.text('Ava oma töölaud'), findsNothing);
      await tester.enterText(find.byType(TextField), 'mari@example.com');
      await openForm(tester);
      expect(find.text('Ava oma töölaud'), findsOneWidget);
      expect(tester.widget<TextField>(field('E-post')).controller!.text, 'mari@example.com', reason: 'the address comes along');
      await tester.enterText(field('Nimi'), 'Mari Maasikas');
      await tester.enterText(field('Piirkond'), 'Viimsi');
      rig.state.signError = 'x';
      await tapText(tester, 'Mul on juba ligipääs. Logi sisse');
      expect(rig.state.signError, '');
      expect(find.text('Saada kood'), findsOneWidget);
      await openForm(tester);
      expect(tester.widget<TextField>(field('Nimi')).controller!.text, 'Mari Maasikas');
      expect(tester.widget<TextField>(field('Piirkond')).controller!.text, 'Viimsi');
      expect(rig.calls, isEmpty);
    });

    testWidgets('the form asks no plan, no price and no currency', (tester) async {
      await signInScreen(tester);
      await openForm(tester);
      final words = [for (final w in tester.widgetList<Text>(find.byType(Text))) w.data ?? w.textSpan!.toPlainText()].join(' ');
      for (final no in ['€', 'Pakett', 'Pro', 'Valuuta', 'EUR', 'kaardiga', 'tasuta.']) {
        expect(words.contains(no), isFalse, reason: no);
      }
    });

    testWidgets('a phone in Estonia picks its trades, the last one stays, and the button follows Koristus', (tester) async {
      await signInScreen(tester);
      await openForm(tester);
      expect(find.byType(PPill), findsNWidgets(5));
      bool on(String name) => tester.widget<PPill>(find.widgetWithText(PPill, name)).on;
      await tapText(tester, 'Koristus');
      expect(on('Koristus'), isTrue, reason: 'the last trade stays');
      expect(go(tester).label, 'Edasi: hinnad');
      await tapText(tester, 'Remondimees');
      await tapText(tester, 'Koristus');
      expect((on('Koristus'), on('Remondimees')), (false, true));
      expect(go(tester).label, 'Ava töölaud');
    });

    testWidgets('elsewhere the form has no trades: the desk is a housekeeper\'s', (tester) async {
      final rig = await signInScreen(tester, zone: 'Europe/Madrid');
      await openForm(tester);
      expect(find.byType(PPill), findsNothing);
      expect(find.text('MIDA SA TEED'), findsNothing);
      await tester.enterText(field('Nimi'), 'Lucía García');
      await tester.enterText(field('E-post'), 'lucia@example.es');
      await tester.pumpAndSettle();
      await tapText(tester, 'Edasi: hinnad');
      expect(rig.body(0)['services'], ['cleaning']);
      expect(rig.body(0)['timeZone'], 'Europe/Madrid');
    });

    testWidgets('the keyboard goes on from the name and the address, and its key on Piirkond sends the signup', (tester) async {
      final rig = await signInScreen(tester);
      await openForm(tester);
      expect(tester.widget<TextField>(field('E-post')).textInputAction, TextInputAction.next);
      // The open keyboard lifts the bottom button above Piirkond, as on a phone
      tester.view.viewInsets = FakeViewPadding(bottom: tester.view.physicalSize.height * 0.45);
      addTearDown(tester.view.resetViewInsets);
      await tester.pumpAndSettle();
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tester.enterText(field('Nimi'), 'Mari Maasikas');
      await tester.testTextInput.receiveAction(TextInputAction.next);
      await tester.pumpAndSettle();
      final email = tester.widget<EditableText>(find.descendant(of: field('E-post'), matching: find.byType(EditableText)));
      expect(email.focusNode.hasFocus, isTrue, reason: 'the name\'s key goes on to the address, also with the button awake');
      await tester.showKeyboard(field('E-post'));
      await tester.pumpAndSettle();
      await tester.testTextInput.receiveAction(TextInputAction.next);
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty, reason: 'no sign-in code for an address with no desk');
      // On the phone the key took the focus to the bottom button and shut the keyboard (5e /verify)
      final area = tester.widget<EditableText>(find.descendant(of: field('Piirkond'), matching: find.byType(EditableText)));
      expect(area.focusNode.hasFocus, isTrue, reason: 'the address\'s key goes on to Piirkond');
      await tester.enterText(field('Piirkond'), 'Viimsi');
      await tester.testTextInput.receiveAction(TextInputAction.send);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/signup']);
    });

    testWidgets('„Saada uus kood“ goes back to the form with what was written, and its button signs up again', (tester) async {
      final rig = await signInScreen(tester);
      await openForm(tester);
      await tester.enterText(field('Nimi'), 'Mari Maasikas');
      await tester.enterText(field('E-post'), 'mari@exampel.com');
      await tester.enterText(field('Piirkond'), 'Viimsi');
      await tapText(tester, 'Remondimees');
      await tapText(tester, 'Edasi: hinnad');
      await tapText(tester, 'Saada uus kood');
      expect(find.text('Ava oma töölaud'), findsOneWidget);
      expect(tester.widget<TextField>(field('Nimi')).controller!.text, 'Mari Maasikas');
      expect(tester.widget<TextField>(field('Piirkond')).controller!.text, 'Viimsi');
      expect(tester.widget<PPill>(find.widgetWithText(PPill, 'Remondimees')).on, isTrue);
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tapText(tester, 'Edasi: hinnad');
      expect(rig.paths, ['POST /api/haldus/signup', 'POST /api/haldus/signup']);
      expect(rig.body(1)['email'], 'mari@example.com');
      expect(find.text('Sisesta kood'), findsOneWidget);
    });

    testWidgets('after a deleted account, a failed signup keeps every field', (tester) async {
      await signInScreen(tester, note: 'desk.deleteDone', signup: () async => json(429, {'error': 'Too many requests'}));
      expect(find.text('Konto on kustutatud.'), findsOneWidget);
      await openForm(tester);
      expect(find.text('Konto on kustutatud.'), findsNothing);
      await tester.enterText(field('Nimi'), 'Mari Maasikas');
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tester.enterText(field('Piirkond'), 'Viimsi');
      await tapText(tester, 'Edasi: hinnad');
      expect(find.text(texts.get('shell.errMany', 'et')), findsOneWidget);
      expect(tester.widget<TextField>(field('Nimi')).controller!.text, 'Mari Maasikas');
      expect(tester.widget<TextField>(field('E-post')).controller!.text, 'mari@example.com');
      expect(tester.widget<TextField>(field('Piirkond')).controller!.text, 'Viimsi');
    });

    testWidgets('the entry line is one link with a 44 px place to tap', (tester) async {
      final handle = tester.ensureSemantics();
      await signInScreen(tester);
      final line = find.text('Uus spetsialist? Ava tasuta töölaud', findRichText: true);
      expect(tester.getSize(find.ancestor(of: line, matching: find.byType(GestureDetector)).first).height, greaterThanOrEqualTo(44));
      expect(tester.getSemantics(line), matchesSemantics(label: 'Uus spetsialist? Ava tasuta töölaud', isLink: true, hasTapAction: true));
      handle.dispose();
    });

    testWidgets('an address takes no capitals or corrections, a name and a place take their capitals', (tester) async {
      await signInScreen(tester);
      final signIn = tester.widget<TextField>(find.byType(TextField));
      expect((signIn.autocorrect, signIn.enableSuggestions, signIn.textCapitalization), (false, false, TextCapitalization.none));
      await openForm(tester);
      final e = tester.widget<TextField>(field('E-post'));
      expect((e.autocorrect, e.enableSuggestions, e.textCapitalization), (false, false, TextCapitalization.none));
      expect(tester.widget<TextField>(field('Nimi')).textCapitalization, TextCapitalization.words);
      expect(tester.widget<TextField>(field('Piirkond')).textCapitalization, TextCapitalization.words);
    });

    testWidgets('while it sends, the button says „Avan…“', (tester) async {
      final gate = Completer<http.Response>();
      await signInScreen(tester, signup: () => gate.future);
      await openForm(tester);
      await tester.enterText(field('Nimi'), 'Mari');
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Edasi: hinnad'));
      await tester.pump();
      expect(find.text('Avan…'), findsOneWidget);
      gate.complete(json(200, {'sent': true, 'codeSent': true, 'existing': false}));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
    });

    testWidgets('the button rests until the name and the address are there', (tester) async {
      await signInScreen(tester);
      await openForm(tester);
      expect(go(tester).onPressed, isNull);
      await tester.enterText(field('Nimi'), 'Mari');
      await tester.pump();
      expect(go(tester).onPressed, isNull);
      await tester.enterText(field('E-post'), 'mari@example.com');
      await tester.pump();
      expect(go(tester).onPressed, isNotNull);
      await tester.enterText(field('Nimi'), '  ');
      await tester.pump();
      expect(go(tester).onPressed, isNull);
    });

    testWidgets('from the form to the price step: the code opens the desk with „Pane hinnad paika“ over Tööd', (tester) async {
      final rig = await signInScreen(tester);
      await signUpAndEnter(tester);
      expect(rig.paths, ['POST /api/haldus/signup', 'POST /api/haldus/login/verify', 'GET /api/haldus/me']);
      expect(find.text('Pane hinnad paika'), findsOneWidget);
      expect(find.byType(PBack), findsNothing, reason: 'no way back to Konto: it did not open from there');
      expect(find.text('Valmis'), findsOneWidget);
      expect(find.text('Jäta vahele'), findsOneWidget);
    });

    testWidgets('„Valmis“ saves the prices and closes on Tööd without „Salvestatud“', (tester) async {
      final rig = await signInScreen(tester);
      await signUpAndEnter(tester);
      await tester.enterText(find.widgetWithText(TextField, 'alates 45 €'), '50 €');
      await tapText(tester, 'Valmis');
      expect(rig.paths.last, 'POST /api/haldus/availability');
      expect((rig.body(rig.calls.length - 1)['extraPrices'] as Map)['windows'], '50 €');
      expect(find.byType(ServicesScreen), findsNothing);
      expect(tester.state<NavigatorState>(find.byType(Navigator).first).canPop(), isFalse, reason: 'Tööd, the desk\'s first view, is on top');
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Salvestatud'), findsNothing);
      expect(rig.state.desk!.pricingStep, isFalse, reason: 'once');
    });

    testWidgets('„Jäta vahele“ and the phone\'s back close it unsaved', (tester) async {
      for (final close in ['skip', 'back']) {
        final rig = await signInScreen(tester);
        await signUpAndEnter(tester);
        final before = rig.calls.length;
        if (close == 'skip') {
          await tapText(tester, 'Jäta vahele');
        } else {
          await tester.binding.handlePopRoute();
          await tester.pumpAndSettle();
        }
        expect(find.byType(ServicesScreen), findsNothing, reason: close);
        expect(rig.calls.length, before, reason: close);
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('a failed save keeps the step open with its error', (tester) async {
      await signInScreen(tester, save: () async => json(429, {'error': 'Too many requests'}));
      await signUpAndEnter(tester);
      await tapText(tester, 'Valmis');
      expect(find.text('Pane hinnad paika'), findsOneWidget);
      expect(find.text(texts.get('desk.errMany', 'et')), findsOneWidget);
    });

    testWidgets('while it saves, „Valmis“ says so and „Jäta vahele“ rests', (tester) async {
      final gate = Completer<http.Response>();
      await signInScreen(tester, save: () => gate.future);
      await signUpAndEnter(tester);
      await tester.tap(find.text('Valmis'));
      await tester.pump();
      expect(find.text('Salvestan…'), findsOneWidget);
      expect(tester.widget<PLink>(find.widgetWithText(PLink, 'Jäta vahele')).onPressed, isNull);
      gate.complete(json(200, {}));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
    });
  });
}
