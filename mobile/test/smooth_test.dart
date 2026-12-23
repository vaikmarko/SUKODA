import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/visit_form_screen.dart' show pickVisitDate;
import 'package:sukoda/home/kodu_screen.dart';
import 'package:sukoda/home/thread_screen.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/push_row.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/theme.dart';
import 'package:sukoda/widgets.dart';

import 'fakes.dart';

/// The ways through the app a person takes without thinking: the phone's back button, pulling a view down, a second
/// thought before a visit moves, and a wish that can be put away.
void main() {
  setUpAll(initDates);

  Future<void> phone(WidgetTester tester, Rig rig) async {
    tester.view.devicePixelRatio = 3;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    addTearDown(tester.view.reset);
    await tester.runAsync(() async {
      await rig.state.start();
      await settle();
    });
    await tester.pumpWidget(SukodaApp(state: rig.state));
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, Finder f) async {
    await tester.ensureVisible(f);
    await tester.pumpAndSettle();
    await tester.tap(f);
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
  }

  List<http.Request> to(Rig rig, String path) => [for (final c in rig.calls) if (c.url.path == path) c];

  Rig desk({Map<String, dynamic>? me, Future<http.Response> Function(http.Request)? post, FakeMessaging? messaging, Map<String, String>? prefs, String platform = 'ios'}) => Rig(
        platform: platform,
        session: Session('d' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        messaging: messaging,
        prefs: prefs,
        answer: (req) async {
          if (req.url.path == '/api/haldus/me') return json(200, me ?? deskDay());
          return post != null && req.url.path.startsWith('/api/haldus/visits') ? post(req) : json(200, {'success': true});
        },
      );

  const visit = {'id': 'b1', 'scheduledAt': '2026-12-15T08:00:00Z', 'endTime': '2026-12-15T10:00:00Z', 'status': 'scheduled', 'kind': 'regular'};
  const moved = {'id': 'r1', 'type': 'reschedule', 'kind': 'visit', 'status': 'requested', 'targetBookingId': 'b1', 'serviceName': 'Koristus', 'preferredDate': '2026-12-18', 'preferredTime': '12:00', 'createdAt': '2026-12-09T08:00:00Z', 'messages': <Object>[]};
  const declined = {'id': 'r2', 'type': 'visit', 'kind': 'visit', 'status': 'declined', 'outcome': 'new_time', 'category': 'cleaning', 'serviceName': 'Akende pesu', 'createdAt': '2026-12-09T08:00:00Z', 'messages': <Object>[]};

  Rig home({List<Map<String, dynamic>> wishes = const [], List<Map<String, dynamic>> bookings = const [visit], FakeMessaging? messaging, String Function()? down}) {
    var requests = wishes;
    return Rig(
      session: Session('h' * 40, desk: false),
      clock: TestClock(deskMorning).call,
      messaging: messaging,
      answer: (req) async {
        if (req.url.path == down?.call()) return json(500, {});
        if (req.url.path == '/api/me/requests/cancel') requests = [for (final r in requests) {...r, 'status': 'cancelled'}];
        return switch (req.url.path) {
          '/api/me' => json(200, {
              'client': {'name': 'Kati', 'email': 'kati@example.test', 'role': 'owner'},
              'order': {'id': 'o1', 'status': 'active', 'timeZone': 'Europe/Tallinn'},
              'subscription': {'status': 'paid'},
              'bookings': bookings,
            }),
          '/api/me/extras' => json(200, {'requests': requests, 'showProvider': true, 'provider': {'name': 'Kristi Kask'}}),
          _ => json(200, {'success': true}),
        };
      },
    );
  }

  int tab(WidgetTester tester) => tester.widget<PDock>(find.byType(PDock)).active;

  testWidgets('Android\'s back returns to the first tab, and leaves the app only from there', (tester) async {
    for (final rig in [desk(), home()]) {
      final left = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'SystemNavigator.pop') left.add(call.method);
        return null;
      });
      await phone(tester, rig);
      await tester.tap(find.descendant(of: find.byType(PDock), matching: find.text(rig.state.t(rig.state.phase == Phase.desk ? 'desk.tabHomes' : 'home.tabMine'))));
      await tester.pumpAndSettle();
      expect(tab(tester), 2);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(tab(tester), 0);
      expect(left, isEmpty);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(left, hasLength(1));
      await tester.pumpWidget(const SizedBox());
      rig.state.paused();
    }
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null);
  });

  testWidgets('pulling the family\'s view down reads the home again', (tester) async {
    final rig = home();
    await phone(tester, rig);
    final before = to(rig, '/api/me').length;
    await tester.fling(find.byType(SingleChildScrollView).first, const Offset(0, 400), 1000);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(to(rig, '/api/me').length, before + 1);
  });

  for (final path in ['/api/me', '/api/me/extras']) {
    testWidgets('pulled down with $path failing says so on the tab, until it works again', (tester) async {
      var down = '';
      final rig = home(down: () => down);
      await phone(tester, rig);
      Future<void> pull() async {
        await tester.fling(find.byType(SingleChildScrollView).first, const Offset(0, 400), 1000);
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        await tester.runAsync(settle);
        await tester.pumpAndSettle();
      }

      down = path;
      await pull();
      expect(find.widgetWithText(ErrLine, rig.state.t('app.loadFail')), findsOneWidget);
      expect(find.text(rig.state.t('home.seeCalendar')), findsOneWidget, reason: 'what was there stays');
      down = '';
      await pull();
      expect(find.byType(ErrLine), findsNothing);
    });
  }

  testWidgets('a day is chosen on the calendar alone, in the app\'s words, its week from Monday', (tester) async {
    final rig = desk();
    await phone(tester, rig);
    late BuildContext context;
    for (final (lang, monday, cancel) in [('en', 'M', 'Cancel'), ('et', 'E', 'Loobu')]) {
      rig.state.setLang(lang);
      await tester.pumpAndSettle();
      context = tester.element(find.byType(PDock));
      final v = rig.state.desk!.view;
      final picked = pickVisitDate(context, v, '2026-12-15', rig.state.t('desk.dateLabel'), future: true);
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      expect(find.descendant(of: dialog, matching: find.text(rig.state.t('desk.dateLabel'))), findsOneWidget);
      expect(find.descendant(of: dialog, matching: find.byIcon(Icons.edit_outlined)), findsNothing, reason: 'nothing is typed');
      final letters = tester.widgetList<Text>(find.descendant(of: dialog, matching: find.byType(Text))).map((w) => w.data).where((s) => s != null && s.length == 1 && int.tryParse(s) == null);
      expect(letters.first, monday);
      await tester.tap(find.descendant(of: dialog, matching: find.text(cancel)));
      await tester.pumpAndSettle();
      expect(await picked, isNull);
    }
  });

  testWidgets('„Muuda aega“ rests on the visit\'s own time, and an odd time of its own is in the list', (tester) async {
    for (final (iso, own) in [('2026-12-15T08:00:00Z', '10:00'), ('2026-12-15T08:15:00Z', '10:15')]) {
      final rig = home(bookings: [{...visit, 'scheduledAt': iso}]);
      await phone(tester, rig);
      await tap(tester, find.text(rig.state.t('home.seeCalendar')));
      await tap(tester, find.text(rig.state.t('home.reschedule')).first);
      VoidCallback? send() => tester.widget<PGo>(find.widgetWithText(PGo, rig.state.t('home.sendWord'))).onPressed;
      expect(send(), isNull, reason: 'the visit\'s own time is no new one');
      await tap(tester, find.widgetWithText(PSelect, own));
      expect(find.text(own), findsWidgets);
      await tap(tester, find.text('10:30').last);
      expect(send(), isNotNull);
      await tap(tester, find.widgetWithText(PSelect, '10:30'));
      await tap(tester, find.text(own).last);
      expect(send(), isNull);
      await tester.pumpWidget(const SizedBox());
    }
  });

  test('a name, a sum and a code are regular; only a title, a button and a status are medium', () {
    for (final s in [Txt.bigSum, Txt.lead, Txt.eyebrow, Txt.rowName, Txt.rowMeta, Txt.rowSide, Txt.link, Txt.small, Txt.codeCell, Txt.cardTitle, Txt.sectionTitle, Txt.quiet]) {
      expect(s.fontWeight, FontWeight.w400);
    }
    final medium = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => !f.path.endsWith('theme.dart')))
        for (final l in f.readAsLinesSync())
          if (RegExp(r'FontWeight\.(w[5-9]00|bold)|serif\((?!.*w400)').hasMatch(l) && !l.contains('fontWeight: FontWeight.bold')) '${f.path.split('/').last}: ${l.trim()}',
    ];
    // A dialog's buttons and the status on cream
    expect(medium.map((l) => l.split(':').first).toList()..sort(), ['homes_screen.dart', 'telli_screen.dart'], reason: medium.join('\n'));
  });

  group('„Ei saanud sisse“', () {
    Future<Rig> card(WidgetTester tester) async {
      final rig = desk(post: (req) async => json(200, {'success': true, 'mailed': true}));
      await phone(tester, rig);
      final v = rig.state.desk!.view;
      await tap(tester, find.text(v.streetTitle(v.todayVisits.first)).first);
      await tester.enterText(find.byType(TextField), 'Uksekood ei töötanud');
      return rig;
    }

    testWidgets('names the new time first, and „Loobu“ moves nothing', (tester) async {
      final rig = await card(tester);
      final v = rig.state.desk!.view;
      await tap(tester, find.text('Ei saanud sisse'));
      expect(find.text('Kas lükkad visiidi edasi? Uus aeg: ${v.noEntryWhen(v.todayVisits.first)}.'), findsOneWidget);
      expect(v.noEntryWhen(v.todayVisits.first), startsWith('homme '));
      await tap(tester, find.text('Loobu'));
      expect(to(rig, '/api/haldus/visits/missed'), isEmpty);
      expect(find.text('Uksekood ei töötanud'), findsOneWidget);
    });

    testWidgets('sends the note with it, once', (tester) async {
      final rig = await card(tester);
      await tap(tester, find.text('Ei saanud sisse'));
      await tap(tester, find.text('Lükka edasi'));
      expect(jsonDecode(to(rig, '/api/haldus/visits/missed').single.body), {'bookingId': 'v1', 'note': 'Uksekood ei töötanud'});
      expect(rig.state.desk!.notes, isEmpty);
      await tester.pump(const Duration(seconds: 5));
    });

    test('whose answer was lost does not send the note again with „Tehtud“', () async {
      final me = deskDay();
      final rig = desk(me: me, post: (req) async {
        (me['bookings'] as List).firstWhere((b) => b['id'] == 'v1')['scheduledAt'] = deskMorning.add(const Duration(hours: 25)).toIso8601String();
        return json(500, {});
      });
      await rig.state.start();
      await settle();
      final d = rig.state.desk!;
      d.notes['v1'] = 'Uksekood ei töötanud';
      expect(await d.markNoEntry(d.booking('v1')!), isTrue);
      expect(d.notes, isEmpty);
    });
  });

  testWidgets('a day whose visits are done says so, not that there were none', (tester) async {
    final me = deskDay();
    for (final b in me['bookings'] as List) {
      (b as Map<String, dynamic>)['status'] = 'completed';
    }
    await phone(tester, desk(me: me));
    expect(find.text('Tänased visiidid on tehtud.'), findsOneWidget);
    expect(find.text('Täna sul visiite ei ole.'), findsNothing);
  });

  testWidgets('a message on an answered wish lights the dock\'s dot too', (tester) async {
    final me = deskDay()
      ..['requests'] = [
        {
          'id': 'w1', 'orderId': 'o1', 'status': 'confirmed', 'kind': 'visit', 'category': 'cleaning', 'serviceName': 'Akende pesu',
          'createdAt': '2026-12-01T08:00:00.000Z', 'confirmedAt': '2026-12-02T08:00:00.000Z',
          'messages': [{'by': 'client', 'text': 'Kas saaks varem?', 'at': '2026-12-08T08:00:00.000Z'}],
        },
      ];
    await phone(tester, desk(me: me));
    expect(tester.widget<PDock>(find.byType(PDock)).items[1].dot, 'Uusi sõnumeid: 1');
  });

  testWidgets('withdrawing a new time says that the old one stays cancelled; the row in Ajad opens the wish', (tester) async {
    final rig = home(wishes: [moved]);
    await phone(tester, rig);
    Navigator.of(tester.element(find.byType(PDock))).push(MaterialPageRoute<void>(builder: (_) => TimesScreen(state: rig.state, home: rig.state.home!)));
    await tester.pumpAndSettle();
    await tap(tester, find.text(rig.state.home!.view.askedLabel(moved)));
    expect(find.byType(ThreadScreen), findsOneWidget);
    await tap(tester, find.text('Võta tagasi'));
    expect(find.textContaining('Senine aeg jääb ära.'), findsOneWidget);
    await tap(tester, find.text('Loobu'));
    expect(to(rig, '/api/me/requests/cancel'), isEmpty);
  });

  testWidgets('a declined wish goes under „Varasemad“ with one press, and Kodu shows the next visit again', (tester) async {
    final rig = home(wishes: [declined]);
    await phone(tester, rig);
    await tap(tester, find.widgetWithText(PGo, 'Paku teist aega'));
    await tap(tester, find.text('Peida'));
    expect(jsonDecode(to(rig, '/api/me/requests/cancel').single.body), {'requestId': 'r2'});
    expect(find.byType(ThreadScreen), findsNothing);
    expect(rig.state.home!.view.nextThing.kind, 'visit');
    expect(rig.state.home!.view.pastRequests, hasLength(1));
  });

  test('a confirmed wish and its visit are one row, which opens the wish', () async {
    final wish = {...declined, 'id': 'r3', 'status': 'confirmed', 'bookingId': 'x1'};
    final rig = home(wishes: [wish], bookings: [visit, {...visit, 'id': 'x1', 'kind': 'extra', 'serviceName': 'Akende pesu', 'scheduledAt': '2026-12-17T08:00:00Z'}]);
    await rig.state.start();
    await settle();
    final rows = rig.state.home!.view.serviceRows;
    expect([for (final r in rows) (r.id, r.request?['id'])], [('visit-b1', null), ('visit-x1', 'r3')]);
  });

  group('„Teavitused telefonis“', () {
    Future<void> row(WidgetTester tester, FakeMessaging m, Map<String, String> asked, List<(String, String)> steps, {String platform = 'ios'}) async {
      final rig = desk(platform: platform, messaging: m, prefs: {'sukoda_push_asked_home': 'on', ...asked});
      await tester.runAsync(() async {
        await rig.state.start();
        await settle();
      });
      m.log.clear();
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: PushRow(push: rig.state.push!, desk: true, t: rig.state.t))));
      await tester.pumpAndSettle();
      for (final (side, log) in steps) {
        expect(find.text(side), findsOneWidget);
        await tester.tap(find.byType(PushRow));
        await tester.runAsync(settle);
        await tester.pumpAndSettle();
        expect(m.log.where((x) => x == 'ask' || x == 'settings').join(' '), log);
        m.log.clear();
      }
    }

    testWidgets('after „Hiljem“ a press asks the phone, and then says „Sees“', (tester) async {
      await row(tester, FakeMessaging(), {'sukoda_push_asked_desk': 'later'}, [('Väljas', 'ask'), ('Sees', 'settings')]);
    });

    testWidgets('Android 12 has no question of its own: the first press leads to the settings', (tester) async {
      for (final asked in [const <String, String>{}, {'sukoda_push_asked_desk': 'later'}, {'sukoda_push_asked_desk': 'on'}]) {
        await row(tester, FakeMessaging()..yes = false..question = false, asked, [('Väljas', 'ask settings')], platform: 'android');
      }
      // Android 13 asked and was refused just now: no settings on top of that
      await row(tester, FakeMessaging()..yes = false, {'sukoda_push_asked_desk': 'later'}, [('Väljas', 'ask')], platform: 'android');
    });

    testWidgets('a refusal leads to the phone\'s settings, and the return from there reads the answer again', (tester) async {
      final m = FakeMessaging()..yes = false;
      await row(tester, m, {'sukoda_push_asked_desk': 'no'}, [('Väljas', 'ask settings')]);
      m.yes = true;
      for (final s in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(s);
      }
      await tester.pumpAndSettle();
      expect(find.text('Sees'), findsOneWidget);
    });
  });

  group('the sign-in code', () {
    Future<Rig> onCode(WidgetTester tester, Future<http.Response> Function(http.Request) answer) async {
      final rig = Rig(prefs: {AppState.pendingKey: 'kodu@example.test'}, answer: answer);
      await phone(tester, rig);
      expect(find.text(rig.state.t('app.codeHelp')), findsOneWidget);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      return rig;
    }

    String field(WidgetTester tester) => tester.widget<TextField>(find.byType(TextField)).controller!.text;

    testWidgets('a refused code empties the field for the next one', (tester) async {
      await onCode(tester, (_) async => json(401, {'error': {'et': 'Kood ei kehti.', 'en': 'The code is not valid.'}}));
      expect(find.text('Kood ei kehti.'), findsOneWidget);
      expect(field(tester), '');
    });

    testWidgets('a lost connection keeps the code for another try', (tester) async {
      await onCode(tester, (_) async => throw http.ClientException('down'));
      expect(field(tester), '123456');
    });
  });
}
