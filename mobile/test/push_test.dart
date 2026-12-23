import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/home/thread_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/push.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/dates.dart';

import 'fakes.dart';

/// This phone's notices (plan osa 8c) against a fake Firebase and a fake server
const deskOn = {'sukoda_push_asked_desk': 'on', 'sukoda_push_asked_home': 'on'};
const pushPath = '/api/haldus/push';

Map<String, dynamic> wish(String id) =>
    {'id': id, 'serviceId': 'windows', 'serviceName': 'Akende pesu', 'status': 'requested', 'createdAt': '2026-12-09T08:00:00Z', 'messages': <dynamic>[]};

class Server {
  List<Map<String, dynamic>> wishes = [wish('r1')];
  bool visitComing = true;

  /// Paths the phone cannot reach now
  final down = <String>{};

  /// Registrations wait for this before they are answered
  Completer<void>? hold;

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == pushPath) await hold?.future;
    if (down.contains(path)) throw http.ClientException('down');
    return switch (path) {
      '/api/haldus/auth/validate' => json(200, {'valid': true}),
      '/api/haldus/me' => json(200, deskDay()),
      '/api/me' => json(200, {
          'client': {'name': 'Kati', 'email': 'kati@example.test', 'address': 'Tee 1', 'role': 'owner'},
          'subscription': {'status': 'paid'},
          'bookings': [
            if (visitComing) {'id': 'b1', 'scheduledAt': '2026-12-15T08:00:00Z', 'endTime': '2026-12-15T10:00:00Z', 'status': 'scheduled', 'kind': 'regular'},
          ],
        }),
      '/api/me/extras' => json(200, {'requests': wishes}),
      '/api/me/homes/open' => json(200, {'token': 'n' * 40}),
      '/api/haldus/login/verify' => json(200, {'token': 'w' * 40, 'desk': true}),
      _ => json(200, {'success': true}),
    };
  }
}

Rig rigOf(Server srv, FakeMessaging? m, {bool desk = true, bool signedIn = true, Map<String, String>? prefs, TestClock? clock}) => Rig(
      answer: srv.answer,
      session: signedIn ? Session('d' * 40, desk: desk) : null,
      prefs: prefs,
      messaging: m,
      clock: (clock ?? TestClock(deskMorning)).call,
    );

List<http.Request> to(Rig rig, String path) => [for (final c in rig.calls) if (c.url.path == path) c];
String? bearer(http.Request r) => r.headers['Authorization']?.replaceFirst('Bearer ', '');
Map<String, dynamic> sent(http.Request r) => jsonDecode(r.body) as Map<String, dynamic>;

void main() {
  setUpAll(initDates);

  group('linkTarget', () {
    test('every link the server puts into a notice', () {
      LinkTarget desk(int tab) => (desk: true, tab: tab, request: '');
      expect(linkTarget('https://sukoda.ee/haldus?tab=today'), desk(0));
      expect(linkTarget('https://sukoda.ee/haldus?tab=requests'), desk(1));
      expect(linkTarget('https://sukoda.ee/haldus?tab=customers'), desk(2));
      expect(linkTarget('https://sukoda.ee/minu?request=r%201'), (desk: false, tab: 1, request: 'r 1'));
      expect(linkTarget('https://sukoda.ee/minu'), (desk: false, tab: 0, request: ''));
      expect(linkTarget('https://sukoda.ee/lunasta'), isNull);
      expect(linkTarget(''), isNull);
      expect(linkTarget('http://['), isNull);
    });
  });

  group('the phone on the account\'s list', () {
    test('an allowed phone registers at the start, once per session', () async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      expect(sent(to(rig, pushPath).single), {'token': 't1', 'platform': 'ios'});
      await rig.state.resumed();
      await settle();
      expect(to(rig, pushPath), hasLength(1));
    });

    test('no answer, „Hiljem“ or a refusal registers nobody, also where the system allows without asking', () async {
      for (final answer in [null, 'later', 'no']) {
        final m = FakeMessaging()..yes = answer != 'no';
        final rig = rigOf(Server(), m, prefs: {'sukoda_push_asked_desk': ?answer, 'sukoda_push_asked_home': 'on'});
        await rig.state.start();
        await settle();
        expect(m.log, isEmpty, reason: '$answer');
        expect(to(rig, pushPath), isEmpty);
      }
    });

    test('a refusal turned round in the phone\'s settings registers', () async {
      final rig = rigOf(Server(), FakeMessaging(), prefs: {'sukoda_push_asked_desk': 'no'});
      await rig.state.start();
      await settle();
      expect(to(rig, pushPath), hasLength(1));
    });

    test('a registration that did not reach the server is tried again on the next return', () async {
      final srv = Server()..down.add(pushPath);
      final rig = rigOf(srv, FakeMessaging(), prefs: {...deskOn});
      await rig.state.start();
      await settle();
      srv.down.clear();
      await rig.state.resumed();
      await settle();
      expect(to(rig, pushPath), hasLength(2));
    });

    test('a new token replaces the old one; the first one, told twice, is sent once', () async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      m.tokens.add('t1');
      await settle();
      expect(to(rig, pushPath), hasLength(1));
      m.address = 't9';
      m.tokens.add('t9');
      await settle();
      expect(sent(to(rig, pushPath).last)['token'], 't9');
    });

    test('„Logi välja“ names the phone in the logout and deletes the token', () async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      await rig.state.signOut();
      await settle();
      expect(sent(to(rig, '/api/haldus/logout').single), {'pushToken': 't1'});
      expect(m.log, ['token', 'delete']);
      expect(rig.prefs.values.keys, isNot(anyOf(contains(Push.tokenKey), contains(Push.dropKey))));
    });

    test('a sign-out without a connection deletes the token at the next start, or before anyone else registers', () async {
      final m = FakeMessaging()..stuck = true;
      final rig = rigOf(Server()..down.add('/api/haldus/logout'), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      await rig.state.signOut();
      await settle();
      expect(m.log, ['token']);

      final later = FakeMessaging();
      await rigOf(Server(), later, signedIn: false, prefs: {...rig.prefs.values}).state.start();
      await settle();
      expect(later.log, ['delete']);

      // Another person signs in and never allows: the old token still goes
      final other = FakeMessaging();
      final next = rigOf(Server(), other, prefs: {...rig.prefs.values, 'sukoda_push_asked_desk': 'later'});
      await next.state.start();
      await settle();
      expect(other.log, ['delete']);
      expect(to(next, pushPath), isEmpty);

      // And one who has allowed gets a token of their own
      final own = FakeMessaging();
      final third = rigOf(Server(), own, prefs: {...rig.prefs.values});
      await third.state.start();
      await settle();
      expect(own.log, ['delete', 'token']);
      expect(sent(to(third, pushPath).single)['token'], 't2');
    });

    test('the deletion is tried again on a return to the app, with nobody signed in', () async {
      final m = FakeMessaging()..stuck = true;
      final rig = rigOf(Server(), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      await rig.state.signOut();
      await settle();
      m.stuck = false;
      await rig.state.resumed();
      await settle();
      expect(m.log, ['token', 'delete']);
      expect(rig.prefs.values.keys, isNot(contains(Push.dropKey)));
    });

    test('a session the server ended deletes the token', () async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      rig.api.onUnauthorized!(rig.api.token!);
      await settle();
      expect(rig.state.phase, Phase.signedOut);
      expect(m.log, ['token', 'delete']);
    });

    test('„Ava see kodu“ leaves the old home with its own session and joins the new one', () async {
      for (final reached in [true, false]) {
        final m = FakeMessaging();
        final srv = Server();
        final rig = rigOf(srv, m, desk: false, prefs: {...deskOn});
        await rig.state.start();
        await settle();
        if (!reached) srv.down.add('/api/haldus/push/remove');
        await rig.state.openHome(rig.state.home!, 'o2');
        await settle();
        final left = to(rig, '/api/haldus/push/remove').single;
        expect([bearer(left), sent(left)], ['d' * 40, {'token': 't1'}]);
        final joined = to(rig, pushPath).last;
        // A server that did not hear keeps the old token, so the phone takes a new one
        expect([bearer(joined), sent(joined)['token']], ['n' * 40, reached ? 't1' : 't2']);
      }
    });

    test('„Ava see kodu“ while the old home\'s registration is on its way takes a new token', () async {
      final m = FakeMessaging();
      final srv = Server()..hold = Completer<void>();
      final rig = rigOf(srv, m, desk: false, prefs: {...deskOn});
      await rig.state.start();
      await settle();
      expect(to(rig, pushPath), hasLength(1));
      final opened = rig.state.openHome(rig.state.home!, 'o2');
      await settle();
      srv.hold!.complete();
      await opened;
      await settle();
      expect([bearer(to(rig, pushPath).last), sent(to(rig, pushPath).last)['token']], ['n' * 40, 't2']);
    });

    test('a notice that comes while the app is open loads the view again', () async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m);
      await rig.state.start();
      m.notices.add(null);
      await settle();
      expect(to(rig, '/api/haldus/me'), hasLength(2));
    });
  });

  group('on the screen', () {
    Future<Rig> open(WidgetTester tester, Server srv, FakeMessaging? m, {bool desk = true, Map<String, String>? prefs, TestClock? clock}) async {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final rig = rigOf(srv, m, desk: desk, prefs: prefs, clock: clock);
      await tester.pumpWidget(SukodaApp(state: rig.state));
      await rig.state.start();
      // Drawn once before the phone's own answers come
      await tester.pump();
      await tester.pumpAndSettle();
      return rig;
    }

    Future<void> leave(WidgetTester tester) => tester.pumpWidget(const SizedBox());
    final allow = find.text('Luba teavitused'), later = find.text('Hiljem');

    testWidgets('„Luba teavitused“ asks the system, registers and goes', (tester) async {
      final m = FakeMessaging();
      final rig = await open(tester, Server(), m);
      expect(find.textContaining('Saad teate kohe, kui klient saadab soovi.'), findsOneWidget);
      await tester.tap(allow);
      await tester.pumpAndSettle();
      expect(allow, findsNothing);
      expect(m.log, ['ask', 'token']);
      expect(to(rig, pushPath), hasLength(1));
      await leave(tester);
    });

    testWidgets('„Hiljem“ and a refusal close the card for good, each view for itself', (tester) async {
      final rig = await open(tester, Server(), FakeMessaging());
      await tester.tap(later);
      await tester.pumpAndSettle();
      expect(allow, findsNothing);
      expect(rig.prefs.values['sukoda_push_asked_desk'], 'later');
      await leave(tester);

      final m = FakeMessaging()..yes = false;
      final home = await open(tester, Server(), m, desk: false, prefs: {...rig.prefs.values});
      expect(find.text('Saad teate, kui sinu soovile vastatakse, ja meeldetuletuse päev enne visiiti.'), findsOneWidget);
      await tester.tap(allow);
      await tester.pumpAndSettle();
      expect(allow, findsNothing);
      expect(m.log, ['ask']);
      expect(to(home, pushPath), isEmpty);
      await leave(tester);
    });

    testWidgets('a yes that came with a backup to a phone that has not been asked shows the card again', (tester) async {
      final m = FakeMessaging()..fresh = true;
      final rig = await open(tester, Server(), m, prefs: {...deskOn, Push.tokenKey: 'old phone'});
      expect(allow, findsOneWidget);
      expect(to(rig, pushPath), isEmpty);
      expect(rig.prefs.values.keys, isNot(contains(Push.tokenKey)));
      await tester.tap(allow);
      await tester.pumpAndSettle();
      expect(sent(to(rig, pushPath).single)['token'], 't1');
      await leave(tester);
    });

    testWidgets('no card without Firebase\'s values, nor in a home with no visit coming', (tester) async {
      await open(tester, Server(), null);
      expect(allow, findsNothing);
      await leave(tester);
      await open(tester, Server()..visitComing = false, FakeMessaging(), desk: false);
      expect(allow, findsNothing);
      await leave(tester);
    });

    testWidgets('a tapped notice opens its tab on the desk, over an open screen and from a closed app', (tester) async {
      final m = FakeMessaging();
      final rig = await open(tester, Server(), m, prefs: {...deskOn});
      await tester.tap(find.bySemanticsLabel('Konto'));
      await tester.pumpAndSettle();
      m.taps.add('https://sukoda.ee/haldus?tab=requests');
      await tester.pumpAndSettle();
      expect(find.text('Soovid'), findsNWidgets(2), reason: 'the title and the dock');
      expect(to(rig, '/api/haldus/me'), hasLength(2));
      // The other view's link changes nothing
      m.taps.add('https://sukoda.ee/minu?request=r1');
      await tester.pumpAndSettle();
      expect(find.text('Soovid'), findsNWidgets(2));
      await leave(tester);

      await open(tester, Server(), FakeMessaging()..first = 'https://sukoda.ee/haldus?tab=customers', prefs: {...deskOn});
      expect(find.text('Kodud'), findsNWidgets(2));
      await leave(tester);
    });

    testWidgets('a tapped notice opens the wish\'s thread, also one the phone has not loaded; a gone one stays on Telli', (tester) async {
      final m = FakeMessaging();
      final srv = Server();
      await open(tester, srv, m, desk: false, prefs: {...deskOn});
      ThreadScreen thread() => tester.widget<ThreadScreen>(find.byType(ThreadScreen));
      m.taps.add('https://sukoda.ee/minu?request=r1');
      await tester.pumpAndSettle();
      expect(thread().request['id'], 'r1');
      srv.wishes = [wish('r1'), wish('r2')];
      m.taps.add('https://sukoda.ee/minu?request=r2');
      await tester.pumpAndSettle();
      expect(thread().request['id'], 'r2');
      m.taps.add('https://sukoda.ee/minu?request=r3');
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsNothing);
      expect(find.text('Telli'), findsWidgets);
      await leave(tester);

      await open(tester, srv, FakeMessaging()..first = 'https://sukoda.ee/minu?request=r2', desk: false, prefs: {...deskOn});
      expect(thread().request['id'], 'r2');
      await leave(tester);
    });

    testWidgets('a wish the phone has not loaded opens also when the return to the app loads the home at the same time', (tester) async {
      final m = FakeMessaging();
      final srv = Server();
      final clock = TestClock(deskMorning);
      final rig = await open(tester, srv, m, desk: false, prefs: {...deskOn}, clock: clock);
      srv.wishes = [wish('r1'), wish('r2')];
      clock.at = clock.at.add(const Duration(minutes: 2));
      m.taps.add('https://sukoda.ee/minu?request=r2');
      unawaited(rig.state.resumed());
      await tester.pumpAndSettle();
      expect(tester.widget<ThreadScreen>(find.byType(ThreadScreen)).request['id'], 'r2');
      await leave(tester);
    });

    testWidgets('a notice about the wish being answered keeps the reply written so far', (tester) async {
      final m = FakeMessaging();
      await open(tester, Server(), m, desk: false, prefs: {...deskOn});
      m.taps.add('https://sukoda.ee/minu?request=r1');
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(EditableText), 'Sobib ka');
      m.taps.add('https://sukoda.ee/minu?request=r1');
      await tester.pumpAndSettle();
      expect(find.text('Sobib ka'), findsOneWidget);
      await leave(tester);
    });

    testWidgets('a notice opens nothing over a screen that is saving', (tester) async {
      final m = FakeMessaging();
      await open(tester, Server(), m, desk: false, prefs: {...deskOn});
      final nav = tester.state<NavigatorState>(find.byType(Navigator).first);
      nav.push(PageRouteBuilder<void>(pageBuilder: (_, _, _) => const PopScope(canPop: false, child: Text('salvestan', textDirection: TextDirection.ltr))));
      await tester.pumpAndSettle();
      m.taps.add('https://sukoda.ee/minu?request=r1');
      await tester.pumpAndSettle();
      expect(find.text('salvestan'), findsOneWidget);
      expect(find.byType(ThreadScreen), findsNothing);
      await leave(tester);
    });

    testWidgets('a notice tapped while signed out does not steer the next person\'s sign-in', (tester) async {
      final m = FakeMessaging();
      final rig = rigOf(Server(), m, signedIn: false);
      await tester.pumpWidget(SukodaApp(state: rig.state));
      await rig.state.start();
      m.taps.add('https://sukoda.ee/haldus?tab=customers');
      await rig.state.verify('123456');
      await tester.pumpAndSettle();
      expect(rig.state.phase, Phase.desk);
      expect(find.text('Kodud'), findsOneWidget);
      await leave(tester);
    });
  });

  test('no notice starts the app in the background: an iPhone would read empty preferences there and the install mark would sign the person out', () {
    expect(File('ios/Runner/Info.plist').readAsStringSync(), isNot(contains('UIBackgroundModes')));
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>()) {
      expect(f.readAsStringSync(), isNot(contains('onBackgroundMessage')), reason: f.path);
    }
    // And nothing reaches Firebase before the person allows it
    expect(File('ios/Runner/Info.plist').readAsStringSync(), matches(RegExp(r'FirebaseMessagingAutoInitEnabled</key>\s*<false/>')));
    expect(File('android/app/src/main/AndroidManifest.xml').readAsStringSync(), contains('firebase_messaging_auto_init_enabled" android:value="false"'));
  });
}
