import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart' show sha256;
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in_platform_interface/google_sign_in_platform_interface.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/identity.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskServices, show;

/// „Jätka Apple'iga“ and „Jätka Google'iga“ (docs/plaanid/2026-12-23-apple-google-sisenemine.md, lõik 2). The answers
/// are the ones functions/test/billing-handlers.test.js proves the server gives.
const mari = 'mari@gmail.com';
String t(String key, [Map<String, String> vars = const {}]) => texts.get(key, 'et', vars);

http.Response opened({bool desk = true, bool existing = true, String email = mari}) =>
    json(200, {'token': 't' * 40, 'desk': desk, 'existing': existing, 'email': email});
http.Response unknown({String email = mari, String name = 'Mari Maasikas', bool trusted = true, bool hidden = false}) =>
    json(200, {'unknown': true, 'email': email, 'name': name, 'trusted': trusted, 'hidden': hidden});

/// The server: `identity` answers each press in turn, the last one again and again
Future<http.Response> Function(http.Request) server(List<http.Response Function(Map<String, dynamic> body)> identity, {String deskEmail = mari}) {
  var n = 0;
  return (req) async => switch (req.url.path) {
        '/api/haldus/login/identity' => identity[n < identity.length - 1 ? n++ : n](jsonDecode(req.body) as Map<String, dynamic>),
        '/api/haldus/login/code' => json(200, {'sent': true}),
        '/api/haldus/signup' => json(200, {'sent': true, 'codeSent': true, 'existing': false}),
        '/api/haldus/login/verify' => json(200, {'token': 'v' * 40, 'desk': false}),
        '/api/haldus/me' => json(200, {
            ...deskServices(),
            'provider': {...(deskServices()['provider'] as Map<String, dynamic>), 'email': deskEmail},
          }),
        _ => json(200, {}),
      };
}

/// Google's own package without a phone under it
class FakeGoogle extends GoogleSignInPlatform {
  InitParameters? params;
  GoogleSignInExceptionCode? fail;
  int signOuts = 0;

  @override
  Future<void> init(InitParameters params) async => this.params = params;
  @override
  bool supportsAuthenticate() => true;
  @override
  Future<AuthenticationResults> authenticate(AuthenticateParameters params) async {
    if (fail case final code?) throw GoogleSignInException(code: code);
    return const AuthenticationResults(
      user: GoogleSignInUserData(email: mari, id: '1'),
      authenticationTokens: AuthenticationTokenData(idToken: 'google-id-token'),
    );
  }

  @override
  Future<void> signOut(SignOutParams params) async => signOuts++;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  group('the phone', () {
    tearDown(() => debugDefaultTargetPlatformOverride = null);

    test('an iPhone has Apple and then Google, never Google alone (Apple 4.8); Android has Google', () {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      expect(PhoneIdentity().providers, [IdProvider.apple, IdProvider.google]);
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      expect(PhoneIdentity().providers, [IdProvider.google]);
    });

    test('Apple gets the hash of the nonce the server gets, and its name outlives the first press', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      final asked = <Map<Object?, Object?>>[];
      final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SignInWithApple.channel, (call) async {
        asked.add(((call.arguments as List).first) as Map<Object?, Object?>);
        if (asked.length == 3) throw PlatformException(code: 'authorization-error/canceled');
        if (asked.length == 4) throw PlatformException(code: 'authorization-error/unknown');
        return {
          'type': 'appleid',
          'userIdentifier': 'u',
          'givenName': asked.length == 1 ? 'Mari' : null,
          'familyName': asked.length == 1 ? 'Maasikas' : null,
          'authorizationCode': 'code${asked.length}',
          'identityToken': 'token${asked.length}',
        };
      });
      addTearDown(() => messenger.setMockMethodCallHandler(SignInWithApple.channel, null));
      final id = PhoneIdentity();
      final first = (await id.ask(IdProvider.apple))!, second = (await id.ask(IdProvider.apple))!;
      for (final (i, p) in [first, second].indexed) {
        expect(asked[i]['nonce'], sha256.convert(utf8.encode(p.nonce)).toString());
        expect(p.body, {'provider': 'apple', 'idToken': 'token${i + 1}', 'nonce': p.nonce, 'code': 'code${i + 1}'});
        expect(p.name, 'Mari Maasikas');
      }
      expect(first.nonce, isNot(second.nonce));
      expect(await id.ask(IdProvider.apple), isNull, reason: 'closed by the person');
      await expectLater(id.ask(IdProvider.apple), throwsA(isA<Exception>()));
    });

    test('Google gets the hash of the nonce and the server\'s client; only a sheet the person closed says nothing', () async {
      final google = GoogleSignInPlatform.instance = FakeGoogle();
      final id = PhoneIdentity();
      final p = (await id.ask(IdProvider.google))!;
      expect(p.body, {'provider': 'google', 'idToken': 'google-id-token', 'nonce': p.nonce});
      expect(google.params!.nonce, sha256.convert(utf8.encode(p.nonce)).toString());
      final server = RegExp(r"_googleServer = '([^']+)'").firstMatch(File('lib/identity.dart').readAsStringSync())!.group(1);
      expect((google.params!.serverClientId, google.params!.clientId), (server, null), reason: 'Android takes only the server\'s');
      google.fail = GoogleSignInExceptionCode.canceled;
      expect(await id.ask(IdProvider.google), isNull);
      for (final code in [GoogleSignInExceptionCode.interrupted, GoogleSignInExceptionCode.unknownError]) {
        google.fail = code;
        await expectLater(id.ask(IdProvider.google), throwsA(isA<Exception>()));
      }
      await id.signOut();
      expect(google.signOuts, 1);
    });

    test('the iPhone build carries the right to sign in with Apple and Google\'s way back', () {
      expect(File('ios/Runner/Runner.entitlements').readAsStringSync(), contains('com.apple.developer.applesignin'));
      final ios = RegExp(r"_googleIos = '([\w-]+)\.apps\.googleusercontent\.com'").firstMatch(File('lib/identity.dart').readAsStringSync())!.group(1);
      expect(File('ios/Runner/Info.plist').readAsStringSync(), contains('<string>com.googleusercontent.apps.$ios</string>'));
    });
  });

  group('signing in', () {
    test('one press opens the desk or the home the account has, and stores its session', () async {
      for (final desk in [true, false]) {
        final rig = Rig(answer: server([(_) => opened(desk: desk)]), identity: FakeIdentity());
        await rig.state.continueWith(IdProvider.apple);
        expect(rig.paths.first, 'POST /api/haldus/login/identity');
        expect(rig.body(0), {'provider': 'apple', 'idToken': 'apple-token', 'nonce': 'n1', 'code': 'c1'});
        expect(rig.state.phase, desk ? Phase.desk : Phase.home);
        expect((rig.store.session!.token, rig.store.session!.desk), ('t' * 40, desk));
        expect((rig.state.linking, rig.state.busy, rig.state.pressed), (false, false, null));
        expect(rig.prefs.values[AppState.signupKey], isNull);
      }
    });

    test('a sheet the person closed says nothing; one that failed, a refusal and a lost connection say why', () async {
      final closed = Rig(answer: server([(_) => opened()]), identity: FakeIdentity(answer: (_) async => null));
      await closed.state.continueWith(IdProvider.google);
      expect((closed.calls.length, closed.state.signError, closed.state.busy), (0, '', false));

      final broken = Rig(answer: server([(_) => opened()]), identity: FakeIdentity(answer: (_) async => throw PlatformException(code: 'x')));
      await broken.state.continueWith(IdProvider.google);
      expect((broken.calls.length, broken.state.signError, broken.state.busy), (0, t('app.idFail'), false));

      final refused = Rig(
        answer: server([(_) => json(401, {'error': {'et': 'Sisenemine ei õnnestunud. Proovi uuesti.'}})]),
        identity: FakeIdentity(),
      );
      await refused.state.continueWith(IdProvider.google);
      expect((refused.state.signError, refused.state.linking, refused.state.step), ('Sisenemine ei õnnestunud. Proovi uuesti.', false, SignStep.email));

      final down = Rig(answer: (_) => Future.error(http.ClientException('down')), identity: FakeIdentity());
      await down.state.continueWith(IdProvider.google);
      expect((down.state.signError, down.state.linking, down.state.busy), (t('shell.netFail'), false, false));
    });

    test('an address only a code can prove gets its code at once, and the code links the account', () async {
      final rig = Rig(answer: server([(_) => json(200, {'needCode': true, 'email': 'mari@mail.ee'})]), identity: FakeIdentity());
      await rig.state.continueWith(IdProvider.google);
      expect(rig.paths, ['POST /api/haldus/login/identity', 'POST /api/haldus/login/code']);
      expect(rig.body(1), {'email': 'mari@mail.ee'});
      expect((rig.state.step, rig.state.email), (SignStep.code, 'mari@mail.ee'));
      await rig.state.verify('123456');
      expect(rig.body(2), {
        'email': 'mari@mail.ee',
        'code': '123456',
        'identity': {'provider': 'google', 'idToken': 'google-token', 'nonce': 'n1'},
      });
      expect((rig.state.phase, rig.state.linking), (Phase.home, false));
    });

    test('a second press while the first works asks nothing', () async {
      var sheets = 0;
      final sheet = Completer<Proof?>();
      final rig = Rig(
        answer: server([(_) => opened()]),
        identity: FakeIdentity(answer: (_) {
          sheets++;
          return sheet.future;
        }),
      );
      final first = rig.state.continueWith(IdProvider.google);
      await rig.state.continueWith(IdProvider.apple);
      sheet.complete(await FakeIdentity.give(IdProvider.google));
      await first;
      expect((sheets, rig.paths.where((p) => p.endsWith('login/identity')).length), (1, 1));
    });

    test('from the signup form an existing desk opens without the price step, and a code step is a sign-in\'s', () async {
      final form = {'name': 'Mari', 'services': const ['cleaning'], 'city': ''};
      final old = Rig(answer: server([(_) => opened(existing: true)]), identity: FakeIdentity());
      old.state.signup = true;
      await old.state.continueWith(IdProvider.google, form: form);
      expect((old.state.phase, old.state.desk!.pricingStep), (Phase.desk, false));

      final code = Rig(answer: server([(_) => json(200, {'needCode': true, 'email': 'mari@mail.ee'})]), identity: FakeIdentity());
      code.state.signup = true;
      await code.state.continueWith(IdProvider.google, form: form);
      expect((code.state.step, code.state.signup), (SignStep.code, false));
    });

    test('„Logi välja“ and an ended session sign out of Google\'s package too', () async {
      final id = FakeIdentity();
      final rig = Rig(answer: server([(_) => opened()]), identity: id);
      await rig.state.continueWith(IdProvider.google);
      expect(id.signOuts, 0);
      await rig.state.signOut();
      expect(id.signOuts, 1);
    });
  });

  group('an account with no home and no desk', () {
    test('„Olen koduhoidja“ opens a desk with the account\'s name, and the price step waits on it', () async {
      final rig = Rig(answer: server([(_) => unknown(), (_) => opened(existing: false)]), identity: FakeIdentity(), zone: 'America/Chicago', languages: const ['en-US']);
      await rig.state.continueWith(IdProvider.google);
      expect((rig.state.step, rig.state.idEmail, rig.state.phase), (SignStep.who, mari, Phase.loading));
      expect(rig.body(0).containsKey('signup'), isFalse, reason: 'nothing is made before the person says who they are');
      await rig.state.openNewDesk();
      expect(rig.body(1)['signup'], {'name': 'Mari Maasikas', 'services': ['cleaning'], 'lang': 'en', 'timeZone': 'America/Chicago'});
      expect(rig.state.phase, Phase.desk);
      expect(rig.state.desk!.pricingStep, isTrue);
      expect(rig.prefs.values[AppState.signupKey], isNull, reason: 'the desk read the note');
    });

    test('an address Apple hides opens a desk too, and its name comes from the sheet', () async {
      const relay = 'x7@privaterelay.appleid.com';
      final rig = Rig(
        answer: server([(_) => unknown(email: relay, name: '', hidden: true), (_) => opened(existing: false, email: relay)], deskEmail: relay),
        identity: FakeIdentity(answer: (p) async => Proof(provider: p, idToken: 'i', nonce: 'n', code: 'c', name: 'Mari M')),
      );
      await rig.state.continueWith(IdProvider.apple);
      expect((rig.state.step, rig.state.idEmail), (SignStep.who, ''), reason: 'a made-up address tells the person nothing');
      await rig.state.openNewDesk();
      expect((rig.body(1)['signup'] as Map)['name'], 'Mari M');
      expect(rig.state.desk!.pricingStep, isTrue);
    });

    test('without a name, or with an address only a code can prove, the form asks', () async {
      for (final (trusted, name) in [(true, ''), (false, 'Mari Maasikas')]) {
        final rig = Rig(answer: server([(_) => unknown(trusted: trusted, name: name)]), identity: FakeIdentity());
        await rig.state.continueWith(IdProvider.google);
        await rig.state.openNewDesk();
        expect((rig.state.signup, rig.state.step, rig.state.linking, rig.calls.length), (true, SignStep.email, true, 1));
      }
    });

    test('the form of a proven account sends the name with the account, no e-mail and no code', () async {
      final rig = Rig(answer: server([(_) => unknown(name: ''), (_) => opened(existing: false)]), identity: FakeIdentity());
      await rig.state.continueWith(IdProvider.apple);
      await rig.state.openNewDesk();
      await rig.state.signUp(name: ' Mari ', value: '', services: ['garden'], city: ' Viimsi ');
      expect(rig.paths.sublist(0, 2), ['POST /api/haldus/login/identity', 'POST /api/haldus/login/identity']);
      expect(rig.body(1)['signup'], {'name': 'Mari', 'services': ['garden'], 'city': 'Viimsi', 'lang': 'et', 'timeZone': 'Europe/Tallinn'});
      expect((rig.state.phase, rig.state.desk!.pricingStep), (Phase.desk, false), reason: 'prices are a cleaner\'s step');
    });

    test('the form of an unproven account mails a code, which links the account', () async {
      final rig = Rig(answer: server([(_) => unknown(email: 'mari@mail.ee', trusted: false)]), identity: FakeIdentity());
      await rig.state.continueWith(IdProvider.google);
      await rig.state.openNewDesk();
      await rig.state.signUp(name: 'Mari', value: 'mari@mail.ee', services: ['cleaning'], city: '');
      expect(rig.paths.last, 'POST /api/haldus/signup');
      await rig.state.verify('123456');
      expect((rig.body(2)['identity'] as Map)['idToken'], 'google-token');
    });

    test('„Mul on juba kodu või töölaud“ takes the e-mail, and its code links the account', () async {
      final rig = Rig(answer: server([(_) => unknown()]), identity: FakeIdentity());
      await rig.state.continueWith(IdProvider.google);
      rig.state.linkExisting();
      expect((rig.state.step, rig.state.linking, rig.state.email), (SignStep.email, true, ''));
      await rig.state.sendCode('kodu@example.com');
      await rig.state.verify('123456');
      expect(rig.body(2)['email'], 'kodu@example.com');
      expect((rig.body(2)['identity'] as Map)['provider'], 'google');
    });

    test('„Tagasi“ forgets the account: the next code links nothing', () async {
      final rig = Rig(answer: server([(_) => unknown()]), identity: FakeIdentity());
      await rig.state.continueWith(IdProvider.google);
      rig.state.forgetProof();
      expect((rig.state.step, rig.state.linking), (SignStep.email, false));
      await rig.state.sendCode('teine@example.com');
      await rig.state.verify('123456');
      expect(rig.body(2).containsKey('identity'), isFalse);
    });

    test('a proof that lapsed goes back to the buttons; a lost connection keeps the question', () async {
      final lapsed = Rig(answer: server([(_) => unknown(), (_) => json(401, {'error': {'et': 'Uuesti.'}})]), identity: FakeIdentity());
      await lapsed.state.continueWith(IdProvider.google);
      await lapsed.state.openNewDesk();
      expect((lapsed.state.step, lapsed.state.linking, lapsed.state.signError), (SignStep.email, false, 'Uuesti.'));

      final down = Rig(answer: server([(_) => unknown(), (_) => throw http.ClientException('down')]), identity: FakeIdentity());
      await down.state.continueWith(IdProvider.google);
      await down.state.openNewDesk();
      expect((down.state.step, down.state.linking, down.state.signError), (SignStep.who, true, t('shell.netFail')));
    });
  });

  group('the screens', () {
    Future<Rig> signInScreen(WidgetTester tester, List<http.Response Function(Map<String, dynamic>)> identity, {FakeIdentity? id, String? zone = 'Europe/Tallinn'}) async {
      final rig = Rig(answer: server(identity), identity: id ?? FakeIdentity(), zone: zone);
      await show(tester, SukodaApp(state: rig.state), 390, height: 1400);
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
      await tester.tap(find.text('Oled koduhoidja? Ava tasuta töölaud', findRichText: true));
      await tester.pumpAndSettle();
    }

    String typed(WidgetTester tester, String label) => tester
        .widget<TextField>(find.descendant(
          of: find.byWidgetPredicate((w) => w is Semantics && w.properties.label == label),
          matching: find.byType(TextField),
        ))
        .controller!
        .text;

    testWidgets('Apple stands over Google and both over the e-mail, as high as the black button', (tester) async {
      await signInScreen(tester, [(_) => opened()]);
      final apple = find.widgetWithText(InkWell, t('app.withApple')), google = find.widgetWithText(InkWell, t('app.withGoogle'));
      expect(tester.getSize(apple), tester.getSize(google));
      expect(tester.getSize(apple).height, tester.getSize(find.byType(PGo)).height);
      expect(tester.getTopLeft(apple).dy, lessThan(tester.getTopLeft(google).dy));
      expect(tester.getTopLeft(google).dy, lessThan(tester.getTopLeft(find.text(t('app.orEmail'))).dy));
      expect(tester.getTopLeft(find.text(t('app.orEmail'))).dy, lessThan(tester.getTopLeft(find.byType(TextField)).dy));
      expect(find.text(t('shell.signLead')), findsNothing, reason: 'the lead speaks of the field under the buttons');
      expect(find.text(t('shell.signTitle')), findsNothing, reason: 'the buttons say it themselves');
      expect(tester.getSemantics(find.text('SUKODA')).flagsCollection.isHeader, isTrue, reason: 'a screen reader still has a heading');
    });

    testWidgets('while one works, both rest and the black button keeps its words', (tester) async {
      final gate = Completer<Proof?>();
      await signInScreen(tester, [(_) => opened()], id: FakeIdentity(answer: (_) => gate.future));
      await tester.tap(find.text(t('app.withGoogle')));
      await tester.pump();
      expect(find.text(t('shell.checking')), findsOneWidget);
      expect(find.text(t('app.withApple')), findsOneWidget);
      expect((tester.widget<PGo>(find.byType(PGo)).label, tester.widget<PGo>(find.byType(PGo)).onPressed), (t('shell.sendCode'), null));
      gate.complete(null);
      await tester.pumpAndSettle();
      expect(find.text(t('app.withGoogle')), findsOneWidget);
    });

    testWidgets('an unknown account is asked who it is, and „Olen koduhoidja“ opens the desk', (tester) async {
      final rig = await signInScreen(tester, [(_) => unknown(), (_) => opened(existing: false)]);
      await tapText(tester, t('app.withGoogle'));
      expect(find.text(t('app.whoTitle')), findsOneWidget);
      expect(find.text(t('app.whoLead', {'email': mari})), findsOneWidget);
      expect(find.byType(PGo), findsNothing, reason: 'two rows, no black button');
      await tapText(tester, t('app.whoNew'));
      expect(rig.state.phase, Phase.desk);
    });

    testWidgets('„Mul on juba kodu või töölaud“ shows the e-mail step without the buttons, „Tagasi“ brings them back', (tester) async {
      final rig = await signInScreen(tester, [(_) => unknown()]);
      await tapText(tester, t('app.withGoogle'));
      await tapText(tester, t('app.whoHave'));
      expect(find.text(t('app.idLink')), findsOneWidget);
      expect(find.text(t('shell.signTitle')), findsOneWidget);
      expect(find.text(t('app.withGoogle')), findsNothing);
      expect(find.text('Oled koduhoidja? Ava tasuta töölaud', findRichText: true), findsNothing);
      await tapText(tester, t('app.back'));
      expect(find.text(t('app.withGoogle')), findsOneWidget);
      expect(rig.state.linking, isFalse);
    });

    testWidgets('from the form of an account to „Mul on juba töölaud“ the field does not offer the address that has none', (tester) async {
      await signInScreen(tester, [(_) => unknown(name: '')]);
      await tapText(tester, t('app.withGoogle'));
      await tapText(tester, t('app.whoNew'));
      await tapText(tester, t('desk.haveAccess'));
      expect(find.text(t('app.idLink')), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    });

    testWidgets('an account picked by mistake leaves no name for the next one\'s desk', (tester) async {
      final rig = await signInScreen(tester, [(_) => unknown(email: 'jaan@gmail.com', name: 'Jaan Tamm'), (_) => opened(existing: false)]);
      await tapText(tester, t('app.withGoogle'));
      await tapText(tester, t('app.back'));
      await openForm(tester);
      await tapText(tester, t('app.withGoogle'));
      final sent = jsonDecode(rig.calls.where((c) => c.url.path.endsWith('login/identity')).last.body) as Map<String, dynamic>;
      expect((sent['signup'] as Map)['name'], '');
    });

    testWidgets('a failed button says why right under it: under the form\'s fields the line would be off the screen', (tester) async {
      await signInScreen(tester, [(_) => json(429, {})]);
      await openForm(tester);
      await tapText(tester, t('app.withGoogle'));
      final line = tester.getRect(find.text(t('shell.errMany')));
      expect(line.top, greaterThan(tester.getRect(find.text(t('app.withGoogle'))).bottom));
      expect(line.bottom, lessThan(tester.getRect(find.text(t('app.orEmail'))).top));
    });

    testWidgets('the signup\'s button sends the trades and what is written, and opens the desk', (tester) async {
      final rig = await signInScreen(tester, [(_) => opened(existing: false)]);
      await openForm(tester);
      // The choice stands over the buttons, because they send it
      expect(tester.getTopLeft(find.byType(PPill).first).dy, lessThan(tester.getTopLeft(find.text(t('app.withApple'))).dy));
      await tapText(tester, 'Remondimees');
      await tapText(tester, t('app.withApple'));
      expect((rig.body(0)['signup'] as Map)['services'], ['cleaning', 'handyman']);
      expect(rig.state.phase, Phase.desk);
    });

    testWidgets('Apple without a name: the form keeps only the name and the area, and opens the desk with them', (tester) async {
      final rig = await signInScreen(tester, [
        (b) => json(400, {'error': {'et': 'Nimi on kohustuslik'}}),
        (_) => opened(existing: false),
      ]);
      await openForm(tester);
      await tapText(tester, t('app.withApple'));
      expect(find.text('Nimi on kohustuslik'), findsOneWidget);
      expect(find.text(t('app.idName')), findsOneWidget);
      expect(find.text(t('app.withApple')), findsNothing);
      expect(find.byType(TextField), findsNWidgets(2), reason: 'the account has its e-mail');
      await tester.enterText(find.byType(TextField).first, 'Mari Maasikas');
      await tester.pumpAndSettle();
      await tapText(tester, t('desk.nextPrices'));
      expect((rig.body(1)['signup'] as Map)['name'], 'Mari Maasikas');
      expect(rig.state.phase, Phase.desk);
    });

    testWidgets('an address only a code can prove fills the form, and its button mails the code', (tester) async {
      final rig = await signInScreen(tester, [(_) => unknown(email: 'mari@mail.ee', trusted: false)]);
      await openForm(tester);
      await tapText(tester, t('app.withGoogle'));
      expect(find.text(t('app.idCheck')), findsOneWidget);
      expect((typed(tester, 'Nimi'), typed(tester, 'E-post')), ('Mari Maasikas', 'mari@mail.ee'));
      await tapText(tester, t('desk.nextPrices'));
      expect(rig.paths.last, 'POST /api/haldus/signup');
      expect(find.text(t('shell.codeTitle')), findsOneWidget);
    });
  });

  test('a deletion that could not take SUKODA off the Apple account says where to do it', () async {
    final rig = Rig(
      answer: (req) async => req.url.path == '/api/haldus/account/delete' ? json(200, {'deleted': true, 'appleManual': true}) : json(200, {}),
      session: const Session('home-token-home-token-1', desk: false),
      identity: FakeIdentity(),
    );
    await rig.state.start();
    final home = rig.state.home!;
    final r = await home.deleteAccount('123456');
    await rig.state.homeEnded(home, r!.end);
    expect((rig.state.phase, rig.state.signNote), (Phase.signedOut, 'app.deletedApple'));
    expect(texts.get('app.deletedApple', 'et'), contains('Sign in with Apple'));
  });
}
