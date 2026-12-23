import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:plugin_platform_interface/plugin_platform_interface.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/account_screen.dart';
import 'package:sukoda/desk/add_client_screen.dart';
import 'package:sukoda/desk/calendar.dart';
import 'package:sukoda/desk/calendar_screen.dart';
import 'package:sukoda/desk/confirm_screen.dart';
import 'package:sukoda/desk/delete_screen.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/done_screen.dart';
import 'package:sukoda/desk/home_parts_screen.dart';
import 'package:sukoda/desk/money_screen.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/desk/homes_screen.dart';
import 'package:sukoda/desk/propose_screen.dart';
import 'package:sukoda/desk/requests.dart';
import 'package:sukoda/desk/today.dart';
import 'package:sukoda/desk/today_screen.dart';
import 'package:sukoda/desk/visit_form_screen.dart';
import 'package:sukoda/desk/visit_screen.dart';
import 'package:sukoda/home/home_state.dart';
import 'package:sukoda/home/kodu.dart';
import 'package:sukoda/home/kodu_screen.dart';
import 'package:sukoda/home/konto_screen.dart';
import 'package:sukoda/home/new_time_screen.dart';
import 'package:sukoda/home/note_screen.dart';
import 'package:sukoda/home/thread_screen.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/main.dart';
import 'package:sukoda/identity.dart';
import 'package:sukoda/session.dart';
import 'package:sukoda/shells.dart';
import 'package:sukoda/theme.dart';
import 'package:sukoda/widgets.dart';
import 'package:url_launcher_platform_interface/link.dart';
import 'package:url_launcher_platform_interface/url_launcher_platform_interface.dart';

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
  'home': (s) => _home(s, extras: _homeExtras()),
  // Kodu (osa 6a): the visit card with the longest names, the away line and a question waiting under it
  'kodu, the visit card': (s) => _home(s, extras: _homeExtras(away: [{'from': '2026-12-14', 'to': '2026-12-16'}], requests: [_waitingIssue])),
  'kodu, an offer': (s) => _home(s, bookings: const [], extras: _homeExtras(requests: [_offer])),
  'kodu, a new time waiting': (s) => _home(s, extras: _homeExtras(requests: [_newTime])),
  'kodu, unpaid with the next visit': (s) => _home(s, order: {'status': 'pending'}, extras: _homeExtras()),
  'kodu, the extras failed': (s) => _home(s, bookings: const [], extras: null, error: s.t('app.loadFail')),
  'kodu, a visit with no name': (s) => _home(s, order: {'provider': null}, bookings: [{..._homeVisit, 'providerName': null}], extras: {..._homeExtras(), 'provider': null}),
  'kodu, calm with the emergency line': (s) => _home(s, bookings: [_homeDone], extras: _homeExtras(brand: {'emergencyPhone': '+372 5555 0101'})),
  'vestlus, confirmed with every fact': (s) => _home(s, extras: _homeExtras(requests: [_confirmedWish])),
  'vestlus, waiting with the form': (s) => _home(s, bookings: const [], extras: _homeExtras(requests: [_offer])),
  'ajad, every row': (s) => _home(s, bookings: [_homeVisit, _homeExtra, _homeDone], extras: _homeExtras(requests: [_newTime])),
  'ajad, empty': (s) => _home(s, bookings: const [], extras: _homeExtras()),
  // One row whose price does not fit beside the link, one whose day would take more than two lines beside it
  'ajad, a long service and a long day': (s) => _home(s, bookings: [_homeVisit, _homeShort], extras: _homeExtras()),
  'uus aeg and the error': (s) => _home(s, bookings: [_homeVisit], extras: _homeExtras()),
  'uus aeg, sent': (s) => _home(s, bookings: [_homeVisit], extras: _homeExtras()),
  'kodu, the last visit and a message': (s) => _home(s, bookings: [_homeVisit, _homeDone], extras: _homeExtras()),
  'sõnum and the error': (s) => _home(s, bookings: [_homeVisit, _homeDone], extras: _homeExtras()),
  'sõnum, sent': (s) => _home(s, bookings: [_homeVisit, _homeDone], extras: _homeExtras()),
  'sõnum, no housekeeper': (s) => _home(s, order: {'provider': null}, bookings: [_homeDone], extras: _noCleaner),
  'ajad, two visits done': (s) => _home(s, bookings: [_homeDone, _homeDoneShort], extras: _homeExtras()),
  // Konto of the home (osa 7a): every row, Kokkulepe with every line, Soovita with and without a link, Teavitused
  'konto (pere), every row': (s) => _home(s, order: _kontoOrder, extras: {..._kontoExtras(), 'away': _awayList}),
  'kokkulepe, every line': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras()),
  'soovita, the link copied': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras()),
  'soovita, no link': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras(link: false)),
  'teavitused and the error': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras()),
  'juhised, read': (s) => _home(s, order: {..._kontoOrder, 'homeProfile': _juhised}, extras: _kontoExtras()),
  'juhised, the form and the error': (s) => _home(s, order: {..._kontoOrder, 'homeProfile': _juhised}, extras: _kontoExtras()),
  // Olen eemal (osa 7c): three periods over the year's end, the dates, the note and the error; saved with kept visits
  'olen eemal, the periods, the dates and the error': (s) => _home(s, order: _kontoOrder, extras: {..._kontoExtras(), 'away': _awayList}),
  'olen eemal, saved with kept visits': (s) => _home(s, order: _kontoOrder, extras: {..._kontoExtras(), 'away': _awayList}),
  // Pere and Inimesed (osa 7d): the owner's form with a tenant and the error, a member's list, a work's link and a refusal
  'pere, the form and the error': (s) => _home(s, viewer: _owner, order: {..._kontoOrder, 'contacts': _people}, extras: _peopleExtras()),
  'pere, a member reads it': (s) => _home(s,
      viewer: const {'name': 'Jaan Maasikas', 'role': 'member', 'primary': false, 'email': 'jaan@example.com'},
      order: {..._kontoOrder, 'contacts': _people},
      extras: _peopleExtras()),
  'inimesed, the link': (s) => _home(s, viewer: _owner, order: _kontoOrder, extras: _peopleExtras()),
  'inimesed, a refusal': (s) => _home(s, viewer: _owner, order: _kontoOrder, extras: _peopleExtras()),
  // Hooldus (osa 7e): a row open with its day row and a refusal; the suggestions and the own row's form with one
  'hooldus, a row open and the error': (s) => _home(s, order: _kontoOrder, extras: _upkeepExtras()),
  'hooldus, the form and the error': (s) => _home(s, order: _kontoOrder, extras: _upkeepExtras()),
  // osa 7h1: the owner's Konto with Anna kodu üle and Kustuta konto, and their screens with a long name and a 40-letter address
  'konto (pere), the owner': (s) => _home(s, order: _kontoOrder, extras: {..._kontoExtras(), 'away': _awayList}, viewer: _owner),
  // osa 7h2: Kodud with a long address and one with none
  'konto (pere), Kodud': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner),
  'anna kodu üle, the fields and the error': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner),
  'anna kodu üle, the question': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner),
  'kustuta konto (pere), the code and the error': (s) => _home(s, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner),
  'sign-in, the home handed over': (s) {
    s.phase = Phase.signedOut;
    s.signNote = 'home.handoverSent';
    s.signError = s.t('shell.emailFail');
    return SukodaApp(state: s);
  },
  // Telli (osa 7f): the list with „Rohkem“ and „Varasemad“ open; an extra's form on a day of its own with a refusal;
  // the owner's invite for a service with no one
  'telli, the list open': (s) => _home(s, bookings: [_homeVisit, _homeExtra], extras: _telliExtras()),
  'telli, a form and the error': (s) => _home(s, bookings: [_homeVisit, _homeExtra], extras: _telliExtras()),
  'telli, the owner\'s invite': (s) => _home(s, viewer: _owner, bookings: [_homeVisit, _homeExtra], extras: _telliExtras(hidden: true)),
  // Osa 7f2: every add-on on, „Oma valik“ written and the largest sum; the flowers on a day of their own
  'telli, the clean with everything and the error': (s) => _home(s, bookings: [_homeVisit, _homeExtra], extras: _telliExtras()),
  'telli, the flowers on a day and the error': (s) => _home(s, bookings: [_homeVisit, _homeExtra], extras: _telliExtras()),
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
  'kalender, a full day': (s) => _desk(s, deskCalendar()),
  'lisa visiit, away and overlap': (s) => _desk(s, deskCalendar()),
  'muuda aega': (s) => _desk(s, deskCalendar()),
  'kodud': (s) => _desk(s, deskHomes()),
  'kodu kaart': (s) => _desk(s, deskHomes()),
  'kutselink': (s) => _desk(s, deskHomes()),
  'graafik, monthly and the error': (s) => _desk(s, deskHomes()),
  'kes saab teated, a new row and the error': (s) => _desk(s, deskHomes()),
  'märkmed and the error': (s) => _desk(s, deskHomes()),
  'kodu rütm and the error': (s) => _desk(s, deskRhythm()),
  'eemalolek, every field and the error': (s) => _desk(s, deskRhythm()),
  'konto, every row': (s) => _desk(s, deskMoney()),
  'kuu kokkuvõte, a home to mark': (s) => _desk(s, deskMoney()),
  'kuu kokkuvõte, no home': (s) => _desk(s, deskKonto()),
  'pakett, a failed payment and invoices': (s) => _desk(s, deskMoney()),
  'kutsu kolleeg': (s) => _desk(s, deskMoney()),
  'tööaeg and the error': (s) => _desk(s, deskKonto()),
  'teenused, the choice and the error': (s) => _desk(s, deskServices()),
  'oma eemalolek and the error': (s) => _desk(s, deskKonto()),
  'minu andmed and the error': (s) => _desk(s, deskKonto()),
  'kustuta konto, the first step': (s) => _desk(s, deskKonto()),
  'kustuta konto, the code and the error': (s) => _desk(s, deskKonto()),
  // After a deletion (osa 5d): the line over the field, and an error under it
  'sign-in, the account deleted': (s) {
    s.phase = Phase.signedOut;
    s.signNote = 'desk.deleteDone';
    s.signError = s.t('shell.emailFail');
    return SukodaApp(state: s);
  },
  'lisa klient, every field and the warning': (s) => _desk(s, deskHomes()),
  'lisa klient, added': (s) => _desk(s, deskHomes()),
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
  // Ava oma töölaud (osa 5e): every field, the trades of a phone in Estonia and the error
  'sign-up, every field and the error': (s) {
    s.phase = Phase.signedOut;
    s.signup = true;
    s.email = 'kristiina.tammekivi-lepasaar@example.test';
    s.signError = s.t('desk.signupFailed');
    return SukodaApp(state: s);
  },
  'hinnasamm and the error': (s) => _desk(s, deskServices()),
  // „Jätka Apple'iga“ and „Jätka Google'iga“ (docs/plaanid/2026-12-23-apple-google-sisenemine.md): an account nobody
  // knows, its e-mail step, and the form that asks only its name
  'sign-in, kes sa oled and the error': _signedOut,
  'sign-in, an account to link and the error': _signedOut,
  'sign-up, an account without a name': _signedOut,
  'sign-in, deleted but still on the Apple account': (s) {
    s.signNote = 'app.deletedApple';
    return _signedOut(s);
  },
};

Widget _signedOut(AppState s) {
  s.phase = Phase.signedOut;
  return SukodaApp(state: s);
}

Future<void> _press(WidgetTester tester, AppState s, {bool form = false}) async {
  s.signup = form;
  await tester.runAsync(() => s.continueWith(IdProvider.google, form: form ? {'name': '', 'services': const ['cleaning'], 'city': ''} : null));
  await tester.pump();
}

/// What the person does on a screen before it is measured
final actions = <String, Future<void> Function(WidgetTester tester, AppState s)>{
  'sign-in, kes sa oled and the error': (tester, s) async {
    await _press(tester, s);
    expect(find.text(s.t('app.whoTitle')), findsOneWidget);
    await tester.runAsync(s.openNewDesk);
  },
  'sign-in, an account to link and the error': (tester, s) async {
    await _press(tester, s);
    s.linkExisting();
    await tester.runAsync(() => s.sendCode('x'));
    await tester.pump();
    expect(find.text(s.t('app.idLink')), findsOneWidget);
    expect(find.text(s.t('shell.emailFail')), findsOneWidget);
  },
  'sign-up, an account without a name': (tester, s) async {
    await _press(tester, s, form: true);
    expect(find.text(s.t('app.idName')), findsOneWidget);
  },
  'sign-in code, languages open': (tester, s) async {
    await tester.ensureVisible(find.text(languageName(s.lang)));
    await tester.pump();
    await tester.tap(find.text(languageName(s.lang)));
    await tester.pump();
    expect(find.byType(PRows), findsOneWidget, reason: 'the list is open');
  },
  'home account': (tester, s) => tester.tap(find.text(s.t('home.tabMine')).last),
  'ajad, every row': (tester, s) => _push(tester, TimesScreen(state: s, home: s.home!)),
  'ajad, a long service and a long day': (tester, s) => _push(tester, TimesScreen(state: s, home: s.home!)),
  'vestlus, confirmed with every fact': (tester, s) => _push(tester, ThreadScreen(state: s, home: s.home!, request: _confirmedWish)),
  'vestlus, waiting with the form': (tester, s) => _push(tester, ThreadScreen(state: s, home: s.home!, request: _offer, declines: true)),
  'ajad, empty': (tester, s) => _push(tester, TimesScreen(state: s, home: s.home!)),
  'uus aeg and the error': (tester, s) => _sendNewTime(tester, s),
  'uus aeg, sent': (tester, s) => _sendNewTime(tester, s),
  'sõnum and the error': (tester, s) => _sendNote(tester, s),
  'sõnum, sent': (tester, s) => _sendNote(tester, s),
  'sõnum, no housekeeper': (tester, s) => _push(tester, NoteScreen(state: s, home: s.home!, visit: _homeDone, back: 'home.tabCalendar')),
  'ajad, two visits done': (tester, s) => _push(tester, TimesScreen(state: s, home: s.home!)),
  'konto (pere), every row': (tester, s) async {
    await tester.tap(find.text(s.t('home.tabMine')).last);
    await tester.pumpAndSettle();
  },
  'kokkulepe, every line': (tester, s) => _push(tester, DealScreen(state: s, home: s.home!)),
  'soovita, the link copied': (tester, s) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async => null);
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    await _push(tester, ShareScreen(state: s, home: s.home!));
    // Under the bar on a small phone: brought into view first
    await tester.ensureVisible(find.widgetWithText(PGo2, s.t('home.copyWord')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(PGo2, s.t('home.copyWord')));
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.copiedWord')), findsOneWidget);
  },
  'soovita, no link': (tester, s) => _push(tester, ShareScreen(state: s, home: s.home!)),
  'teavitused and the error': (tester, s) async {
    await _push(tester, NotifyScreen(state: s, home: s.home!));
    await tester.tap(find.byType(PCheck));
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.maintFailed')), findsOneWidget);
  },
  'juhised, read': (tester, s) => _push(tester, HomeNotesScreen(state: s, home: s.home!)),
  'juhised, the form and the error': (tester, s) async {
    await _push(tester, HomeNotesScreen(state: s, home: s.home!, edit: true));
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.saveFailed')), findsOneWidget);
  },
  'olen eemal, the periods, the dates and the error': (tester, s) => _markAway(tester, s, s.t('home.errMany')),
  'olen eemal, saved with kept visits': (tester, s) => _markAway(tester, s, s.t('home.awaySavedMany', {'n': '3'}), contains: true),
  'pere, the form and the error': (tester, s) async {
    await _push(tester, HomePeopleScreen(state: s, home: s.home!));
    await tester.ensureVisible(find.text(s.t('home.edit')));
    await tester.pumpAndSettle();
    await tester.tap(find.text(s.t('home.edit')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.contactsSaveFailed')), findsOneWidget);
  },
  'pere, a member reads it': (tester, s) => _push(tester, HomePeopleScreen(state: s, home: s.home!)),
  'inimesed, the link': (tester, s) => _invite(tester, s, find.textContaining('kutse=AB12CD34EF56')),
  'inimesed, a refusal': (tester, s) => _invite(tester, s, find.text(s.t('home.errMany'))),
  'hooldus, a row open and the error': (tester, s) => _upkeepErr(tester, s),
  'hooldus, the form and the error': (tester, s) => _upkeepErr(tester, s, form: true),
  'konto (pere), the owner': (tester, s) async {
    await tester.tap(find.text(s.t('home.tabMine')).last);
    await tester.pumpAndSettle();
  },
  'konto (pere), Kodud': (tester, s) async {
    await tester.tap(find.text(s.t('home.tabMine')).last);
    await tester.runAsync(settle);
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.homesTitle')), findsOneWidget);
  },
  'anna kodu üle, the fields and the error': (tester, s) async {
    await _handoverAsked(tester, s);
    // The question's „Anna üle“, over the screen's
    await tester.tap(find.text(s.t('home.handoverGo')).last);
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.handoverFail')), findsOneWidget);
  },
  'anna kodu üle, the question': (tester, s) async {
    await _handoverAsked(tester, s);
    expect(find.text(s.t('app.handoverAsk', {'email': _handoverTo})), findsOneWidget);
  },
  'kustuta konto (pere), the code and the error': (tester, s) async {
    await _push(tester, HomeDeleteScreen(state: s, home: s.home!));
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pumpAndSettle();
    await _tapText(tester, s.t('home.deleteGo'));
    expect(find.text(wrongDeleteCode['error']![s.lang]!), findsOneWidget);
  },
  'telli, the list open': (tester, s) => _telli(tester, s, [s.t('home.moreExtrasShow'), s.t('home.orderPast')]),
  'telli, a form and the error': (tester, s) async {
    await _telli(tester, s, ['Aknad ja rõdu', s.t('home.pickSeparateDay')]);
    await tester.tap(find.byType(PChoice).at(2));
    await tester.enterText(find.byType(TextField), 'Kuus akent teisel korrusel, rõduuks ja klaasid mõlemalt poolt');
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await _telli(tester, s, [s.home!.view.telliButtonLabel('windows', null)], tab: false);
    expect(find.text(s.t('home.errMany')), findsOneWidget);
  },
  'telli, the clean with everything and the error': (tester, s) async {
    s.home!.telliWhen.flowerAmount = 500;
    final v = s.home!.view;
    await _telli(tester, s, [v.telliScreenTitle('clean')]);
    await _telliDay(tester, v, 'clean');
    await _telli(tester, s, [for (final id in v.telliAddonRows) v.addonName(id), s.t('home.addonTone')], tab: false);
    await tester.enterText(find.byType(TextField), 'Roosad ja valged tulbid, mitte liiga lõhnavad');
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byType(PGo).last);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo).last);
    await tester.pumpAndSettle();
    expect(find.text(s.t('home.errMany')), findsOneWidget);
  },
  'telli, the flowers on a day and the error': (tester, s) async {
    s.home!.telliWhen.flowerAmount = 500;
    final v = s.home!.view;
    await _telli(tester, s, [v.addonName('flowers'), s.t('home.addonTone'), s.t('home.pickSeparateDay')]);
    await _telliDay(tester, v, 'flowers');
    await tester.enterText(find.byType(TextField), 'Roosad ja valged tulbid, mitte liiga lõhnavad');
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await _telli(tester, s, [s.t('home.orderFlowersPriced', {'amount': '500 €'})], tab: false);
    expect(find.text(s.t('home.errMany')), findsOneWidget);
  },
  'telli, the owner\'s invite': (tester, s) async {
    final was = shareSheet;
    shareSheet = (text, origin) async => true;
    addTearDown(() => shareSheet = was);
    await _telli(tester, s, [s.t('home.orderFix'), s.t('home.inviteSend')]);
    expect(find.textContaining('kutse=AB12CD34EF56'), findsOneWidget);
  },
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
  'kalender, a full day': (tester, s) async {
    await _push(tester, CalendarScreen(state: s, desk: s.desk!, day: '2026-12-24'));
    await tester.scrollUntilVisible(find.text(s.t('desk.cancelVisitShort')).last, 300);
  },
  'lisa visiit, away and overlap': (tester, s) async {
    _awaySeen = 0;
    await _push(tester, VisitFormScreen(state: s, desk: s.desk!, draft: s.desk!.view.visitFormDraft(date: '2026-12-24', orderId: 'o1'), backKey: 'desk.tabCalendar'));
    await _tapText(tester, s.t('desk.save'));
    await _tapText(tester, s.t('desk.save'));
    expect(find.text(s.t('desk.clientAwayDay')), findsOneWidget);
    expect(find.text(s.t('desk.overlap')), findsOneWidget);
  },
  'muuda aega': (tester, s) => _push(
        tester,
        VisitFormScreen(state: s, desk: s.desk!, draft: s.desk!.view.visitFormDraft(booking: s.desk!.booking('c4')), backKey: 'desk.tabCalendar'),
      ),
  'kodud': (tester, s) => _tapText(tester, s.t('desk.tabHomes')),
  'kodu kaart': (tester, s) => _push(tester, HomeScreen(state: s, desk: s.desk!, id: 'o1')),
  'kutselink': (tester, s) => _push(tester, InviteScreen(state: s, desk: s.desk!, backKey: 'desk.tabHomes')),
  // The longest rule a preview says: once a month, with the price row and the error line
  'graafik, monthly and the error': (tester, s) async {
    await _push(tester, ScheduleScreen(state: s, desk: s.desk!, home: s.desk!.view.customer('o1')!));
    await _tapText(tester, s.t('desk.schedTwo'));
    await _tapText(tester, s.t('desk.schedMonthSame'));
    // The rhythm wraps instead of getting smaller, so it follows the phone's text size
    expect(find.ancestor(of: find.text(s.t('desk.schedMonthSame')), matching: find.byType(FittedBox)), findsNothing);
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('desk.errMany')), findsOneWidget);
  },
  'kes saab teated, a new row and the error': (tester, s) async {
    await _push(tester, ContactsScreen(state: s, desk: s.desk!, home: s.desk!.view.customer('o1')!));
    await _tapText(tester, s.t('desk.addRow'));
    await tester.enterText(find.byType(TextField).at(2), 'Aleksandra Konstantinopolskaja-Rimskaja');
    await tester.enterText(find.byType(TextField).at(3), 'aleksandra.konstantinopolskaja@example.test');
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('desk.errMany')), findsOneWidget);
  },
  'märkmed and the error': (tester, s) async {
    await _push(tester, NotesScreen(state: s, desk: s.desk!, home: s.desk!.view.customer('o1')!));
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('desk.errMany')), findsOneWidget);
  },
  // Her late job with its last time, the client's job, the catalogue's chips, an own job and the error line
  'kodu rütm and the error': (tester, s) async {
    await _push(tester, RhythmScreen(state: s, desk: s.desk!, home: s.desk!.view.customer('o1')!));
    await _tapText(tester, s.t('desk.doneToday'));
    expect(find.text(s.t('desk.errMany')), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Rõdu klaaside ja äravoolu puhastus kevadel');
    await tester.ensureVisible(find.byType(PGo2));
    await tester.pumpAndSettle();
  },
  'eemalolek, every field and the error': (tester, s) async {
    await _push(tester, AwayScreen(state: s, desk: s.desk!, home: s.desk!.view.customer('o1')!));
    for (final (at, day) in [(0, '22'), (1, '31')]) {
      await tester.ensureVisible(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
    }
    await tester.enterText(find.byType(TextField), 'Oleme maal vanavanemate juures, võti on naabri juures');
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('desk.errMany')), findsOneWidget);
  },
  'konto, every row': (tester, s) => tester.tap(find.bySemanticsLabel(s.t('desk.tabAccount'))).then((_) => tester.pumpAndSettle()),
  'kuu kokkuvõte, a home to mark': (tester, s) => _push(tester, MonthScreen(state: s, desk: s.desk!)),
  'kuu kokkuvõte, no home': (tester, s) => _push(tester, MonthScreen(state: s, desk: s.desk!)),
  'pakett, a failed payment and invoices': (tester, s) async {
    s.desk!.invoices = deskInvoices;
    await _push(tester, PlanScreen(state: s, desk: s.desk!));
  },
  'kutsu kolleeg': (tester, s) => _push(tester, ColleagueScreen(state: s, desk: s.desk!)),
  'tööaeg and the error': (tester, s) async {
    await _push(tester, WorkScreen(state: s, desk: s.desk!));
    await _saveAndErr(tester, s);
  },
  'sign-up, every field and the error': (tester, s) async {
    await tester.enterText(find.byType(TextField).first, 'Kristiina Tammekivi-Lepasaar');
    // Without Koristus the button reads „Ava töölaud“, the longer word in Russian
    for (final at in [1, 0]) {
      await tester.ensureVisible(find.byType(PPill).at(at));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PPill).at(at));
      await tester.pumpAndSettle();
    }
    expect(find.descendant(of: find.byType(PGo), matching: find.text(s.t('desk.openDesk'))), findsOneWidget);
  },
  'hinnasamm and the error': (tester, s) async {
    await _push(tester, ServicesScreen(state: s, desk: s.desk!, pricing: true));
    await _saveAndErr(tester, s);
  },
  'teenused, the choice and the error': (tester, s) async {
    await _push(tester, ServicesScreen(state: s, desk: s.desk!));
    await _tapText(tester, '+ ${s.t('desk.addService')}');
    await _saveAndErr(tester, s);
  },
  'oma eemalolek and the error': (tester, s) async {
    await _push(tester, MyAwayScreen(state: s, desk: s.desk!));
    for (final (at, day) in [(0, '22'), (1, '31')]) {
      await tester.ensureVisible(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
    }
    await _saveAndErr(tester, s);
  },
  'minu andmed and the error': (tester, s) async {
    await _push(tester, ProfileScreen(state: s, desk: s.desk!));
    await _saveAndErr(tester, s);
  },
  'kustuta konto, the first step': (tester, s) => _push(tester, DeleteScreen(state: s, desk: s.desk!)),
  // The code to a 43-letter address, the six digits, and the server's sentence for a wrong code
  'kustuta konto, the code and the error': (tester, s) async {
    await _push(tester, DeleteScreen(state: s, desk: s.desk!));
    // A label that wraps makes the button taller: brought into sight before the tap
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pumpAndSettle();
    await _tapText(tester, s.t('desk.deleteGo'));
    expect(find.text(wrongDeleteCode['error']![s.lang]!), findsOneWidget);
  },
  'lisa klient, every field and the warning': (tester, s) async {
    await _push(tester, AddClientScreen(state: s, desk: s.desk!, from: 'homes'));
    await _fillClient(tester);
    await _tapText(tester, s.t('desk.moreOptions'));
    await _tapText(tester, s.t('desk.addFamilyMember'));
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.text(s.t('desk.clientExists')), findsOneWidget);
  },
  'lisa klient, added': (tester, s) async {
    await _push(tester, AddClientScreen(state: s, desk: s.desk!, from: 'homes'));
    await _fillClient(tester);
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
    expect(find.byType(LinkSheet), findsOneWidget);
  },
  'paku, overlap': (tester, s) async {
    await _push(tester, ProposeScreen(state: s, desk: s.desk!, r: s.desk!.wish('w1')!));
    await tester.tap(find.byType(PChoice).first);
    await tester.pumpAndSettle();
    await _tapText(tester, s.desk!.view.clock('11:00'));
    await _tapText(tester, s.t('desk.proposeSend', {'when': s.desk!.view.whenMid('2026-12-11', '11:00')}));
    expect(find.text(s.t('desk.proposeAnyway')), findsOneWidget);
  },
};

/// What the fake server answers on a screen: an overlap for Kinnita and Paku, as functions/haldus.js gives it
final answers = <String, http.Response? Function(http.Request req)>{
  // The account nobody knows, then the desk that would not open: the button's request, and the same with `signup`
  'sign-in, kes sa oled and the error': (req) =>
      req.body.contains('"signup"') ? json(429, {}) : json(200, {'unknown': true, 'email': _longEmail, 'name': 'Kristiina Tammekivi-Lepasaar', 'trusted': true, 'hidden': true}),
  'sign-in, an account to link and the error': (req) => json(200, {'unknown': true, 'email': _longEmail, 'name': '', 'trusted': true, 'hidden': false}),
  'sign-up, an account without a name': (req) => json(200, {'unknown': true, 'email': _longEmail, 'name': '', 'trusted': true, 'hidden': false}),
  // Teenitud, read as Konto opens: a sum with thousands
  'konto, every row': (req) => req.url.path == '/api/haldus/earned' ? json(200, {'cents': 1234567}) : null,
  'kinnita, overlap': (req) => req.method == 'POST' ? json(409, _overlap) : null,
  'paku, overlap': (req) => req.method == 'POST' ? json(409, _overlap) : null,
  'graafik, monthly and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'kes saab teated, a new row and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'märkmed and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'kodu rütm and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'eemalolek, every field and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'tööaeg and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'uus aeg and the error': (req) => req.method == 'POST' ? json(409, {'error': alreadyAsked}) : null,
  'sõnum and the error': (req) => req.method == 'POST' ? json(429, {'error': fiveOpen}) : null,
  'teavitused and the error': (req) => req.method == 'POST' ? json(400, {}) : null,
  'juhised, the form and the error': (req) => req.method == 'POST' ? json(400, {}) : null,
  'olen eemal, the periods, the dates and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'pere, the form and the error': (req) => req.method == 'POST' ? json(400, {}) : null,
  'inimesed, the link': (req) => req.method == 'POST' ? json(200, {'url': 'https://sukoda.ee/haldus?alusta&kutse=AB12CD34EF56&role=pets&lang=et'}) : null,
  'inimesed, a refusal': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  // Opening Hooldus reads the extras
  'hooldus, a row open and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : json(200, _upkeepExtras()),
  'hooldus, the form and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : json(200, _upkeepExtras()),
  'telli, a form and the error': (req) =>
      req.url.path == '/api/me/requests' ? json(429, {'error': 'Too many requests'}) : json(200, {'total': '45 €', 'unpriced': false}),
  'telli, the clean with everything and the error': (req) => req.url.path == '/api/me/requests' ? json(429, {'error': 'Too many requests'}) : json(200, {'unpriced': false}),
  'telli, the flowers on a day and the error': (req) => req.url.path == '/api/me/requests' ? json(429, {'error': 'Too many requests'}) : json(200, {'unpriced': false}),
  'telli, the owner\'s invite': (req) =>
      req.method == 'POST' && req.url.path != '/api/me/requests/quote' ? json(200, {'url': 'https://sukoda.ee/haldus?alusta&kutse=AB12CD34EF56&role=handyman&lang=et'}) : null,
  'olen eemal, saved with kept visits': (req) => req.method == 'POST'
      ? json(200, {
          'success': true,
          'cancelled': [_homeVisit, _homeVisit, _homeVisit],
          'kept': [_homeExtra, {..._homeExtra, 'kind': 'partner', 'serviceName': null}],
          'away': _awayList,
        })
      : null,
  'sõnum, sent': (req) => req.method == 'POST' ? json(200, {'success': true, 'request': _noteSent, 'providerName': 'Kristiina Tammekivi-Lepasaar'}) : null,
  'teenused, the choice and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'hinnasamm and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'oma eemalolek and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'minu andmed and the error': (req) => req.method == 'POST' ? json(429, {'error': 'Too many requests'}) : null,
  'anna kodu üle, the fields and the error': (req) => req.url.path == '/api/me/handover' ? json(502, {'error': 'mail'}) : null,
  'konto (pere), Kodud': (req) => req.url.path == '/api/me/homes' ? json(200, _homesLong) : null,
  'kustuta konto (pere), the code and the error': (req) => switch (req.url.path) {
        '/api/haldus/account/delete-code' => json(200, {'sent': true, 'email': 'aleksandra.konstantinopolskaja@example.test'}),
        '/api/haldus/account/delete' => json(401, wrongDeleteCode),
        _ => null,
      },
  'kustuta konto, the code and the error': (req) => switch (req.url.path) {
        '/api/haldus/account/delete-code' => json(200, {'sent': true, 'email': 'aleksandra.konstantinopolskaja@example.test'}),
        '/api/haldus/account/delete' => json(401, wrongDeleteCode),
        _ => null,
      },
  'lisa klient, every field and the warning': (req) => req.url.path == '/api/haldus/customers' ? json(409, _elsewhere) : null,
  'lisa klient, added': (req) {
    if (req.url.path == '/api/haldus/me') return json(200, deskHomes());
    return req.url.path == '/api/haldus/customers' ? json(200, _added) : null;
  },
  // The first save is on an away day, the second overlaps: the form shows both, as the web does
  'lisa visiit, away and overlap': (req) {
    if (req.method != 'POST') return null;
    return jsonDecode(req.body)['force'] == true || _awaySeen++ > 0 ? json(409, _overlap) : json(409, {'code': 'AWAY', 'conflicts': [], 'error': 'Eemal'});
  },
};

var _awaySeen = 0;

const _longEmail = 'kristiina.tammekivi-lepasaar@example.test';

const _spanish = {
  'sign-in, kes sa oled and the error',
  'sign-in, an account to link and the error',
  'sign-up, an account without a name',
  'sign-in, deleted but still on the Apple account',
  'sign-in e-mail',
  'sign-up, every field and the error',
  'kodud',
  'kodu kaart',
  'kutselink',
  'lisa klient, every field and the warning',
  'lisa klient, added',
  'graafik, monthly and the error',
  'kes saab teated, a new row and the error',
  'märkmed and the error',
  'kodu rütm and the error',
  'eemalolek, every field and the error',
  'konto, every row',
  'kuu kokkuvõte, a home to mark',
  'kuu kokkuvõte, no home',
  'pakett, a failed payment and invoices',
  'kutsu kolleeg',
  'tööaeg and the error',
  'teenused, the choice and the error',
  'oma eemalolek and the error',
  'minu andmed and the error',
  'kustuta konto, the first step',
  'kustuta konto, the code and the error',
  'sign-in, the account deleted',
  'konto (pere), the owner',
  'konto (pere), Kodud',
  'anna kodu üle, the fields and the error',
  'anna kodu üle, the question',
  'kustuta konto (pere), the code and the error',
  'sign-in, the home handed over',
  'hinnasamm and the error',
  'home',
  'kodu, the visit card',
  'kodu, an offer',
  'kodu, a new time waiting',
  'kodu, unpaid with the next visit',
  'kodu, the extras failed',
  'kodu, a visit with no name',
  'kodu, calm with the emergency line',
  'vestlus, confirmed with every fact',
  'vestlus, waiting with the form',
  'ajad, every row',
  'ajad, a long service and a long day',
  'ajad, empty',
  'uus aeg and the error',
  'uus aeg, sent',
  'kodu, the last visit and a message',
  'sõnum and the error',
  'sõnum, sent',
  'sõnum, no housekeeper',
  'ajad, two visits done',
  'konto (pere), every row',
  'kokkulepe, every line',
  'soovita, the link copied',
  'soovita, no link',
  'teavitused and the error',
  'juhised, read',
  'juhised, the form and the error',
  'olen eemal, the periods, the dates and the error',
  'olen eemal, saved with kept visits',
  'pere, the form and the error',
  'pere, a member reads it',
  'inimesed, the link',
  'inimesed, a refusal',
  'hooldus, a row open and the error',
  'hooldus, the form and the error',
  'telli, the list open',
  'telli, a form and the error',
  'telli, the owner\'s invite',
  'telli, the clean with everything and the error',
  'telli, the flowers on a day and the error',
};

/// The server's 429 to a sixth open wish (functions/haldus.js:6522), in every language
const fiveOpen = {
  'et': 'Sul on juba mitu vastuseta soovi. Oota vastust või võta mõni soov tagasi.',
  'en': 'You already have several open requests. Wait for a reply or withdraw one of them.',
  'ru': 'У вас уже несколько заявок без ответа. Дождитесь ответа или отзовите одну из них.',
  'es': 'Ya tienes varias solicitudes sin respuesta. Espera una respuesta o retira alguna.',
};

/// The server's 409 to a second new time for one visit (functions/haldus.js:6682), in every language
const alreadyAsked = {
  'et': 'Sa oled sellele visiidile juba uut aega küsinud. Oota vastust.',
  'en': 'You have already asked for a new time for this visit. Wait for the reply.',
  'ru': 'Вы уже попросили новое время для этого визита. Дождитесь ответа.',
  'es': 'Ya has pedido otra hora para esta visita. Espera la respuesta.',
};

/// account/delete's answer to a wrong code (functions/haldus.js:4356): a 401 with the server's sentence
const wrongDeleteCode = {
  'error': {
    'et': 'Kood ei kehti. Kontrolli numbreid või küsi uus kood.',
    'en': 'The code is not valid. Check the digits or ask for a new code.',
    'ru': 'Код не подходит. Проверьте цифры или запросите новый код.',
    'es': 'El código no es válido. Revisa los dígitos o pide un código nuevo.',
  },
};

/// Taps a Konto screen's button and waits for the server's „too many“: the error line is the longest the screen gets
Future<void> _saveAndErr(WidgetTester tester, AppState s) async {
  await tester.ensureVisible(find.byType(PGo));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PGo));
  await tester.pumpAndSettle();
  expect(find.text(s.t('desk.errMany')), findsOneWidget);
}

/// createHome's answer for a client found with another provider (haldus.js:3150) and for one added
const _elsewhere = {'error': 'Selle e-postiga klient on juba olemas', 'code': 'EXISTING_ORDER'};
const _added = {
  'success': true,
  'customer': {'id': 'n1', 'name': 'Aleksandra Konstantinopolskaja', 'email': 'aleksandra.konstantinopolskaja@example.test', 'status': 'paid', 'source': 'manual'},
  'createdVisits': [
    {'id': 'nv1', 'orderId': 'n1', 'scheduledAt': '2026-12-15T08:00:00.000Z', 'endTime': '2026-12-15T11:00:00.000Z', 'status': 'scheduled', 'kind': 'regular'},
  ],
  'welcomeSent': true,
  'inviteUrl': 'https://sukoda.ee/minu?token=aleksandra-konstantinopolskaja-7Q2X9',
};

/// The client's name, phone, e-mail and address, the longest the form takes on one line
Future<void> _fillClient(WidgetTester tester) async {
  final fields = find.byType(TextField);
  await tester.enterText(fields.at(0), 'Aleksandra Konstantinopolskaja-Rimskaja');
  await tester.enterText(fields.at(1), '+372 5555 0000');
  await tester.enterText(fields.at(2), 'aleksandra.konstantinopolskaja@example.test');
  await tester.enterText(fields.at(3), 'Kreutzwaldi tänav 123-45, Tallinn');
  await tester.pumpAndSettle();
}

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

/// Kodu rütm and Eemalolek with their longest rows (osa 4e): her late job with its last time, the client's job the client
/// did, a job far off, a long away note, and the catalogue as GET /api/haldus/me gives it
Map<String, dynamic> deskRhythm() {
  final me = deskHomes();
  final fixture = jsonDecode(File('../functions/test/fixtures/desk-homeparts.json').readAsStringSync()) as Map<String, dynamic>;
  me['maintenanceCatalogue'] = ((fixture['desks'] as List).firstWhere((d) => d['name'] == 'rhythm')['me'] as Map)['maintenanceCatalogue'];
  (me['customers'] as List<Map<String, dynamic>>).first.addAll({
    'maintenance': <Map<String, dynamic>>[
      {'id': 'm1', 'catalogId': null, 'name': 'Akende pesu mõlemalt poolt koos raamidega', 'intervalMonths': 6, 'lastDoneAt': '2026-05-02',
        'lastDoneBy': 'provider', 'nextDueAt': '2026-11-02', 'state': 'overdue', 'doneBy': 'provider'},
      {'id': 'm2', 'catalogId': 'boiler', 'name': 'Boileri ja veesüsteemi kontroll', 'intervalMonths': 24, 'lastDoneAt': '2026-09-20',
        'lastDoneBy': 'home', 'nextDueAt': '2026-12-20', 'state': 'due', 'doneBy': 'home'},
      {'id': 'm3', 'catalogId': null, 'name': 'Vaipade süvapuhastus', 'intervalMonths': 12, 'lastDoneAt': null, 'lastDoneBy': null,
        'nextDueAt': '2027-09-30', 'state': 'ok', 'doneBy': 'provider'},
    ],
    'awayPeriods': <Map<String, dynamic>>[
      {'id': 'a1', 'from': '2026-12-13', 'to': '2026-12-20', 'note': 'Oleme maal vanavanemate juures, võti on naabri juures', 'createdBy': 'customer'},
      {'id': 'a2', 'from': '2027-01-06', 'to': '2027-01-06', 'note': '', 'createdBy': 'provider'},
    ],
  });
  return me;
}

/// Konto with its longest lines (osa 5a): a long name and company, every trade, six districts in the card's second line,
/// five periods of her own, one into the next year, and the long sign-in address
Map<String, dynamic> deskKonto() {
  final me = deskHomes();
  me['provider'] = {
    ...(me['provider'] as Map<String, dynamic>),
    'name': 'Kristiina Tammekivi-Lepasaar',
    'businessName': 'Tammekivi Kodu ja Aed OÜ',
    'email': 'kristiina.tammekivi-lepasaar@example.test',
    'notifyEmail': 'teated.tammekivi-lepasaar@example.test',
    'phone': '+372 5555 0000',
    'city': 'Tallinn ja Harjumaa',
    'services': ['cleaning', 'handyman', 'garden', 'childcare', 'pets'],
    'availability': {
      'days': [1, 2, 3, 4, 5, 6], 'hours': {'start': '07:30', 'end': '19:30'}, 'leadDays': 14, 'maxPerDay': 4,
      'districts': ['Kristiine', 'Kesklinn', 'Nõmme', 'Mustamäe', 'Haabersti', 'Põhja-Tallinn'], 'priceNote': '1–2 tuba 45 €, 3–4 tuba 65 €',
      'bio': '', 'openForNewClients': false, 'offeredExtras': [], 'extraPrices': {}, 'includedExtras': [], 'ownServices': [],
    },
    'awayPeriods': [
      {'id': 'ap1', 'from': '2026-12-14', 'to': '2026-12-16', 'note': ''},
      {'id': 'ap2', 'from': '2026-12-28', 'to': '2027-01-03', 'note': ''},
      {'id': 'ap3', 'from': '2027-02-20', 'to': '2027-02-20', 'note': ''},
      {'id': 'ap4', 'from': '2027-04-01', 'to': '2027-04-12', 'note': ''},
      {'id': 'ap5', 'from': '2027-06-15', 'to': '2027-07-31', 'note': ''},
    ],
  };
  return me;
}

/// A month's line as core.invoiceSummary writes it
Map<String, dynamic> _line(String id, String day, {int cents = 4500, String? serviceId, String name = 'Koristus', bool included = false}) => {
      'id': id, 'at': '${day}T08:00:00.000Z', 'name': name, 'names': null, 'serviceId': serviceId,
      'kind': serviceId == null ? 'regular' : 'extra', 'cents': cents, 'price': '', 'included': included,
    };

/// Konto's money rows and screens with their longest texts (osa 5c): last month and this with a long name, eleven times
/// and flowers, a deleted home at a price as agreed, a home marked, a failed payment that ends, and two colleagues.
/// Pakett's invoices come from GET billing/invoices: deskInvoices.
Map<String, dynamic> deskMoney() {
  final me = deskKonto();
  List<Map<String, dynamic>> homes(String m) => [
        {
          'orderId': 'o1',
          'customerName': 'Kristiina Tammekivi-Lepasaar',
          'cents': 11 * 4500 + 2000,
          'lines': [for (var i = 1; i <= 11; i++) _line('$m-a$i', '$m-${(i + 10).toString()}'), _line('$m-f', '$m-12', cents: 2000, serviceId: 'flowers', name: 'Lilled')],
        },
        {'orderId': null, 'customerName': 'Aleksandra Konstantinopolskaja', 'cents': 0, 'lines': [_line('$m-d', '$m-03', cents: 0)]},
        // November another sum than December, so Konto's row is seen to read this month
        {'orderId': 'o2', 'customerName': 'Jaan Kask', 'cents': m == '2026-11' ? 9000 : 4500, 'lines': [_line('$m-k', '$m-04'), if (m == '2026-11') _line('$m-k2', '$m-05')]},
      ];
  me['invoice'] = {
    'months': [
      {'month': '2026-11', 'cents': 11 * 4500 + 2000 + 9000, 'homes': homes('2026-11')},
      {'month': '2026-12', 'cents': 11 * 4500 + 2000 + 4500, 'homes': homes('2026-12')},
    ],
  };
  (me['provider'] as Map<String, dynamic>)['invoicedMonths'] = {
    '2026-12': ['o2'],
  };
  me['billing'] = {
    'plan': 'pro', 'planName': 'Pro', 'planNames': {'et': 'Pro', 'en': 'Pro', 'ru': 'Pro', 'es': 'Pro'}, 'grantUntil': null, 'homes': 21,
    'limit': null, 'status': 'past_due', 'periodEnd': '2027-01-20T09:00:00.000Z', 'cancelAtPeriodEnd': true, 'hasSubscription': true,
    'purchase': false, 'plans': [],
  };
  me['colleagueUrl'] = 'https://sukoda.ee/haldus?alusta&kolleeg=SK-AB12CD34';
  me['colleagues'] = [
    {'name': 'Aleksandra Konstantinopolskaja-Lepasaar', 'rewarded': true},
    {'name': 'Pille Puhastus OÜ', 'rewarded': false},
  ];
  return me;
}

/// GET billing/invoices: Stripe's paid invoices, one with no number
final deskInvoices = <Map<String, dynamic>>[
  {'id': 'in_1QxYzAbCdEfGhIjK', 'number': null, 'amount': 9, 'currency': 'eur', 'paidAt': '2026-12-05T08:00:00.000Z', 'pdf': 'https://pay.stripe.com/invoice/acct_1/test_2/pdf', 'url': 'https://invoice.stripe.com/i/x'},
  {'id': 'in_0', 'number': 'SUK-0001', 'amount': 12.5, 'currency': 'eur', 'paidAt': '2026-11-05T08:00:00.000Z', 'pdf': null, 'url': 'https://invoice.stripe.com/i/y'},
];

/// Teenused ja hinnad with every cleaner row: GET me's catalogue as the copy fixture has it (Liis, a cleaner in Estonia),
/// nine rows offered with prices and ticks, two left to add, and two own services
Map<String, dynamic> deskServices() {
  final me = deskKonto();
  final fixture = jsonDecode(File('../functions/test/fixtures/desk-account.json').readAsStringSync()) as Map<String, dynamic>;
  final liis = (fixture['desks'] as List).firstWhere((d) => '${d['name']}'.startsWith('Liis'));
  me['catalogue'] = liis['me']['catalogue'];
  final av = (me['provider'] as Map<String, dynamic>)['availability'] as Map<String, dynamic>;
  av['offeredExtras'] = ['windows', 'deep-clean', 'fridge-oven', 'appliance-care', 'linens', 'ironing', 'away-care', 'flowers', 'extra-clean'];
  av['extraPrices'] = {'windows': '45 €', 'away-care': '15 € visiit', 'extra-clean': '140 €', 'linens': '20 €'};
  av['includedExtras'] = ['linens'];
  av['ownServices'] = [
    {'id': 'own-aa11bb22', 'name': 'Kardinate pesemine ja triikimine kevadel', 'price': '35 €'},
    {'id': 'own-cc33dd44', 'name': 'Taimede kastmine', 'price': '', 'included': true},
  ];
  return me;
}

/// The desk signed in on deskMorning with `me`
Widget _desk(AppState s, Map<String, dynamic> me) {
  s.phase = Phase.desk;
  s.desk = DeskState(api: s.api, lang: () => s.lang, t: s.t, clock: () => deskMorning)..me = me;
  return SukodaApp(state: s);
}

/// The family's moment: Friday 11 December 2026, 10:00 in Tallinn
final homeNow = DateTime.utc(2026, 12, 11, 8);

/// A home as GET /api/me gives it (functions/index.js getClientProfile), with the longest names a screen gets
Widget _home(
  AppState s, {
  Map<String, dynamic> order = const {},
  List<Map<String, dynamic>>? bookings,
  required Map<String, dynamic>? extras,
  String error = '',
  Map<String, dynamic>? viewer,
}) {
  s.phase = Phase.home;
  final me = {
    // An empty viewer: GET /api/me named nobody (an older answer), as the web's me.viewer missing
    if (viewer == null || viewer.isNotEmpty) 'viewer': viewer ?? {'name': 'Kristiina Tammekivi-Lepasaar', 'role': 'owner'},
    'order': {
      'id': 'o1',
      'status': 'active',
      'subscriptionStatus': 'active',
      'source': 'provider',
      'customerAddress': 'Kristiina Tammekivi-Lepasaare põik 112-45, 10141 Tallinn',
      'homeProfile': {'access': 'Võti', 'linens': 'Kapis', 'flowerPreference': 'Tulbid'},
      'schedule': {'frequency': 'biweekly'},
      'provider': {'name': 'Kristiina Tammekivi-Lepasaar'},
      'timeZone': 'Europe/Tallinn',
      'country': 'EE',
      ...order,
    },
    'bookings': bookings ?? [_homeVisit],
  };
  s.home = HomeState(api: s.api, lang: () => s.lang, t: s.t, me: me, clock: () => homeNow)
    ..extras = extras
    ..extrasError = error;
  return SukodaApp(state: s);
}

Map<String, dynamic> _homeExtras({List<Map<String, dynamic>> requests = const [], List<Map<String, dynamic>> away = const [], Map<String, dynamic>? brand}) =>
    {'requests': requests, 'away': away, 'showProvider': true, 'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}, 'brand': brand};

/// The server's 200 to „Muuda aega“ of the next visit (functions/haldus.js:6722)
const _newTimeAsked = {
  'id': 'r-new',
  'type': 'reschedule',
  'status': 'requested',
  'targetBookingId': 'b1',
  'preferredDate': '2026-12-15',
  'preferredTime': '10:00',
  'note': '',
  'messages': <Object>[],
};

const _homeVisit = {
  'id': 'b1',
  'status': 'confirmed',
  'scheduledAt': '2026-12-15T08:00:00.000Z',
  'kind': 'extra',
  'serviceName': 'Akende ja rõduklaaside põhjalik pesu',
  'price': '145,50 €',
  'providerName': 'Kristiina Tammekivi-Lepasaar',
};
const _homeExtra = {
  'id': 'b2',
  'status': 'confirmed',
  'scheduledAt': '2027-01-05T08:00:00.000Z',
  'kind': 'regular',
  'price': '60 €',
  'providerName': 'Kristiina Tammekivi-Lepasaar',
};
/// A visit ahead with a short service and no price: only its day can be too long beside the link
const _homeShort = {
  'id': 'b3',
  'status': 'confirmed',
  'scheduledAt': '2027-01-05T08:00:00.000Z',
  'kind': 'extra',
  'serviceName': 'Pesu',
  'providerName': 'Kristiina Tammekivi-Lepasaar',
};
const _homeDone = {
  'id': 'b0',
  'status': 'completed',
  'scheduledAt': '2026-12-02T08:00:00.000Z',
  'kind': 'extra',
  'serviceName': 'Akende ja rõduklaaside põhjalik pesu',
  'price': '145,50 €',
  'completedNote': 'Vannituba ja köök said põhjalikult puhtaks, kraan tilgub endiselt ja vajab meistrit.',
};
/// A home whose housekeeper is gone: the extras mark cleaning unorderable (haldus.js categories)
final _noCleaner = {
  ..._homeExtras(),
  'provider': null,
  'showProvider': false,
  'categories': [
    {'id': 'cleaning', 'orderable': false},
  ],
};

/// A paid home with a deal on every line, a link to share and the reminders off (osa 7a), with the longest words
const _kontoOrder = {
  'status': 'paid',
  'customerName': 'Kristiina Tammekivi-Lepasaar',
  'schedule': {'frequency': 'biweekly', 'weekday': 3, 'time': '10:00', 'price': '145,50 €', 'active': true},
};
const _kontoLink = 'https://sukoda.ee/lunasta?code=KRISTIINA-TAMMEKIVI-LEPASAAR-2026';

/// Olen eemal's periods (osa 7c): one over the year's end, a long one and a single day
const _awayList = [
  {'id': 'p1', 'from': '2026-12-20', 'to': '2027-01-03', 'note': ''},
  {'id': 'p2', 'from': '2027-02-10', 'to': '2027-02-28', 'note': ''},
  {'id': 'p3', 'from': '2027-09-30', 'to': '2027-09-30', 'note': ''},
];

/// Olen eemal with „Terve järgmine kuu“ and a note, pressed: the line it says (osa 7c)
Future<void> _markAway(WidgetTester tester, AppState s, String line, {bool contains = false}) async {
  await _push(tester, HomeAwayScreen(state: s, home: s.home!));
  await tester.ensureVisible(find.text(s.t('home.awayNextMonth')));
  await tester.pumpAndSettle();
  await tester.tap(find.text(s.t('home.awayNextMonth')));
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextField), 'Oleme maal vanavanemate juures, võti on naabri juures');
  FocusManager.instance.primaryFocus?.unfocus();
  await tester.ensureVisible(find.byType(PGo));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PGo));
  await tester.pumpAndSettle();
  expect(contains ? find.textContaining(line) : find.text(line), findsOneWidget);
}

/// The new owner's address on Anna kodu üle (osa 7h1): 40 letters
const _handoverTo = 'aleksandra.konstantinopolskaja@example.ee';

/// Anna kodu üle with a long name and a 40-letter address, „Anna üle“ pressed: the question is open
Future<void> _handoverAsked(WidgetTester tester, AppState s) async {
  await _push(tester, HomeHandoverScreen(state: s, home: s.home!));
  await tester.enterText(find.byType(TextField).at(0), 'Aleksandra Konstantinopolskaja-Tammekivi');
  await tester.enterText(find.byType(TextField).at(1), _handoverTo);
  await tester.pumpAndSettle();
  FocusManager.instance.primaryFocus?.unfocus();
  await tester.ensureVisible(find.byType(PGo));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PGo));
  await tester.pumpAndSettle();
}

/// Juhised with every field, the wishes on two lines (osa 7b)
const _juhised = {
  'access': 'Kood 8821#, võti on naabri käes',
  'pets': 'Kass Miisu, ei tohi õue lasta',
  'allergies': 'Lõhnavabad vahendid',
  'flowerPreference': 'Tulbid ja roosid',
  'linens': 'Magamistoa kapis, ülemisel riiulil',
  'towels': 'Vannitoa kapis',
  'specialRequests': 'Akna alla ei astu.\nTaimed jäävad kasta, kui muld on kuiv.',
  'homeType': 'house',
};
Map<String, dynamic> _kontoExtras({bool link = true, bool reminders = false}) => {
  ..._homeExtras(),
  'provider': {'name': 'Kristiina Tammekivi-Lepasaar', if (link) 'inviteUrl': _kontoLink},
  'maintenance': {'homeType': 'house', 'remindersEnabled': reminders, 'provider': {'name': 'Kristiina Tammekivi-Lepasaar'}},
  'categories': [
    {
      'id': 'cleaning',
      'orderable': true,
      'terms': {'quota': 'Kuni neli tundi korraga: köök, vannituba, magamistoad ja elutuba'},
      'priceLabel': {'text': '35 € tund', 'included': false},
    },
  ],
};

/// The owner as GET /api/me names them (haldus-core.js portalViewer), and two people of the home (osa 7d)
const _owner = {'name': 'Kristiina Tammekivi-Lepasaar', 'role': 'owner', 'primary': true, 'email': 'kristiina@example.com'};

/// GET /api/me/homes of an address with three homes (osa 7h2): the open one, one without an address, a long one
const _homesLong = {
  'homes': [
    {'id': 'o1', 'address': 'Kristiina Tammekivi-Lepasaare põik 112-45, 10141 Tallinn', 'role': 'owner', 'current': true},
    {'id': 'o2', 'address': '', 'role': 'member', 'current': false},
    {'id': 'o3', 'address': 'Suur-Ameerika 75-12, Kesklinna linnaosa, 10122 Tallinn', 'role': 'tenant', 'current': false},
  ],
};
const _jaan = {'id': 'k1', 'name': 'Jaan Maasikas', 'email': 'jaan@example.com', 'phone': '', 'notify': true, 'role': 'household'};
const _vanaema = {'id': 'k3', 'name': 'Vanaema', 'email': '', 'phone': '+372 5987 6543', 'notify': true, 'role': 'household'};

/// Two people, the second a tenant with a long name and address (osa 7d)
const _people = [
  _jaan,
  {'id': 'k4', 'name': 'Liisa-Marie Tammekivi-Lepasaar', 'email': 'liisa-marie.tammekivi@example.com', 'phone': '', 'notify': true, 'role': 'tenant'},
];

/// Inimesed with the share sheet answered, a work pressed: what it shows after (osa 7d)
Future<void> _invite(WidgetTester tester, AppState s, Finder after) async {
  final was = shareSheet;
  shareSheet = (text, origin) async => true;
  addTearDown(() => shareSheet = was);
  await _push(tester, HomePartnersScreen(state: s, home: s.home!));
  await tester.ensureVisible(find.text('Lemmikloomad'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Lemmikloomad'));
  await tester.pumpAndSettle();
  expect(after, findsOneWidget);
}

/// The housekeeper and a handyman come; pets and a garden have nobody yet; room for three people (osa 7d)
Map<String, dynamic> _peopleExtras() => {
  ..._kontoExtras(),
  'partners': [
    {'category': 'cleaning', 'label': 'Koristus', 'name': 'Kristiina Tammekivi-Lepasaar', 'phone': '+372 5000 0001', 'canDisconnect': true},
    {'category': 'handyman', 'label': 'Meister', 'name': 'Toomas Tamm', 'businessName': 'Tamm OÜ', 'phone': '+372 5000 0002', 'email': 'toomas@example.com', 'canDisconnect': true},
  ],
  'categories': [
    ..._kontoExtras()['categories'] as List,
    {'id': 'pets', 'label': 'Lemmikloomad', 'orderable': false},
    {'id': 'garden', 'label': 'Aed', 'orderable': false},
  ],
  'maxContacts': 3,
};

/// Hooldus's rows as GET /api/me/extras gives them (haldus.js maintenanceView; osa 7e): one late with a hint, one due
/// with a note, one done long ago, a partner's, and the housekeeper's two
Map<String, dynamic> _mi(String id, String name, [Map<String, dynamic> over = const {}]) => {
  'id': id,
  'catalogId': null,
  'name': name,
  'intervalMonths': 6,
  'lastDoneAt': null,
  'nextDueAt': '2027-03-01',
  'state': 'ok',
  'note': '',
  'doneBy': 'home',
  'serviceId': null,
  'hint': '',
  'doer': 'home',
  'doerName': null,
  ...over,
};
final _upkeepRows = [
  _mi('m1', 'Ventilatsiooni filtrid', {'catalogId': 'vent-filters', 'state': 'overdue', 'nextDueAt': '2026-12-01', 'lastDoneAt': '2026-06-01', 'hint': 'Vaheta või puhasta filtrid.'}),
  _mi('m2', 'Suitsuandur', {'state': 'due', 'nextDueAt': '2026-12-20', 'intervalMonths': 12, 'note': 'Patarei on esiku kapis'}),
  _mi('m3', 'Rõduukse tihend', {'nextDueAt': '2027-06-15', 'intervalMonths': 24, 'lastDoneAt': '2025-06-15'}),
  _mi('m4', 'Katuse kontroll', {'doer': 'partner', 'doerName': 'Puhas Kodu', 'intervalMonths': 1, 'nextDueAt': '2027-01-11'}),
  _mi('m5', 'Külmkapi puhastus', {'doneBy': 'provider', 'doer': 'provider', 'intervalMonths': 3, 'nextDueAt': '2027-02-01', 'lastDoneAt': '2026-11-01'}),
  _mi('m6', 'Akende pesu seest', {'doneBy': 'provider', 'doer': 'provider', 'intervalMonths': 2, 'nextDueAt': '2027-01-31'}),
];
const _upkeepSuggestions = [
  {'id': 'gutters', 'name': 'Vihmaveerennid', 'hint': '', 'intervalMonths': 12},
  {'id': 'warranty-inspection', 'name': 'Garantiiülevaatus', 'hint': '', 'intervalMonths': 12},
];
Map<String, dynamic> _upkeep([List<Map<String, dynamic>>? items, List<Map<String, dynamic>> suggestions = _upkeepSuggestions]) => {
  'homeType': 'house',
  'items': items ?? _upkeepRows,
  'suggestions': suggestions,
  'intervals': [1, 2, 3, 6, 12, 24],
  'today': '2026-12-11',
  'remindersEnabled': true,
  'provider': {'name': 'Kristiina Tammekivi-Lepasaar'},
};
Map<String, dynamic> _upkeepExtras([List<Map<String, dynamic>>? items, List<Map<String, dynamic>> suggestions = _upkeepSuggestions]) =>
    {..._kontoExtras(), 'maintenance': _upkeep(items, suggestions)};

/// Hooldus with a row open, its day row and the line of a press (osa 7e)
/// Telli of a home with every kind of offer, wish and day (kodu-next.json, osa 7f), its housekeeper's and its first wish's
/// name the longest a screen gets; `hidden`: the housekeeper out of sight, a handyman wanted
Map<String, dynamic> _telliExtras({bool hidden = false}) {
  final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
  final name = hidden ? 'telli: the housekeeper hidden, a lead in half days' : 'telli: every kind of offer, wish and day';
  final e = (fixture['homes'] as List).cast<Map<String, dynamic>>().firstWhere((h) => h['name'] == name)['extras'] as Map<String, dynamic>;
  e['provider'] = {...e['provider'] as Map<String, dynamic>, 'name': 'Kristiina Tammekivi-Lepasaar'};
  final wishes = (e['requests'] as List).cast<Map<String, dynamic>>();
  if (wishes.isNotEmpty) e['requests'] = [{...wishes.first, 'serviceName': 'Akende ja rõduklaaside põhjalik pesu'}, ...wishes.skip(1)];
  return e;
}

/// A text as found on the screen: a button draws its sum with a no-break space before „€“ ([goLabel])
Finder _shown(String text) => find.text(text).evaluate().isEmpty ? find.text(goLabel(text)) : find.text(text);

/// Telli from Kodu's dock, then the rows or links named, in turn
Future<void> _telli(WidgetTester tester, AppState s, List<String> taps, {bool tab = true}) async {
  if (tab) {
    await tester.tap(find.text(s.t('home.tabServices')).last);
    await tester.pumpAndSettle();
  }
  for (final text in taps) {
    await tester.ensureVisible(_shown(text).last);
    await tester.pumpAndSettle();
    await tester.tap(_shown(text).last);
    await tester.pumpAndSettle();
  }
}

/// The first day a Telli form takes: a .p-day draws its letter and number, not its label
Future<void> _telliDay(WidgetTester tester, HomeView v, String open) async {
  // .first: in Spanish tomorrow and the morning are both „Mañana“, and the days come before the time
  final day = find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine(v.telliSoonDays(open).first.iso, false)).first;
  await tester.ensureVisible(day);
  await tester.pumpAndSettle();
  await tester.tap(day);
  await tester.pumpAndSettle();
}

Future<void> _upkeepErr(WidgetTester tester, AppState s, {bool form = false}) async {
  await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
  Future<void> tap(String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  if (form) {
    await tap(s.t('home.fromList'));
    await tap(s.t('home.addOwn'));
    await tester.enterText(find.byType(TextField), 'Saunaahju kivide vahetus ja korstna puhastus');
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.ensureVisible(find.byType(PGo));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PGo));
    await tester.pumpAndSettle();
  } else {
    await tap('Ventilatsiooni filtrid');
    await tap(s.t('home.otherDate'));
    await tap(s.t('home.doneWord'));
  }
  expect(find.text(s.t('home.errMany')), findsOneWidget);
}

/// The server's 200 to a note on the visit done (functions/haldus.js:6646)
const _noteSent = {
  'id': 'n1',
  'serviceId': 'cleaning-note',
  'category': 'cleaning',
  'kind': 'question',
  'status': 'requested',
  'serviceName': 'Sõnum koduhoidjale',
  'note': '[2. detsember 2026] Aitäh, kõik oli hea. Järgmine kord palun ka rõdu.',
  'createdAt': '2026-12-11T08:00:00.000Z',
  'messages': <Object>[],
};
/// A visit done with a short line: „Tagasiside“ can stand beside it
const _homeDoneShort = {
  'id': 'b00',
  'status': 'completed',
  'scheduledAt': '2026-11-18T08:00:00.000Z',
  'kind': 'regular',
  'price': '60 €',
};
const _waitingIssue = {'id': 'r1', 'type': 'issue', 'kind': 'issue', 'status': 'requested', 'serviceName': 'Köögikraan tilgub ööpäevaringselt'};
const _offer = {
  'id': 'r2',
  'type': 'visit',
  'kind': 'visit',
  'status': 'requested',
  'category': 'cleaning',
  'serviceName': 'Akende ja rõduklaaside põhjalik pesu',
  'providerName': 'Kristiina Tammekivi-Lepasaar',
  'createdAt': '2026-12-08T09:00:00.000Z',
  'proposal': {'startAt': '2027-01-13T09:00:00.000Z', 'price': '145,50 €'},
  'messages': [
    {'id': 'm1', 'by': 'client', 'name': 'Kristiina Tammekivi-Lepasaar', 'text': 'Kas järgmisel nädalal sobib?', 'at': '2026-12-08T09:00:00.000Z'},
    {'id': 'm2', 'by': 'provider', 'name': 'Kristiina Tammekivi-Lepasaar', 'text': 'Pakun 13. jaanuari kell 11.', 'at': '2026-12-10T16:45:00.000Z'},
  ],
};
/// The calm card's body (home.allClearOrderBody)
const _calmBody = 'Kui vajad koristust või remondimeest, ava Telli.';
const _confirmedWish = {
  'id': 'r4',
  'type': 'visit',
  'kind': 'visit',
  'status': 'confirmed',
  'category': 'cleaning',
  'serviceName': 'Akende ja rõduklaaside põhjalik pesu',
  'providerName': 'Kristiina Tammekivi-Lepasaar',
  'createdAt': '2026-12-01T08:00:00.000Z',
  'scheduledAt': '2026-12-18T12:00:00.000Z',
  'price': '145,50 €',
  'access': 'Uksekood 4512, võti on valvelauas fuajees.',
  'messages': [
    {'id': 'm3', 'by': 'client', 'name': 'Kristiina Tammekivi-Lepasaar', 'text': 'Palun ka rõdu klaasid ja aknalauad.', 'at': '2026-12-01T08:00:00.000Z'},
    {'id': 'm4', 'by': 'provider', 'name': 'Kristiina Tammekivi-Lepasaar', 'text': 'Kinnitan 18. detsembri kell 14.', 'at': '2026-12-02T07:30:00.000Z'},
  ],
};
const _newTime = {
  'id': 'r3',
  'type': 'reschedule',
  'status': 'requested',
  'targetBookingId': 'b1',
  'preferredDate': '2027-01-13',
  'preferredTime': '12:00',
};

/// „Muuda aega“ of the next visit from Ajad, a note written and „Saada“ pressed
Future<void> _sendNewTime(WidgetTester tester, AppState s) async {
  await _push(tester, NewTimeScreen(state: s, home: s.home!, booking: _homeVisit, back: 'home.tabCalendar'));
  await tester.enterText(find.byType(TextField), 'Enne kella kümmet ei sobi, palun pärastlõunal.');
  await tester.ensureVisible(find.byType(PGo));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PGo));
  await tester.pumpAndSettle();
}

/// The note on the visit done, from Ajad: written and „Saada sõnum“ pressed
Future<void> _sendNote(WidgetTester tester, AppState s) async {
  await _push(tester, NoteScreen(state: s, home: s.home!, visit: _homeDone, back: 'home.tabCalendar'));
  await tester.enterText(find.byType(TextField), 'Aitäh, kõik oli hea. Järgmine kord palun ka rõdu.');
  await tester.ensureVisible(find.byType(PGo));
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PGo));
  await tester.pumpAndSettle();
}

Future<void> _push(WidgetTester tester, Widget screen) async {
  tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => screen));
  await tester.pumpAndSettle();
}

/// The link sheet's „Kopeeri“ keeps its word whole, as the web's `p-go-2 shrink-0`: „Копировать“ at 320 px never breaks
/// in two. The test font's square letters are wider than Inter, so a word that fits here fits on the phone.
void expectWholeCopy(WidgetTester tester) {
  final copy = find.descendant(of: find.byType(LinkSheet), matching: find.byType(PGo2));
  for (final e in find.descendant(of: copy, matching: find.byType(RichText)).evaluate()) {
    final p = e.renderObject! as RenderParagraph;
    expect(p.size.height, lessThan((p.text.style?.fontSize ?? 14) * 1.8), reason: '${p.text.toPlainText()} is on one line');
  }
}

/// Every PRow's name has room for its longest word, as a flex item's min-content on the web: no word breaks inside
/// The widest unit Text may not break: a word, or the part of one up to and with its hyphen, as drawn
double wordOf(RenderParagraph p) {
  var word = 0.0;
  for (final w in p.text.toPlainText().split(RegExp(r'\s+|(?<=-)'))) {
    final tp = TextPainter(text: TextSpan(text: w, style: p.text.style), textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout();
    word = word > tp.width ? word : tp.width;
    tp.dispose();
  }
  return word;
}

void expectWholeNames(WidgetTester tester) {
  final rows = find.byType(PRow);
  expect(rows, findsWidgets);
  for (final e in rows.evaluate()) {
    final row = e.widget as PRow;
    final text = find.descendant(of: find.byWidget(row), matching: find.text(row.name));
    final p = tester.renderObject<RenderParagraph>(find.descendant(of: text, matching: find.byType(RichText)));
    var word = 0.0;
    for (final w in row.name.split(RegExp(r'\s+'))) {
      final tp = TextPainter(text: TextSpan(text: w, style: p.text.style), textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout();
      word = word > tp.width ? word : tp.width;
      tp.dispose();
    }
    expect(p.constraints.maxWidth, greaterThanOrEqualTo(word - 0.01), reason: '„${row.name}“ keeps its longest word');
  }
}

Future<void> show(WidgetTester tester, Widget app, double width, {double height = 640}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, height * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(app);
  await tester.pump();
}

/// „Muuda aega“: „Saada“ rests until the day or the hour differs from the visit's own, so the 20th is taken
Future<void> pickAnotherDay(WidgetTester tester, AppState state) async {
  await tester.ensureVisible(find.byType(PSelect).first);
  await tester.pumpAndSettle();
  await tester.tap(find.byType(PSelect).first);
  await tester.pumpAndSettle();
  await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text('20')).last);
  await tester.tap(find.text(state.t('desk.doneClose')));
  await tester.pumpAndSettle();
}

void main() {
  for (final width in [320.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final entry in screens.entries) {
        // Spanish is the longest language on Kodud's screens (its labels and rows); the others ran before it shipped
        if (lang == 'es' && !_spanish.contains(entry.key)) continue;
        testWidgets('no screen overflows at $width px in $lang: ${entry.key}', (tester) async {
          final rig = Rig(
            prefs: {AppState.langKey: lang},
            answer: (req) async => answers[entry.key]?.call(req) ?? json(200, {}),
            identity: FakeIdentity(),
          );
          await show(tester, entry.value(rig.state), width);
          await actions[entry.key]?.call(tester, rig.state);
          await tester.pump();
          // An overflow is reported as an exception: the test fails on it
          expect(tester.takeException(), isNull);
          expectWholeCopy(tester);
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

  testWidgets('a tab opens from its top after another was scrolled down', (tester) async {
    final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {}));
    await show(tester, screens['desk']!(rig.state), 390, height: 300);
    ScrollPosition page() => tester.state<ScrollableState>(find.byType(Scrollable).first).position;
    await tester.tap(find.text('Kodud'));
    await tester.pumpAndSettle();
    page().jumpTo(40);
    await tester.pump();
    await tester.tap(find.text('Tööd'));
    await tester.pumpAndSettle();
    expect(page().maxScrollExtent, greaterThanOrEqualTo(40), reason: 'the tab is long enough to have kept the place');
    expect(page().pixels, 0);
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
    await tester.ensureVisible(find.text('Eesti'));
    await tester.pumpAndSettle();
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
    // Pakett's row (osa 5c) puts it below a 640 px screen
    await tester.ensureVisible(find.text('Logi välja'));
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

    testWidgets('another visit opened while Tehtud saves: „Tagasi tööde juurde“ still goes to Tööd', (tester) async {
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

  group('Kalender', () {
    /// The desk on Tööd against a fake server: GET me answers `me` with the range asked, unless `fail` says no;
    /// a visit save answers `post`
    Future<Rig> onDesk(
      WidgetTester tester,
      Map<String, dynamic> me, {
      FutureOr<http.Response> Function(http.Request req)? post,
      bool Function(http.Request req)? fail,
    }) async {
      final rig = Rig(
        session: Session('k' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        answer: (req) async {
          if (req.url.path.startsWith('/api/haldus/visits')) return post == null ? json(200, {'success': true}) : await post(req);
          if (req.url.path != '/api/haldus/me') return json(200, {'valid': true});
          if (fail?.call(req) ?? false) throw const SocketException('lost');
          return json(200, {...me, 'range': {'from': req.url.queryParameters['from'], 'to': req.url.queryParameters['to']}});
        },
      );
      await show(tester, SukodaApp(state: rig.state), 390, height: 844);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      return rig;
    }

    Finder labelled(String label) => find.byWidgetPredicate((w) => w is Semantics && w.properties.label == label);

    Future<void> tapLabel(WidgetTester tester, String label) async {
      await tester.ensureVisible(labelled(label).first);
      await tester.pumpAndSettle();
      await tester.tap(labelled(label).first);
      await tester.pumpAndSettle();
    }

    Future<void> pick(WidgetTester tester, String select, String option) async {
      await _tapText(tester, select);
      // The list builds only the rows near the chosen one
      final row = find.descendant(of: find.byType(BottomSheet), matching: find.text(option));
      final list = find.descendant(of: find.byType(BottomSheet), matching: find.byType(Scrollable));
      if (row.evaluate().isEmpty) await tester.scrollUntilVisible(row, -200, scrollable: list);
      if (row.evaluate().isEmpty) await tester.scrollUntilVisible(row, 200, scrollable: list);
      await tester.tap(row.first);
      await tester.pumpAndSettle();
    }

    testWidgets('Vaata aegu on the empty day opens this month', (tester) async {
      final rig = await onDesk(tester, deskMe([visit('v3', deskMorning.add(const Duration(days: 1)))]));
      await _tapText(tester, rig.state.t('desk.openCalendar'));
      expect(find.byType(CalendarScreen), findsOneWidget);
      expect(find.text('Detsember 2026'), findsOneWidget);
      expect(find.text('Neljapäev, 10. detsember'), findsNothing, reason: 'no day is chosen');
    });

    testWidgets('a row of tomorrow opens the calendar on that day', (tester) async {
      await onDesk(tester, deskDay());
      await tester.ensureVisible(find.byType(TimeRow).last);
      await tester.tap(find.byType(TimeRow).last);
      await tester.pumpAndSettle();
      expect(find.byType(CalendarScreen), findsOneWidget);
      expect(find.text('Reede, 11. detsember'), findsOneWidget);
    });

    testWidgets('a day shows its visits, a second tap hides them, the arrows change the month', (tester) async {
      final rig = await onDesk(tester, deskDay());
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      await _tapText(tester, '10');
      expect(find.text('Neljapäev, 10. detsember'), findsOneWidget);
      expect(find.text(t('desk.changeTime')), findsNWidgets(3), reason: 'the flowers are a row of their own, as the web\'s dayVisits');
      await _tapText(tester, '10');
      expect(find.text('Neljapäev, 10. detsember'), findsNothing);
      await tapLabel(tester, t('desk.nextMonth'));
      expect(find.text('Jaanuar 2027'), findsOneWidget);
      await tapLabel(tester, t('desk.prevMonth'));
      await tapLabel(tester, t('desk.prevMonth'));
      expect(find.text('November 2026'), findsOneWidget);
    });

    testWidgets('Lisa visiit from a day opens the form on that day and sends it', (tester) async {
      final rig = await onDesk(tester, deskCalendar());
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      await _tapText(tester, '23');
      await _tapText(tester, t('desk.addVisit'));
      expect(find.byType(VisitFormScreen), findsOneWidget);
      expect(find.text('23. detsember'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull, reason: 'a client first, as the web\'s required select');
      await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
      await _tapText(tester, t('desk.save'));
      final sent = rig.calls.lastWhere((c) => c.url.path == '/api/haldus/visits');
      expect(jsonDecode(sent.body), containsPair('date', '2026-12-23'));
      // The web keeps the length it opened with when the client is picked after (haldus.html:2526)
      expect(jsonDecode(sent.body), containsPair('durationMin', 180));
      expect(find.byType(VisitFormScreen), findsNothing);
    });

    testWidgets('Muuda aega keeps a 10:15 start and a 100-minute length', (tester) async {
      final rig = await onDesk(tester, deskCalendar());
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      await _tapText(tester, '24');
      // The day's third visit, by time: 08:00, 10:00, 10:15
      final link = find.text(t('desk.changeTime')).at(2);
      await tester.ensureVisible(link);
      await tester.pumpAndSettle();
      await tester.tap(link);
      await tester.pumpAndSettle();
      expect(find.text(t('desk.visitChange')), findsOneWidget);
      expect(find.text('10:15'), findsOneWidget);
      expect(find.text('100 ${t('desk.minutes')}'), findsOneWidget);
      expect(find.text(t('desk.messageClient')), findsNothing, reason: 'a move does not send it');
      // The pickers hold the visit's own clock and length, as the web's options with its own added
      for (final (select, row) in [('10:15', '10:15'), ('100 ${t('desk.minutes')}', '100 ${t('desk.minutes')}')]) {
        await _tapText(tester, select);
        expect(find.descendant(of: find.byType(BottomSheet), matching: find.text(row)), findsOneWidget);
        await tester.tap(find.descendant(of: find.byType(BottomSheet), matching: find.text(row)));
        await tester.pumpAndSettle();
      }
      await _tapText(tester, t('desk.save'));
      final sent = jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/visits/reschedule').body);
      expect(sent, containsPair('date', '2026-12-24'));
      expect(sent, containsPair('time', '10:15'));
      expect(sent, containsPair('durationMin', 100));
      expect(sent, containsPair('bookingId', 'c4'));
    });

    testWidgets('a new time in the form clears the overlap', (tester) async {
      final rig = await onDesk(tester, deskCalendar(), post: (req) => json(409, _overlap));
      final t = rig.state.t;
      await _tapText(tester, t('desk.addVisit'));
      await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
      await _tapText(tester, t('desk.save'));
      expect(find.text(t('desk.overlap')), findsOneWidget);
      await pick(tester, '10:00', '11:00');
      expect(find.text(t('desk.overlap')), findsNothing);
      expect(find.text(t('desk.saveAnyway')), findsNothing);
    });

    testWidgets('a new hour, length or client clears Salvesta siiski, after an overlap and after an away day', (tester) async {
      var answer = json(409, _overlap);
      final rig = await onDesk(tester, deskCalendar(), post: (req) => jsonDecode(req.body)['force'] == true ? json(200, {'success': true}) : answer);
      final t = rig.state.t;
      Future<void> tickAnyway() async {
        await tester.ensureVisible(find.text(t('desk.saveAnyway')).last);
        await tester.pumpAndSettle();
        await tester.tap(find.text(t('desk.saveAnyway')).last);
        await tester.pumpAndSettle();
      }

      List<Object?> forces() => [for (final c in rig.calls) if (c.url.path == '/api/haldus/visits') jsonDecode(c.body)['force']];
      await _tapText(tester, t('desk.addVisit'));
      await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
      for (final change in <Future<void> Function()>[
        () => pick(tester, '10:00', '11:00'),
        () => pick(tester, '180 ${t('desk.minutes')}', '240 ${t('desk.minutes')}'),
        () => pick(tester, 'Jaan Kask · Tartu mnt 3-1, Tallinn', 'Kristiina Tammekivi-Lepasaar · Vana-Kalamaja tänav 112-45, Põhja-Tallinna linnaosa, Tallinn'),
      ]) {
        for (final away in [false, true]) {
          answer = away ? json(409, {'code': 'AWAY', 'conflicts': [], 'error': 'Eemal'}) : json(409, _overlap);
          await _tapText(tester, t('desk.save'));
          await tickAnyway();
          await change();
          // What she saw is gone with its tick
          expect(find.text(t('desk.saveAnyway')), findsNothing, reason: 'away $away');
          expect(find.text(t('desk.clientAwayDay')), findsNothing);
          await _tapText(tester, t('desk.save'));
          expect(forces().last, isFalse, reason: 'away $away');
          await tester.ensureVisible(find.byType(PBack));
          await tester.pumpAndSettle();
          await tester.tap(find.byType(PBack));
          await tester.pumpAndSettle();
          await _tapText(tester, t('desk.addVisit'));
          await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
        }
      }
    });

    testWidgets('a typed message is not sent once the time is past', (tester) async {
      final rig = await onDesk(tester, deskCalendar());
      final t = rig.state.t;
      await _tapText(tester, t('desk.addVisit'));
      await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
      await tester.enterText(find.byType(TextField).last, 'Tulen hommikul');
      await pick(tester, '10:00', '08:00');
      await _tapText(tester, t('desk.visitDoneAdd'));
      await _tapText(tester, t('desk.save'));
      final sent = jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/visits').body);
      expect(sent, containsPair('customerNote', ''));
      expect(sent, containsPair('completed', true));
    });

    testWidgets('a day with five visits shows three names and +2', (tester) async {
      final rig = await onDesk(tester, deskCalendar());
      await _tapText(tester, rig.state.t('desk.tabCalendar'));
      final eve = labelled('neljapäev, 24. detsember · Jõululaupäev');
      int names(String n) => find.descendant(of: eve, matching: find.text(n)).evaluate().length;
      // By time: Kristiina 08:00, Jaan 10:00, Jaan 10:15, then two more
      expect((names('Kristiina'), names('Jaan')), (1, 2));
      expect(find.descendant(of: eve, matching: find.text('+2')), findsOneWidget);
    });

    testWidgets('a failed Tehtud on a Kalender row says why there', (tester) async {
      final rig = await onDesk(tester, deskDay(), post: (req) => json(500, {'error': {'et': 'Märkimine ei õnnestunud.'}}));
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      await _tapText(tester, '9');
      await tester.ensureVisible(find.widgetWithText(PLink, t('desk.done')));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(PLink, t('desk.done')));
      await tester.pumpAndSettle();
      expect(rig.state.desk!.error, isNotEmpty);
      expect(find.text(rig.state.desk!.error), findsOneWidget);
    });

    testWidgets('Salvesta waits while another action runs', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await onDesk(tester, deskDay(), post: (req) => hold.future);
      final t = rig.state.t;
      // Tööd's „Tehtud“ on yesterday's visit, its answer held
      final done = rig.state.desk!.markDone(rig.state.desk!.booking('v0')!, screen: false);
      await tester.pump();
      expect(rig.state.desk!.busyId, isNotEmpty);
      await _tapText(tester, t('desk.addVisit'));
      await pick(tester, t('desk.pickClient'), 'Jaan Kask · Tartu mnt 3-1, Tallinn');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      hold.complete(json(200, {'success': true}));
      await tester.pumpAndSettle();
      await done;
      expect(rig.state.desk!.busyId, isEmpty);
      await tester.pumpAndSettle();
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNotNull);
    });

    testWidgets('leaving Kalender asks for the usual range again', (tester) async {
      final rig = await onDesk(tester, deskDay());
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      for (var i = 0; i < 5; i++) {
        await tapLabel(tester, t('desk.nextMonth'));
      }
      Map<String, String> asked() => rig.calls.lastWhere((c) => c.url.path == '/api/haldus/me').url.queryParameters;
      expect(asked()['to'], '2027-07-10');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await tester.runAsync(() => rig.state.desk!.load());
      expect(asked(), {'from': '2026-10-01', 'to': '2027-03-20'});
    });

    testWidgets('a past time hides the message and the notice and says Lisa tehtud visiit', (tester) async {
      final rig = await onDesk(tester, deskCalendar());
      final t = rig.state.t;
      await _tapText(tester, t('desk.addVisit'));
      expect(find.text(t('desk.notifyClient')), findsOneWidget);
      await pick(tester, '10:00', '08:00');
      expect(find.text(t('desk.visitDoneAdd')), findsOneWidget);
      expect(find.text(t('desk.messageClient')), findsNothing);
      expect(find.text(t('desk.notifyClient')), findsNothing);
      await pick(tester, '08:00', '10:00');
      expect(find.text(t('desk.addVisit')), findsOneWidget);
      expect(find.text(t('desk.notifyClient')), findsOneWidget);
    });

    testWidgets('an unloaded day says nothing is there only after it is loaded', (tester) async {
      var down = true;
      final rig = await onDesk(tester, deskDay(), fail: (req) => down && req.url.queryParameters['to']!.compareTo('2027-03-20') > 0);
      final t = rig.state.t;
      await _tapText(tester, t('desk.tabCalendar'));
      for (var i = 0; i < 4; i++) {
        await tapLabel(tester, t('desk.nextMonth'));
      }
      expect(find.text('Aprill 2027'), findsOneWidget);
      await _tapText(tester, '15');
      expect(find.text(t('desk.calEmpty')), findsNothing);
      expect(find.text(t('desk.netFail')), findsOneWidget);
      down = false;
      await tapLabel(tester, t('desk.prevMonth'));
      await tapLabel(tester, t('desk.nextMonth'));
      await _tapText(tester, '15');
      expect(find.text(t('desk.calEmpty')), findsOneWidget);
    });

    testWidgets('a screen reader can tap a day and the month arrows', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await onDesk(tester, deskDay());
      final t = rig.state.t;
      bool taps(Finder f) => tester.getSemantics(f).getSemanticsData().hasAction(SemanticsAction.tap);
      await _tapText(tester, t('desk.tabCalendar'));
      expect(taps(find.bySemanticsLabel('neljapäev, 10. detsember')), isTrue);
      expect(taps(find.bySemanticsLabel('neljapäev, 24. detsember · Jõululaupäev')), isTrue);
      expect(taps(find.bySemanticsLabel(t('desk.nextMonth'))), isTrue);
      expect(taps(find.bySemanticsLabel(t('desk.prevMonth'))), isTrue);
      handle.dispose();
    });
  });

  group('Kodud', () {
    /// The desk against a server that keeps deskHomes(): archive ends a home or takes it off her list, resend makes a
    /// link; `gate` holds their answers, `lostEnd` loses the archive's answer after it landed
    Future<Rig> onHomes(WidgetTester tester, {Map<String, dynamic>? me, Completer<void>? gate, bool lostEnd = false}) async {
      final data = me ?? deskHomes();
      var links = 0;
      final rig = Rig(
        session: Session('h' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        answer: (req) async {
          final customers = data['customers'] as List;
          if (req.url.path == '/api/haldus/customers/archive') {
            if (gate != null) await gate.future;
            final c = customers.firstWhere((x) => x['id'] == jsonDecode(req.body)['orderId']) as Map<String, dynamic>;
            if (c['canEditHome'] == true) {
              c['status'] = 'cancelled';
            } else {
              customers.remove(c);
            }
            // Its visits to come are cancelled with it (haldus.js:4928)
            for (final b in data['bookings'] as List) {
              if (b['orderId'] == c['id']) b['status'] = 'cancelled';
            }
            if (lostEnd) throw const SocketException('lost');
            return json(200, {'success': true, 'cancelledVisits': 1});
          }
          if (req.url.path == '/api/haldus/customers/resend-portal') {
            if (gate != null) await gate.future;
            return json(200, {'success': true, 'inviteUrl': 'https://sukoda.app/minu?s=link${++links}'});
          }
          // A home's forms (osa 4d): the schedule is kept with its time of writing, the contacts and the notes as sent
          if (req.url.path == '/api/haldus/schedule' || req.url.path == '/api/haldus/customers/update') {
            if (gate != null) await gate.future;
            final b = jsonDecode(req.body) as Map<String, dynamic>;
            final c = customers.firstWhere((x) => x['id'] == b['orderId']) as Map<String, dynamic>;
            if (req.url.path.endsWith('/schedule')) {
              c['schedule'] = {...b['schedule'] as Map<String, dynamic>, 'updatedAt': '2026-12-10T07:00:00.000Z'};
              return json(200, {'success': true, 'schedule': c['schedule'], 'created': [{}, {}], 'removed': 1, 'notified': true});
            }
            for (final k in ['contacts', 'providerNotes']) {
              if (b.containsKey(k)) c[k] = b[k];
            }
            return json(200, {'success': true, 'customer': c});
          }
          // Kodu rütm and Eemalolek (osa 4e), as applyMaintenanceAction and addAwayPeriod answer
          if (req.url.path.startsWith('/api/haldus/customers/maintenance') || req.url.path.startsWith('/api/haldus/customers/away')) {
            if (gate != null) await gate.future;
            final b = jsonDecode(req.body) as Map<String, dynamic>;
            final c = customers.where((x) => x['id'] == b['orderId']).firstOrNull as Map<String, dynamic>?;
            // A home that left her list (haldus.js accessOrder, ERR.client)
            if (c == null) return json(404, {'error': {'et': 'Klienti ei leitud', 'en': 'Client not found.'}});
            if (req.url.path.endsWith('/away')) {
              final p = {'id': 'p1', 'from': b['from'], 'to': b['to'], 'note': b['note'], 'createdBy': 'provider'};
              c['awayPeriods'] = [...c['awayPeriods'] as List, p];
              return json(200, {'success': true, 'period': p, 'cancelled': [{}], 'kept': []});
            }
            if (req.url.path.endsWith('/remove')) {
              c['awayPeriods'] = [for (final p in c['awayPeriods'] as List) if (p['id'] != b['periodId']) p];
              return json(200, {'success': true, 'restored': 1, 'created': 0, 'awayPeriods': c['awayPeriods']});
            }
            final items = [for (final x in c['maintenance'] as List) Map<String, dynamic>.of(x as Map<String, dynamic>)];
            final it = items.where((x) => x['id'] == b['itemId']).firstOrNull;
            switch (b['action']) {
              case 'done':
                it!.addAll({'lastDoneAt': '2026-12-10', 'lastDoneBy': 'provider', 'nextDueAt': '2027-06-10', 'state': 'ok'});
              case 'update':
                it!['doneBy'] = b['doneBy'];
              case 'remove':
                items.remove(it);
              default:
                items.add({'id': 'n${items.length}', 'catalogId': b['catalogId'], 'name': b['name'] ?? b['catalogId'], 'intervalMonths': b['intervalMonths'] ?? 6,
                  'nextDueAt': '2026-12-10', 'state': 'due', 'doneBy': 'provider'});
            }
            c['maintenance'] = items;
            return json(200, {'success': true, 'maintenance': items, 'notified': b['action'] == 'done'});
          }
          if (req.url.path != '/api/haldus/me') return json(200, {'valid': true});
          return json(200, {...data, 'range': {'from': req.url.queryParameters['from'], 'to': req.url.queryParameters['to']}});
        },
      );
      await show(tester, SukodaApp(state: rig.state), 390, height: 844);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      await _tapText(tester, rig.state.t('desk.tabHomes'));
      return rig;
    }

    Future<void> back(WidgetTester tester) async {
      await tester.ensureVisible(find.byType(PBack).last);
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PBack).last);
      await tester.pumpAndSettle();
    }

    Finder eyebrow(String text) => find.byWidgetPredicate((w) => w is Eyebrow && w.text == text);

    Future<void> openCard(WidgetTester tester, String name) async {
      await _tapText(tester, name);
      expect(find.byType(HomeScreen), findsOneWidget);
    }

    testWidgets('the search keeps the homes whose name or address matches and says when none do', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text('Mari Mets'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '  KADAKA ');
      await tester.pump();
      expect(find.text('Mari Mets'), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsNothing);
      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.pump();
      expect(find.text(t('desk.homesNoMatch')), findsOneWidget);
      // The row's second line: the next visit, then the away days within 14 days
      await tester.enterText(find.byType(TextField), '');
      await tester.pump();
      expect(find.text('Täna 10:00 · Eemal 13. detsember – 20. detsember'), findsOneWidget);
      expect(find.text('Koostöö lõppenud'), findsOneWidget);
    });

    testWidgets('a row opens the card with the blocks of that home', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      for (final text in [
        'kristiina.tammekivi-lepasaar@example.test',
        '+372 5555 1234',
        t('desk.sizeMed'),
        t('desk.clientActive'),
        'Kass Miisu, palun ära lase teda välja',
        factsLine('Iga 2 nädala tagant, teisipäev kell 10:00 · 180 min · 65 €'),
        'Akende pesu mõlemalt poolt koos raamidega, Vaipade süvapuhastus',
        '13. detsember 2026 – 20. detsember 2026',
        'kristiina.tammekivi-lepasaar@example.test, Jaan-Eerik Tammekivi-Lepasaar',
        'Võti on naabri juures, kolmas korrus vasakul. Koer on rahulik.',
        'November 2026',
        '130,00 €',
        '10. november · Koristus · 65 €',
        'Täna',
        t('desk.sendAppLink'),
        t('desk.endClient'),
      ]) {
        expect(find.text(text), findsWidgets, reason: text);
      }
      // The visits to come are named by their day, with their links, and not by the home they are in
      expect(find.text(t('desk.changeTime')), findsWidgets);
      expect(find.descendant(of: find.byType(DayRow), matching: find.textContaining('Kristiina')), findsNothing);
      // A fact sits in the middle of its row and a profile row at its top, as the web's p-line is-static and is-top
      const email = 'kristiina.tammekivi-lepasaar@example.test';
      expect(tester.getCenter(find.text(t('desk.sizeLabel'))).dy, closeTo(tester.getCenter(find.text('3 tuba')).dy, 0.5));
      // An address too long for its half goes under the label whole
      expect(tester.getTopLeft(find.text(email)).dy, greaterThan(tester.getBottomLeft(find.text(t('desk.emailLabel'))).dy));
      expect(tester.getTopLeft(find.text(email)).dx, closeTo(tester.getTopLeft(find.text(t('desk.emailLabel'))).dx, 0.5));
      expect(tester.getTopLeft(find.text(t('desk.flowerPreference')).first).dy, closeTo(tester.getTopLeft(find.text('Valged tulbid')).dy, 0.5));
      // Lisa visiit and Kopeeri sit at the right edge of their lines, as the web's justify-between
      expect(tester.getTopRight(find.text(t('desk.addVisit'))).dx, closeTo(390 - 17, 0.5));
      await _tapText(tester, t('desk.sendAppLink'));
      expect(tester.getTopRight(find.widgetWithText(PGo2, t('desk.copyWord'))).dx, closeTo(390 - 17 - 1 - 6, 0.5), reason: 'inside the sheet\'s border and padding');
    });

    testWidgets('the door code is never on the card, and a home with only a door code has no Kodu profiil heading', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      expect(find.textContaining('4512#'), findsNothing);
      expect(eyebrow(t('desk.homeProfile')), findsOneWidget);
      await back(tester);
      await openCard(tester, 'Mari Mets');
      expect(find.textContaining('1234'), findsNothing);
      expect(eyebrow(t('desk.homeProfile')), findsNothing);
    });

    testWidgets('a home she does not manage has no rows to change and no resend; an ended home has no Lisa visiit and no end', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Jaan Kask');
      expect(find.text(t('desk.scheduleTitle')), findsNothing);
      expect(find.text(t('desk.contactsTitle')), findsNothing);
      expect(find.text(t('desk.notesTitle')), findsOneWidget);
      expect(find.text(t('desk.sendAppLink')), findsNothing);
      expect(find.text(t('desk.endClient')), findsOneWidget, reason: 'she can leave a home she does not manage');
      expect(find.text(t('desk.addVisit')), findsOneWidget);
      await back(tester);
      await openCard(tester, 'Mari Mets');
      expect(find.text(t('desk.clientEnded')), findsOneWidget);
      expect(find.text(t('desk.scheduleTitle')), findsNothing);
      expect(find.text(t('desk.contactsTitle')), findsOneWidget);
      expect(find.text(t('desk.addVisit')), findsNothing);
      expect(find.text(t('desk.endClient')), findsNothing);
      expect(find.text(t('desk.noUpcoming')), findsOneWidget);
    });

    testWidgets('the resent link is on the card until it closes, and Kopeeri puts it on the clipboard', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.sendAppLink'));
      expect(find.text(t('desk.linkResent', {'email': 'kristiina.tammekivi-lepasaar@example.test'})), findsOneWidget);
      expect(find.text('sukoda.app/minu?s=link1'), findsOneWidget);
      await _tapText(tester, t('desk.copyWord'));
      expect(copied, 'https://sukoda.app/minu?s=link1');
      await back(tester);
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      expect(find.text('sukoda.app/minu?s=link1'), findsNothing);
    });

    testWidgets('ending asks in a dialog, Loobu keeps the home, the yes closes the card once and the list reloads', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.endClient'));
      expect(find.text(t('desk.endClientAsk', {'name': 'Kristiina Tammekivi-Lepasaar'})), findsOneWidget);
      await tester.tap(find.text(t('desk.cancel')));
      await tester.pumpAndSettle();
      expect(rig.paths.where((p) => p.endsWith('/archive')), isEmpty);
      await _tapText(tester, t('desk.endClient'));
      await tester.tap(find.text(t('desk.endClient')).last);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths.where((p) => p.endsWith('/archive')), hasLength(1));
      expect(find.byType(HomeScreen), findsNothing);
      expect(find.byType(HomesView), findsOneWidget, reason: 'one pop: back on Kodud, not out of the desk');
      expect(find.text(t('desk.clientEndedToast')), findsOneWidget);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.textContaining('Koostöö lõppenud'), findsNWidgets(2));
    });

    testWidgets('a lost answer on ending that landed closes the card and says it', (tester) async {
      final rig = await onHomes(tester, lostEnd: true);
      final t = rig.state.t;
      await openCard(tester, 'Jaan Kask');
      await _tapText(tester, t('desk.endClient'));
      await tester.tap(find.text(t('desk.endClient')).last);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsNothing);
      expect(find.text(t('desk.clientEndedToast')), findsOneWidget);
      expect(find.text('Jaan Kask'), findsNothing, reason: 'a home she did not manage leaves her list');
    });

    testWidgets('ending and resending lock the rows, Lisa visiit and back', (tester) async {
      final gate = Completer<void>();
      final rig = await onHomes(tester, gate: gate);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.sendAppLink'));
      expect(find.text(t('desk.sending')), findsOneWidget);
      PLink link(String label) => tester.widget<PLink>(find.widgetWithText(PLink, label).first);
      expect(link(t('desk.addVisit')).onPressed, isNull);
      expect(link(t('desk.changeTime')).onPressed, isNull);
      expect(link(t('desk.endClient')).onPressed, isNull);
      // The rows of the forms rest too, with their arrows, as Lisa visiit dims
      await tester.ensureVisible(find.text(t('desk.scheduleTitle')));
      await tester.tap(find.text(t('desk.scheduleTitle')));
      await tester.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsNothing);
      final arrows = find.byWidgetPredicate((w) => w is Icon24 && w.svg == Icons24.chevRight);
      expect(find.descendant(of: find.byType(HomeScreen), matching: arrows), findsNWidgets(5));
      // A screen reader hears a button that is off for now
      final row = find.ancestor(of: find.text(t('desk.scheduleTitle')), matching: find.byWidgetPredicate((w) => w is Semantics && w.properties.button == true));
      expect(tester.widget<Semantics>(row.first).properties.enabled, isFalse);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(link(t('desk.endClient')).onPressed, isNotNull);
    });

    testWidgets('ending locks back until its answer', (tester) async {
      final hold = Completer<void>();
      final rig = await onHomes(tester, gate: hold);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.endClient'));
      await tester.tap(find.text(t('desk.endClient')).last);
      await tester.pump();
      expect(tester.widget<PLink>(find.widgetWithText(PLink, t('desk.addVisit'))).onPressed, isNull);
      expect(tester.widget<PGo2>(find.widgetWithText(PGo2, t('desk.sendAppLink'))).onPressed, isNull);
      // Back waits for the answer, as the web's detail.saving: the phone's back and the back link
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
      await tester.ensureVisible(find.byType(PBack));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
      hold.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsNothing);
      expect(rig.paths.where((p) => p.endsWith('/archive')), hasLength(1));
    });

    testWidgets('the card under an open form stays read only when its home is gone, and closes when it is on top', (tester) async {
      final me = deskHomes();
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.addVisit'));
      expect(find.byType(VisitFormScreen), findsOneWidget);
      // Back on the form says the home's name, as the web's formBack
      expect(find.widgetWithText(PBack, 'Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      (me['customers'] as List).removeWhere((c) => c['id'] == 'o1');
      await tester.runAsync(rig.state.desk!.reload);
      await tester.pumpAndSettle();
      expect(find.byType(VisitFormScreen), findsOneWidget, reason: 'the form stays on top');
      // Under the form the card has none of its buttons
      final card = find.byType(HomeScreen, skipOffstage: false);
      for (final label in [t('desk.endClient'), t('desk.addVisit'), t('desk.sendAppLink'), t('desk.changeTime')]) {
        expect(find.descendant(of: card, matching: find.text(label, skipOffstage: false)), findsNothing, reason: label);
      }
      // and its rows no arrow: a form of a home that is gone does not open
      final arrows = find.byWidgetPredicate((w) => w is Icon24 && w.svg == Icons24.chevRight, skipOffstage: false);
      expect(find.descendant(of: card, matching: arrows), findsNothing);
      await back(tester);
      expect(find.byType(HomeScreen), findsNothing);
      expect(find.byType(HomesView), findsOneWidget);
    });

    testWidgets('a home gone under the end dialog closes the card once the dialog is gone', (tester) async {
      final me = deskHomes();
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.endClient'));
      expect(find.byType(Dialog), findsOneWidget);
      (me['customers'] as List).removeWhere((c) => c['id'] == 'o1');
      await tester.runAsync(rig.state.desk!.reload);
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsOneWidget, reason: 'the dialog stays until she answers it');
      await tester.tap(find.text(t('desk.cancel')));
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsNothing);
    });

    testWidgets('Muuda aega on the card goes back to the home\'s name', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.changeTime'));
      expect(find.byType(VisitFormScreen), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsWidgets);
      expect(find.text(t('desk.tabHomes')), findsNothing);
    });

    testWidgets('Korduv graafik opens from its row, saves every field changed, and goes back to the card with the toast', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.scheduleTitle'));
      expect(find.byType(ScheduleScreen), findsOneWidget);
      // The back link is the home's name, and the preview says the saved rule
      expect(find.widgetWithText(PBack, 'Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text('Üle nädala teisipäeval kell 10:00, esimene visiit 8. detsember. Ajad tekivad 45 päeva ette.'), findsOneWidget);
      expect(eyebrow(t('desk.cleanPriceOpt')), findsOneWidget);
      // How often, from which day, at what time, how long and the price
      await _tapText(tester, t('desk.schedTwo'));
      await _tapText(tester, t('desk.schedMonthSame'));
      await tester.tap(find.byType(PSelect).at(1));
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      await tester.tap(find.descendant(of: dialog, matching: find.text('22')).first);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
      await _tapText(tester, '10:00');
      await _tapText(tester, '10:30');
      await _tapText(tester, '180 ${t('desk.minutes')}');
      await _tapText(tester, '240 ${t('desk.minutes')}');
      await tester.enterText(find.byType(TextField), '70 €');
      await tester.pump();
      expect(find.textContaining('Iga kuu 4. teisipäev kell 10:30'), findsOneWidget);
      await tester.ensureVisible(find.byType(PGo));
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsNothing);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text('Graafik on salvestatud. Uusi visiite: 2, eemaldatud: 1. Klient sai teate.'), findsOneWidget);
      final body = jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/schedule').body);
      expect(body, {
        'orderId': 'o1',
        'schedule': {'active': true, 'frequency': 'monthly', 'anchorDate': '2026-12-22', 'time': '10:30', 'durationMin': 240, 'price': '70 €'},
        'notify': true,
      });
      // The card says the rule the answer brought, at once
      expect(find.text(factsLine(rig.state.desk!.view.scheduleLabel(body['schedule']))), findsOneWidget);
      expect(find.textContaining(factsLine('240 min · 70 €')), findsOneWidget);
    });

    testWidgets('a home whose price is SUKODA\'s has no price field on its schedule', (tester) async {
      final me = deskHomes();
      (me['customers'] as List<Map<String, dynamic>>).first['ownHome'] = false;
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.scheduleTitle'));
      expect(eyebrow(t('desk.rhythmLabel')), findsOneWidget);
      expect(eyebrow(t('desk.cleanPriceOpt')), findsNothing);
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets('a form left with back saves nothing and opens again from what is saved', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.scheduleTitle'));
      await _tapText(tester, t('desk.scheduleActive'));
      expect(eyebrow(t('desk.rhythmLabel')), findsNothing, reason: 'off hides the rule');
      await back(tester);
      await _tapText(tester, t('desk.scheduleTitle'));
      expect(eyebrow(t('desk.rhythmLabel')), findsOneWidget);
      expect(rig.paths.where((p) => p.endsWith('/schedule')), isEmpty);
    });

    testWidgets('Kes saab teated adds and removes rows, sends the filled ones, and the card names them', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.contactsTitle'));
      expect(find.byType(ContactsScreen), findsOneWidget);
      expect(find.text('(${t('desk.clientWord')})', findRichText: true), findsNothing);
      expect(find.textContaining('kristiina.tammekivi-lepasaar@example.test', findRichText: true), findsOneWidget);
      final saved = find.byType(TextField).evaluate().length;
      // Teavita ends at its word: a tap just beside Eemalda changes nothing
      final remove = find.widgetWithText(PLink, t('desk.remove')).first;
      await tester.ensureVisible(remove);
      await tester.pumpAndSettle();
      await tester.tapAt(tester.getCenter(remove) - Offset(tester.getSize(remove).width / 2 + 24, 0));
      await tester.pump();
      expect(tester.widget<PCheck>(find.byType(PCheck).first).value, isTrue);
      expect(find.byType(TextField).evaluate().length, saved);
      await _tapText(tester, t('desk.addRow'));
      await _tapText(tester, t('desk.addRow'));
      await _tapText(tester, t('desk.addRow'));
      expect(find.byType(TextField).evaluate().length, saved + 6);
      // Jaan-Eerik gets no notices; the first new row has an e-mail, the last a name only
      await tester.tap(find.byType(PCheck).first);
      await tester.enterText(find.byType(TextField).at(saved + 1), 'uus@example.test');
      await tester.enterText(find.byType(TextField).at(saved + 4), 'Ilma Postita');
      // The middle one is taken off: the row under it moves up with its text
      await tester.ensureVisible(find.widgetWithText(PLink, t('desk.remove')).at(2));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(PLink, t('desk.remove')).at(2));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(find.byType(TextField).at(saved + 2)).controller!.text, 'Ilma Postita');
      await tester.ensureVisible(find.byType(PGo));
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text(t('desk.saved')), findsOneWidget);
      final body = jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/customers/update').body);
      expect(body['contacts'], [
        {'name': 'Jaan-Eerik Tammekivi-Lepasaar', 'email': 'jaan@example.test', 'notify': false},
        {'name': '', 'email': 'uus@example.test', 'phone': '', 'notify': true},
        {'name': 'Ilma Postita', 'email': '', 'phone': '', 'notify': true},
      ]);
      expect(find.textContaining('Ilma Postita'), findsOneWidget);
    });

    testWidgets('Märkmed saves the text, an empty one too, and a home she does not manage keeps its own', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Jaan Kask');
      await _tapText(tester, t('desk.notesTitle'));
      expect(find.byType(NotesScreen), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Kood on postkastis');
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text('Kood on postkastis'), findsOneWidget);
      await _tapText(tester, t('desk.notesTitle'));
      await tester.enterText(find.byType(TextField), '');
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Kood on postkastis'), findsNothing);
      expect(rig.calls.where((c) => c.url.path == '/api/haldus/customers/update').map((c) => jsonDecode(c.body)['providerNotes']), ['Kood on postkastis', '']);
    });

    testWidgets('notes longer than 500 characters from the web stay whole when edited', (tester) async {
      final me = deskHomes();
      final long = List.filled(40, 'Võti naabri juures.').join(' ');
      (me['customers'] as List<Map<String, dynamic>>).first['providerNotes'] = long;
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.notesTitle'));
      await tester.enterText(find.byType(TextField), '$long Uus rida.');
      await tester.ensureVisible(find.byType(PGo));
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(long.length, greaterThan(500));
      expect(jsonDecode(rig.calls.lastWhere((c) => c.url.path == '/api/haldus/customers/update').body)['providerNotes'], '$long Uus rida.');
    });

    testWidgets('saving locks back until its answer', (tester) async {
      final gate = Completer<void>();
      final rig = await onHomes(tester, gate: gate);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.notesTitle'));
      await tester.tap(find.byType(PGo));
      await tester.pump();
      expect(find.text(t('desk.savingProfile')), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(NotesScreen), findsOneWidget);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(NotesScreen), findsOneWidget);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(NotesScreen), findsNothing);
      expect(rig.paths.where((p) => p.endsWith('/customers/update')), hasLength(1));
    });

    List<Map<String, dynamic>> bodies(Rig rig, String path) => [
      for (final c in rig.calls)
        if (c.url.path == '/api/haldus/customers/$path') jsonDecode(c.body) as Map<String, dynamic>,
    ];

    testWidgets('Kodu hooldus and Eemalolek open from the card with their arrows and say what the home holds', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      expect(find.byType(RhythmScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text('Tähtaeg möödas · 2. november · iga 6 kuu tagant · viimati 2. mai 2026'), findsOneWidget);
      expect(find.text('Peagi · 20. detsember · iga 2 aasta tagant · viimati 20. september 2026 (klient)'), findsOneWidget);
      // The dot is the server's state: past its day, soon, later
      final dots = find.byWidgetPredicate((w) => w is Container && w.decoration is BoxDecoration && (w.decoration! as BoxDecoration).shape == BoxShape.circle);
      expect([for (final d in tester.widgetList<Container>(dots)) (d.decoration! as BoxDecoration).color], [C.err, C.accent, C.lineStrong]);
      await back(tester);
      await _tapText(tester, t('desk.clientAwayTitle'));
      expect(find.byType(AwayScreen), findsOneWidget);
      expect(find.text('13. detsember 2026 – 20. detsember 2026'), findsOneWidget);
      expect(find.text('kliendi lisatud · Oleme maal vanavanemate juures, võti on naabri juures'), findsOneWidget);
      expect(find.text('6. jaanuar 2027'), findsOneWidget);
    });

    testWidgets('Tehtud täna and Eemalda are on her jobs only, and the switch says who takes the job', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      expect(find.text(t('desk.doneToday')), findsNWidgets(2));
      expect(find.text(t('desk.remove')), findsNWidgets(2));
      expect(find.text(t('desk.giveToClient')), findsNWidgets(2));
      expect(find.text(t('desk.takeOver')), findsOneWidget);
      await _tapText(tester, t('desk.doneToday'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      // The screen stays, the job's last time is today, and the toast says the client was told
      expect(find.byType(RhythmScreen), findsOneWidget);
      expect(find.text('Järgmine 10. juuni 2027 · iga 6 kuu tagant · viimati 10. detsember 2026'), findsOneWidget);
      expect(find.text('Märgitud tehtuks. Klient sai teate.'), findsOneWidget);
      await _tapText(tester, t('desk.takeOver'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text(t('desk.takeOver')), findsNothing);
      expect(bodies(rig, 'maintenance').map((b) => '${b['action']} ${b['itemId']}'), ['done m1', 'update m2']);
    });

    testWidgets('Eemalda asks first: Loobu sends nothing, Eemalda takes the job off', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      // A name started in the own job's field does not take the screen there when the question closes
      await tester.showKeyboard(find.byType(TextField));
      await tester.pumpAndSettle();
      await _tapText(tester, t('desk.remove'));
      expect(find.text(t('desk.removeRowAsk')), findsOneWidget);
      await tester.tap(find.text(t('desk.cancel')));
      await tester.pumpAndSettle();
      expect(bodies(rig, 'maintenance'), isEmpty);
      expect(tester.testTextInput.isVisible, isFalse);
      await _tapText(tester, t('desk.remove'));
      await tester.tap(find.text(t('desk.remove')).last);
      await tester.pumpAndSettle();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(bodies(rig, 'maintenance'), [{'orderId': 'o1', 'action': 'remove', 'itemId': 'm1'}]);
      expect(find.text('Akende pesu mõlemalt poolt koos raamidega'), findsNothing);
    });

    testWidgets('a catalogue job is added from its chip, and an own job from its name, which then empties', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      // The boiler is on the list already; every suggestion is written alike, hers first
      expect(find.text('Boileri ja veesüsteemi kontroll · iga 2 aasta tagant'), findsNothing);
      for (final name in ['Madratsi pööramine · iga 6 kuu tagant', 'Soojuspumba filtrid · iga 3 kuu tagant']) {
        expect(tester.widget<Text>(find.descendant(of: find.widgetWithText(PPill, name), matching: find.byType(Text))).style!.color, C.black);
      }
      await _tapText(tester, 'Madratsi pööramine · iga 6 kuu tagant');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Madratsi pööramine · iga 6 kuu tagant'), findsNothing);
      // Lisa rests until the job has a name
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      await tester.enterText(find.byType(TextField), 'Rõdu');
      await tester.pump();
      await _tapText(tester, 'iga 6 kuu tagant');
      await _tapText(tester, 'kord aastas');
      await tester.ensureVisible(find.byType(PGo2));
      await tester.tap(find.byType(PGo2));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(bodies(rig, 'maintenance'), [
        {'orderId': 'o1', 'action': 'add', 'catalogId': 'mattress'},
        {'orderId': 'o1', 'action': 'add', 'name': 'Rõdu', 'intervalMonths': 12},
      ]);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      // The card's row names the new jobs
      await back(tester);
      expect(find.textContaining('Rõdu'), findsOneWidget);
    });

    testWidgets('Eemalolek: the end\'s calendar starts at the start, Salvesta sends the start as the end and empties the form', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.clientAwayTitle'));
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      Future<DatePickerDialog> open(int at) async {
        await tester.ensureVisible(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        return tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      }

      Future<void> choose(String day) async {
        final dialog = find.byType(DatePickerDialog);
        await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
        await tester.pumpAndSettle();
        await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
        await tester.pumpAndSettle();
      }

      expect((await open(1)).firstDate, DateTime(2026, 12, 10));
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.byType(TextButton)).first);
      await tester.pumpAndSettle();
      expect((await open(0)).firstDate, DateTime(2026, 12, 10));
      await choose('22');
      expect((await open(1)).firstDate, DateTime(2026, 12, 22));
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.byType(TextButton)).first);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Maal');
      await tester.ensureVisible(find.byType(PGo));
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(bodies(rig, 'away'), [{'orderId': 'o1', 'from': '2026-12-22', 'to': '2026-12-22', 'note': 'Maal'}]);
      expect(find.text('Eemalolek on kirjas. Tühistatud visiite: 1. Klient sai teate.'), findsOneWidget);
      expect(find.text('22. detsember 2026'), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
    });

    testWidgets('a button of Kodu hooldus locks back and every other button until its answer, and shows its word', (tester) async {
      final gate = Completer<void>();
      final rig = await onHomes(tester, me: deskRhythm(), gate: gate);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      await tester.tap(find.text(t('desk.doneToday')).first);
      await tester.pump();
      expect(find.text(t('desk.saving')), findsOneWidget);
      expect(tester.widget<PLink>(find.widgetWithText(PLink, t('desk.takeOver'))).onPressed, isNull);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(RhythmScreen), findsOneWidget);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(RhythmScreen), findsOneWidget);
      expect(find.text(t('desk.saving')), findsNothing);
      expect(rig.paths.where((p) => p.endsWith('/customers/maintenance')), hasLength(1));
    });

    testWidgets('an away period is removed after the question, and the card says what is left', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.clientAwayTitle'));
      await _tapText(tester, t('desk.remove'));
      expect(find.text(t('desk.removeAwayAsk')), findsOneWidget);
      await tester.tap(find.text(t('desk.cancel')));
      await tester.pumpAndSettle();
      expect(bodies(rig, 'away/remove'), isEmpty);
      expect(find.text('13. detsember 2026 – 20. detsember 2026'), findsOneWidget);
      await _tapText(tester, t('desk.remove'));
      await tester.tap(find.text(t('desk.remove')).last);
      await tester.pumpAndSettle();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(bodies(rig, 'away/remove'), [{'orderId': 'o1', 'periodId': 'a1'}]);
      expect(find.text('13. detsember 2026 – 20. detsember 2026'), findsNothing);
      expect(find.text('Eemalolek on eemaldatud. Taastatud visiite: 1.'), findsOneWidget);
      await back(tester);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text('6. jaanuar 2027'), findsOneWidget);
    });

    testWidgets('Kodu hooldus keeps the last home seen when it leaves the list, and a button gets the server\'s answer', (tester) async {
      final me = deskRhythm();
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      (me['customers'] as List).removeWhere((c) => c['id'] == 'o1');
      await tester.runAsync(rig.state.desk!.reload);
      await tester.pumpAndSettle();
      expect(find.byType(RhythmScreen), findsOneWidget);
      expect(find.text('Tähtaeg möödas · 2. november · iga 6 kuu tagant · viimati 2. mai 2026'), findsOneWidget);
      await _tapText(tester, t('desk.doneToday'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Klienti ei leitud'), findsOneWidget);
    });

    testWidgets('a home with no rhythm and no away periods says so, and offers the whole catalogue', (tester) async {
      final me = deskRhythm();
      (me['customers'] as List<Map<String, dynamic>>).first.addAll({'maintenance': <Map<String, dynamic>>[], 'awayPeriods': <Map<String, dynamic>>[]});
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.rhythmTitle'));
      expect(find.text(t('desk.rhythmEmpty')), findsOneWidget);
      expect(find.byType(PPill), findsNWidgets((me['maintenanceCatalogue'] as List).length));
      await back(tester);
      await _tapText(tester, t('desk.clientAwayTitle'));
      expect(find.text(t('desk.noAway')), findsOneWidget);
      expect(find.byType(PLink), findsNothing);
    });

    testWidgets('Eemalolek: a start after the end empties the end, whose calendar then starts at the start', (tester) async {
      final rig = await onHomes(tester, me: deskRhythm());
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      await _tapText(tester, t('desk.clientAwayTitle'));
      Future<DatePickerDialog> open(int at) async {
        await tester.ensureVisible(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        return tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      }

      Future<void> choose(String day) async {
        final dialog = find.byType(DatePickerDialog);
        await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
        await tester.pumpAndSettle();
        await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
        await tester.pumpAndSettle();
      }

      await open(1);
      await choose('15');
      expect(tester.widget<PSelect>(find.byType(PSelect).at(1)).value, '15. detsember');
      await open(0);
      await choose('22');
      expect(tester.widget<PSelect>(find.byType(PSelect).at(0)).value, '22. detsember');
      expect(tester.widget<PSelect>(find.byType(PSelect).at(1)).value, '');
      expect((await open(1)).firstDate, DateTime(2026, 12, 22));
    });

    // Each button's word while it runs, and every other control off and heard as off (the web's detail.busy and
    // :disabled, main.css:540)
    for (final (what, word) in [
      ('done', 'desk.saving'),
      ('switch', 'desk.savingProfile'),
      ('remove', 'desk.removing'),
      ('chip', 'desk.adding'),
      ('own', 'desk.adding'),
      ('awayRemove', 'desk.removing'),
      ('awaySave', 'desk.savingProfile'),
    ]) {
      testWidgets('$what shows its word, and every other control rests until its answer', (tester) async {
        final gate = Completer<void>();
        final rig = await onHomes(tester, me: deskRhythm(), gate: gate);
        final t = rig.state.t;
        await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
        await _tapText(tester, t(what.startsWith('away') ? 'desk.clientAwayTitle' : 'desk.rhythmTitle'));
        Future<void> tap(Finder f) async {
          await tester.ensureVisible(f);
          await tester.pumpAndSettle();
          await tester.tap(f);
          await tester.pump(const Duration(milliseconds: 400));
        }

        switch (what) {
          case 'done':
            await tap(find.text(t('desk.doneToday')).first);
          case 'switch':
            await tap(find.text(t('desk.takeOver')));
          case 'remove' || 'awayRemove':
            await tap(find.text(t('desk.remove')).first);
            await tap(find.text(t('desk.remove')).last);
          case 'chip':
            await tap(find.text('Madratsi pööramine · iga 6 kuu tagant'));
          case 'own':
            await tester.enterText(find.byType(TextField), 'Rõdu');
            await tester.pump();
            await tap(find.byType(PGo2));
          default:
            await tap(find.byType(PSelect).first);
            await tester.pumpAndSettle();
            final dialog = find.byType(DatePickerDialog);
            await tester.tap(find.descendant(of: dialog, matching: find.text('22')).first);
            await tester.pumpAndSettle();
            await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
            await tester.pumpAndSettle();
            await tap(find.byType(PGo));
        }
        expect(find.text(t(word)), findsOneWidget);
        for (final w in tester.widgetList<PLink>(find.byType(PLink))) {
          expect(w.onPressed, isNull, reason: w.label);
        }
        for (final w in tester.widgetList<PPill>(find.byType(PPill))) {
          expect(w.onTap, isNull, reason: w.label);
        }
        for (final w in tester.widgetList<PSelect>(find.byType(PSelect))) {
          expect(w.onTap, isNull, reason: w.label);
        }
        for (final w in tester.widgetList<PGo2>(find.byType(PGo2))) {
          expect(w.onPressed, isNull);
        }
        for (final w in tester.widgetList<PGo>(find.byType(PGo))) {
          expect(w.onPressed, isNull);
        }
        // Seen and heard as off: a pill fades as a link does, a link and a field say they are off
        if (!what.startsWith('away')) {
          expect(tester.widget<Opacity>(find.descendant(of: find.byType(PPill).last, matching: find.byType(Opacity))).opacity, 0.45);
        }
        Semantics sem(Finder of) =>
            tester.widget<Semantics>(find.descendant(of: of, matching: find.byWidgetPredicate((w) => w is Semantics && w.properties.button == true)).first);
        expect(sem(find.byType(PLink).first).properties.enabled, isFalse);
        expect(sem(find.byType(PSelect).first).properties.enabled, isFalse);
        gate.complete();
        await tester.runAsync(settle);
        await tester.pumpAndSettle();
        expect(find.text(t(word)), findsNothing);
      });
    }

    testWidgets('the e-mail and the phone open mail and the phone, from anywhere on their row', (tester) async {
      final was = UrlLauncherPlatform.instance;
      final opened = _Launcher();
      UrlLauncherPlatform.instance = opened;
      addTearDown(() => UrlLauncherPlatform.instance = was);
      final handle = tester.ensureSemantics();
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await openCard(tester, 'Kristiina Tammekivi-Lepasaar');
      for (final text in ['kristiina.tammekivi-lepasaar@example.test', '+372 5555 1234']) {
        expect(tester.getSemantics(find.text(text)).getSemanticsData().flagsCollection.isLink, isTrue, reason: text);
      }
      // The labels are at the row's far side from the values: a tap there opens them too
      await tester.tap(find.text(t('desk.emailLabel')));
      await tester.tap(find.text(t('desk.phoneLabel')));
      await tester.pumpAndSettle();
      expect(opened.urls, ['mailto:kristiina.tammekivi-lepasaar@example.test', 'tel:+37255551234']);
      handle.dispose();
    });

    testWidgets('pulling Kodud down reloads it', (tester) async {
      final me = deskHomes();
      final rig = await onHomes(tester, me: me);
      (me['customers'] as List).add({'id': 'o9', 'name': 'Uus Kodu', 'email': '', 'status': 'paid', 'source': 'manual', 'canEditHome': true, 'role': 'cleaning', 'address': 'Uus tn 1'});
      final loads = rig.paths.where((p) => p.startsWith('GET /api/haldus/me')).length;
      await tester.fling(find.text('Kristiina Tammekivi-Lepasaar'), const Offset(0, 400), 1000);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths.where((p) => p.startsWith('GET /api/haldus/me')).length, loads + 1);
      expect(find.text('Uus Kodu'), findsOneWidget);
    });

    testWidgets('the search stays when the dock goes to another view and back', (tester) async {
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await tester.enterText(find.byType(TextField), 'kadaka');
      await tester.pump();
      await _tapText(tester, t('desk.tabToday'));
      await _tapText(tester, t('desk.tabHomes'));
      expect(find.text('Mari Mets'), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsNothing);
    });

    testWidgets('with no homes and no invite link Kodud has no search, no invite row, and Tööd no invite button', (tester) async {
      final me = deskHomes()..['customers'] = [];
      (me['provider'] as Map<String, dynamic>)
        ..remove('inviteUrl')
        ..remove('inviteCode');
      final rig = await onHomes(tester, me: me);
      final t = rig.state.t;
      expect(find.byType(TextField), findsNothing);
      expect(find.text(t('desk.homesEmpty')), findsOneWidget);
      expect(find.text(t('desk.inviteRow')), findsNothing);
      await _tapText(tester, t('desk.tabToday'));
      expect(find.text(t('desk.shareInviteBtn')), findsNothing);
    });

    testWidgets('the invite shows the QR of the link, Jaga copies when the share sheet fails, and Tööd opens it on the first day', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final was = shareSheet;
      final shared = <String>[];
      shareSheet = (url, origin) async {
        shared.add(url);
        return false;
      };
      addTearDown(() => shareSheet = was);
      final rig = await onHomes(tester);
      final t = rig.state.t;
      await _tapText(tester, t('desk.inviteRow'));
      // The code's own data is read from the emulator's screenshot in /verify: qr_flutter keeps it private
      final qr = tester.widget<QrImageView>(find.byType(QrImageView));
      expect(qr.semanticsLabel, t('desk.inviteTitle'));
      expect(qr.errorCorrectionLevel, QrErrorCorrectLevel.M);
      expect(find.text('sukoda.app/k/KRISTIINA-TAMMEKIVI-LEPASAAR-7Q2'), findsOneWidget);
      expect(find.text('KRISTIINA-7Q2'), findsOneWidget);
      expect(find.text(t('desk.tabHomes')), findsOneWidget, reason: 'back names Kodud');
      await _tapText(tester, t('desk.shareLink'));
      expect(shared, ['https://sukoda.app/k/KRISTIINA-TAMMEKIVI-LEPASAAR-7Q2']);
      expect(copied, 'https://sukoda.app/k/KRISTIINA-TAMMEKIVI-LEPASAAR-7Q2');
      expect(find.text(t('desk.copied')), findsOneWidget);

      // The first day: no home yet, the invite from Tööd, and back to Tööd
      final empty = deskHomes()..['customers'] = [];
      final rig2 = await onHomes(tester, me: empty);
      await _tapText(tester, rig2.state.t('desk.tabToday'));
      await _tapText(tester, t('desk.shareInviteBtn'));
      expect(find.byType(InviteScreen), findsOneWidget);
      await _tapText(tester, t('desk.tabToday'));
      expect(find.byType(InviteScreen), findsNothing);
    });
  });

  group('Lisa klient', () {
    /// The desk against a server whose add answers `add`; the extras and the reload answer as the server does
    Future<Rig> onAdd(
      WidgetTester tester, {
      Map<String, dynamic>? me,
      required FutureOr<http.Response> Function(Map<String, dynamic> body, Map<String, dynamic> data) add,
      bool fromToday = false,
    }) async {
      final data = me ?? deskHomes();
      final rig = Rig(
        session: Session('a' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        answer: (req) async {
          if (req.url.path == '/api/haldus/customers') return add(jsonDecode(req.body) as Map<String, dynamic>, data);
          if (req.url.path == '/api/haldus/customers/maintenance') return json(200, {'success': true});
          if (req.url.path != '/api/haldus/me') return json(200, {'valid': true});
          return json(200, data);
        },
      );
      await show(tester, SukodaApp(state: rig.state), 390, height: 844);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      if (!fromToday) await _tapText(tester, rig.state.t('desk.tabHomes'));
      await _tapText(tester, rig.state.t('desk.addClient'));
      expect(find.byType(AddClientScreen), findsOneWidget);
      return rig;
    }

    /// The home the server writes, as createHome answers (haldus.js:3264)
    http.Response added(Map<String, dynamic> body, Map<String, dynamic> data) {
      final c = {'id': 'n1', 'name': body['name'], 'email': '${body['email']}'.trim().toLowerCase(), 'status': 'paid', 'source': 'manual', 'canEditHome': true};
      (data['customers'] as List).add(c);
      return json(200, {'success': true, 'customer': c, 'createdVisits': [], 'welcomeSent': true, 'inviteUrl': 'https://sukoda.ee/minu?token=liis'});
    }

    Future<void> submit(WidgetTester tester) async {
      await tester.tap(find.byType(PGo));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
    }

    testWidgets('Lisa klient opens from Kodud and from the first day on Tööd, and back names where it came from', (tester) async {
      final rig = await onAdd(tester, add: added);
      final t = rig.state.t;
      expect(find.text(t('desk.tabHomes')), findsOneWidget, reason: 'back names Kodud');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(AddClientScreen), findsNothing);

      await onAdd(tester, me: deskHomes()..['customers'] = [], add: added, fromToday: true);
      expect(find.text(t('desk.tabToday')), findsOneWidget, reason: 'back names Tööd');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(AddClientScreen), findsNothing);
      expect(find.text(t('desk.firstClientTitle')), findsOneWidget);
    });

    testWidgets('the fields follow how often: a day for a schedule, a date for one visit, no clock without a fixed time', (tester) async {
      // Window washing is one of her own extras in her country's catalogue
      final me = deskHomes()
        ..['maintenanceCatalogue'] = [
          {'id': 'windows', 'name': 'Akende pesu', 'nameEn': 'Window washing', 'intervalMonths': 6, 'byProvider': true},
        ];
      final rig = await onAdd(tester, me: me, add: added);
      final t = rig.state.t;
      // The labels over the choices are eyebrows, drawn in capitals
      // A cleaner starts every two weeks on Tuesday (her desk works Monday to Friday)
      expect(find.text(t('desk.dayLabel').toUpperCase()), findsOneWidget);
      expect(find.text(t('desk.dateLabel').toUpperCase()), findsNothing);
      expect(find.text(t('desk.timeLabel').toUpperCase()), findsOneWidget);
      expect(find.textContaining('15. detsember'), findsOneWidget, reason: 'the first visit is the next Tuesday');
      await _tapText(tester, t('desk.schedOnce'));
      expect(find.text(t('desk.dayLabel').toUpperCase()), findsNothing);
      expect(find.text(t('desk.dateLabel').toUpperCase()), findsWidgets);
      await _tapText(tester, t('desk.schedFlex'));
      expect(find.text(t('desk.dateLabel').toUpperCase()), findsNothing);
      expect(find.text(t('desk.timeLabel').toUpperCase()), findsNothing);
      expect(find.text(t('desk.visitPriceOpt').toUpperCase()), findsNothing);
      // The extras stay folded until asked for
      expect(find.text(t('desk.svcWindows')), findsNothing);
      await _tapText(tester, t('desk.moreOptions'));
      expect(find.text(t('desk.svcWindows')), findsOneWidget);
      expect(find.text(t('desk.lessOptions')), findsOneWidget);
    });

    testWidgets('a one-off visit on a past day is sent with that day', (tester) async {
      Map<String, dynamic>? sent;
      final rig = await onAdd(tester, add: (body, data) {
        sent = body;
        return added(body, data);
      });
      final t = rig.state.t;
      await _fillClient(tester);
      await _tapText(tester, t('desk.schedOnce'));
      await tester.tap(find.byType(PSelect));
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      await tester.tap(find.descendant(of: dialog, matching: find.text('1')).first);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
      await submit(tester);
      expect((sent?['oneOffVisit'] as Map?)?['date'], '2026-12-01');
    });

    testWidgets('a client with another provider is warned about; a new e-mail takes the warning and its tick away', (tester) async {
      final bodies = <Map<String, dynamic>>[];
      final rig = await onAdd(tester, add: (body, data) {
        bodies.add(body);
        return body['force'] == true || body['email'] != 'aleksandra.konstantinopolskaja@example.test' ? added(body, data) : json(409, _elsewhere);
      });
      final t = rig.state.t;
      await _fillClient(tester);
      await submit(tester);
      expect(find.text(t('desk.clientExists')), findsOneWidget);
      await _tapText(tester, t('desk.forceNew'));
      expect(tester.widget<PCheck>(find.byType(PCheck)).value, isTrue);
      await tester.enterText(find.byType(TextField).at(2), 'liis@example.test');
      await tester.pumpAndSettle();
      expect(find.text(t('desk.clientExists')), findsNothing);
      await submit(tester);
      expect(bodies.map((b) => b['force']), [false, false]);
      expect(find.text(t('desk.addedTitle', {'name': 'Aleksandra Konstantinopolskaja-Rimskaja'})), findsOneWidget);
    });

    testWidgets('the client added: the first visit, the mail, the link to copy, and the home in the list', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final rig = await onAdd(tester, add: added);
      final t = rig.state.t;
      await _fillClient(tester);
      await submit(tester);
      expect(find.text(t('desk.addedTitle', {'name': 'Aleksandra Konstantinopolskaja-Rimskaja'})), findsOneWidget);
      expect(find.text(t('desk.addedMail', {'email': 'aleksandra.konstantinopolskaja@example.test'})), findsOneWidget);
      expect(find.text(t('desk.addedWhen', {'when': rig.state.desk!.view.whenMid('2026-12-15', '10:00')})), findsOneWidget);
      expect(find.byType(TextField), findsNothing, reason: 'the form is gone');
      // A screen reader hears the title once the client is in, as the web moves focus to it
      expect(
        find.byWidgetPredicate((w) => w is Semantics && w.properties.header == true && w.properties.liveRegion == true),
        findsOneWidget,
      );
      await _tapText(tester, t('desk.copyWord'));
      expect(copied, 'https://sukoda.ee/minu?token=liis');
      expect(find.text(t('desk.copied')), findsOneWidget, reason: 'the toast answers on this screen');
      await _tapText(tester, t('desk.doneClose'));
      expect(find.byType(AddClientScreen), findsNothing);
      expect(find.text('Aleksandra Konstantinopolskaja-Rimskaja'), findsOneWidget);
    });

    testWidgets('an answer lost after the home was written says the mail may not have gone out, with no link', (tester) async {
      final rig = await onAdd(tester, add: (body, data) {
        added(body, data);
        return json(500, {'error': 'Internal Server Error'});
      });
      final t = rig.state.t;
      await _fillClient(tester);
      await submit(tester);
      expect(find.text(t('desk.addedTitle', {'name': 'Aleksandra Konstantinopolskaja-Rimskaja'})), findsOneWidget);
      expect(find.text(t('app.clientAddedUnsure')), findsOneWidget);
      expect(find.byType(LinkSheet), findsNothing);
      expect(find.text(t('desk.addedNoMail')), findsNothing);
    });

    testWidgets('a warning below the fold is brought into view, and stays when the add after it fails', (tester) async {
      final rig = await onAdd(tester, add: (body, data) {
        if (body['force'] == true) return json(402, {'error': {'et': 'Paketis saab hallata kuni 5 kodu.', 'en': 'Up to 5 homes.'}});
        return json(409, _elsewhere);
      });
      final t = rig.state.t;
      await _fillClient(tester);
      await submit(tester);
      await tester.pumpAndSettle();
      expect(find.text(t('desk.clientExists')).hitTestable(), findsOneWidget);
      await _tapText(tester, t('desk.forceNew'));
      await submit(tester);
      await tester.pumpAndSettle();
      expect(find.text(t('desk.clientExists')), findsOneWidget, reason: 'the web keeps its warning until the form closes');
      expect(find.text('Paketis saab hallata kuni 5 kodu.').hitTestable(), findsOneWidget);
    });

    testWidgets('while it saves the button says so and back waits for the answer', (tester) async {
      final hold = Completer<void>();
      final rig = await onAdd(tester, add: (body, data) async {
        await hold.future;
        return added(body, data);
      });
      final t = rig.state.t;
      await _fillClient(tester);
      await tester.tap(find.byType(PGo));
      await tester.pump();
      expect(find.text(t('desk.adding')), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(AddClientScreen), findsOneWidget);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(AddClientScreen), findsOneWidget);
      hold.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text(t('desk.doneClose')), findsOneWidget);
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
      await tester.ensureVisible(find.byType(PChoice).first);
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
      await tester.ensureVisible(find.byType(PChoice).at(1));
      await tester.tap(find.byType(PChoice).at(1));
      await tester.pumpAndSettle();
      expect(find.text('Pühapäeval puhkan'), findsNothing);
      await tester.ensureVisible(find.byType(PGo));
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
      await tester.ensureVisible(find.byType(PBack));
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

  group('Konto', () {
    /// The desk on deskMorning with deskKonto() against a server that keeps it: Tööaeg and Minu andmed are written as
    /// sent, an away period moves one visit, a removal answers the live list. `gate` holds their answers.
    Future<Rig> onKonto(WidgetTester tester, {Completer<void>? gate, String? refuse, Map<String, dynamic>? me}) async {
      final data = me ?? deskKonto();
      final provider = data['provider'] as Map<String, dynamic>;
      final rig = Rig(
        session: Session('k' * 40, desk: true),
        clock: TestClock(deskMorning).call,
        answer: (req) async {
          if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
          if (req.url.path == '/api/haldus/me') return json(200, jsonDecode(jsonEncode(data)) as Map<String, dynamic>);
          if (req.method != 'POST') return json(200, {});
          if (gate != null) await gate.future;
          // `refuse`: that save answers „too many“, as the router's rate limit
          if (req.url.path == refuse) return json(429, {'error': 'Too many requests'});
          final b = jsonDecode(req.body) as Map<String, dynamic>;
          switch (req.url.path) {
            case '/api/haldus/availability':
              provider['availability'] = b;
              return json(200, {'success': true, 'availability': b});
            case '/api/haldus/profile':
              provider.addAll(b);
              return json(200, {'success': true});
            case '/api/haldus/away':
              provider['awayPeriods'] = [...provider['awayPeriods'] as List, {'id': 'new', 'from': b['from'], 'to': b['to'], 'note': ''}];
              return json(200, {'success': true, 'moved': 1, 'homes': 1});
            case '/api/haldus/away/remove':
              provider['awayPeriods'] = [for (final p in provider['awayPeriods'] as List) if (p['id'] != b['periodId']) p];
              return json(200, {'success': true, 'awayPeriods': provider['awayPeriods']});
          }
          return json(404, {'error': 'Not found'});
        },
      );
      await show(tester, SukodaApp(state: rig.state), 390, height: 900);
      await tester.runAsync(rig.state.start);
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Konto'));
      await tester.pumpAndSettle();
      rig.calls.clear();
      return rig;
    }

    Future<void> go(WidgetTester tester, String text) async {
      await tester.ensureVisible(find.text(text).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).last);
      await tester.pump();
    }

    /// Opens the select labelled `label` and picks `value` from its sheet
    Future<void> pick(WidgetTester tester, String label, String value) async {
      final select = find.byWidgetPredicate((w) => w is PSelect && w.label == label);
      await tester.ensureVisible(select);
      await tester.pumpAndSettle();
      await tester.tap(select);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: find.byType(BottomSheet), matching: find.text(value)));
      await tester.pumpAndSettle();
    }

    /// The away form's two days, from the calendar of this month
    Future<void> awayDay(WidgetTester tester, int at, String day) async {
      await tester.ensureVisible(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PSelect).at(at));
      await tester.pumpAndSettle();
      final dialog = find.byType(DatePickerDialog);
      await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
      await tester.pumpAndSettle();
    }

    testWidgets('Konto shows her trade, districts, hours and periods; Tööaeg saves every field and Konto shows the new hours', (tester) async {
      final gate = Completer<void>();
      final rig = await onKonto(tester, gate: gate);
      expect(find.text('Koristus · Kristiine, Kesklinn, Nõmme, Mustamäe, Haabersti, Põhja-Tallinn'), findsOneWidget);
      expect(find.text('07:30–19:30'), findsOneWidget);
      expect(find.text('14. dets–16. dets, 28. dets–3. jaan 2027, 20. veebr 2027, 1. apr 2027–12. apr 2027, 15. juuni 2027–31. juuli 2027'),
          findsOneWidget);
      await go(tester, 'Tööaeg');
      await tester.pumpAndSettle();
      // Saturday off, Sunday on
      await tester.tap(find.text('L'));
      await tester.tap(find.text('P'));
      await tester.pump();
      await pick(tester, 'Algus', '09:00');
      await pick(tester, 'Lõpp', '18:30');
      await pick(tester, 'Kuni mitu kodu päevas', '6');
      await pick(tester, 'Mitu päeva ette peab tellima', '16');
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), 'Kesklinn, Nõmme');
      await tester.enterText(fields.at(1), 'Tuba 40 €');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await go(tester, 'Salvesta');
      // While it saves: its word, every control resting, the way back waiting
      expect(find.text('Salvestan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widgetList<PChoice>(find.byType(PChoice)).every((c) => c.onTap == null), isTrue);
      expect(tester.widgetList<PSelect>(find.byType(PSelect)).every((c) => c.onTap == null), isTrue);
      await tester.tap(find.text('Konto').first);
      await tester.pumpAndSettle();
      expect(find.byType(WorkScreen), findsOneWidget, reason: 'the way back waits while it saves');
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/availability']);
      final b = rig.body(0);
      expect({for (final k in ['days', 'hours', 'maxPerDay', 'leadDays', 'districts', 'priceNote']) k: b[k]}, {
        'days': [1, 2, 3, 4, 5, 7],
        'hours': {'start': '09:00', 'end': '18:30'},
        'maxPerDay': 6,
        'leadDays': 16,
        'districts': ['Kesklinn', 'Nõmme'],
        'priceNote': 'Tuba 40 €',
      });
      expect(find.text('Salvestatud'), findsOneWidget);
      await tester.tap(find.text('Konto').first);
      await tester.pumpAndSettle();
      expect(find.byType(WorkScreen), findsNothing);
      // Konto follows the desk: the new hours and districts at once
      expect(find.text('09:00–18:30'), findsOneWidget);
      expect(find.text('Koristus · Kesklinn, Nõmme'), findsOneWidget);
    });

    testWidgets('Puhkus või eemalolek: both days before it sends; saved, the form empties and the period comes; Eemalda takes it off', (tester) async {
      final rig = await onKonto(tester);
      await go(tester, 'Puhkus või eemalolek');
      await tester.pumpAndSettle();
      expect(find.text('14. dets – 16. dets'), findsOneWidget);
      PGo button() => tester.widget<PGo>(find.byType(PGo));
      expect(button().onPressed, isNull);
      for (final (at, day) in [(0, '22'), (1, '23')]) {
        await tester.ensureVisible(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(PSelect).at(at));
        await tester.pumpAndSettle();
        final dialog = find.byType(DatePickerDialog);
        await tester.tap(find.descendant(of: dialog, matching: find.text(day)).first);
        await tester.pumpAndSettle();
        await tester.tap(find.descendant(of: dialog, matching: find.byType(TextButton)).last);
        await tester.pumpAndSettle();
        if (at == 0) expect(button().onPressed, isNull, reason: 'the end too');
      }
      await go(tester, 'Märgi eemalolek');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/away', 'GET /api/haldus/me']);
      expect(rig.body(0), {'from': '2026-12-22', 'to': '2026-12-23'});
      expect(find.text('Eemalolek on kirjas. Visiidid lükkusid edasi ja kliendid said teate.'), findsOneWidget);
      expect(button().onPressed, isNull, reason: 'the form is empty again');
      expect(find.text('22. dets – 23. dets'), findsOneWidget);
      rig.calls.clear();
      await tester.tap(find.text('Eemalda').first);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/away/remove', 'GET /api/haldus/me']);
      expect(find.text('14. dets – 16. dets'), findsNothing);
      expect(find.text('Eemalolek on eemaldatud.'), findsOneWidget);
      expect(find.text('Eemalolek on kirjas. Visiidid lükkusid edasi ja kliendid said teate.'), findsNothing);
    });

    /// Teenused ja hinnad's controls by what a screen reader hears
    Finder svc(String label) => find.bySemanticsLabel(label);
    Finder priceOf(String name) => find.descendant(
        of: find.byWidgetPredicate((w) => w is Semantics && w.properties.label == '$name Hind'), matching: find.byType(TextField));
    Future<void> tapSvc(WidgetTester tester, Finder f) async {
      await tester.ensureVisible(f);
      await tester.pumpAndSettle();
      await tester.tap(f);
      await tester.pumpAndSettle();
    }

    testWidgets('Teenused ja hinnad: the row is a cleaner\'s only', (tester) async {
      final handyman = deskKonto();
      (handyman['provider'] as Map<String, dynamic>)['services'] = ['handyman', 'garden'];
      await onKonto(tester, me: handyman);
      expect(find.text('Teenused ja hinnad'), findsNothing);
      expect(find.text('Tööaeg'), findsOneWidget);
    });

    testWidgets('Teenused ja hinnad: every control through the screen, and what it sends', (tester) async {
      final rig = await onKonto(tester, me: deskServices());
      await go(tester, 'Teenused ja hinnad');
      await tester.pumpAndSettle();
      // „Salvesta“ is under the thumb at once, below a list that runs past the screen (the web's .p-order-bar)
      expect(tester.getRect(find.byType(PGo)).bottom, lessThanOrEqualTo(900));
      expect(tester.getRect(find.text('+ Lisa teenus')).top, greaterThan(900));
      // Koristus first and without „Hinnas sees“, as flowers; the rest in the web's order with their box
      expect(svc('Koristus: Hinnas sees'), findsNothing);
      expect(svc('Värsked lilled: Hinnas sees'), findsNothing);
      expect(tester.getTopLeft(find.text('Koristus')).dy, lessThan(tester.getTopLeft(find.text('Aknad ja rõdu')).dy));
      // A catalogue field's hint is its guide price, an own row's the web's placeholder
      expect(tester.widget<TextField>(priceOf('Süvapuhastus')).decoration!.hintText, '89 €');
      expect(tester.widget<TextField>(priceOf('Kardinate pesemine ja triikimine kevadel')).decoration!.hintText, '20 €');
      // Linens and Taimede kastmine are ticked: no price field; a typed price stays in the form
      expect(priceOf('Voodipesu vahetus'), findsNothing);
      expect(priceOf('Taimede kastmine'), findsNothing);
      await tester.enterText(priceOf('Aknad ja rõdu'), '50 €');
      await tapSvc(tester, svc('Aknad ja rõdu: Hinnas sees'));
      expect(priceOf('Aknad ja rõdu'), findsNothing);
      await tapSvc(tester, svc('Aknad ja rõdu: Hinnas sees'));
      expect(tester.widget<TextField>(priceOf('Aknad ja rõdu')).controller!.text, '50 €');
      await tapSvc(tester, svc('Voodipesu vahetus: Hinnas sees'));
      await tester.enterText(priceOf('Voodipesu vahetus'), '22 €');
      // A row off, and on again from the choice: it goes last, the choice closes; the button closes it too
      await tapSvc(tester, svc('Eemalda Süvapuhastus'));
      expect(find.text('Süvapuhastus'), findsNothing);
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      expect(find.text('nimi ja hind'), findsOneWidget);
      expect(find.byWidgetPredicate((w) => w is PRow && w.name == 'Vaibad' && w.side == 'hind kokkuleppel'), findsOneWidget);
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      expect(find.text('nimi ja hind'), findsNothing);
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      await go(tester, 'Vaibad');
      await tester.pumpAndSettle();
      expect(find.text('nimi ja hind'), findsNothing);
      expect(svc('Vaibad: Hinnas sees'), findsOneWidget);
      // Taken off and put back, a row shows the price typed before, as the web keeps it in the form
      await tapSvc(tester, svc('Eemalda Aknad ja rõdu'));
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      await go(tester, 'Aknad ja rõdu');
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(priceOf('Aknad ja rõdu')).controller!.text, '50 €');
      // An own service: an empty row with the cursor in its name
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      await go(tester, 'Oma teenus');
      await tester.pumpAndSettle();
      final name = find.byWidgetPredicate((w) => w is TextField && w.maxLength == 60 && w.controller!.text.isEmpty);
      expect(tester.widget<TextField>(name).focusNode!.hasFocus, isTrue);
      await tester.enterText(name, 'Kardinad');
      await tester.pump();
      await tester.enterText(priceOf('Kardinad'), '10 €');
      // Ticked and unticked, an own row's price comes back as typed: each field keeps its own words
      await tapSvc(tester, svc('Kardinate pesemine ja triikimine kevadel: Hinnas sees'));
      expect(priceOf('Kardinate pesemine ja triikimine kevadel'), findsNothing);
      await tapSvc(tester, svc('Kardinate pesemine ja triikimine kevadel: Hinnas sees'));
      expect(tester.widget<TextField>(priceOf('Kardinate pesemine ja triikimine kevadel')).controller!.text, '35 €');
      // The middle row goes: the rows after it keep their words, and the name being typed keeps its keyboard
      final kardinad = find.byWidgetPredicate((w) => w is TextField && w.maxLength == 60 && w.controller!.text == 'Kardinad');
      await tester.showKeyboard(kardinad);
      await tapSvc(tester, svc('Eemalda Taimede kastmine'));
      expect(find.text('Taimede kastmine'), findsNothing);
      expect(tester.widget<TextField>(kardinad).focusNode!.hasFocus, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(tester.widget<TextField>(priceOf('Kardinad')).controller!.text, '10 €');
      // One more, left without a name: it stays out of what is sent
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      await go(tester, 'Oma teenus');
      await tester.pumpAndSettle();
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await go(tester, 'Salvesta');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      final b = jsonDecode(rig.calls.singleWhere((c) => c.method == 'POST').body) as Map<String, dynamic>;
      expect(b['offeredExtras'], ['fridge-oven', 'appliance-care', 'linens', 'ironing', 'away-care', 'flowers', 'extra-clean', 'rugs', 'windows']);
      expect(b['includedExtras'], <String>[]);
      expect(b['extraPrices'], {'windows': '50 €', 'away-care': '15 € visiit', 'extra-clean': '140 €', 'linens': '22 €'});
      expect([for (final o in b['ownServices'] as List) (o['name'], o['price'], o['included'])], [
        ('Kardinate pesemine ja triikimine kevadel', '35 €', false),
        ('Kardinad', '10 €', null),
      ]);
      // Tööaeg's fields go as saved
      expect(b['hours'], {'start': '07:30', 'end': '19:30'});
      expect(find.text('Salvestatud'), findsOneWidget);
      // The toast sits above the bar, not over „Salvesta“
      expect(tester.getRect(find.text('Salvestatud')).bottom, lessThan(tester.getRect(find.byType(PGo)).top));
    });

    testWidgets('Teenused ja hinnad: every row off says what to do, the error stays right above „Salvesta“', (tester) async {
      final me = deskServices();
      final av = (me['provider'] as Map<String, dynamic>)['availability'] as Map<String, dynamic>;
      av['offeredExtras'] = ['windows'];
      av['ownServices'] = [
        {'id': 'own-aa11bb22', 'name': 'Taimede kastmine', 'price': ''},
      ];
      await onKonto(tester, me: me, refuse: '/api/haldus/availability');
      await go(tester, 'Teenused ja hinnad');
      await tester.pumpAndSettle();
      await tapSvc(tester, svc('Eemalda Aknad ja rõdu'));
      // An own service is still offered
      expect(find.textContaining('Lisa teenused, mida pakud'), findsNothing);
      await tapSvc(tester, svc('Eemalda Taimede kastmine'));
      expect(find.textContaining('Lisa teenused, mida pakud'), findsOneWidget);
      await go(tester, 'Salvesta');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      const err = 'Liiga palju katseid. Proovi mõne minuti pärast uuesti.';
      expect(find.text(err), findsOneWidget);
      expect(tester.getRect(find.text(err)).bottom, lessThanOrEqualTo(tester.getRect(find.byType(PGo)).top));
      expect(find.textContaining('Lisa teenused, mida pakud'), findsOneWidget);
    });

    testWidgets('Teenused ja hinnad: while it saves the button says so, every row, box, field and the choice rest, the way back waits', (tester) async {
      final gate = Completer<void>();
      await onKonto(tester, me: deskServices(), gate: gate);
      await go(tester, 'Teenused ja hinnad');
      await tester.pumpAndSettle();
      await go(tester, '+ Lisa teenus');
      await tester.pumpAndSettle();
      await go(tester, 'Salvesta');
      await tester.pump();
      expect(find.text('Salvestan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      for (final row in ['Oma teenus', 'Vaibad', 'Pesupesemine']) {
        expect(tester.widget<PRow>(find.byWidgetPredicate((w) => w is PRow && w.name == row)).onTap, isNull, reason: row);
      }
      for (final label in ['Eemalda Aknad ja rõdu', 'Eemalda Taimede kastmine']) {
        expect(tester.getSemantics(svc(label)), isSemantics(isButton: true, hasEnabledState: true, isEnabled: false), reason: label);
      }
      for (final label in ['Aknad ja rõdu: Hinnas sees', 'Taimede kastmine: Hinnas sees']) {
        expect(tester.getSemantics(svc(label)), isSemantics(hasCheckedState: true, hasEnabledState: true, isEnabled: false), reason: label);
      }
      // What is typed now would not be in the save
      expect(tester.widget<TextField>(priceOf('Aknad ja rõdu')).readOnly, isTrue);
      expect(tester.widget<TextField>(find.byWidgetPredicate((w) => w is TextField && w.maxLength == 60).first).readOnly, isTrue);
      await tester.ensureVisible(svc('Aknad ja rõdu: Hinnas sees'));
      await tester.pumpAndSettle();
      await tester.tap(svc('Aknad ja rõdu: Hinnas sees'));
      await tester.pump();
      expect(priceOf('Aknad ja rõdu'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.text('Salvestan…'), findsOneWidget);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Salvesta'), findsOneWidget);
      expect(tester.widget<TextField>(priceOf('Aknad ja rõdu')).readOnly, isFalse);
    });

    testWidgets('Teenused ja hinnad on a narrow phone: the field goes under the name, and a box or a block that goes keeps the keyboard', (tester) async {
      final me = deskServices();
      final av = (me['provider'] as Map<String, dynamic>)['availability'] as Map<String, dynamic>;
      av['offeredExtras'] = ['windows'];
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {}));
      await show(tester, _desk(rig.state, me), 320, height: 900);
      await _push(tester, ServicesScreen(state: rig.state, desk: rig.state.desk!));
      const name = 'Kardinate pesemine ja triikimine kevadel';
      // Under the name, its right edge where it stands beside a name: the cross and a 12 px gap to its left
      expect(tester.getRect(priceOf(name)).top, greaterThan(tester.getRect(svc('$name: Hinnas sees')).top));
      expect(tester.getRect(priceOf(name)).right, tester.getRect(svc('Eemalda $name')).left - 12);
      final field = find.byWidgetPredicate((w) => w is TextField && w.maxLength == 60 && w.controller!.text == name);
      await tester.showKeyboard(field);
      // Ticked, the line loses its field row; the name being typed keeps its keyboard
      await tapSvc(tester, svc('$name: Hinnas sees'));
      expect(priceOf(name), findsNothing);
      expect(tester.testTextInput.isVisible, isTrue);
      // The catalogue block goes with its last row: the own block after it keeps the keyboard too
      await tapSvc(tester, svc('Eemalda Aknad ja rõdu'));
      expect(find.text('Aknad ja rõdu'), findsNothing);
      expect(tester.widget<TextField>(field).focusNode!.hasFocus, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      // It comes back from the picker, which closes: the own block is found again and the name keeps its keyboard
      await tapSvc(tester, find.text('+ Lisa teenus'));
      await tapSvc(tester, find.text('Aknad ja rõdu'));
      expect(svc('Eemalda Aknad ja rõdu'), findsOneWidget);
      expect(tester.widget<TextField>(field).focusNode!.hasFocus, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      // „Salvesta“ closes the keyboard once, before the fields rest
      await tester.tap(find.text('Salvesta'));
      await tester.pump();
      expect(tester.testTextInput.isVisible, isFalse);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(tester.testTextInput.isVisible, isFalse);
    });

    testWidgets('Teenused ja hinnad: the price field is 104 × 44 and grows with the phone\'s text size', (tester) async {
      for (final (scale, tall) in [(1.0, false), (1.3, true)]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {}));
        await show(tester, _desk(rig.state, deskServices()), 390, height: 900);
        await _push(tester, ServicesScreen(state: rig.state, desk: rig.state.desk!));
        final size = tester.getSize(priceOf('Aknad ja rõdu'));
        expect(size.width, closeTo(28 + 76 * scale, 0.1), reason: '$scale');
        // As the web's .h-price-in: 2.75 rem, which grows with the root text
        expect(size.height, tall ? greaterThan(44) : 44, reason: '$scale');
        // 390 px in Estonian: beside the name, level with it, not under „Hinnas sees“
        if (!tall) expect(tester.getRect(priceOf('Aknad ja rõdu')).top, lessThan(tester.getRect(svc('Aknad ja rõdu: Hinnas sees')).top));
        await tester.pumpWidget(const SizedBox());
      }
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });

    testWidgets('Minu andmed: every field goes as written, the last trade stays on, and the controls rest while it saves', (tester) async {
      final gate = Completer<void>();
      final rig = await onKonto(tester, gate: gate);
      await go(tester, 'Minu andmed');
      await tester.pumpAndSettle();
      for (final trade in ['Remondimees', 'Aed ja õu', 'Lapsehoid', 'Lemmikloomad', 'Koristus']) {
        await tester.ensureVisible(find.text(trade));
        await tester.tap(find.text(trade));
        await tester.pump();
      }
      final fields = find.byType(TextField);
      for (final (i, text) in [(0, 'Kristiina T'), (1, 'Tammekivi OÜ'), (2, '+372 5000 0000'), (3, 'Harjumaa'), (4, 'teated@example.test')]) {
        await tester.enterText(fields.at(i), text);
      }
      // The keyboard down: the field in focus keeps the page scrolled to itself
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await go(tester, 'Salvesta');
      expect(find.text('Salvestan…'), findsOneWidget);
      expect(tester.widgetList<PPill>(find.byType(PPill)).every((p) => p.onTap == null), isTrue);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/profile', 'GET /api/haldus/me']);
      expect(rig.body(0), {
        'name': 'Kristiina T',
        'businessName': 'Tammekivi OÜ',
        'phone': '+372 5000 0000',
        'city': 'Harjumaa',
        'notifyEmail': 'teated@example.test',
        'services': ['cleaning'],
      }, reason: 'Koristus was the last one on');
      expect(find.text('Salvestatud'), findsOneWidget);
      expect(find.textContaining('kristiina.tammekivi-lepasaar@example.test'), findsOneWidget);
    });

    testWidgets('Puhkus või eemalolek: while it saves or removes, its word and every control resting', (tester) async {
      final gate = Completer<void>();
      await onKonto(tester, gate: gate);
      await go(tester, 'Puhkus või eemalolek');
      await tester.pumpAndSettle();
      await awayDay(tester, 0, '22');
      await awayDay(tester, 1, '23');
      await go(tester, 'Märgi eemalolek');
      expect(find.text('Märgin…'), findsOneWidget);
      expect(tester.widgetList<PLink>(find.byType(PLink)).every((l) => l.onPressed == null), isTrue);
      expect(tester.widgetList<PSelect>(find.byType(PSelect)).every((c) => c.onTap == null), isTrue);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      // Done: the word comes back, and the emptied form rests the button
      expect(find.text('Märgi eemalolek'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
    });

    testWidgets('a removal shows Eemaldan… with the rest resting, and a failed one says so in a toast, not in the form', (tester) async {
      final gate = Completer<void>();
      await onKonto(tester, gate: gate, refuse: '/api/haldus/away/remove');
      await go(tester, 'Puhkus või eemalolek');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').first);
      await tester.pump();
      expect(find.text('Eemaldan…'), findsOneWidget);
      expect(tester.widgetList<PLink>(find.byType(PLink)).every((l) => l.onPressed == null), isTrue);
      expect(tester.widgetList<PSelect>(find.byType(PSelect)).every((c) => c.onTap == null), isTrue);
      gate.complete();
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Liiga palju katseid. Proovi mõne minuti pärast uuesti.'), findsOneWidget);
      expect(find.byType(ErrLine), findsNothing);
      expect(find.text('14. dets – 16. dets'), findsOneWidget, reason: 'the period stays');
    });

    testWidgets('a start picked after the end empties the end, and the button rests again', (tester) async {
      await onKonto(tester);
      await go(tester, 'Puhkus või eemalolek');
      await tester.pumpAndSettle();
      await awayDay(tester, 0, '22');
      await awayDay(tester, 1, '23');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNotNull);
      await awayDay(tester, 0, '24');
      expect(tester.widget<PSelect>(find.byType(PSelect).at(0)).value, '24. detsember');
      expect(tester.widget<PSelect>(find.byType(PSelect).at(1)).value, '');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
    });

  });

  group('Kodu', () {
    // Kodu scrolls under the dock: a control is brought into view before it is tapped
    Future<void> press(WidgetTester tester, Finder f) async {
      await tester.ensureVisible(f);
      await tester.pumpAndSettle();
      await tester.tap(f);
    }

    Future<Rig> open(WidgetTester tester, Widget Function(AppState s) screen, {Future<http.Response> Function(http.Request req)? answer}) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: answer ?? (_) async => json(200, {}));
      await show(tester, screen(rig.state), 390);
      return rig;
    }

    testWidgets('the visit card: the clock, the day, who comes and what, a question waiting, the away line and „Muuda aega“', (tester) async {
      final handle = tester.ensureSemantics();
      await open(tester, screens['kodu, the visit card']!);
      expect(find.text('Kristiina Tammekivi-Lepasaare põik 112-45'), findsOneWidget);
      expect(find.text('10:00'), findsOneWidget);
      expect(find.text('Teisipäev, 15. detsember'), findsOneWidget);
      expect(find.text('K'), findsOneWidget);
      expect(find.text('Kristiina'), findsOneWidget);
      expect(find.text('Akende ja rõduklaaside põhjalik pesu'), findsOneWidget);
      expect(find.text('Vastus on veel tulemata: Köögikraan tilgub ööpäevaringselt.'), findsOneWidget);
      expect(find.text('Visiidi päeval oled eemal.'), findsOneWidget);
      // The card's body („10:00 · … Kui aeg ei sobi, muuda aega.“) is the plain card's, never shown here
      expect(find.textContaining('Kui aeg ei sobi'), findsNothing);
      // minu.html:2211 p-go-2 is-wide: the card's width, under the words
      expect(find.byType(PGo), findsNothing);
      expect(find.widgetWithText(PGo2, 'Muuda aega'), findsOneWidget);
      // The sheet's border (2 × 1) and padding (2 × 20)
      expect(tester.getSize(find.byType(PGo2)).width, tester.getSize(find.byType(PSheet).first).width - 42);
      expect(tester.getTopLeft(find.byType(PGo2)).dy, greaterThan(tester.getBottomLeft(find.text('Visiidi päeval oled eemal.')).dy));
      // A button of its own, not a word of the card
      expect(tester.getSemantics(find.byType(PGo2)), isSemantics(isButton: true, isEnabled: true, hasTapAction: true, label: 'Muuda aega'));
      expect(find.bySemanticsLabel(RegExp(r'Kristiina.*Muuda aega', dotAll: true)), findsNothing);
      expect(find.text('Vaata aegu'), findsOneWidget);
      expect(find.textContaining('Avarii'), findsNothing, reason: 'no emergency number in this home');
      // Read out as one card; the initial's circle is not a word of its own
      expect(find.bySemanticsLabel(RegExp(r'^Järgmine visiit.*10:00.*Teisipäev, 15\. detsember.*Kristiina', dotAll: true)), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'\nK\n')), findsNothing);
      expect(tester.getSemantics(find.text('Kristiina Tammekivi-Lepasaare põik 112-45')), matchesSemantics(isHeader: true, label: 'Kristiina Tammekivi-Lepasaare põik 112-45'));
      handle.dispose();
    });

    testWidgets('a visit with no name on it has no name row and no initial', (tester) async {
      await open(tester, screens['kodu, a visit with no name']!);
      expect(tester.takeException(), isNull);
      expect(find.text('10:00'), findsOneWidget);
      expect(find.text('Akende ja rõduklaaside põhjalik pesu'), findsNothing, reason: 'the row of who and what is not drawn');
    });

    testWidgets('with the phone\'s text at twice its size the clock shrinks to the card rather than breaking', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      await show(tester, screens['kodu, the visit card']!(Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {})).state), 320);
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.text('10:00')).height, lessThan(276), reason: 'one line, not a column of digits');
      expect(tester.getTopRight(find.text('10:00')).dx, lessThanOrEqualTo(320));
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });

    testWidgets('the offer: „Sobib“ and „Paku teist aega“; „Sobib“ rests both, says „Kinnitan…“ and loads Kodu again', (tester) async {
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['kodu, an offer']!, answer: (req) => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => reply.future,
        '/api/me' => Future.value(json(200, {'order': {'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [{..._homeVisit, 'scheduledAt': '2027-01-13T09:00:00.000Z'}]})),
        _ => Future.value(json(200, _homeExtras())),
      });
      expect(find.text('KRISTIINA PAKUB AEGA'), findsOneWidget);
      expect(find.text('Kolmapäev, 13. jaanuar 2027, 11:00'), findsOneWidget);
      // Side by side or one under the other: row_words_test.dart, with the phone's fonts
      expect(find.widgetWithText(PGo2, 'Paku teist aega'), findsOneWidget);
      await press(tester, find.widgetWithText(PGo, 'Sobib'));
      await tester.pump();
      expect(find.text('Kinnitan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      expect(rig.paths, ['POST /api/me/requests/accept-proposal']);
      expect(jsonDecode(rig.calls.single.body), {'requestId': 'r2'});
      reply.complete(json(200, {'success': true}));
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/me/requests/accept-proposal', 'GET /api/me', 'GET /api/me/extras']);
      expect(find.text('KRISTIINA PAKUB AEGA'), findsNothing);
      expect(find.text('11:00'), findsOneWidget, reason: 'the visit it made');
    });

    testWidgets('a „Sobib“ the server turns down says why over the card; another card\'s button clears the line', (tester) async {
      await open(tester, screens['kodu, an offer']!, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.'}, 'code': 'PROPOSAL_GONE'}),
        '/api/me' => json(200, {'order': {'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [_homeVisit]}),
        _ => json(200, _homeExtras(requests: [_newTime])),
      });
      await press(tester, find.widgetWithText(PGo, 'Sobib'));
      await tester.pumpAndSettle();
      final line = find.text('See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.');
      expect(line, findsOneWidget);
      expect(find.text('Uus aeg ootab kinnitust'), findsOneWidget, reason: 'Kodu shows what is true now');
      expect(tester.getTopLeft(line).dy, lessThan(tester.getTopLeft(find.text('Uus aeg ootab kinnitust')).dy));
      await press(tester, find.widgetWithText(PGo, 'Vaata aegu'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Kodu').first);
      await tester.pumpAndSettle();
      expect(line, findsNothing);
    });

    testWidgets('„Sobib“ without a connection says so after trying to load Kodu', (tester) async {
      final rig = await open(tester, screens['kodu, an offer']!, answer: (req) async => throw http.ClientException('down'));
      await press(tester, find.widgetWithText(PGo, 'Sobib'));
      await tester.pumpAndSettle();
      expect(find.text('Ühendust ei ole. Kontrolli võrku ja proovi uuesti.'), findsOneWidget);
      expect(rig.paths, ['POST /api/me/requests/accept-proposal', 'GET /api/me', 'GET /api/me/extras']);
      expect(find.text('KRISTIINA PAKUB AEGA'), findsOneWidget);
    });

    testWidgets('„Paku teist aega“ opens the thread whose message turns the offer down; Kodu has no offer after it', (tester) async {
      final rig = await open(tester, screens['kodu, an offer']!, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/message' => json(200, {
          'success': true,
          'request': {..._offer, 'proposal': null, 'messages': [..._offer['messages']! as List, {'id': 'm9', 'by': 'client', 'name': '', 'text': 'Neljapäev sobib paremini', 'at': '2026-12-11T08:00:00.000Z'}]},
        }),
        _ => json(200, _homeExtras(requests: [_offer])),
      });
      await press(tester, find.widgetWithText(PGo2, 'Paku teist aega'));
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget);
      expect(rig.paths, ['GET /api/me/extras'], reason: 'the thread as it is now');
      expect(find.text('Kirjuta, mis päev ja kell sulle sobib'), findsOneWidget);
      expect(tester.widget<PGo>(find.widgetWithText(PGo, 'Saada')).onPressed, isNull, reason: 'nothing written yet');
      await tester.enterText(find.byType(TextField), 'Neljapäev sobib paremini');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.last.body), {'requestId': 'r2', 'text': 'Neljapäev sobib paremini', 'declineProposal': true});
      expect(find.text('Neljapäev sobib paremini'), findsOneWidget, reason: 'in the thread, and the field is empty');
      expect(find.text('Kirjuta siia, kui tahad midagi lisada'), findsOneWidget, reason: 'the next message is an ordinary one');
      await press(tester, find.text('Kodu').first);
      await tester.pumpAndSettle();
      expect(find.text('KRISTIINA PAKUB AEGA'), findsNothing);
    });

    testWidgets('a thread: its state and who answers, the facts, the messages with the specialist\'s in a box; a cancelled one has no form', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await open(tester, screens['vestlus, confirmed with every fact']!, answer: (_) async => json(200, _homeExtras(requests: [_confirmedWish])));
      await actions['vestlus, confirmed with every fact']!(tester, rig.state);
      expect(find.text('KINNITATUD · KRISTIINA TAMMEKIVI-LEPASAAR'), findsOneWidget);
      expect(tester.getSemantics(find.text('Akende ja rõduklaaside põhjalik pesu')), matchesSemantics(isHeader: true, label: 'Akende ja rõduklaaside põhjalik pesu'));
      for (final text in ['SAADETUD', '1. detsember 10:00', 'KINNITATUD AEG', 'R 18. detsember 14:00', 'HIND', '145,50 €', 'SISSEPÄÄS SEEKORD', 'Uksekood 4512, võti on valvelauas fuajees.']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      // Two facts a row or one: row_words_test.dart, with the phone's fonts
      expect(find.text('Palun ka rõdu klaasid ja aknalauad.'), findsOneWidget);
      final boxed = find.ancestor(of: find.text('Kinnitan 18. detsembri kell 14.'), matching: find.byType(Container));
      expect((tester.widget<Container>(boxed.first).decoration! as BoxDecoration).color, C.cream.withValues(alpha: 0.5));
      expect(find.ancestor(of: find.text('Palun ka rõdu klaasid ja aknalauad.'), matching: find.byType(Container)), findsNothing);
      expect(find.text('Muuda aega'), findsNothing, reason: '6c');
      expect(find.text('Võta tagasi'), findsNothing, reason: 'a confirmed wish is not withdrawn');
      expect(find.widgetWithText(PGo, 'Saada'), findsOneWidget);
      rig.state.home!.mergeRequest({'id': 'r4', 'status': 'cancelled'});
      await tester.pumpAndSettle();
      expect(find.text('TÜHISTATUD · KRISTIINA TAMMEKIVI-LEPASAAR'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.text('Saada'), findsNothing);
      handle.dispose();
    });

    testWidgets('„Saada“ says „Saadan…“ and the way out waits; a refusal keeps the text and says why', (tester) async {
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) => req.url.path == '/api/me/requests/message' ? reply.future : Future.value(json(200, _homeExtras(requests: [_offer]))));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Võti on postkastis');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      expect(find.text('Saadan…'), findsOneWidget);
      expect(tester.widget<PGo2>(find.widgetWithText(PGo2, 'Võta tagasi')).onPressed, isNull);
      await press(tester, find.text('Kodu').first);
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget, reason: 'back waits for the answer');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget, reason: 'and so does the phone\'s back');
      reply.complete(json(400, {'error': {'et': 'See soov on tühistatud. Sõnumit ei saa enam saata.'}}));
      await tester.pumpAndSettle();
      expect(find.text('See soov on tühistatud. Sõnumit ei saa enam saata.'), findsOneWidget);
      expect(find.text('Võti on postkastis'), findsOneWidget, reason: 'the text stays to send again');
      expect(find.text('Saada'), findsOneWidget);
    });

    testWidgets('„Võta tagasi“ asks first: „Loobu“ sends nothing, „Võta tagasi“ withdraws and closes the thread', (tester) async {
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async => req.url.path == '/api/me/requests/cancel'
          ? json(200, {'success': true})
          : json(200, _homeExtras(requests: [_offer])));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      rig.calls.clear();
      await press(tester, find.widgetWithText(PGo2, 'Võta tagasi'));
      await tester.pumpAndSettle();
      expect(find.text('Kas võtad soovi tagasi? Pärast tagasivõtmist vastust ei tule.'), findsOneWidget);
      await tester.tap(find.text('Loobu'));
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty);
      await press(tester, find.widgetWithText(PGo2, 'Võta tagasi'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Võta tagasi').last);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/me/requests/cancel', 'GET /api/me/extras']);
      expect(find.byType(ThreadScreen), findsNothing);
    });

    testWidgets('„Võta tagasi“ says „Võtan tagasi…“ while it runs, both buttons rest and the way out waits', (tester) async {
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) => req.url.path == '/api/me/requests/cancel'
          ? reply.future
          : Future.value(json(200, _homeExtras(requests: [_offer]))));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Võti on postkastis');
      await press(tester, find.widgetWithText(PGo2, 'Võta tagasi'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Võta tagasi').last);
      await tester.pump();
      expect(find.text('Võtan tagasi…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget);
      // The wish is no longer withdrawable (the offer became a visit): the load still shows it waiting, so the line stays
      reply.complete(json(400, {'error': {'et': 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'}}));
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget, reason: 'the wish still waits in this load');
      expect(find.text('See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'), findsOneWidget);
    });

    testWidgets('a wish whose offer was taken meanwhile: the open\'s load leaves an ordinary message, not a refusal', (tester) async {
      final taken = {..._offer, 'status': 'confirmed', 'bookingId': 'b9', 'proposal': null};
      final rig = await open(tester, screens['kodu, an offer']!, answer: (req) async => req.url.path == '/api/me/requests/message'
          ? json(200, {'success': true})
          : json(200, _homeExtras(requests: [taken])));
      await press(tester, find.widgetWithText(PGo2, 'Paku teist aega'));
      await tester.pumpAndSettle();
      expect(find.text('Kirjuta siia, kui tahad midagi lisada'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Aitäh');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.firstWhere((c) => c.url.path == '/api/me/requests/message').body), {'requestId': 'r2', 'text': 'Aitäh'});
    });

    testWidgets('a session ended while sending: the thread closes to the sign-in screen without a line', (tester) async {
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async => req.url.path == '/api/me/requests/message'
          ? json(401, {'error': 'Unauthorized'})
          : json(200, _homeExtras(requests: [_offer])));
      rig.state.api.token = 'h' * 40;
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Võti on postkastis');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsNothing);
      expect(find.byType(ErrLine), findsNothing);
      expect(rig.state.phase, Phase.signedOut);
    });

    // ---- osa 6c: „Muuda aega“ ----

    /// /api/me keeps the visit; the extras answer with what the server holds
    Future<http.Response> Function(http.Request) newTimeServer({
      Future<http.Response> Function()? post,
      List<Map<String, dynamic>> Function()? requests,
    }) =>
        (req) async => switch (req.url.path) {
          '/api/me/requests/reschedule' => post == null ? json(200, {'success': true, 'request': _newTimeAsked}) : await post(),
          '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
          '/api/me' => json(200, {'order': {'id': 'o1', 'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [_homeVisit]}),
          _ => json(200, _homeExtras(requests: requests?.call() ?? const [])),
        };

    testWidgets('„Muuda aega“ on the visit card clears the line of a failed „Sobib“ and starts as the web: the visit\'s day, time and line', (tester) async {
      final rig = await open(tester, screens['kodu, the visit card']!, answer: newTimeServer());
      await rig.state.home!.acceptProposal(_offer);
      await tester.pumpAndSettle();
      expect(find.text('Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'), findsOneWidget);
      await press(tester, find.widgetWithText(PGo2, 'Muuda aega'));
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsOneWidget);
      expect(rig.state.home!.proposalError, '');
      expect(find.text('Kodu'), findsWidgets, reason: 'back to Kodu');
      expect(find.text('Paku teist aega'), findsOneWidget);
      expect(find.text('T 15. detsember 10:00 jääb ära.', findRichText: true), findsOneWidget);
      expect(find.text('15. detsember'), findsOneWidget, reason: 'the visit\'s day, as the desk writes a day');
      expect(find.text('10:00'), findsOneWidget);
      expect(find.text('UUS PÄEV'), findsOneWidget);
      expect(find.text('KELLAAEG'), findsOneWidget);
      expect(find.text('MÄRKUS'), findsOneWidget);
      expect(find.widgetWithText(PGo, 'Saada'), findsOneWidget);
      expect(find.widgetWithText(PGo2, 'Loobu'), findsOneWidget);
      await tester.tap(find.text('Loobu'));
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsNothing);
    });

    testWidgets('the day picker starts tomorrow in the home and ends two years on; a visit before then starts on tomorrow', (tester) async {
      final soon = {..._homeVisit, 'scheduledAt': '2026-12-11T14:00:00.000Z'};
      final rig = await open(tester, (s) => _home(s, bookings: [soon], extras: _homeExtras()));
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: soon, back: 'home.tabCalendar'));
      expect(find.text('12. detsember'), findsOneWidget, reason: 'today\'s visit asks for tomorrow at the earliest');
      expect(find.text('16:00'), findsOneWidget);
      await tester.tap(find.text('12. detsember'));
      await tester.pumpAndSettle();
      final picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      expect(picker.firstDate, DateTime(2026, 12, 12));
      expect(picker.lastDate, DateTime(2028, 12, 11));
      // The calendar only: the pencil's typing mode would speak Material's Estonian in the teie-form
      expect(picker.initialEntryMode, DatePickerEntryMode.calendarOnly);
      // Its own words: „Loobu“ leaves the dialog („Tühista“ would read as dropping the visit), no formal „Valige“
      expect(find.text('Uus päev'), findsOneWidget);
      expect(find.text('Loobu'), findsWidgets);
      expect(find.text('Tühista'), findsNothing);
      expect(find.textContaining('Valige'), findsNothing);
      await tester.tap(find.text('18'));
      await tester.tap(find.text('Valmis'));
      await tester.pumpAndSettle();
      expect(find.text('18. detsember'), findsOneWidget);
    });

    testWidgets('in a home west of UTC the picked day is that day, not the one before', (tester) async {
      final ny = {..._homeVisit, 'scheduledAt': '2026-12-16T04:30:00.000Z'};
      final rig = await open(tester, (s) => _home(s, order: {'timeZone': 'America/New_York'}, bookings: [ny], extras: _homeExtras()));
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: ny, back: 'home.tabCalendar'));
      expect(find.text('15. detsember'), findsOneWidget, reason: '23:30 on the 15th in New York');
      expect(find.text('23:30'), findsOneWidget);
    });

    testWidgets('the time is chosen from the desk\'s list, HH:MM in English too', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'en'}, answer: (_) async => json(200, {}));
      await show(tester, _home(rig.state, extras: _homeExtras()), 390);
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: _homeVisit, back: 'home.tabCalendar'));
      await tester.tap(find.text('10:00'));
      await tester.pumpAndSettle();
      expect(find.text('TIME OF DAY'), findsNWidgets(2), reason: 'the field and the list');
      await tester.tap(find.text('10:30'));
      await tester.pumpAndSettle();
      expect(find.text('TIME OF DAY'), findsOneWidget, reason: 'one tap chooses and closes');
      expect(find.text('10:30'), findsOneWidget);
      // The day in English as the app writes it, its week from Monday
      await tester.tap(find.text('15 December'));
      await tester.pumpAndSettle();
      final dialog = tester.element(find.byType(DatePickerDialog));
      expect(MaterialLocalizations.of(dialog).firstDayOfWeekIndex, 1);
      expect(Theme.of(dialog).datePickerTheme.backgroundColor, C.white);
      expect(MaterialLocalizations.of(dialog).formatMediumDate(DateTime(2026, 12, 15)), isNot(contains('Dec 15')));
    });

    testWidgets('„Saadan…“ rests „Loobu“, the back link, the way back and the fields until the answer', (tester) async {
      final answer = Completer<http.Response>();
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer(post: () => answer.future));
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      expect(find.text('Ajad'), findsOneWidget, reason: 'back to Ajad');
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      expect(find.widgetWithText(PGo, 'Saadan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widget<PGo2>(find.byType(PGo2)).onPressed, isNull);
      expect([for (final w in tester.widgetList<PSelect>(find.byType(PSelect))) w.onTap], [null, null]);
      await tester.ensureVisible(find.byType(PBack));
      await tester.pump();
      await tester.tap(find.byType(PBack));
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(NewTimeScreen), findsOneWidget);
      answer.complete(json(200, {'success': true, 'request': _newTimeAsked}));
      await tester.pumpAndSettle();
      expect(find.text('Soov on saadetud'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 2600));
      await tester.pumpAndSettle();
    });

    testWidgets('the check closes by itself 2.5 s after the load; Ajad shows the new time waiting and no longer the visit', (tester) async {
      var asked = false;
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer(
        post: () async {
          asked = true;
          return json(200, {'success': true, 'request': _newTimeAsked});
        },
        requests: () => [_newTime, if (asked) _newTimeAsked],
      ));
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.text('Soov on saadetud'), findsOneWidget);
      expect(find.text('Uus aeg ootab kinnitust. Senine aeg jääb ära.'), findsOneWidget);
      expect(find.byType(DoneMark), findsOneWidget);
      expect(tester.getSize(find.byType(DoneMark)), const Size(64, 64));
      await tester.pump(const Duration(milliseconds: 2400));
      expect(find.byType(NewTimeScreen), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsNothing);
      expect(find.byType(TimesScreen), findsOneWidget);
      expect(find.text('Muuda aega'), findsNothing, reason: 'the visit waits for its new time');
    });

    testWidgets('back during the check leaves Ajad standing when the 2.5 s are up', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer());
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(TimesScreen), findsOneWidget);
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      expect(find.byType(TimesScreen), findsOneWidget);
    });

    testWidgets('once the check shows, back leaves at once, also while the loads after it hang', (tester) async {
      final hang = Completer<http.Response>();
      var asked = false;
      final server = newTimeServer();
      final rig = await open(tester, screens['ajad, every row']!, answer: (req) async {
        if (req.url.path == '/api/me/requests/reschedule') asked = true;
        if (asked && req.method == 'GET') return hang.future;
        return server(req);
      });
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Soov on saadetud'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsNothing);
      hang.complete(json(200, _homeExtras()));
      await tester.pumpAndSettle();
    });

    testWidgets('a refusal says the server\'s sentence and keeps what was written', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer(post: () async => json(409, {'error': alreadyAsked})));
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Pärastlõunal');
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.text(alreadyAsked['et']!), findsOneWidget);
      expect(find.text('Pärastlõunal'), findsOneWidget);
      expect(find.widgetWithText(PGo, 'Saada'), findsOneWidget);
    });

    testWidgets('with the keyboard open on a small phone in Russian, „Отправить“ stays above it', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (_) async => json(200, {}));
      await show(tester, _home(rig.state, extras: _homeExtras()), 320, height: 568);
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: _homeVisit, back: 'home.tabCalendar'));
      tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
      await tester.showKeyboard(find.byType(TextField));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'После обеда');
      await tester.pumpAndSettle();
      for (final b in [find.byType(PGo), find.byType(PGo2)]) {
        expect(tester.getBottomLeft(b).dy, lessThanOrEqualTo(568 - 260));
      }
      tester.view.resetViewInsets();
    });

    testWidgets('with a refusal\'s line over them, „Saada“ still stands above the keyboard on a small phone', (tester) async {
      for (final lang in ['et', 'ru']) {
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => req.method == 'POST' ? json(409, {'error': alreadyAsked}) : json(200, {}));
        await show(tester, _home(rig.state, extras: _homeExtras()), 320, height: 568);
        await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: _homeVisit, back: 'home.tabCalendar'));
        await pickAnotherDay(tester, rig.state);
        await tester.ensureVisible(find.byType(PGo));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(PGo));
        await tester.pumpAndSettle();
        expect(find.text(alreadyAsked[lang]!), findsOneWidget);
        tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
        await tester.showKeyboard(find.byType(TextField));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), 'Tere');
        await tester.pumpAndSettle();
        // „Saada“ always; „Loobu“ too where they stand side by side. Stacked in Russian, the field, a line of four rows
        // and two buttons are taller than the 308 px over the keyboard
        expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(568 - 260), reason: lang);
        if (lang == 'et') expect(tester.getBottomLeft(find.byType(PGo2)).dy, lessThanOrEqualTo(568 - 260), reason: lang);
        tester.view.resetViewInsets();
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('a refusal leaves the screen open past 2.5 s with what was written', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer(post: () async => json(409, {'error': alreadyAsked})));
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Pärastlõunal');
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsOneWidget);
      expect(find.text('Pärastlõunal'), findsOneWidget);
    });

    testWidgets('the check closes 2.5 s after the load, not before and not before the load', (tester) async {
      var asked = false;
      final slowMe = Completer<http.Response>();
      final server = newTimeServer(post: () async {
        asked = true;
        return json(200, {'success': true, 'request': _newTimeAsked});
      });
      final rig = await open(tester, screens['ajad, every row']!, answer: (req) => req.url.path == '/api/me' && asked ? slowMe.future : server(req));
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Soov on saadetud'), findsOneWidget, reason: 'the check shows before the load');
      bool current() => ModalRoute.of(tester.element(find.byType(NewTimeScreen)))!.isCurrent;
      await tester.pump(const Duration(seconds: 3));
      expect(current(), isTrue, reason: 'GET /api/me is still out');
      slowMe.complete(json(200, {'order': {'id': 'o1', 'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [_homeVisit]}));
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 2400));
      expect(current(), isTrue, reason: '2.4 s after the load');
      await tester.pump(const Duration(milliseconds: 200));
      expect(current(), isFalse, reason: '2.6 s after the load');
      await tester.pumpAndSettle();
      expect(find.byType(NewTimeScreen), findsNothing);
    });

    testWidgets('a time and a day picked show and go as HH:MM and YYYY-MM-DD', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer());
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      // The day: 7 January, a one-digit month and day
      await tester.tap(find.byType(PSelect).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('7'));
      await tester.tap(find.text('Valmis'));
      await tester.pumpAndSettle();
      expect(find.textContaining('7. jaanuar'), findsOneWidget);
      // The time from the list, where the visit's own is in view
      await tester.tap(find.byType(PSelect).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('09:00'));
      await tester.pumpAndSettle();
      expect(find.text('09:00'), findsOneWidget);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      final post = rig.calls.lastWhere((c) => c.method == 'POST');
      expect(jsonDecode(post.body), containsPair('preferredDate', '2027-01-07'));
      expect(jsonDecode(post.body), containsPair('preferredTime', '09:00'));
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
    });

    testWidgets('the line follows the visit when a load moved it', (tester) async {
      var moved = false;
      final rig = await open(tester, screens['kodu, the visit card']!, answer: (req) async => req.url.path == '/api/me'
          ? json(200, {'order': {'id': 'o1', 'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [if (moved) {..._homeVisit, 'scheduledAt': '2026-12-15T10:00:00.000Z'} else _homeVisit]})
          : json(200, _homeExtras()));
      await press(tester, find.widgetWithText(PGo2, 'Muuda aega'));
      await tester.pumpAndSettle();
      expect(find.text('T 15. detsember 10:00 jääb ära.', findRichText: true), findsOneWidget);
      moved = true;
      await rig.state.home!.reload();
      await tester.pumpAndSettle();
      expect(find.text('T 15. detsember 12:00 jääb ära.', findRichText: true), findsOneWidget);
    });

    testWidgets('the family\'s check is the accent circle with a white tick', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer());
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      final mark = tester.widget<DoneMark>(find.byType(DoneMark));
      expect([mark.color, mark.size, mark.tick], [C.accent, 64, 32]);
      final box = tester.widget<Container>(find.descendant(of: find.byType(DoneMark), matching: find.byType(Container)));
      expect((box.decoration! as BoxDecoration).color, C.accent);
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
    });

    testWidgets('in a home east of UTC+12 the day is the visit\'s day, not the one after', (tester) async {
      final nz = {..._homeVisit, 'scheduledAt': '2026-12-15T21:00:00.000Z'};
      final rig = await open(tester, (s) => _home(s, order: {'timeZone': 'Pacific/Auckland'}, bookings: [nz], extras: _homeExtras()));
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: nz, back: 'home.tabCalendar'));
      expect(find.text('16. detsember'), findsOneWidget, reason: '10:00 on the 16th in Auckland');
      expect(find.text('10:00'), findsOneWidget);
    });

    testWidgets('a screen left open past midnight opens the day picker on the new first day', (tester) async {
      var now = homeNow;
      final tomorrow = {..._homeVisit, 'scheduledAt': '2026-12-12T08:00:00.000Z'};
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (req) async => req.url.path == '/api/me'
          ? json(200, {'order': {'id': 'o1', 'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [tomorrow]})
          : json(200, _homeExtras()));
      final app = _home(rig.state, bookings: [tomorrow], extras: _homeExtras());
      rig.state.home = HomeState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, me: rig.state.home!.me, clock: () => now)
        ..extras = _homeExtras();
      await show(tester, app, 390);
      await _push(tester, NewTimeScreen(state: rig.state, home: rig.state.home!, booking: tomorrow, back: 'home.tabCalendar'));
      expect(find.text('12. detsember'), findsOneWidget);
      now = DateTime.utc(2026, 12, 12, 23);
      await rig.state.home!.reload();
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PSelect).first);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      expect(picker.firstDate, DateTime(2026, 12, 14));
      expect(picker.initialDate, DateTime(2026, 12, 14));
    });

    testWidgets('the check is read out as it comes and does not close a screen opened over it', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await open(tester, screens['ajad, every row']!, answer: newTimeServer());
      await actions['ajad, every row']!(tester, rig.state);
      await press(tester, find.text('Muuda aega'));
      await tester.pumpAndSettle();
      await pickAnotherDay(tester, rig.state);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      await tester.pump();
      expect(tester.getSemantics(find.text('Soov on saadetud')), isSemantics(isLiveRegion: true, isHeader: true, label: 'Soov on saadetud'));
      Navigator.of(tester.element(find.byType(NewTimeScreen))).push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('over'))));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      expect(find.text('over'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('a 200 withdrawal closes the thread at once, also while the load after it is slow', (tester) async {
      final extras = Completer<http.Response>();
      var withdrawn = false;
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) {
        if (req.url.path == '/api/me/requests/cancel') {
          withdrawn = true;
          return Future.value(json(200, {'success': true}));
        }
        return withdrawn ? extras.future : Future.value(json(200, _homeExtras(requests: [_offer])));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await press(tester, find.widgetWithText(PGo2, 'Võta tagasi'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Võta tagasi').last);
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsNothing);
      extras.complete(json(200, _homeExtras()));
      await tester.pumpAndSettle();
    });

    testWidgets('with the keyboard open on a tall phone in Russian, the stacked „Отозвать“ stays above it too', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (_) async => json(200, _homeExtras(requests: [_offer])));
      await show(tester, screens['vestlus, waiting with the form']!(rig.state), 340, height: 844);
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      tester.view.viewInsets = const FakeViewPadding(bottom: 336 * 3);
      await tester.showKeyboard(find.byType(TextField));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Ключ в почтовом ящике');
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(find.byType(PGo2)).dy, greaterThan(tester.getBottomLeft(find.byType(PGo)).dy), reason: 'they stand one under the other');
      expect(tester.getBottomLeft(find.byType(PGo2)).dy, lessThanOrEqualTo(844 - 336));
      tester.view.resetViewInsets();
    });

    testWidgets('a failed „Saada“ with the keyboard open: the line appears and the buttons stay above the keyboard', (tester) async {
      for (final lang in ['et', 'ru']) {
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => req.url.path == '/api/me/requests/message'
            ? throw http.ClientException('down')
            : throw http.ClientException('down'));
        await show(tester, screens['vestlus, waiting with the form']!(rig.state), 320, height: 568);
        await actions['vestlus, waiting with the form']!(tester, rig.state);
        tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
        await tester.showKeyboard(find.byType(TextField));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), 'Ключ в почтовом ящике');
        await tester.pumpAndSettle();
        await tester.tap(find.byType(PGo));
        await tester.pumpAndSettle();
        expect(find.byType(ErrLine), findsOneWidget);
        expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(568 - 260), reason: lang);
        expect(tester.getBottomLeft(find.byType(PGo2)).dy, lessThanOrEqualTo(568 - 260), reason: lang);
        tester.view.resetViewInsets();
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('what is typed while a message goes stays in the field; the field is named once to a screen reader', (tester) async {
      final handle = tester.ensureSemantics();
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) => req.url.path == '/api/me/requests/message'
          ? reply.future
          : Future.value(json(200, _homeExtras(requests: [_offer]))));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      expect(find.bySemanticsLabel(RegExp('Lisa sõnum')), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Võti on postkastis');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      await tester.enterText(find.byType(TextField), 'Võti on postkastis. Ja kass on toas.');
      reply.complete(json(200, {'success': true}));
      await tester.pumpAndSettle();
      expect(find.text('Võti on postkastis. Ja kass on toas.'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('a wish no longer among the extras shows the message the server took', (tester) async {
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async => req.url.path == '/api/me/requests/message'
          ? json(200, {'success': true, 'request': {..._offer, 'proposal': null, 'messages': [..._offer['messages']! as List, {'id': 'm9', 'by': 'client', 'name': '', 'text': 'Tere jälle', 'at': '2026-12-11T08:00:00.000Z'}]}})
          : json(200, _homeExtras()));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Tere jälle');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.text('Tere jälle'), findsOneWidget);
    });

    testWidgets('with the keyboard open on a small phone, „Saada“ and „Võta tagasi“ stay above it', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (_) async => json(200, _homeExtras(requests: [_offer])));
      await show(tester, screens['vestlus, waiting with the form']!(rig.state), 320, height: 568);
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 3);
      await tester.showKeyboard(find.byType(TextField));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Ключ в почтовом ящике');
      await tester.pumpAndSettle();
      expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(568 - 260));
      expect(tester.getBottomLeft(find.byType(PGo2)).dy, lessThanOrEqualTo(568 - 260));
      tester.view.resetViewInsets();
    });


    testWidgets('a new time waiting opens Ajad from its button, and „Vaata aegu“ is not under it', (tester) async {
      await open(tester, screens['kodu, a new time waiting']!);
      expect(find.text('Uus aeg ootab kinnitust'), findsOneWidget);
      expect(find.text('Kolmapäev, 13. jaanuar 2027 12:00. Senine aeg jääb ära.'), findsOneWidget);
      expect(find.byType(PLink), findsNothing);
      await press(tester, find.widgetWithText(PGo, 'Vaata aegu'));
      await tester.pumpAndSettle();
      expect(find.byType(TimesScreen), findsOneWidget);
      expect(find.text('Kolmapäev, 13. jaanuar 2027 12:00'), findsOneWidget);
      expect(find.text('Uus aeg ootab kinnitust. Senine aeg jääb ära.'), findsOneWidget);
      expect(find.text('Akende ja rõduklaaside põhjalik pesu · 145,50 €'), findsNothing, reason: 'the visit waiting for its new time is not ahead');
      expect(find.text('Kinnitatud aega veel ei ole. Telli koristus, kui soovid.'), findsNothing, reason: 'a time is waiting');
      await tester.tap(find.text('Kodu').first);
      await tester.pumpAndSettle();
      expect(find.byType(TimesScreen), findsNothing);
    });

    testWidgets('„Kontrolli uuesti“ loads the home and its extras again, and rests while it runs', (tester) async {
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['kodu, unpaid with the next visit']!, answer: (req) => req.url.path == '/api/me' ? reply.future : Future.value(json(200, _homeExtras())));
      expect(find.text('Makse on veel tegemata'), findsOneWidget);
      expect(find.text('Järgmine visiit: teisipäev, 15. detsember kell 10:00.'), findsOneWidget);
      await press(tester, find.widgetWithText(PGo, 'Kontrolli uuesti'));
      await tester.pump();
      expect(rig.paths, ['GET /api/me']);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(find.text('Kontrollin…'), findsOneWidget, reason: 'the busy button says its verb');
      reply.complete(json(200, {'order': {'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': [_homeVisit]}));
      await tester.pumpAndSettle();
      expect(rig.paths, ['GET /api/me', 'GET /api/me/extras']);
      expect(find.text('Makse on veel tegemata'), findsNothing);
      expect(find.text('10:00'), findsOneWidget, reason: 'paid, the visit card comes');
    });

    testWidgets('„Kontrolli uuesti“ that does not reach the server says so under the button', (tester) async {
      final rig = await open(tester, screens['kodu, unpaid with the next visit']!, answer: (req) async => req.url.path == '/api/me' ? json(503, {}) : json(200, _homeExtras()));
      await press(tester, find.widgetWithText(PGo, 'Kontrolli uuesti'));
      await tester.pumpAndSettle();
      expect(find.text('Makse on veel tegemata'), findsOneWidget);
      expect(find.text('Andmeid ei õnnestunud laadida. Proovi uuesti.'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNotNull);
      // The line follows the language it is read in
      await rig.state.setLang('en');
      await tester.pumpAndSettle();
      expect(find.text('Could not load the data. Try again.'), findsOneWidget);
    });

    testWidgets('extras that failed say so with „Proovi uuesti“, which loads them and rests while it does', (tester) async {
      final reply = Completer<http.Response>();
      final rig = await open(tester, screens['kodu, the extras failed']!, answer: (_) => reply.future);
      expect(find.text('Kristiina Tammekivi-Lepasaare põik 112-45'), findsOneWidget);
      expect(find.text('Andmeid ei õnnestunud laadida. Proovi uuesti.'), findsOneWidget);
      await tester.tap(find.text('Proovi uuesti'));
      await tester.pump();
      // The title and the line stay; the link rests until the answer
      expect(find.text('Kristiina Tammekivi-Lepasaare põik 112-45'), findsOneWidget);
      expect(find.text('Andmeid ei õnnestunud laadida. Proovi uuesti.'), findsOneWidget);
      expect(tester.widget<PLink>(find.widgetWithText(PLink, 'Proovi uuesti')).onPressed, isNull);
      reply.complete(json(200, _homeExtras(requests: [_waitingIssue])));
      await tester.pumpAndSettle();
      expect(rig.paths, ['GET /api/me/extras']);
      expect(rig.calls.single.url.queryParameters['lang'], 'et');
      expect(find.text('Köögikraan tilgub ööpäevaringselt'), findsOneWidget);
      expect(find.text('Proovi uuesti'), findsNothing);
    });

    testWidgets('while the extras come and nothing else is known, Kodu shows nothing, as the web', (tester) async {
      await open(tester, (s) => _home(s, bookings: const [], extras: null));
      expect(find.byType(PSheet), findsNothing);
      expect(find.text('Kristiina Tammekivi-Lepasaare põik 112-45'), findsNothing);
      expect(find.text('Vaatan, mis sind ootab'), findsNothing);
    });

    testWidgets('calm: the card with „Telli teenus“, which opens Telli (minu.html:103); „Vaata aegu“ for the visits done and the emergency number', (tester) async {
      await open(tester, screens['kodu, calm with the emergency line']!);
      expect(find.text('Järgmist visiiti ei ole plaanis'), findsOneWidget);
      expect(find.text(_calmBody), findsOneWidget);
      expect(find.text('Avarii 24h: +372 5555 0101'), findsOneWidget);
      await press(tester, find.text('Vaata aegu'));
      await tester.pumpAndSettle();
      expect(find.text('Tehtud visiidid'.toUpperCase()), findsOneWidget);
      expect(find.text('2. detsember'), findsOneWidget);
      expect(find.text('Vannituba ja köök said põhjalikult puhtaks, kraan tilgub endiselt ja vajab meistrit.'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(TelliTab), findsNothing);
      await press(tester, find.text('Telli teenus'));
      await tester.pumpAndSettle();
      expect(find.byType(TelliTab), findsOneWidget);
      expect(find.text('Järgmist visiiti ei ole plaanis'), findsNothing);
    });

    testWidgets('the emergency number calls, from anywhere on its line, as the web\'s tel: link', (tester) async {
      final was = UrlLauncherPlatform.instance;
      final opened = _Launcher();
      UrlLauncherPlatform.instance = opened;
      addTearDown(() => UrlLauncherPlatform.instance = was);
      final handle = tester.ensureSemantics();
      await open(tester, screens['kodu, calm with the emergency line']!);
      final line = find.text('Avarii 24h: +372 5555 0101');
      await tester.ensureVisible(line);
      await tester.pumpAndSettle();
      expect(tester.getSemantics(line).getSemanticsData().flagsCollection.isLink, isTrue);
      expect(tester.getSize(find.ancestor(of: line, matching: find.byType(ConstrainedBox)).first).height, greaterThanOrEqualTo(48));
      final number = (tester.widget<Text>(line).textSpan! as TextSpan).children!.last as TextSpan;
      expect([number.text, number.style?.decoration], ['+372 5555 0101', TextDecoration.underline], reason: 'a link in a sentence is underlined');
      // „Avarii 24h:“ at the line's start opens it too, not only the number, and so does the line's empty space
      final box = tester.getRect(find.ancestor(of: line, matching: find.byType(GestureDetector)).first);
      final text = tester.getRect(line);
      await tester.tapAt(Offset(box.left + 4, box.center.dy));
      final empty = text.right < box.right - 8 ? Offset(box.right - 4, box.center.dy) : Offset(box.left + 4, (box.top + text.top) / 2);
      expect(box.contains(empty) && !text.contains(empty), isTrue, reason: 'a point on the line outside its text');
      await tester.tapAt(empty);
      await tester.pumpAndSettle();
      expect(opened.urls, ['tel:+37255550101', 'tel:+37255550101']);
      handle.dispose();
    });

    testWidgets('calm: „Telli teenus“ clears the line of a failed „Sobib“, as the web\'s runNext', (tester) async {
      late Rig rig;
      rig = await open(tester, screens['kodu, calm with the emergency line']!, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
        '/api/me' => json(200, rig.state.home!.me),
        _ => json(200, rig.state.home!.extras!),
      });
      await rig.state.home!.acceptProposal(_offer);
      await tester.pumpAndSettle();
      expect(rig.state.home!.proposalError, isNotEmpty);
      await press(tester, find.text('Telli teenus'));
      await tester.pumpAndSettle();
      expect(find.byType(TelliTab), findsOneWidget);
      expect(rig.state.home!.proposalError, '');
    });

    testWidgets('Ajad: the time waiting, the visits ahead with their price, then the visits done', (tester) async {
      final rig = await open(tester, screens['ajad, every row']!);
      await actions['ajad, every row']!(tester, rig.state);
      expect(find.text('Ajad'), findsOneWidget);
      expect(find.text('Järgmised visiidid'), findsOneWidget);
      expect(find.text('Kolmapäev, 13. jaanuar 2027 12:00'), findsOneWidget);
      expect(find.text('T 5. jaanuar 2027 10:00'), findsOneWidget);
      expect(find.text('Koristus · 60 €'), findsOneWidget);
      expect(find.text('2. detsember'), findsOneWidget);
      expect(find.text('Akende ja rõduklaaside põhjalik pesu · 145,50 €'), findsOneWidget);
      // As the web's box: every line starts at the box's padding, never centred (the page's side, the border and the row's padding)
      for (final line in ['Järgmised visiidid', 'Kolmapäev, 13. jaanuar 2027 12:00', 'T 5. jaanuar 2027 10:00', 'Koristus · 60 €']) {
        expect(tester.getTopLeft(find.text(line)).dx, pageSide + 1 + 20, reason: line);
      }
      // minu.html:2288: every visit ahead has „Muuda aega“; a time waiting has none and opens its thread
      expect(find.text('Muuda aega'), findsOneWidget);
      // Where it stands is measured with the phone's fonts (row_words_test.dart); the visit done has „Tagasiside“
      expect(find.text('Tagasiside'), findsOneWidget);
      expect(find.text('Kinnitatud aega veel ei ole. Telli koristus, kui soovid.'), findsNothing);
    });

    testWidgets('Ajad draws again when the extras bring a new time', (tester) async {
      final rig = await open(tester, screens['ajad, empty']!, answer: (_) async => json(200, _homeExtras(requests: [_newTime])));
      await actions['ajad, empty']!(tester, rig.state);
      expect(find.text('Kinnitatud aega veel ei ole. Telli koristus, kui soovid.'), findsOneWidget);
      await rig.state.home!.loadExtras();
      await tester.pumpAndSettle();
      expect(find.text('Kolmapäev, 13. jaanuar 2027 12:00'), findsOneWidget);
      expect(find.text('Kinnitatud aega veel ei ole. Telli koristus, kui soovid.'), findsNothing);
    });

    testWidgets('Ajad empty says so, without the order button of slice 7', (tester) async {
      final rig = await open(tester, screens['ajad, empty']!);
      await actions['ajad, empty']!(tester, rig.state);
      expect(find.text('Kinnitatud aega veel ei ole. Telli koristus, kui soovid.'), findsOneWidget);
      expect(find.byType(PGo), findsNothing);
      expect(find.text('TEHTUD VISIIDID'), findsNothing);
    });

    const declined = {'id': 'r7', 'type': 'visit', 'kind': 'visit', 'status': 'declined', 'outcome': 'new_time', 'category': 'cleaning', 'serviceName': 'Akende pesu',
      'providerName': 'Kristiina Tammekivi-Lepasaar', 'createdAt': '2026-12-08T09:00:00.000Z', 'messages': <Object>[]};

    testWidgets('a declined wish\'s card opens its thread, whose message is an ordinary one', (tester) async {
      final rig = await open(tester, (s) => _home(s, bookings: const [], extras: _homeExtras(requests: [declined])), answer: (req) async => req.url.path == '/api/me/requests/message'
          ? json(200, {'success': true, 'request': {...declined, 'status': 'requested'}})
          : json(200, _homeExtras(requests: [declined])));
      await press(tester, find.widgetWithText(PGo, 'Paku teist aega'));
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget);
      expect(find.text('Kirjuta siia, kui tahad midagi lisada'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Reede sobib');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.firstWhere((c) => c.url.path == '/api/me/requests/message').body), {'requestId': 'r7', 'text': 'Reede sobib'});
    });

    testWidgets('opening the thread clears the line of a failed „Sobib“', (tester) async {
      await open(tester, screens['kodu, an offer']!, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
        '/api/me' => json(200, {'order': {'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': const <Object>[]}),
        _ => json(200, _homeExtras(requests: [_offer])),
      });
      await press(tester, find.widgetWithText(PGo, 'Sobib'));
      await tester.pumpAndSettle();
      final line = find.text('Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.');
      expect(line, findsOneWidget);
      await press(tester, find.widgetWithText(PGo2, 'Paku teist aega'));
      await tester.pumpAndSettle();
      await press(tester, find.text('Kodu').first);
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsNothing);
      expect(line, findsNothing);
    });

    testWidgets('a message to a wish cancelled meanwhile: the form goes and the line stays', (tester) async {
      var cancelled = false;
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async {
        if (req.url.path == '/api/me/requests/message') {
          cancelled = true;
          return json(400, {'error': {'et': 'See soov on tühistatud. Sõnumit ei saa enam saata.'}});
        }
        return json(200, _homeExtras(requests: [cancelled ? {..._offer, 'status': 'cancelled'} : _offer]));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Võti on postkastis');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
      expect(find.text('See soov on tühistatud. Sõnumit ei saa enam saata.'), findsOneWidget);
    });

    testWidgets('a long eyebrow stays one line', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (_) async => json(200, _homeExtras(requests: [_confirmedWish])));
      await show(tester, screens['vestlus, confirmed with every fact']!(rig.state), 320);
      await actions['vestlus, confirmed with every fact']!(tester, rig.state);
      final eyebrow = find.textContaining('KRISTIINA');
      expect(tester.getSize(eyebrow.first).height, lessThan(24), reason: 'one line');
    });

    testWidgets('the dot of a wish of another category is muted-light', (tester) async {
      final rig = await open(tester, (s) => _home(s, extras: _homeExtras(requests: [{..._confirmedWish, 'category': 'pets'}])));
      await _push(tester, ThreadScreen(state: rig.state, home: rig.state.home!, request: {..._confirmedWish, 'category': 'pets'}));
      final dots = find.descendant(of: find.byType(ThreadScreen), matching: find.byWidgetPredicate((w) => w is Container && w.decoration is BoxDecoration && (w.decoration! as BoxDecoration).shape == BoxShape.circle));
      expect((tester.widget<Container>(dots.first).decoration! as BoxDecoration).color, C.mutedLight);
    });

    testWidgets('the field takes 1500 characters', (tester) async {
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (_) async => json(200, _homeExtras(requests: [_offer])));
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'a' * 1600);
      await tester.pump();
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text.length, 1500);
    });

    testWidgets('a wish that leaves the extras stays on the screen as last seen, the sent message too', (tester) async {
      var gone = false;
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async {
        if (req.url.path == '/api/me/requests/message') {
          gone = true;
          return json(200, {'success': true, 'request': {..._offer, 'proposal': null, 'messages': [..._offer['messages']! as List, {'id': 'm9', 'by': 'client', 'name': '', 'text': 'Neljapäev sobib', 'at': '2026-12-11T08:00:00.000Z'}]}});
        }
        return json(200, _homeExtras(requests: gone ? const [] : [_offer]));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Neljapäev sobib');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      await rig.state.home!.loadExtras();
      await tester.pumpAndSettle();
      expect(rig.state.home!.request('r2'), isNull);
      expect(find.text('Neljapäev sobib'), findsOneWidget);
    });

    testWidgets('a decline whose answer has no wish and whose load fails: the next message is an ordinary one', (tester) async {
      var sent = 0;
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async {
        if (req.url.path == '/api/me/requests/message') {
          sent++;
          return json(200, {'success': true});
        }
        if (sent > 0) throw http.ClientException('down');
        return json(200, _homeExtras(requests: [_offer]));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Neljapäev sobib');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pumpAndSettle();
      expect(find.text('Kirjuta siia, kui tahad midagi lisada'), findsOneWidget);
    });

    testWidgets('a send error goes when „Saada“ is pressed again', (tester) async {
      final reply = <Completer<http.Response>>[];
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) {
        if (req.url.path == '/api/me/requests/message') {
          final c = Completer<http.Response>();
          reply.add(c);
          return c.future;
        }
        return Future.value(json(200, _homeExtras(requests: [_offer])));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await tester.enterText(find.byType(TextField), 'Võti');
      await tester.pump();
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      reply.last.complete(json(429, {'error': 'Too many requests'}));
      await tester.pumpAndSettle();
      expect(find.byType(ErrLine), findsOneWidget);
      await press(tester, find.widgetWithText(PGo, 'Saada'));
      await tester.pump();
      expect(find.byType(ErrLine), findsNothing, reason: 'the press clears it while it sends');
      reply.last.complete(json(200, {'success': true}));
      await tester.pumpAndSettle();
    });

    testWidgets('the line of a failed „Sobib“ is read out at once', (tester) async {
      final handle = tester.ensureSemantics();
      await open(tester, screens['kodu, an offer']!, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
        '/api/me' => json(200, {'order': {'status': 'active', 'timeZone': 'Europe/Tallinn'}, 'bookings': const <Object>[]}),
        _ => json(200, _homeExtras(requests: [_offer])),
      });
      await press(tester, find.widgetWithText(PGo, 'Sobib'));
      await tester.pumpAndSettle();
      expect(tester.getSemantics(find.text('Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.')), matchesSemantics(isLiveRegion: true, label: 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'));
      handle.dispose();
    });

    testWidgets('the unpaid card\'s button clears the line of a failed „Sobib“', (tester) async {
      final rig = await open(tester, (s) => _home(s, order: {'status': 'pending'}, extras: _homeExtras()), answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
        '/api/me' => json(200, {'order': {'status': 'pending', 'timeZone': 'Europe/Tallinn'}, 'bookings': const <Object>[]}),
        _ => json(200, _homeExtras()),
      });
      await rig.state.home!.acceptProposal(_offer);
      await tester.pumpAndSettle();
      final line = find.text('Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.');
      expect(line, findsOneWidget);
      await press(tester, find.byType(PGo));
      await tester.pump();
      expect(line, findsNothing);
    });

    testWidgets('a withdrawal refused because another member withdrew it first: the load shows it, the thread closes without a line', (tester) async {
      var gone = false;
      final rig = await open(tester, screens['vestlus, waiting with the form']!, answer: (req) async {
        if (req.url.path == '/api/me/requests/cancel') {
          gone = true;
          return json(400, {'error': {'et': 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.'}});
        }
        return json(200, _homeExtras(requests: [gone ? {..._offer, 'status': 'cancelled'} : _offer]));
      });
      await actions['vestlus, waiting with the form']!(tester, rig.state);
      await press(tester, find.widgetWithText(PGo2, 'Võta tagasi'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Võta tagasi').last);
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsNothing);
      expect(find.byType(ErrLine), findsNothing);
    });

    // ---- osa 6d: a note to the housekeeper ----

    /// The note's server: the POST answers `post`, the extras hold `requests`
    Future<http.Response> Function(http.Request) noteServer({Future<http.Response> Function()? post, List<Map<String, dynamic>> Function()? requests}) =>
        (req) async => switch (req.url.path) {
          '/api/me/requests' => post == null ? json(200, {'success': true, 'request': _noteSent, 'providerName': 'Kristiina Tammekivi-Lepasaar'}) : await post(),
          _ => json(200, _homeExtras(requests: requests?.call() ?? const [])),
        };

    testWidgets('Kodu: the last visit and „Kirjuta Kristiinale“ under the next visit, before „Vaata aegu“, each one button', (tester) async {
      final handle = tester.ensureSemantics();
      await open(tester, screens['kodu, the last visit and a message']!);
      expect(find.text('Viimane visiit'), findsOneWidget);
      expect(find.text('2. detsember · Jäta tagasiside'), findsOneWidget);
      expect(find.text('Vannituba ja köök said põhjalikult puhtaks, kraan tilgub endiselt ja vajab meistrit.'), findsOneWidget);
      expect(find.text('Kirjuta Kristiinale'), findsOneWidget);
      final card = tester.getBottomLeft(find.text('10:00')).dy;
      final last = tester.getTopLeft(find.text('Viimane visiit')).dy, write = tester.getTopLeft(find.text('Kirjuta Kristiinale')).dy;
      expect(card < last && last < write, isTrue, reason: 'under the visit card, the last visit first');
      expect(write, lessThan(tester.getTopLeft(find.text('Vaata aegu')).dy));
      expect(tester.getSize(find.ancestor(of: find.text('Kirjuta Kristiinale'), matching: find.byType(InkWell))).height, greaterThanOrEqualTo(64));
      // One button each, its words read whole
      expect(find.bySemanticsLabel(RegExp(r'^Viimane visiit\n2\. detsember · Jäta tagasiside\nVannituba')), findsOneWidget);
      for (final words in ['2. detsember · Jäta tagasiside', 'Kirjuta Kristiinale']) {
        final node = tester.getSemantics(find.text(words));
        expect(node.flagsCollection.isButton, isTrue, reason: words);
        expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue, reason: words);
      }
      expect(tester.getSemantics(find.text('Kirjuta Kristiinale')).label, 'Kirjuta Kristiinale');
      handle.dispose();
      await press(tester, find.text('Kirjuta Kristiinale'));
      await tester.pumpAndSettle();
      expect(find.byType(NoteScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Kodu'), findsOneWidget, reason: 'back to Kodu');
      expect(find.text('Sõnum koduhoidjale'), findsOneWidget);
      expect(find.text('Küsi või anna teada, mis on oluline. Koduhoidja näeb sõnumit kohe ja vastab siia.'), findsOneWidget);
      expect(find.text('nt võti on nüüd naabri juures'), findsOneWidget);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await press(tester, find.text('2. detsember · Jäta tagasiside'));
      await tester.pumpAndSettle();
      expect(find.text('Tagasiside koduhoidjale'), findsOneWidget);
      expect(find.text('Visiit: 2. detsember. Kirjuta, mis läks hästi või mida järgmine kord tähele panna. Koduhoidja näeb sõnumit kohe ja vastab siia.'), findsOneWidget);
      expect(find.text('Kodu'), findsWidgets, reason: 'back to Kodu');
    });

    testWidgets('the cards wait for what Kodu shows first; „Kirjuta“ needs a name and the last visit a visit that happened', (tester) async {
      // No visit ahead and no extras yet: Kodu waits, and so do they (a visit ahead shows at once, and they with it)
      await open(tester, (s) => _home(s, bookings: [_homeDone], extras: null));
      expect(find.text('Viimane visiit'), findsNothing);
      expect(find.textContaining('Kirjuta'), findsNothing);
      await open(tester, screens['kodu, a visit with no name']!);
      expect(find.textContaining('Kirjuta'), findsNothing);
      expect(find.text('Viimane visiit'), findsNothing);
      await open(tester, (s) => _home(s, bookings: [_homeVisit, {..._homeDone, 'status': 'cancelled'}], extras: _homeExtras()));
      expect(find.text('Viimane visiit'), findsNothing, reason: 'a cancelled visit did not happen');
      expect(find.text('Kirjuta Kristiinale'), findsOneWidget);
    });

    testWidgets('the note: the eyebrow, the title, the field and who answers; „Saada sõnum“ waits for five characters', (tester) async {
      final rig = await open(tester, screens['sõnum and the error']!);
      await _push(tester, NoteScreen(state: rig.state, home: rig.state.home!, visit: _homeDone, back: 'home.tabCalendar'));
      expect(find.text('SÕNUM'), findsOneWidget);
      expect(find.text('Tagasiside koduhoidjale'), findsOneWidget);
      expect(find.text('SINU SÕNUM'), findsOneWidget);
      expect(find.text('nt eelmine kord jäi välisuks lukust lahti, palun vaata järgmine kord üle'), findsOneWidget);
      expect(find.text('Koduhoidja vastab siia.'), findsNothing, reason: 'the lead already says it');
      expect(find.text('Ajad'), findsOneWidget, reason: 'back to Ajad');
      expect(find.text('Selle teenuse jaoks ei ole sinu kodul veel spetsialisti.'), findsNothing, reason: 'the home has a housekeeper');
      expect(tester.widget<TextField>(find.byType(TextField)).maxLength, 500);
      for (final (text, open) in [('', false), ('abcd', false), ('   abcd   ', false), ('abcde', true)]) {
        await tester.enterText(find.byType(TextField), text);
        await tester.pump();
        expect(tester.widget<PGo>(find.widgetWithText(PGo, 'Saada sõnum')).onPressed != null, open, reason: '„$text“');
      }
      expect(find.byType(PGo2), findsNothing, reason: 'one button, as the web');
    });

    testWidgets('a partner\'s name in the eyebrow where the home sees it', (tester) async {
      final rig = await open(tester, (s) => _home(s, bookings: [_homeDone], extras: {
            ..._homeExtras(),
            'categories': [
              {'id': 'cleaning', 'orderable': true, 'partnerName': 'Puhas Kodu OÜ · koristus'},
            ],
          }));
      await _push(tester, NoteScreen(state: rig.state, home: rig.state.home!, visit: null, back: 'home.tabKodu'));
      expect(find.text('SÕNUM · PUHAS KODU'), findsOneWidget);
      expect(find.text('Sõnum koduhoidjale'), findsOneWidget);
    });

    testWidgets('a home that does not see its partner has „Sõnum“ alone in the eyebrow, as the web (minu.html:2429)', (tester) async {
      final rig = await open(tester, (s) => _home(s, bookings: [_homeDone], extras: {
            ..._homeExtras(),
            'showProvider': false,
            'categories': [
              {'id': 'cleaning', 'orderable': true, 'partnerName': 'Puhas Kodu OÜ · koristus'},
            ],
          }));
      await _push(tester, NoteScreen(state: rig.state, home: rig.state.home!, visit: null, back: 'home.tabKodu'));
      expect(find.text('SÕNUM'), findsOneWidget);
    });

    testWidgets('a second tap on „Saada sõnum“ in the same frame sends one note', (tester) async {
      var posts = 0;
      final rig = await open(tester, screens['sõnum, sent']!, answer: noteServer(post: () async {
        posts++;
        return json(200, {'success': true, 'request': _noteSent, 'providerName': 'Kristiina Tammekivi-Lepasaar'});
      }));
      await _push(tester, NoteScreen(state: rig.state, home: rig.state.home!, visit: _homeDone, back: 'home.tabCalendar'));
      await tester.enterText(find.byType(TextField), 'Aitäh, kõik oli hea');
      await tester.ensureVisible(find.widgetWithText(PGo, 'Saada sõnum'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(PGo, 'Saada sõnum'));
      await tester.tap(find.widgetWithText(PGo, 'Saada sõnum'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(posts, 1);
    });

    testWidgets('a home with no housekeeper: the cream line, „Soovin seda“, the interest line, and still five characters', (tester) async {
      final rig = await open(tester, screens['sõnum, no housekeeper']!);
      await actions['sõnum, no housekeeper']!(tester, rig.state);
      expect(find.text('Selle teenuse jaoks ei ole sinu kodul veel spetsialisti.'), findsOneWidget);
      expect(find.text('See ei ole tellimus, paneme ainult sinu huvi kirja.'), findsOneWidget);
      expect(tester.widget<PGo>(find.widgetWithText(PGo, 'Soovin seda')).onPressed, isNull, reason: 'the server refuses under five');
      await tester.enterText(find.byType(TextField), 'Aitäh');
      await tester.pump();
      expect(tester.widget<PGo>(find.widgetWithText(PGo, 'Soovin seda')).onPressed, isNotNull);
      // Ajad has no „Tagasiside“ where the home has no housekeeper; Kodu keeps the last visit
      await press(tester, find.byType(PBack));
      await tester.pumpAndSettle();
      await _push(tester, TimesScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('2. detsember'), findsOneWidget);
      expect(find.text('Tagasiside'), findsNothing);
    });

    testWidgets('Ajad: „Tagasiside“ on a visit done, none on a cancelled one; it opens the note on that visit', (tester) async {
      final rig = await open(tester, (s) => _home(s, bookings: [_homeDone, {..._homeDone, 'id': 'bx', 'status': 'cancelled', 'scheduledAt': '2026-11-25T08:00:00.000Z'}], extras: _homeExtras()));
      await _push(tester, TimesScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('25. november'), findsOneWidget);
      expect(find.text('Tagasiside'), findsOneWidget);
      await press(tester, find.text('Tagasiside'));
      await tester.pumpAndSettle();
      expect(find.text('Tagasiside koduhoidjale'), findsOneWidget);
      expect(find.text('Visiit: 2. detsember. Kirjuta, mis läks hästi või mida järgmine kord tähele panna. Koduhoidja näeb sõnumit kohe ja vastab siia.'), findsOneWidget);
      expect(find.text('Ajad'), findsOneWidget);
    });

    testWidgets('„Saadan…“ rests the button, the back link, the way back and the field', (tester) async {
      final answer = Completer<http.Response>();
      final rig = await open(tester, screens['sõnum, sent']!, answer: noteServer(post: () => answer.future));
      await _push(tester, NoteScreen(state: rig.state, home: rig.state.home!, visit: _homeDone, back: 'home.tabCalendar'));
      await tester.enterText(find.byType(TextField), 'Aitäh, kõik oli hea');
      await press(tester, find.widgetWithText(PGo, 'Saada sõnum'));
      await tester.pump();
      expect(find.widgetWithText(PGo, 'Saadan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      // The check replaces the form: a tap cannot reopen the field, so nothing is written that would be lost
      await tester.tap(find.byType(TextField), warnIfMissed: false);
      await tester.pump();
      expect(tester.testTextInput.hasAnyClients, isFalse);
      expect(find.text('Aitäh, kõik oli hea'), findsOneWidget);
      await press(tester, find.byType(PBack));
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(NoteScreen), findsOneWidget);
      answer.complete(json(200, {'success': true, 'request': _noteSent, 'providerName': 'Kristiina Tammekivi-Lepasaar'}));
      await tester.pumpAndSettle();
      expect(find.text('Sõnum on saadetud'), findsOneWidget);
    });

    testWidgets('a refusal says the server\'s sentence and keeps what was written', (tester) async {
      final rig = await open(tester, screens['sõnum and the error']!, answer: noteServer(post: () async => json(429, {'error': fiveOpen})));
      await _sendNote(tester, rig.state);
      expect(find.text(fiveOpen['et']!), findsOneWidget);
      expect(find.text('Aitäh, kõik oli hea. Järgmine kord palun ka rõdu.'), findsOneWidget);
      expect(find.widgetWithText(PGo, 'Saada sõnum'), findsOneWidget);
      expect(find.byType(NoteScreen), findsOneWidget);
      // The field opens again to be changed
      await tester.tap(find.byType(TextField));
      await tester.pump();
      expect(tester.testTextInput.hasAnyClients, isTrue);
    });

    testWidgets('the check: what was sent and who answers, „Ava“ opens the thread going back to Ajad, the screen stays', (tester) async {
      final rig = await open(tester, screens['sõnum, sent']!, answer: noteServer(requests: () => [_noteSent]));
      await _push(tester, TimesScreen(state: rig.state, home: rig.state.home!));
      await press(tester, find.text('Tagasiside'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Aitäh, kõik oli hea. Järgmine kord palun ka rõdu.');
      await press(tester, find.widgetWithText(PGo, 'Saada sõnum'));
      await tester.pumpAndSettle();
      expect(find.byType(DoneMark), findsOneWidget);
      expect(find.text('Sõnum on saadetud'), findsOneWidget);
      // A screen reader hears the check as it comes, as in 6c
      expect(find.byWidgetPredicate((w) => w is Semantics && w.properties.header == true && w.properties.liveRegion == true), findsOneWidget);
      expect(find.text('Tagasiside koduhoidjale'), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar vastab kirjalikult. Vastus tuleb siia.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      expect(find.byType(NoteScreen), findsOneWidget, reason: 'it does not close by itself');
      // „Ava“ and „Selge“ under each other, as wide as the page's other buttons
      final ava = tester.getRect(find.widgetWithText(PGo, 'Ava')), selge = tester.getRect(find.widgetWithText(PGo2, 'Selge'));
      expect(ava.top, lessThan(selge.top));
      expect(ava.width, 356);
      expect(selge.width, 356);
      await tester.tap(find.widgetWithText(PGo, 'Ava'));
      await tester.tap(find.widgetWithText(PGo, 'Ava'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(find.byType(ThreadScreen), findsOneWidget);
      expect(find.byType(NoteScreen), findsNothing);
      expect(find.text('Ajad'), findsOneWidget, reason: 'the thread goes back where the note came from');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(TimesScreen), findsOneWidget);
    });

    testWidgets('„Selge“ closes the check; Kodu shows the note waiting even while the load after it hangs', (tester) async {
      final hang = Completer<http.Response>();
      var sent = false;
      await open(tester, (s) => _home(s, bookings: [_homeDone], extras: _homeExtras()), answer: (req) async {
        if (req.url.path == '/api/me/requests') {
          sent = true;
          return json(200, {'success': true, 'request': _noteSent, 'providerName': null});
        }
        return sent ? hang.future : json(200, _homeExtras());
      });
      await press(tester, find.text('Kirjuta Kristiinale'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Aitäh, kõik oli hea');
      await press(tester, find.widgetWithText(PGo, 'Saada sõnum'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Kristiina Tammekivi-Lepasaar vastab kirjalikult. Vastus tuleb siia.'), findsOneWidget, reason: 'the home\'s housekeeper');
      await tester.tap(find.widgetWithText(PGo2, 'Selge'));
      await tester.pumpAndSettle();
      expect(find.byType(NoteScreen), findsNothing);
      expect(find.text('Sõnum koduhoidjale'), findsOneWidget);
      expect(find.text('Vastus on veel tulemata. Kui tahad midagi lisada, ava ja kirjuta juurde.'), findsOneWidget);
      hang.complete(json(200, _homeExtras(requests: [_noteSent])));
      await tester.pumpAndSettle();
    });
  });

  group('Konto (pere)', () {
    Future<Rig> open(
      WidgetTester tester, {
      Map<String, dynamic>? order,
      Map<String, dynamic>? extras,
      bool noExtras = false,
      Map<String, dynamic>? viewer,
      Future<http.Response> Function(http.Request req)? answer,
    }) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: answer ?? (_) async => json(200, {}));
      await show(tester, _home(rig.state, order: order ?? _kontoOrder, extras: noExtras ? null : extras ?? _kontoExtras(), viewer: viewer), 390,
          height: 844);
      return rig;
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await tester.ensureVisible(find.text(text).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    List<String> rowNames(WidgetTester tester) => [for (final r in tester.widgetList<PRow>(find.byType(PRow))) r.name];

    testWidgets('Konto has the family\'s card and, in the web\'s order, the rows whose screen the app has', (tester) async {
      final rig = await open(tester);
      await tapText(tester, 'Konto');
      // As the desk's Konto: the name and one line, no initial
      expect(find.byType(PWho), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaare põik 112-45, 10141 Tallinn'), findsOneWidget);
      // A viewer who is not the owner has no Anna kodu üle; one home has no Kodud card; Pere has nobody yet
      expect(rowNames(tester), ['Kokkulepe Kristiinaga', 'Pere', 'Olen eemal', 'Juhised koduhoidjale', 'Soovita Kristiinat', 'Teavitused', 'Keel',
        'Kes sinu kodu eest hoolitseb', 'Hooldus', 'Kustuta konto']);
      expect(find.byType(PRows), findsNWidgets(3));
      expect(tester.widget<PRow>(find.widgetWithText(PRow, 'Pere')).side, isNull, reason: 'nobody listed: no side');
      expect(find.widgetWithText(PRow, 'Lisa kuupäevad'), findsOneWidget);
      expect(find.widgetWithText(PRow, 'Väljas'), findsOneWidget);
      expect(find.widgetWithText(PRow, 'Eesti'), findsOneWidget);
      expect(find.text('Logi välja'), findsOneWidget);
      expect(rig.paths, ['GET /api/me/homes'], reason: 'opening Konto asks only for the homes (osa 7h2)');
    });

    testWidgets('a home with no housekeeper has no Kokkulepe and no Soovita', (tester) async {
      await open(tester, order: {'provider': null}, extras: _noCleaner);
      await tapText(tester, 'Konto');
      // Nobody comes and the viewer is not the owner who could invite one: no Inimesed; a named viewer has Hooldus
      // (minu.js:179)
      expect(rowNames(tester), ['Pere', 'Juhised koduhoidjale', 'Teavitused', 'Keel', 'Hooldus', 'Kustuta konto']);
      expect(find.byType(PRows), findsNWidgets(3));
      expect(find.widgetWithText(PRow, 'Sees'), findsOneWidget, reason: 'extras with no upkeep read the page\'s own: on');
    });

    testWidgets('a home whose answer names no viewer and no partner has no third group, as minu.js:179', (tester) async {
      await open(tester, order: {'provider': null}, extras: _noCleaner, viewer: const {});
      await tapText(tester, 'Konto');
      expect(rowNames(tester), ['Pere', 'Juhised koduhoidjale', 'Teavitused', 'Keel']);
      expect(find.byType(PRows), findsNWidgets(2));
    });

    testWidgets('„Logi välja“ on the family\'s Konto signs out and shows sign-in', (tester) async {
      final rig = await open(tester);
      await tapText(tester, 'Konto');
      await tester.ensureVisible(find.text('Logi välja'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Logi välja'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.state.phase, Phase.signedOut);
      expect(find.byType(KontoTab), findsNothing);
      expect(find.text('Saada kood'), findsOneWidget);
    });

    List<String> typed(WidgetTester tester) => [for (final f in tester.widgetList<TextField>(find.byType(TextField))) f.controller!.text];

    testWidgets('Pere: „Lisa inimene“ opens the form; a card removed above a new one leaves what was typed on its own card; „Salvesta“ sends the list once', (tester) async {
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [_jaan, _vanaema]}, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path != '/api/me/contacts') return json(200, {});
        final sent = ((jsonDecode(req.body) as Map)['contacts'] as List).cast<Map<String, dynamic>>();
        return json(200, {'success': true, 'contacts': [for (final c in sent) {'id': 'r${c['name']}', ...c}]});
      });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Jaan Maasikas, Vanaema');
      expect(find.byType(HomePeopleScreen), findsOneWidget);
      expect(find.text(t('home.whoElse')), findsOneWidget);
      expect(find.text('SINA'), findsOneWidget, reason: 'the owner\'s own card');
      expect(find.text('jaan@example.com'), findsOneWidget);
      expect(find.text('+372 5987 6543'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      await tapText(tester, 'Lisa inimene');
      expect(find.text('Uus inimene'), findsOneWidget);
      expect(typed(tester), ['Jaan Maasikas', '', 'jaan@example.com', 'Vanaema', '+372 5987 6543', '', '', '', '']);
      await tester.enterText(find.byType(TextField).at(6), 'Liis Lepp');
      await tester.pumpAndSettle();
      await tapText(tester, 'Märgi üürnikuks');
      expect(find.text(t('home.tenantHint')), findsOneWidget);
      // The web's justify-between: „Eemalda“ at the card's edge, under the fields' edge
      expect(tester.getTopRight(find.widgetWithText(PLink, 'Eemalda').last).dx, moreOrLessEquals(tester.getTopRight(find.byType(TextField).last).dx, epsilon: 1));
      await tester.ensureVisible(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      expect(typed(tester), ['Vanaema', '+372 5987 6543', '', 'Liis Lepp', '', '']);
      expect(rig.calls, isEmpty, reason: 'nothing is sent before „Salvesta“');
      await tapText(tester, 'Salvesta');
      expect(jsonDecode(rig.calls.single.body), {
        'contacts': [_vanaema, {'name': 'Liis Lepp', 'email': '', 'phone': '', 'notify': true, 'role': 'tenant'}],
      });
      expect(find.byType(TextField), findsNothing);
      expect(find.text('Salvestatud'), findsOneWidget);
      expect(find.text('Liis Lepp'), findsOneWidget);
      expect(find.text('ÜÜRNIK'), findsOneWidget);
      expect(find.text('Jaan Maasikas'), findsNothing);
      // „Muuda“ at the page's edge, as the cards'
      expect(tester.getTopRight(find.widgetWithText(PLink, 'Muuda')).dx, moreOrLessEquals(tester.getTopRight(find.byType(PSheet).first).dx, epsilon: 1));
      await tester.pump(const Duration(seconds: 3));
      expect(find.text('Salvestatud'), findsNothing);
    });

    testWidgets('Pere: „Muuda“ and „Salvesta“ send a quieted person, a tenant and a name alone back as they are; „Muuda“ hides while the form is open', (tester) async {
      final quiet = {..._jaan, 'notify': false};
      final tenant = {..._vanaema, 'role': 'tenant'};
      const mari = {'id': 'k5', 'name': 'Mari', 'email': '', 'phone': '', 'notify': true, 'role': 'household'};
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [quiet, tenant, mari]}, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path != '/api/me/contacts') return json(200, {});
        return json(200, {'success': true, 'contacts': (jsonDecode(req.body) as Map)['contacts']});
      });
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      expect(find.text(rig.state.t('home.sameTimes')), findsOneWidget, reason: 'a name with no address or phone');
      await tapText(tester, 'Muuda');
      expect(find.text('Muuda'), findsNothing);
      await tapText(tester, 'Salvesta');
      expect(jsonDecode(rig.calls.single.body), {'contacts': [quiet, tenant, mari]});
    });

    testWidgets('Pere: „Eemalda“ takes the card it is on; the field being typed in keeps the keyboard when a card above goes; a second „Lisa inimene“ keeps what was typed', (tester) async {
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [_jaan, _vanaema]}, extras: _peopleExtras()..['maxContacts'] = 6);
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Muuda');
      await tester.ensureVisible(find.text('Eemalda').at(1));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').at(1));
      await tester.pumpAndSettle();
      expect(typed(tester), ['Jaan Maasikas', '', 'jaan@example.com']);
      await tapText(tester, 'Lisa inimene');
      await tester.enterText(find.byType(TextField).at(3), 'Liis Lepp');
      await tester.pumpAndSettle();
      await tapText(tester, 'Lisa inimene');
      expect(typed(tester), ['Jaan Maasikas', '', 'jaan@example.com', 'Liis Lepp', '', '', '', '', '']);
      await tester.ensureVisible(find.text('Eemalda').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').last);
      await tester.pumpAndSettle();
      await tester.showKeyboard(find.byType(TextField).at(3));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      expect(typed(tester), ['Liis Lepp', '', '']);
      final focused = FocusManager.instance.primaryFocus;
      expect([for (final e in tester.widgetList<EditableText>(find.byType(EditableText))) if (e.focusNode == focused) e.controller.text], ['Liis Lepp']);
    });

    testWidgets('Pere: „Salvestan…“ holds the fields, the links and the way back until the answer', (tester) async {
      final answer = Completer<http.Response>();
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [_jaan]}, extras: _peopleExtras(), answer: (req) {
        return req.url.path == '/api/me/contacts' ? answer.future : Future.value(json(200, {}));
      });
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Muuda');
      await tester.ensureVisible(find.text('Salvesta'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Salvesta'));
      await tester.pump();
      expect(find.text('Salvestan…'), findsOneWidget);
      expect(tester.widget<IgnorePointer>(find.ancestor(of: find.byType(TextField).first, matching: find.byType(IgnorePointer)).first).ignoring, isTrue);
      for (final link in ['Lisa inimene', 'Märgi üürnikuks', 'Eemalda', 'Loobu']) {
        expect(tester.widget<PLink>(find.widgetWithText(PLink, link).first).onPressed, isNull, reason: link);
      }
      expect(tester.widget<PopScope>(find.byType(PopScope).last).canPop, isFalse);
      answer.complete(json(200, {'success': true, 'contacts': [_jaan]}));
      await tester.pumpAndSettle();
      expect(find.text('Salvestatud'), findsOneWidget);
      expect(tester.widget<PopScope>(find.byType(PopScope).last).canPop, isTrue);
    });

    testWidgets('Pere: a form left unsaved is there on the next opening; „Loobu“ puts the list back and sends nothing', (tester) async {
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [_jaan, _vanaema]}, extras: _peopleExtras());
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Lisa inimene');
      await tester.enterText(find.byType(TextField).at(6), 'Liis Lepp');
      await tester.pumpAndSettle();
      Navigator.of(tester.element(find.byType(HomePeopleScreen))).pop();
      await tester.pumpAndSettle();
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      expect(typed(tester), ['Jaan Maasikas', '', 'jaan@example.com', 'Vanaema', '+372 5987 6543', '', 'Liis Lepp', '', '']);
      expect(find.text('Salvesta'), findsOneWidget);
      await tapText(tester, 'Loobu');
      expect(find.byType(TextField), findsNothing);
      expect(find.text('Liis Lepp'), findsNothing);
      expect(find.text('Muuda'), findsOneWidget);
      expect(rig.calls, isEmpty);
      Navigator.of(tester.element(find.byType(HomePeopleScreen))).pop();
      await tester.pumpAndSettle();
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      expect(find.byType(TextField), findsNothing, reason: '„Loobu“ dropped the form for good');
    });

    testWidgets('Inimesed: a work keeps its width while it sends, so the next work does not move', (tester) async {
      final answer = Completer<http.Response>();
      final was = shareSheet;
      shareSheet = (text, origin) async => true;
      addTearDown(() => shareSheet = was);
      // „Aed“ first: shorter than „Saadan…“, so the link would grow while it sends
      final extras = _peopleExtras();
      final works = (extras['categories'] as List).cast<Map<String, dynamic>>();
      extras['categories'] = [...works.where((c) => c['id'] == 'garden'), ...works.where((c) => c['id'] != 'garden')];
      final rig = await open(tester, viewer: _owner, extras: extras, answer: (req) => answer.future);
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      final before = tester.getTopLeft(find.text('Lemmikloomad'));
      await tester.tap(find.text('Aed'));
      await tester.pump();
      expect(find.text('Saadan…'), findsOneWidget);
      final sending = tester.renderObject<RenderParagraph>(find.descendant(of: find.text('Saadan…'), matching: find.byType(RichText)));
      expect(sending.constraints.maxWidth, greaterThanOrEqualTo(sending.getMaxIntrinsicWidth(double.infinity) - 0.01), reason: '„Saadan…“ whole on one line');
      for (final link in ['Lemmikloomad', 'Eemalda']) {
        expect(tester.widget<PLink>(find.widgetWithText(PLink, link).first).onPressed, isNull, reason: link);
      }
      expect(tester.getTopLeft(find.text('Lemmikloomad')), before);
      answer.complete(json(200, {'url': 'https://sukoda.ee/haldus?kutse=garden'}));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(find.text('Lemmikloomad')), before);
    });

    testWidgets('Pere: a member reads the list: „Omanik“ on the owner, „Sina“ on their own card, no form', (tester) async {
      final rig = await open(tester, viewer: {'name': 'Jaan', 'role': 'member', 'primary': false, 'email': 'JAAN@example.com'},
          order: {..._kontoOrder, 'contacts': [_jaan, _vanaema]}, extras: _peopleExtras());
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('OMANIK'), findsOneWidget);
      expect(find.text('SINA'), findsOneWidget);
      expect(find.text('Lisa inimene'), findsNothing);
      expect(find.text('Muuda'), findsNothing);
      expect(find.text('Eemalda'), findsNothing);
    });

    testWidgets('Pere: a wrong address keeps the form and what was typed and says the server\'s sentence; „Lisa inimene“ rests at the limit', (tester) async {
      final rig = await open(tester, viewer: _owner, order: {..._kontoOrder, 'contacts': [_jaan, _vanaema]}, extras: _peopleExtras(),
          answer: (req) async => req.url.path == '/api/me/contacts'
              ? json(400, {'error': {'et': 'E-posti aadress ei ole õige: liis@', 'en': 'The e-mail address is not valid: liis@'}})
              : json(200, {}));
      await _push(tester, HomePeopleScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Lisa inimene');
      expect(tester.widget<PLink>(find.widgetWithText(PLink, 'Lisa inimene')).onPressed, isNull, reason: 'three of three');
      await tester.enterText(find.byType(TextField).at(6), 'Liis');
      await tester.enterText(find.byType(TextField).at(8), 'liis@');
      await tapText(tester, 'Salvesta');
      expect(find.text('E-posti aadress ei ole õige: liis@'), findsOneWidget);
      expect(typed(tester).sublist(6), ['Liis', '', 'liis@']);
      expect(find.text('Salvestatud'), findsNothing);
    });

    testWidgets('Inimesed: „Eemalda“ asks first and „Loobu“ sends nothing; the housekeeper\'s removal takes Kokkulepe and Soovita off Konto at once', (tester) async {
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path == '/api/me/providers/disconnect') return json(200, {'success': true});
        // The load after it fails: what the screen shows is the app's own
        return json(503, {});
      });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      expect(rowNames(tester), containsAll(['Kokkulepe Kristiinaga', 'Soovita Kristiinat']));
      await tapText(tester, 'Kes sinu kodu eest hoolitseb');
      expect(find.text('KORISTUS'), findsOneWidget);
      expect(find.text('Toomas Tamm · Tamm OÜ'), findsOneWidget);
      // Beside „Eemalda“ on 390 px „phone · address“ does not fit: the phone has its own line, whole
      expect((find.text('+372 5000 0002').evaluate().length, find.text('toomas@example.com').evaluate().length), (1, 1));
      await tester.tap(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      expect(find.text(t('home.disconnectAsk')), findsOneWidget);
      await tester.tap(find.text('Loobu'));
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty);
      await tester.tap(find.text('Eemalda').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eemalda').last);
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.first.body), {'category': 'cleaning'});
      expect(find.text('KORISTUS'), findsNothing);
      expect(find.text('Toomas Tamm · Tamm OÜ'), findsOneWidget);
      Navigator.of(tester.element(find.byType(HomePartnersScreen))).pop();
      await tester.pumpAndSettle();
      expect(rowNames(tester), isNot(contains('Kokkulepe Kristiinaga')));
      expect(rowNames(tester), isNot(contains('Soovita Kristiinat')));
    });

    testWidgets('Inimesed: „Eemaldan…“ while it runs and the other links rest; a refused removal says why in the app\'s words and the row stays', (tester) async {
      var answer = Completer<http.Response>();
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) {
        return req.url.path == '/api/me/providers/disconnect' ? answer.future : Future.value(json(200, {}));
      });
      final t = rig.state.t;
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      Future<void> remove() async {
        await tester.tap(find.text('Eemalda').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Eemalda').last);
        await tester.pump();
      }

      await remove();
      expect(find.text('Eemaldan…'), findsOneWidget);
      for (final link in ['Eemalda', 'Lemmikloomad', 'Aed']) {
        expect(tester.widget<PLink>(find.widgetWithText(PLink, link)).onPressed, isNull, reason: link);
      }
      answer.complete(json(429, {'error': 'Too many requests'}));
      await tester.pumpAndSettle();
      expect(find.text(t('home.errMany')), findsOneWidget);
      expect(find.text('KORISTUS'), findsOneWidget);
      answer = Completer<http.Response>();
      await remove();
      answer.complete(json(400, {'error': 'Active subscription'}));
      await tester.pumpAndSettle();
      expect(find.text(t('home.maintFailed')), findsOneWidget);
      expect(find.text(t('home.errMany')), findsNothing);
      expect(find.text('Active subscription'), findsNothing);
      expect(find.text('KORISTUS'), findsOneWidget);
    });

    testWidgets('Inimesed: each work clears the last one\'s error', (tester) async {
      final was = shareSheet;
      shareSheet = (text, origin) async => true;
      addTearDown(() => shareSheet = was);
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path != '/api/haldus/invite-partner') return json(200, {});
        return (jsonDecode(req.body) as Map)['role'] == 'pets' ? json(429, {'error': 'Too many requests'}) : json(200, {'url': 'https://sukoda.ee/haldus?kutse=garden'});
      });
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Lemmikloomad');
      expect(find.text(rig.state.t('home.errMany')), findsOneWidget);
      await tapText(tester, 'Aed');
      expect(find.text(rig.state.t('home.errMany')), findsNothing);
      expect(find.text('https://sukoda.ee/haldus?kutse=garden'), findsOneWidget);
    });

    testWidgets('Inimesed: „Eemalda“ only on a row the server lets go', (tester) async {
      final extras = _peopleExtras();
      final rows = (extras['partners'] as List).cast<Map<String, dynamic>>();
      extras['partners'] = [rows[0], {...rows[1], 'canDisconnect': false}];
      final rig = await open(tester, viewer: _owner, extras: extras);
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('Eemalda'), findsOneWidget);
      expect((find.text('KORISTUS').evaluate().length, find.text('MEISTER').evaluate().length), (1, 1));
    });

    testWidgets('Inimesed: a member reads who comes, with no „Eemalda“ and no invite', (tester) async {
      final extras = _peopleExtras();
      extras['partners'] = [
        for (final p in (extras['partners'] as List).cast<Map<String, dynamic>>()) p['category'] == 'handyman' ? {...p, 'phone': '5000', 'email': 't@tamm.ee'} : p,
      ];
      final rig = await open(tester, viewer: {'name': 'Jaan Maasikas', 'role': 'member', 'primary': false, 'email': 'jaan@example.com'}, extras: extras);
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('KORISTUS'), findsOneWidget);
      expect(find.text('Eemalda'), findsNothing);
      expect(find.text('Lemmikloomad'), findsNothing);
      // „phone · address“ that fits is one line, as the web's (the test font draws every letter a square)
      expect(find.text('5000 · t@tamm.ee'), findsOneWidget);
    });

    testWidgets('Inimesed: a work asks once, shows its link and shares the words with it; a second press shares again; „Kopeeri“ copies the words; another work clears „Kopeeritud“', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final was = shareSheet;
      final shared = <String>[];
      shareSheet = (text, origin) async {
        shared.add(text);
        return true;
      };
      addTearDown(() => shareSheet = was);
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path != '/api/haldus/invite-partner') return json(200, {});
        return json(200, {'url': 'https://sukoda.ee/haldus?kutse=${(jsonDecode(req.body) as Map)['role']}'});
      });
      final t = rig.state.t;
      const pets = 'https://sukoda.ee/haldus?kutse=pets';
      final words = '${t('home.inviteShareText')} $pets';
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(find.text('KES SINU KODUS VEEL KÄIB?'), findsOneWidget);
      expect(find.text(t('home.invitePeopleLead')), findsOneWidget);
      await tapText(tester, 'Lemmikloomad');
      expect(jsonDecode(rig.calls.single.body), {'role': 'pets', 'lang': 'et'});
      expect(shared, [words]);
      expect(find.text(pets), findsOneWidget);
      await tester.tap(find.widgetWithText(PGo2, 'Kopeeri'));
      await tester.pumpAndSettle();
      expect(copied, words);
      expect(find.widgetWithText(PGo2, 'Kopeeritud'), findsOneWidget);
      await tapText(tester, 'Lemmikloomad');
      expect(rig.calls, hasLength(1), reason: 'the link is known');
      expect(shared, [words, words]);
      expect(find.widgetWithText(PGo2, 'Kopeeri'), findsOneWidget, reason: 'every press clears „Kopeeritud“');
      await tapText(tester, 'Aed');
      expect(rig.calls, hasLength(2));
      expect(find.text('https://sukoda.ee/haldus?kutse=garden'), findsOneWidget);
      expect(find.text(pets), findsNothing);
    });

    testWidgets('Inimesed after a change of the home\'s type reads the works again on open, once', (tester) async {
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path == '/api/me/home-type') return json(200, {'maintenance': {'homeType': 'apartment'}});
        if (req.url.path == '/api/me/extras') return json(200, {..._peopleExtras(), 'categories': _kontoExtras()['categories']});
        return json(200, {});
      });
      unawaited(rig.state.home!.setHomeType('apartment'));
      await tester.pumpAndSettle();
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(rig.calls.where((c) => c.url.path == '/api/me/extras'), hasLength(1));
      expect(find.text('Aed'), findsNothing);
      Navigator.of(tester.element(find.byType(HomePartnersScreen))).pop();
      await tester.pumpAndSettle();
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(rig.calls.where((c) => c.url.path == '/api/me/extras'), hasLength(1));
    });

    testWidgets('Inimesed after a change of the home\'s type: a failed load says so, the old works rest, „Proovi uuesti“ loads them', (tester) async {
      var down = true;
      final rig = await open(tester, viewer: _owner, extras: _peopleExtras(), answer: (req) async {
        if (req.url.path == '/api/me/home-type') return json(200, {'maintenance': {'homeType': 'apartment'}});
        if (req.url.path == '/api/me/extras') {
          if (down) throw http.ClientException('offline');
          final x = _peopleExtras();
          return json(200, {...x, 'categories': [for (final c in x['categories'] as List) if ((c as Map)['id'] != 'garden') c]});
        }
        return json(200, {});
      });
      unawaited(rig.state.home!.setHomeType('apartment'));
      await tester.pumpAndSettle();
      await _push(tester, HomePartnersScreen(state: rig.state, home: rig.state.home!));
      expect(find.text(rig.state.t('shell.netFail')), findsOneWidget);
      await tester.tap(find.text('Aed'));
      await tester.pumpAndSettle();
      expect(rig.calls.where((c) => c.url.path == '/api/haldus/invite-partner'), isEmpty, reason: 'the old type\'s work rests');
      down = false;
      await tapText(tester, rig.state.t('app.retry'));
      expect(find.text(rig.state.t('shell.netFail')), findsNothing);
      expect(find.text('Aed'), findsNothing);
      await tester.tap(find.text('Lemmikloomad'));
      await tester.pump();
      expect(rig.calls.where((c) => c.url.path == '/api/haldus/invite-partner'), hasLength(1), reason: 'the new type\'s work sends');
      await tester.pumpAndSettle();
    });

    testWidgets('Kokkulepe with nothing included shows no „Sisaldub“ line; an hourly price is the price', (tester) async {
      final extras = _kontoExtras()
        ..['categories'] = [
          {'id': 'cleaning', 'orderable': true, 'priceLabel': {'text': '35 € tund', 'included': false}},
        ];
      final rig = await open(tester, order: {..._kontoOrder, 'schedule': {'frequency': 'weekly', 'active': true}}, extras: extras);
      await _push(tester, DealScreen(state: rig.state, home: rig.state.home!));
      expect(find.text(rig.state.t('home.includedLabel')), findsNothing);
      expect(find.widgetWithText(PLine, '35 € tund'), findsOneWidget);
    });

    testWidgets('each row opens its screen with its title and „‹ Konto“, which goes back to Konto', (tester) async {
      await open(tester);
      await tapText(tester, 'Konto');
      for (final (row, screen) in [('Kokkulepe Kristiinaga', DealScreen), ('Soovita Kristiinat', ShareScreen), ('Teavitused', NotifyScreen)]) {
        await tapText(tester, row);
        expect(find.byType(screen), findsOneWidget);
        expect(find.descendant(of: find.byType(screen), matching: find.text(row)), findsOneWidget, reason: 'the title');
        await tester.tap(find.widgetWithText(PBack, 'Konto'));
        await tester.pumpAndSettle();
        expect(find.byType(screen), findsNothing);
        expect(find.byType(KontoTab), findsOneWidget);
      }
    });

    testWidgets('Kokkulepe: the rhythm, the price and what is included; „Kirjuta …“ opens the note with no visit, back to Kokkulepe', (tester) async {
      final rig = await open(tester);
      await _push(tester, DealScreen(state: rig.state, home: rig.state.home!));
      expect(find.widgetWithText(PLine, 'Üle nädala, kolmapäev 10:00'), findsOneWidget);
      expect(find.widgetWithText(PLine, '145,50 € kord'), findsOneWidget);
      expect(find.text(rig.state.t('home.includedLabel')), findsOneWidget);
      expect(find.text('Kuni neli tundi korraga: köök, vannituba, magamistoad ja elutuba'), findsOneWidget);
      // Igal visiidil lisaks · Lilled is a row that leads to Telli (osa 7f)
      expect(find.byType(PRow), findsNothing);
      await tapText(tester, 'Kirjuta Kristiinale, kui midagi muutub');
      expect(tester.widget<NoteScreen>(find.byType(NoteScreen)).visit, isNull);
      expect(find.widgetWithText(PBack, 'Kokkulepe'), findsOneWidget);
      expect(find.text(rig.state.t('home.cleanerMsgTitle')), findsOneWidget);
    });

    testWidgets('Soovita: what a friend sees; „Kopeeri“ copies and says so; „Jaga linki“ opens the share sheet and copies when it cannot', (tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final was = shareSheet;
      final shared = <String>[];
      var opens = true;
      shareSheet = (url, origin) async {
        shared.add(url);
        return opens;
      };
      addTearDown(() => shareSheet = was);
      final rig = await open(tester);
      final t = rig.state.t;
      await _push(tester, ShareScreen(state: rig.state, home: rig.state.home!));
      expect(find.text(t('home.recommendLead', {'name': 'Kristiinal'})), findsOneWidget);
      expect(find.text(t('home.friendSees').toUpperCase()), findsOneWidget);
      expect(find.text('Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text(t('home.cleaning')), findsOneWidget);
      expect(find.text('Soovitab Kristiina Tammekivi-Lepasaar'), findsOneWidget);
      expect(find.text(_kontoLink), findsOneWidget);
      await tester.tap(find.widgetWithText(PGo2, 'Kopeeri'));
      await tester.pumpAndSettle();
      expect(copied, _kontoLink);
      expect(find.widgetWithText(PGo2, 'Kopeeritud'), findsOneWidget);
      copied = null;
      await tester.tap(find.widgetWithText(PGo, t('home.shareLink')));
      await tester.pumpAndSettle();
      expect(shared, [_kontoLink]);
      expect(copied, isNull, reason: 'the sheet opened: nothing is copied');
      opens = false;
      await tester.tap(find.widgetWithText(PGo, t('home.shareLink')));
      await tester.pumpAndSettle();
      expect(shared, hasLength(2));
      expect(copied, _kontoLink, reason: 'a sheet that does not open copies, as the web');
    });

    testWidgets('Soovita: a copy the phone refuses leaves „Kopeeri“, as the web says nothing', (tester) async {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') throw PlatformException(code: 'refused');
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final rig = await open(tester);
      await _push(tester, ShareScreen(state: rig.state, home: rig.state.home!));
      await tester.tap(find.widgetWithText(PGo2, 'Kopeeri'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.widgetWithText(PGo2, 'Kopeeri'), findsOneWidget);
      expect(find.text('Kopeeritud'), findsNothing);
    });

    testWidgets('Soovita with no link says so and has no button to copy or share', (tester) async {
      final rig = await open(tester, extras: _kontoExtras(link: false));
      await _push(tester, ShareScreen(state: rig.state, home: rig.state.home!));
      expect(find.text(rig.state.t('home.noInviteYet')), findsOneWidget);
      expect(find.byType(PGo), findsNothing);
      expect(find.byType(PGo2), findsNothing);
    });

    testWidgets('Teavitused: one change at a time, the box shows it and rests, the way back waits, a refusal puts it back', (tester) async {
      final replies = <Completer<http.Response>>[];
      final rig = await open(tester, answer: (req) {
        if (req.method != 'POST') return Future.value(json(200, {}));
        final c = Completer<http.Response>();
        replies.add(c);
        return c.future;
      });
      final t = rig.state.t;
      await _push(tester, NotifyScreen(state: rig.state, home: rig.state.home!));
      PCheck box() => tester.widget<PCheck>(find.byType(PCheck));
      expect((box().value, box().enabled, box().label), (false, true, t('home.reminderMail')));
      await tester.tap(find.byType(PCheck));
      await tester.pump();
      expect((box().value, box().enabled), (true, false), reason: 'the pressed value, resting');
      await tester.tap(find.byType(PCheck));
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(NotifyScreen), findsOneWidget, reason: 'the way back waits for the answer');
      expect(rig.paths, ['POST /api/me/maintenance']);
      expect(rig.body(0), {'action': 'reminders', 'enabled': true});
      replies.single.complete(json(400, {}));
      await tester.pumpAndSettle();
      expect((box().value, box().enabled), (false, true));
      expect(find.text(t('home.maintFailed')), findsOneWidget);
      await tester.tap(find.byType(PCheck));
      await tester.pump();
      expect(find.text(t('home.maintFailed')), findsNothing, reason: 'a new press clears the line');
      replies.last.complete(json(200, {'success': true, 'maintenance': {'homeType': 'house', 'remindersEnabled': true, 'provider': null}}));
      await tester.pumpAndSettle();
      expect((box().value, box().enabled), (true, true));
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(NotifyScreen), findsNothing);
    });

    testWidgets('Teavitused and Soovita after a failed load ask again on open, say why while it fails with Kodu\'s „Proovi uuesti“, '
        'say nothing while a load runs, and show the server once it answers', (tester) async {
      var fail = true;
      Completer<void>? hold;
      final rig = Rig(
        prefs: {AppState.langKey: 'et'},
        answer: (req) async {
          if (req.url.path != '/api/me/extras') return json(200, {});
          await hold?.future;
          return fail ? json(500, {}) : json(200, _kontoExtras());
        },
      );
      final t = rig.state.t;
      await show(tester, _home(rig.state, order: _kontoOrder, extras: null, error: t('app.loadFail')), 390, height: 844);
      int gets() => rig.paths.where((p) => p == 'GET /api/me/extras').length;
      PCheck box() => tester.widget<PCheck>(find.byType(PCheck));
      Future<void> back() async {
        await tester.tap(find.byType(PBack));
        await tester.pumpAndSettle();
      }

      await _push(tester, NotifyScreen(state: rig.state, home: rig.state.home!));
      await tester.pumpAndSettle();
      expect(gets(), 1, reason: 'opening asks again');
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(box().enabled, isFalse);
      // „Proovi uuesti“ asks again on the screen itself
      await tester.tap(find.widgetWithText(PLink, t('app.retry')));
      await tester.pumpAndSettle();
      expect(gets(), 2);
      expect(find.text(t('app.loadFail')), findsOneWidget);
      await back();
      await _push(tester, ShareScreen(state: rig.state, home: rig.state.home!));
      await tester.pumpAndSettle();
      expect(gets(), 3);
      expect(find.text(t('home.noInviteYet')), findsNothing, reason: 'nothing is said about the link before the server says');
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(find.widgetWithText(PLink, t('app.retry')), findsOneWidget);
      await back();
      fail = false;
      hold = Completer<void>();
      await _push(tester, NotifyScreen(state: rig.state, home: rig.state.home!));
      await tester.pump();
      expect(gets(), 4);
      expect(find.text(t('app.loadFail')), findsNothing, reason: 'a load under way is not a failure');
      expect(find.widgetWithText(PLink, t('app.retry')), findsNothing);
      // Soovita too: a load under way says nothing
      await back();
      await _push(tester, ShareScreen(state: rig.state, home: rig.state.home!));
      await tester.pump();
      expect(find.text(t('app.loadFail')), findsNothing, reason: 'Soovita: a load under way is not a failure');
      expect(find.widgetWithText(PLink, t('app.retry')), findsNothing);
      hold.complete();
      await tester.pumpAndSettle();
      expect(find.text(t('app.loadFail')), findsNothing);
      expect(find.text(_kontoLink), findsOneWidget);
      await back();
      await _push(tester, NotifyScreen(state: rig.state, home: rig.state.home!));
      await tester.pumpAndSettle();
      expect((box().enabled, box().value), (true, false), reason: 'the server\'s value');
      expect(gets(), 4, reason: 'loaded: not asked again');
    });

    // ---- osa 7b: Juhised ----

    Finder field(String label) =>
        find.descendant(of: find.byWidgetPredicate((w) => w is Labelled && w.label == label), matching: find.byType(TextField));
    PChoice seg(WidgetTester tester, String label) => tester.widget<PChoice>(find.widgetWithText(PChoice, label));
    Future<void> press(WidgetTester tester, String label) async {
      // A focused field scrolls itself back into view (showCaretOnScreen): the keyboard is put away first
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pump();
      await tester.ensureVisible(find.text(label).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text(label).last);
      await tester.pump();
    }

    testWidgets('Juhised: the read view keeps the door code off the screen; „Muuda“ opens the form with the saved text and „Loobu“ puts it back', (tester) async {
      final rig = await open(tester);
      await tapText(tester, 'Konto');
      await tapText(tester, 'Juhised koduhoidjale');
      expect(find.widgetWithText(PBack, 'Konto'), findsOneWidget);
      expect(find.text('Nähtav ainult sinu koduhoidjale.'), findsOneWidget);
      expect([for (final e in tester.widgetList<Eyebrow>(find.byType(Eyebrow))) e.text], ['Sissepääs', 'Lilled', 'Voodipesu']);
      expect(find.text('Juhis on kirjas'), findsOneWidget);
      expect(find.text('Võti'), findsNothing, reason: 'the door code stays off the screen');
      expect(find.byType(TextField), findsNothing);
      await tapText(tester, 'Muuda');
      expect(find.byType(TextField), findsNWidgets(7));
      expect(find.byType(PChoice), findsNWidgets(3));
      expect(tester.widget<TextField>(field('Sissepääs')).controller!.text, 'Võti', reason: 'the form shows the code to change it');
      await tester.enterText(field('Voodipesu'), 'Riiulil');
      await tapText(tester, 'Loobu');
      expect(find.text('Kapis'), findsOneWidget);
      expect(find.text('Riiulil'), findsNothing);
      await tapText(tester, 'Muuda');
      expect(tester.widget<TextField>(field('Voodipesu')).controller!.text, 'Kapis', reason: 'the saved text again');
      expect(rig.calls.where((c) => c.method == 'POST'), isEmpty);
    });

    testWidgets('Juhised: an empty profile opens the form; „Salvestan…“ holds the button, the fields and the way back; saved, it reads „Salvestatud“ for three seconds', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, order: {..._kontoOrder, 'homeProfile': null},
          answer: (req) => req.url.path == '/api/me/home-profile' ? hold.future : Future.value(json(200, {})));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!));
      expect(find.byType(TextField), findsNWidgets(7));
      await tester.enterText(field('Voodipesu'), 'Kapis');
      await tester.enterText(field('Sissepääs'), 'Kood 1');
      await press(tester, 'Salvesta');
      expect(find.widgetWithText(PGo, 'Salvestan…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widget<PLink>(find.widgetWithText(PLink, 'Loobu')).onPressed, isNull);
      expect(tester.widget<IgnorePointer>(find.ancestor(of: field('Voodipesu'), matching: find.byType(IgnorePointer)).first).ignoring, isTrue);
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(HomeNotesScreen), findsOneWidget, reason: 'the way back waits');
      final post = rig.calls.where((c) => c.method == 'POST').single;
      expect(post.url.path, '/api/me/home-profile');
      expect((jsonDecode(post.body)['homeProfile'] as Map)['linens'], 'Kapis');
      hold.complete(json(200, {'success': true}));
      // Plain pumps: pumpAndSettle would move the clock past part of the three seconds
      await tester.pump();
      await tester.pump();
      expect(find.text('Salvestatud'), findsOneWidget);
      expect(find.text('Juhis on kirjas'), findsOneWidget);
      expect(find.text('Kapis'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      await tester.pump(const Duration(milliseconds: 2900));
      expect(find.text('Salvestatud'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.text('Salvestatud'), findsNothing);
    });

    testWidgets('Juhised: a refusal keeps what was typed and says why; the same press sends again', (tester) async {
      var status = 400;
      final rig = await open(tester, answer: (req) async => req.url.path == '/api/me/home-profile' ? json(status, {'error': 'Invalid home profile data'}) : json(200, {}));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      expect(find.text(rig.state.t('home.saveFailed')), findsOneWidget);
      expect(find.text('Invalid home profile data'), findsNothing);
      expect(tester.widget<TextField>(field('Lemmikloomad')).controller!.text, 'Kass');
      status = 200;
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      expect(rig.calls.where((c) => c.method == 'POST').length, 2);
      expect(find.text('Kass'), findsOneWidget);
      expect(find.text(rig.state.t('home.saveFailed')), findsNothing);
    });

    testWidgets('Juhised: a segment shows the press at once and sends once; a refusal puts the server\'s back with a line; a developer\'s home has none', (tester) async {
      var hold = Completer<http.Response>();
      final rig = await open(tester, answer: (req) => req.url.path == '/api/me/home-type' ? hold.future : Future.value(json(200, {})));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      expect([for (final l in ['Korter', 'Maja', 'Suvila']) seg(tester, l).on], [false, true, false]);
      expect(tester.widget<Opacity>(find.ancestor(of: find.widgetWithText(PChoice, 'Maja'), matching: find.byType(Opacity)).first).opacity, 1);
      await tester.tap(find.widgetWithText(PChoice, 'Korter'));
      await tester.pump();
      expect([for (final l in ['Korter', 'Maja', 'Suvila']) seg(tester, l).on], [true, false, false]);
      expect(seg(tester, 'Suvila').onTap, isNull, reason: 'they rest while it runs');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull, reason: 'one request at a time');
      hold.complete(json(200, {'success': true, 'maintenance': {'homeType': 'apartment', 'remindersEnabled': false}}));
      await tester.pumpAndSettle();
      expect(rig.calls.where((c) => c.url.path == '/api/me/home-type').length, 1);
      expect([for (final l in ['Korter', 'Maja', 'Suvila']) seg(tester, l).on], [true, false, false]);
      hold = Completer<http.Response>()..complete(json(400, {'error': 'Unknown home type'}));
      await tester.tap(find.widgetWithText(PChoice, 'Suvila'));
      await tester.pumpAndSettle();
      expect([for (final l in ['Korter', 'Maja', 'Suvila']) seg(tester, l).on], [true, false, false]);
      expect(find.text(rig.state.t('home.saveFailed')), findsOneWidget);
      // A developer's home: its type is the developer's (minu.js x-show="!brand")
      final branded = await open(tester, extras: {..._kontoExtras(), 'brand': {'name': 'Arendaja OÜ'}});
      await _push(tester, HomeNotesScreen(state: branded.state, home: branded.state.home!, edit: true));
      expect(find.byType(PChoice), findsNothing);
      expect(find.byType(TextField), findsNWidgets(7));
    });

    testWidgets('Juhised before the extras: the segments show the order\'s type and rest, a failed load says so with „Proovi uuesti“, and the fields still save', (tester) async {
      final rig = await open(tester,
          order: {..._kontoOrder, 'homeProfile': {'access': 'Võti', 'linens': 'Kapis', 'flowerPreference': 'Tulbid', 'homeType': 'house'}},
          noExtras: true,
          answer: (req) async => req.url.path == '/api/me/extras' ? json(500, {}) : json(200, {'success': true}));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.pumpAndSettle();
      expect(rig.paths.where((p) => p.startsWith('GET /api/me/extras')).length, 1, reason: 'asked on open');
      expect((seg(tester, 'Maja').on, seg(tester, 'Maja').onTap), (true, null), reason: 'the order\'s type, where the web shows none');
      expect(tester.widget<Opacity>(find.ancestor(of: find.widgetWithText(PChoice, 'Maja'), matching: find.byType(Opacity)).first).opacity, 0.4,
          reason: 'they look as they wait');
      expect(find.text(rig.state.t('app.loadFail')), findsOneWidget);
      expect(find.widgetWithText(PLink, rig.state.t('app.retry')), findsOneWidget);
      await tester.enterText(field('Rätikud'), 'Vannitoas');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      expect(find.text('Vannitoas'), findsOneWidget);
      final body = jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body)['homeProfile'] as Map;
      expect((body['towels'], body['access'], body['homeType']), ('Vannitoas', 'Võti', 'house'));
    });

    testWidgets('Juhised: what was typed and not saved is there on the next opening, from Konto or from Kodu; „Loobu“ lets it go', (tester) async {
      final rig = await open(tester, answer: (req) async => req.url.path == '/api/me/home-profile' ? json(400, {}) : json(200, {}));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.enterText(field('Rätikud'), 'Vannitoas');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      expect(find.text(rig.state.t('home.saveFailed')), findsOneWidget);
      // The phone's back: the link has scrolled away
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!));
      expect(tester.widget<TextField>(field('Rätikud')).controller!.text, 'Vannitoas', reason: 'the form, with the draft');
      // The phone's back: the link has scrolled away
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true, back: 'home.tabKodu'));
      expect(tester.widget<TextField>(field('Rätikud')).controller!.text, 'Vannitoas', reason: 'Kodu\'s „Täida“ too');
      await tapText(tester, 'Loobu');
      // The phone's back: the link has scrolled away
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!));
      expect(find.byType(TextField), findsNothing, reason: 'the read view: the draft is gone');
      expect(find.text('Vannitoas'), findsNothing);
      // Opened and left unchanged: nothing is kept
      await tapText(tester, 'Muuda');
      // The phone's back: the link has scrolled away
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(rig.state.home!.profileDraft, isNull);
    });

    testWidgets('Juhised: „Muuda“ fills the form from the last load, so a field another member changed is kept and not written back', (tester) async {
      Map<String, dynamic>? fresh;
      final rig = await open(tester, answer: (req) async => switch (req.url.path) {
        '/api/me' => json(200, fresh!),
        '/api/me/extras' => json(200, _kontoExtras()),
        _ => json(200, {'success': true}),
      });
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!));
      final me = rig.state.home!.me;
      fresh = {
        ...me,
        'order': {...me['order'] as Map<String, dynamic>, 'homeProfile': {'access': 'Võti', 'linens': 'Kapis', 'flowerPreference': 'Tulbid', 'towels': 'Riiulil'}},
      };
      unawaited(rig.state.home!.reload());
      await tester.pumpAndSettle();
      expect(find.text('Riiulil'), findsOneWidget, reason: 'the read view follows the load');
      await tapText(tester, 'Muuda');
      expect(tester.widget<TextField>(field('Rätikud')).controller!.text, 'Riiulil');
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      final body = jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body)['homeProfile'] as Map;
      expect((body['towels'], body['pets']), ('Riiulil', 'Kass'));
    });

    testWidgets('Kodu „Täida“ opens Juhised as a form with „‹ Kodu“, and the saved profile calms the card', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {'success': true}));
      await show(tester, _home(rig.state, order: {..._kontoOrder, 'homeProfile': null}, bookings: const [], extras: _kontoExtras()), 390, height: 844);
      expect(find.text('Kolm asja enne esimest visiiti'), findsOneWidget);
      await tapText(tester, 'Täida');
      expect(find.byType(HomeNotesScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Kodu'), findsOneWidget);
      expect(find.byType(TextField), findsNWidgets(7));
      await tester.enterText(field('Sissepääs'), 'Võti postkastis');
      await tester.enterText(field('Lilled'), 'Tulbid');
      await tester.enterText(field('Voodipesu'), 'Kapis');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.text('Kolm asja enne esimest visiiti'), findsNothing);
      expect(find.text('Järgmist visiiti ei ole plaanis'), findsOneWidget);
      expect(rig.paths.where((p) => p.startsWith('GET /api/me')), isEmpty, reason: 'the card follows without a load, as the web');
    });

    testWidgets('Juhised: „Proovi uuesti“ takes the failed line away while the extras load', (tester) async {
      var hold = Completer<http.Response>()..complete(json(500, {}));
      final rig = await open(tester, noExtras: true, answer: (req) => req.url.path == '/api/me/extras' ? hold.future : Future.value(json(200, {'success': true})));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.pumpAndSettle();
      expect(find.text(rig.state.t('app.loadFail')), findsOneWidget);
      hold = Completer<http.Response>();
      await tester.tap(find.widgetWithText(PLink, rig.state.t('app.retry')));
      await tester.pump();
      expect(find.text(rig.state.t('app.loadFail')), findsNothing);
      hold.complete(json(200, _kontoExtras()));
      await tester.pumpAndSettle();
    });

    testWidgets('Kodu „Täida“ opens Juhised as a form also when a field off the card is filled', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (_) async => json(200, {'success': true}));
      await show(tester, _home(rig.state, order: {..._kontoOrder, 'homeProfile': {'pets': 'Kass'}}, bookings: const [], extras: _kontoExtras()), 390, height: 844);
      expect(find.text('Kolm asja enne esimest visiiti'), findsOneWidget);
      await tapText(tester, 'Täida');
      expect(find.byType(TextField), findsNWidgets(7));
    });

    testWidgets('Juhised: „Salvesta“ takes the keyboard away, so nothing typed during the save is lost', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, answer: (req) => req.url.path == '/api/me/home-profile' ? hold.future : Future.value(json(200, {})));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      expect(tester.testTextInput.hasAnyClients, isTrue);
      tester.widget<PGo>(find.byType(PGo)).onPressed!();
      await tester.pump();
      expect(tester.testTextInput.hasAnyClients, isFalse);
      // A hardware keyboard's Tab does not take a field either
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      expect(tester.testTextInput.hasAnyClients, isFalse);
      expect([for (final e in find.byType(EditableText).evaluate()) (e.widget as EditableText).focusNode.hasFocus], everyElement(isFalse));
      hold.complete(json(200, {'success': true}));
      await tester.pumpAndSettle();
    });

    testWidgets('Juhised: a second save shows „Salvestatud“ its own three seconds', (tester) async {
      final rig = await open(tester, answer: (req) async => json(200, {'success': true}));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      Future<void> tapNow(String label) async {
        FocusManager.instance.primaryFocus?.unfocus();
        await tester.pump();
        await tester.ensureVisible(find.text(label).last);
        await tester.pump();
        await tester.tap(find.text(label).last);
        await tester.pump();
        await tester.pump();
      }
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      await tapNow('Salvesta');
      expect(find.text('Salvestatud'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      await tapNow('Muuda');
      await tester.enterText(field('Rätikud'), 'Riiulil');
      await tapNow('Salvesta');
      expect(find.text('Salvestatud'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 1500));
      expect(find.text('Salvestatud'), findsOneWidget, reason: 'the first save\'s timer is gone');
      await tester.pump(const Duration(seconds: 2));
    });

    testWidgets('Juhised: the type line stands under the segments, the save line over „Salvesta“, and neither press clears the other', (tester) async {
      final rig = await open(tester, answer: (req) async => json(req.url.path == '/api/me/home-type' ? 429 : 400, {}));
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.tap(find.widgetWithText(PChoice, 'Suvila'));
      await tester.pumpAndSettle();
      final typeLine = tester.getRect(find.text(rig.state.t('home.errMany')));
      expect(typeLine.top, greaterThan(tester.getRect(find.byType(PChoice).last).bottom));
      expect(typeLine.bottom, lessThan(tester.getRect(find.byType(TextField).first).top));
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      final saveLine = tester.getRect(find.text(rig.state.t('home.saveFailed')));
      expect(saveLine.top, greaterThan(tester.getRect(find.byType(TextField).last).bottom));
      expect(saveLine.bottom, lessThanOrEqualTo(tester.getRect(find.byType(PGo)).top));
      expect(find.text(rig.state.t('home.errMany')), findsOneWidget, reason: 'Salvesta keeps the type line');
    });

    testWidgets('Juhised: a draft keeps the fields it was typed over, so a field another member changed since is not written back', (tester) async {
      Map<String, dynamic>? fresh;
      var status = 400;
      final rig = await open(tester, answer: (req) async => switch (req.url.path) {
        '/api/me' => json(200, fresh!),
        '/api/me/extras' => json(200, _kontoExtras()),
        _ => json(status, {'success': status == 200}),
      });
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!, edit: true));
      await tester.enterText(field('Lemmikloomad'), 'Kass');
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      final me = rig.state.home!.me;
      fresh = {
        ...me,
        'order': {...me['order'] as Map<String, dynamic>, 'homeProfile': {'access': 'Võti', 'linens': 'Kapis', 'flowerPreference': 'Tulbid', 'towels': 'Riiulil'}},
      };
      unawaited(rig.state.home!.reload());
      await tester.pumpAndSettle();
      await _push(tester, HomeNotesScreen(state: rig.state, home: rig.state.home!));
      status = 200;
      await press(tester, 'Salvesta');
      await tester.pumpAndSettle();
      final body = jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body)['homeProfile'] as Map;
      expect((body['towels'], body['pets']), ('Riiulil', 'Kass'));
    });

    testWidgets('Teavitused before the extras: the box rests on „Sees“ and sends nothing', (tester) async {
      // The load the screen asks for has not answered yet
      final hang = Completer<http.Response>();
      final rig = await open(tester, noExtras: true, answer: (req) => req.method == 'GET' ? hang.future : Future.value(json(200, {})));
      await _push(tester, NotifyScreen(state: rig.state, home: rig.state.home!));
      final box = tester.widget<PCheck>(find.byType(PCheck));
      expect((box.value, box.enabled), (true, false));
      await tester.tap(find.byType(PCheck));
      await tester.pump();
      expect(rig.calls.where((c) => c.method == 'POST'), isEmpty);
      expect(find.byType(ErrLine), findsNothing, reason: 'loading is not a failure');
      hang.complete(json(200, _kontoExtras()));
      await tester.pumpAndSettle();
    });

    // Olen eemal (osa 7c)
    const p1 = {'id': 'p1', 'from': '2026-12-20', 'to': '2026-12-24', 'note': ''};
    Finder select(String label) =>
        find.descendant(of: find.byWidgetPredicate((w) => w is Labelled && w.label == label), matching: find.byType(PSelect));
    String day(WidgetTester tester, String label) => tester.widget<PSelect>(select(label)).value;
    // The load after a save or a removal fails: the screen keeps what the answer put there
    Future<http.Response> never(http.Request req) async => json(500, {});

    testWidgets('Olen eemal: the row says the periods and the screen lists them; „Terve järgmine kuu“ fills both days; „Märgin…“ holds the form, the links and the way back; saved, it says what was cancelled and the form empties', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, extras: {..._kontoExtras(), 'away': [p1]},
          answer: (req) => req.url.path == '/api/me/away' ? hold.future : never(req));
      await tapText(tester, 'Konto');
      expect(find.widgetWithText(PRow, '20. detsember – 24. detsember'), findsOneWidget);
      await tapText(tester, 'Olen eemal');
      expect(find.byType(HomeAwayScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Konto'), findsOneWidget);
      expect(find.text('20. detsember – 24. detsember'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull, reason: 'no start yet');
      await tapText(tester, 'Terve järgmine kuu');
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('1. jaanuar 2027', '31. jaanuar 2027'));
      // The note is named once, by its hint (the web's aria-label): a label of the same words would be read twice
      final semantics = tester.ensureSemantics();
      final note = tester.getSemantics(find.byType(EditableText)).getSemanticsData();
      expect(RegExp(RegExp.escape(rig.state.t('home.awayNotePh'))).allMatches('${note.label} ${note.hint}').length, 1);
      semantics.dispose();
      await tester.enterText(find.byType(TextField), '  Puhkus  ');
      await press(tester, 'Märgi eemalolek');
      expect(find.widgetWithText(PGo, 'Märgin…'), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      expect(tester.widgetList<PSelect>(find.byType(PSelect)).every((p) => p.onTap == null), isTrue);
      for (final l in ['Eemalda', 'Terve järgmine kuu', 'Selle kuu lõpuni']) {
        expect(tester.widget<PLink>(find.widgetWithText(PLink, l)).onPressed, isNull, reason: l);
      }
      expect(tester.widget<IgnorePointer>(find.ancestor(of: find.byType(TextField), matching: find.byType(IgnorePointer)).first).ignoring, isTrue);
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(HomeAwayScreen), findsOneWidget, reason: 'the way back waits');
      final post = rig.calls.where((c) => c.method == 'POST').single;
      expect(jsonDecode(post.body), {'from': '2027-01-01', 'to': '2027-01-31', 'note': 'Puhkus'});
      final fresh = {'id': 'p9', 'from': '2027-01-01', 'to': '2027-01-31', 'note': 'Puhkus'};
      hold.complete(json(200, {'success': true, 'period': fresh, 'cancelled': [_homeVisit], 'kept': <Object>[], 'away': [p1, fresh]}));
      await tester.pumpAndSettle();
      expect(find.text(rig.state.t('home.awaySavedOne')), findsOneWidget);
      expect(find.text('1. jaanuar 2027 – 31. jaanuar 2027'), findsOneWidget);
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('', ''));
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
    });

    testWidgets('Olen eemal: a refusal keeps the form and says the server\'s sentence; „Eemalda“ asks first, „Loobu“ sends nothing, then the row goes and the visits are back', (tester) async {
      // The server's periods: the removal takes p1 off
      var held = <Object>[p1];
      final rig = await open(tester, extras: {..._kontoExtras(), 'away': [p1]}, answer: (req) {
        if (req.url.path == '/api/me/away') {
          return Future.value(json(400, {'error': {'et': 'See aeg kattub teise eemalolekuga', 'en': 'This time overlaps another away period'}}));
        }
        if (req.url.path == '/api/me/away/remove') {
          held = [];
          return Future.value(json(200, {'success': true, 'restored': 1, 'created': 0, 'awayPeriods': <Object>[]}));
        }
        if (req.url.path == '/api/me/extras') return Future.value(json(200, {..._kontoExtras(), 'away': held}));
        return never(req);
      });
      await _push(tester, HomeAwayScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Selle kuu lõpuni');
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('11. detsember', '31. detsember'), reason: 'today in Tallinn to the month\'s end');
      await press(tester, 'Märgi eemalolek');
      await tester.pumpAndSettle();
      expect(find.text('See aeg kattub teise eemalolekuga'), findsOneWidget);
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('11. detsember', '31. detsember'), reason: 'the form stays');
      await tapText(tester, 'Eemalda');
      expect(find.text(rig.state.t('home.awayRemoveAsk')), findsOneWidget);
      await tester.tap(find.text('Loobu'));
      await tester.pumpAndSettle();
      expect(rig.calls.where((c) => c.url.path == '/api/me/away/remove'), isEmpty);
      await tapText(tester, 'Eemalda');
      await tester.tap(find.text('Eemalda').last);
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.singleWhere((c) => c.url.path == '/api/me/away/remove').body), {'periodId': 'p1'});
      expect(find.text('20. detsember – 24. detsember'), findsNothing);
      expect(find.text('${rig.state.t('home.awayRemoved')} ${rig.state.t('home.awayRestored')}'), findsOneWidget);
      expect(find.text('See aeg kattub teise eemalolekuga'), findsNothing);
    });

    testWidgets('Olen eemal: the start\'s calendar runs from today two years on, the end\'s from the start 180 days on; a new start after the end empties the end', (tester) async {
      final rig = await open(tester, extras: {..._kontoExtras(), 'away': <Object>[], 'maxAwayDays': 180});
      await _push(tester, HomeAwayScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Selle kuu lõpuni');
      Future<DatePickerDialog> calendar(String label) async {
        await tester.ensureVisible(select(label));
        await tester.pumpAndSettle();
        await tester.tap(select(label));
        await tester.pumpAndSettle();
        return tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      }

      Future<void> choose(String d) async {
        await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text(d)).first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Valmis'));
        await tester.pumpAndSettle();
      }

      var c = await calendar('Kuni');
      expect((c.firstDate, c.lastDate, c.initialDate), (DateTime(2026, 12, 11), DateTime(2027, 6, 9), DateTime(2026, 12, 31)));
      expect(c.initialEntryMode, DatePickerEntryMode.calendarOnly, reason: 'no typing mode in Material\'s teie-form');
      await choose('12');
      expect(day(tester, 'Kuni'), '12. detsember');
      c = await calendar('Alates');
      expect((c.firstDate, c.lastDate, c.initialDate), (DateTime(2026, 12, 11), DateTime(2028, 12, 10), DateTime(2026, 12, 11)));
      await choose('20');
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('20. detsember', ''));
      c = await calendar('Kuni');
      expect((c.firstDate, c.lastDate), (DateTime(2026, 12, 20), DateTime(2027, 6, 18)));
    });

    testWidgets('Kodu\'s „Muuda eemalolekut“ opens Olen eemal over Kodu; a home that is not paid has no such button', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: never);
      await show(tester, _home(rig.state, order: _kontoOrder, bookings: const [], extras: {..._kontoExtras(), 'away': [p1]}), 390, height: 844);
      await tapText(tester, 'Muuda eemalolekut');
      expect(find.byType(HomeAwayScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Kodu'), findsOneWidget);
      final other = Rig(prefs: {AppState.langKey: 'et'}, answer: never);
      // A new app: the old one's Olen eemal would stay on top of its navigator
      await tester.pumpWidget(const SizedBox());
      await show(tester, _home(other.state, order: {..._kontoOrder, 'status': 'active'}, bookings: const [], extras: {..._kontoExtras(), 'away': [p1]}), 390, height: 844);
      await tester.pumpAndSettle();
      expect(find.text(other.state.t('home.awayTitle')), findsOneWidget);
      expect(find.text('Muuda eemalolekut'), findsNothing);
    });

    // Osa 7c mutation round: each of these failed one wrong edit the earlier tests let through
    Future<DatePickerDialog> awayCalendar(WidgetTester tester, String label) async {
      await tester.ensureVisible(select(label));
      await tester.pumpAndSettle();
      await tester.tap(select(label));
      await tester.pumpAndSettle();
      return tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
    }

    Future<void> awayChoose(WidgetTester tester, String d) async {
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text(d)).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Valmis'));
      await tester.pumpAndSettle();
    }

    testWidgets('the end\'s calendar stops at the server\'s maxAwayDays; a start that leaves the end at or under it keeps the end, one that puts the end past it empties it', (tester) async {
      final rig = await open(tester, extras: {..._kontoExtras(), 'away': <Object>[], 'maxAwayDays': 5});
      await _push(tester, HomeAwayScreen(state: rig.state, home: rig.state.home!));
      await awayCalendar(tester, 'Alates');
      await awayChoose(tester, '20');
      final c = await awayCalendar(tester, 'Kuni');
      expect((c.firstDate, c.lastDate), (DateTime(2026, 12, 20), DateTime(2026, 12, 25)));
      await awayChoose(tester, '25');
      expect(day(tester, 'Kuni'), '25. detsember');
      // Exactly five days after the start: the server takes it
      await awayCalendar(tester, 'Alates');
      await awayChoose(tester, '20');
      expect(day(tester, 'Kuni'), '25. detsember', reason: 'five days is allowed');
      // The start on the end's day: a one-day period
      await awayCalendar(tester, 'Alates');
      await awayChoose(tester, '25');
      expect(day(tester, 'Kuni'), '25. detsember', reason: 'the same day is not after the end');
      // Six days before the end: past the server's longest
      await awayCalendar(tester, 'Alates');
      await awayChoose(tester, '19');
      expect((day(tester, 'Alates'), day(tester, 'Kuni')), ('19. detsember', ''));
    });

    testWidgets('„Eemalda“ says „Eemaldan…“ on its own row while it runs and the button keeps its word; a second press takes the old line away and the note leaves the focus order', (tester) async {
      final holdRemove = Completer<http.Response>();
      final holdAdd = Completer<http.Response>();
      var adds = 0;
      const p2 = {'id': 'p2', 'from': '2027-02-10', 'to': '2027-02-12', 'note': ''};
      final rig = await open(tester, extras: {..._kontoExtras(), 'away': [p1, p2]}, answer: (req) {
        if (req.url.path == '/api/me/away/remove') return holdRemove.future;
        if (req.url.path == '/api/me/away') {
          return adds++ == 0 ? Future.value(json(400, {'error': {'et': 'See aeg kattub teise eemalolekuga'}})) : holdAdd.future;
        }
        return never(req);
      });
      await _push(tester, HomeAwayScreen(state: rig.state, home: rig.state.home!));
      await tapText(tester, 'Selle kuu lõpuni');
      await press(tester, 'Märgi eemalolek');
      await tester.pumpAndSettle();
      expect(find.text('See aeg kattub teise eemalolekuga'), findsOneWidget);
      await press(tester, 'Märgi eemalolek');
      expect(find.text('See aeg kattub teise eemalolekuga'), findsNothing, reason: 'the old line goes as the press starts');
      expect(tester.widget<ExcludeFocus>(find.ancestor(of: find.byType(TextField), matching: find.byType(ExcludeFocus)).first).excluding, isTrue);
      holdAdd.complete(json(400, {'error': {'et': 'See aeg kattub teise eemalolekuga'}}));
      await tester.pumpAndSettle();
      await tapText(tester, 'Eemalda');
      await tester.tap(find.text('Eemalda').last);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(PLink, 'Eemaldan…'), findsOneWidget);
      expect(find.widgetWithText(PLink, 'Eemalda'), findsOneWidget, reason: 'the other row keeps its word');
      expect(find.widgetWithText(PGo, 'Märgi eemalolek'), findsOneWidget, reason: 'a removal is not a save');
      holdRemove.complete(json(200, {'success': true, 'restored': 0, 'created': 0, 'awayPeriods': <Object>[]}));
      await tester.pumpAndSettle();
    });

    testWidgets('Olen eemal without the extras asks for them on open and says a failed load with „Proovi uuesti“', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (req) async => req.url.path == '/api/me/extras' ? json(500, {}) : json(200, {}));
      final t = rig.state.t;
      await show(tester, _home(rig.state, order: _kontoOrder, extras: null, error: t('app.loadFail')), 390, height: 844);
      int gets() => rig.paths.where((p) => p == 'GET /api/me/extras').length;
      final before = gets();
      await _push(tester, HomeAwayScreen(state: rig.state, home: rig.state.home!));
      await tester.pumpAndSettle();
      expect(gets(), before + 1, reason: 'opening asks again');
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(find.widgetWithText(PLink, t('app.retry')), findsOneWidget);
    });

    testWidgets('Kodu\'s „Muuda eemalolekut“ clears the line of a failed „Sobib“', (tester) async {
      final rig = Rig(prefs: {AppState.langKey: 'et'}, answer: (req) async => switch (req.url.path) {
        '/api/me/requests/accept-proposal' => json(409, {'error': {'et': 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.'}}),
        '/api/me' => json(200, {'order': _kontoOrder, 'bookings': const <Object>[]}),
        _ => json(200, {..._kontoExtras(), 'away': [p1]}),
      });
      await show(tester, _home(rig.state, order: _kontoOrder, bookings: const [], extras: {..._kontoExtras(), 'away': [p1]}), 390, height: 844);
      await rig.state.home!.acceptProposal(_offer);
      await tester.pumpAndSettle();
      expect(rig.state.home!.proposalError, isNotEmpty);
      await tapText(tester, 'Muuda eemalolekut');
      expect(find.byType(HomeAwayScreen), findsOneWidget);
      expect(rig.state.home!.proposalError, '');
    });

    // Hooldus (osa 7e)
    Finder selectNamed(String label) => find.byWidgetPredicate((w) => w is PSelect && w.label == label);
    Finder inSheet(String text) => find.descendant(of: find.byType(BottomSheet), matching: find.text(text));
    Color colour(WidgetTester tester, String text) => tester.widget<Text>(find.text(text)).style!.color!;
    double top(WidgetTester tester, Finder f) => tester.getTopLeft(f).dy;
    Future<void> tapAt(WidgetTester tester, Finder f) async {
      await tester.ensureVisible(f);
      await tester.pumpAndSettle();
      await tester.tap(f);
      await tester.pumpAndSettle();
    }
    // The server's list after a press: the rows that answer it, kept for the extras loaded after
    Future<http.Response> Function(http.Request req) server(List<Map<String, dynamic>> Function(Map<String, dynamic> body, List<Map<String, dynamic>> rows) apply,
        {List<Map<String, dynamic>>? rows, List<Map<String, dynamic>> suggestions = _upkeepSuggestions}) {
      var held = rows ?? [..._upkeepRows];
      return (req) async {
        if (req.method != 'POST') return json(200, _upkeepExtras(held, suggestions));
        held = apply(jsonDecode(req.body) as Map<String, dynamic>, held);
        return json(200, {'success': true, 'maintenance': _upkeep(held, suggestions)});
      };
    }

    testWidgets('Hooldus: Konto\'s row opens it and opening reads the extras; the lead counts the rows waiting, Sina\'s rows have their date in its colour, the housekeeper\'s stand under her name, the suggestions fold under „Vali nimekirjast“', (tester) async {
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) async => json(200, _upkeepExtras()));
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Hooldus');
      expect(find.byType(HomeUpkeepScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, 'Konto'), findsOneWidget);
      expect(rig.paths, ['GET /api/me/extras']);
      final v = rig.state.home!.view;
      expect(find.text('2${t('home.dueSuffix')}'), findsOneWidget);
      expect(colour(tester, v.dueLabel(_upkeepRows[0])), C.err);
      expect(colour(tester, v.dueLabel(_upkeepRows[1])), C.accent);
      expect(colour(tester, v.dueLabel(_upkeepRows[2])), C.muted);
      expect(top(tester, find.text(t('home.youShort'))), lessThan(top(tester, find.text('Ventilatsiooni filtrid'))));
      expect(top(tester, find.text('Katuse kontroll')), lessThan(top(tester, find.text('Kristiina'))));
      expect(top(tester, find.text('Kristiina')), lessThan(top(tester, find.text('Külmkapi puhastus'))));
      expect(find.text(v.intervalLabel(3)), findsOneWidget, reason: 'her row says its rhythm');
      expect(find.text(t('home.nothingYet')), findsNothing);
      expect(find.text('Vihmaveerennid'), findsNothing);
      await tapText(tester, t('home.fromList'));
      expect(find.text('Vihmaveerennid'), findsOneWidget);
      expect(find.text('Garantiiülevaatus'), findsNothing, reason: 'the housekeeper sees to the warranty');
      expect(find.widgetWithText(PLink, t('home.hideIt')), findsOneWidget);
      expect(find.widgetWithText(PCheck, t('home.reminderMail')), findsOneWidget);
    });

    testWidgets('Hooldus: a row opens under itself and closes the one before or itself; „Tehtud“ rests the screen and the way back, then the row has its new date', (tester) async {
      final hold = Completer<http.Response>();
      var held = _upkeepExtras();
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) => req.method == 'POST' ? hold.future : Future.value(json(200, held)));
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Ventilatsiooni filtrid');
      final v = s.home!.view;
      expect(find.text('Vaheta või puhasta filtrid.'), findsOneWidget);
      expect(find.text(v.lastDoneLine(_upkeepRows[0])), findsOneWidget);
      expect(find.widgetWithText(PLink, 'Teeb Kristiina'), findsOneWidget);
      await tapText(tester, 'Suitsuandur');
      expect(find.text('Vaheta või puhasta filtrid.'), findsNothing);
      expect(find.text('Patarei on esiku kapis'), findsOneWidget);
      await tapText(tester, 'Suitsuandur');
      expect(find.text('Patarei on esiku kapis'), findsNothing, reason: 'the open row closes');
      await tapText(tester, 'Katuse kontroll');
      expect(find.widgetWithText(PLink, 'Teeb Kristiina'), findsNothing, reason: 'a partner does it');
      await tapText(tester, 'Ventilatsiooni filtrid');
      await press(tester, t('home.doneWord'));
      expect(s.home!.kontoBusy, 'maint');
      for (final l in tester.widgetList<PLink>(find.byType(PLink))) {
        expect(l.onPressed, isNull, reason: l.label);
      }
      expect(tester.widgetList<PSelect>(find.byType(PSelect)).every((p) => p.onTap == null), isTrue);
      expect(tester.widget<InkWell>(find.ancestor(of: find.text('Suitsuandur'), matching: find.byType(InkWell)).first).onTap, isNull);
      expect(tester.widget<PCheck>(find.byType(PCheck)).enabled, isFalse);
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(HomeUpkeepScreen), findsOneWidget, reason: 'the way back waits');
      expect(jsonDecode(rig.calls.singleWhere((c) => c.method == 'POST').body), HomeView.maintDone('m1'));
      final after = [{..._upkeepRows[0], 'lastDoneAt': '2026-12-11', 'nextDueAt': '2027-06-11', 'state': 'ok'}, ..._upkeepRows.skip(1)];
      held = _upkeepExtras(after);
      hold.complete(json(200, {'success': true, 'maintenance': _upkeep(after)}));
      await tester.pumpAndSettle();
      final now = s.home!.view;
      expect(colour(tester, now.dueLabel(after[0])), C.muted);
      expect(find.text(now.lastDoneLine(after[0])), findsOneWidget, reason: 'still open');
      expect(find.text('1${t('home.dueSuffix')}'), findsOneWidget);
      expect(rig.paths.where((p) => p == 'GET /api/me/extras').length, 2, reason: 'on opening and after the answer');
    });

    testWidgets('Hooldus: „Muu kuupäev“ opens a day row on today in a calendar that ends today; a refusal keeps it open with the server\'s sentence, „Märgi“ sends the day and closes it', (tester) async {
      var posts = 0;
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) async {
        if (req.method != 'POST') return json(200, _upkeepExtras());
        return posts++ == 0 ? json(400, {'error': {'et': 'Kuupäev ei saa olla tulevikus'}}) : json(200, {'success': true, 'maintenance': _upkeep()});
      });
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Ventilatsiooni filtrid');
      await tapText(tester, t('home.otherDate'));
      final day = selectNamed(t('home.otherDate'));
      expect(tester.widget<PSelect>(day).value, s.home!.view.pickedDay('2026-12-11'));
      await tester.tap(day);
      await tester.pumpAndSettle();
      final picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      expect(picker.lastDate, DateTime(2026, 12, 11));
      expect(picker.firstDate, DateTime(2016, 12, 13), reason: 'ten years back');
      expect(picker.initialEntryMode, DatePickerEntryMode.calendarOnly);
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text('1')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('desk.doneClose')));
      await tester.pumpAndSettle();
      expect(tester.widget<PSelect>(day).value, s.home!.view.pickedDay('2026-12-01'));
      await tapText(tester, t('home.markIt'));
      expect(find.widgetWithText(ErrLine, 'Kuupäev ei saa olla tulevikus'), findsOneWidget);
      expect(day, findsOneWidget, reason: 'a refusal keeps the day row');
      expect(jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body), HomeView.maintDone('m1', '2026-12-01'));
      await tapText(tester, t('home.markIt'));
      expect(day, findsNothing);
      expect(find.byType(ErrLine), findsNothing);
      expect(posts, 2);
    });

    testWidgets('Hooldus: „Kui tihti“ sends one request and the same rhythm none; „Teeb Kristiina“ moves the row under her name, open, and „Teen ise“ brings it back', (tester) async {
      final rig = await open(tester, extras: _upkeepExtras(), answer: server((b, rows) => [
            for (final r in rows)
              r['id'] == b['itemId']
                  ? {...r, if (b['intervalMonths'] != null) 'intervalMonths': b['intervalMonths'], if (b['doneBy'] != null) ...{'doneBy': b['doneBy'], 'doer': b['doneBy']}}
                  : r,
          ]));
      final s = rig.state, t = s.t;
      int posts() => rig.calls.where((c) => c.method == 'POST').length;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Rõduukse tihend');
      final v = s.home!.view;
      final often = selectNamed(t('home.howOften'));
      expect(tester.widget<PSelect>(often).value, v.intervalLabel(24));
      await tester.tap(often);
      await tester.pumpAndSettle();
      await tester.tap(inSheet(v.intervalLabel(24)));
      await tester.pumpAndSettle();
      expect(posts(), 0, reason: 'the same rhythm');
      await tester.tap(often);
      await tester.pumpAndSettle();
      await tester.tap(inSheet(v.intervalLabel(12)));
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body), HomeView.maintInterval('m3', 12));
      expect(tester.widget<PSelect>(often).value, v.intervalLabel(12));
      await tapText(tester, 'Teeb Kristiina');
      expect(jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body), HomeView.maintAssign('m3', 'provider'));
      expect(top(tester, find.text('Kristiina')), lessThan(top(tester, find.text('Rõduukse tihend'))));
      expect(find.widgetWithText(PLink, t('home.iDoIt')), findsOneWidget, reason: 'the row stays open');
      await tapText(tester, t('home.iDoIt'));
      expect(jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body), HomeView.maintAssign('m3', 'home'));
      expect(top(tester, find.text('Rõduukse tihend')), lessThan(top(tester, find.text('Kristiina'))));
      expect(find.widgetWithText(PLink, t('home.doneWord')), findsOneWidget, reason: 'open again under Sina');
      expect(posts(), 3);
    });

    testWidgets('Hooldus: „Eemalda“ asks first and „Loobu“ sends nothing; „Eemalda“ takes the row off', (tester) async {
      final rig = await open(tester, extras: _upkeepExtras(), answer: server((b, rows) => [for (final r in rows) if (r['id'] != b['itemId']) r]));
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Suitsuandur');
      await tapText(tester, t('home.docRemove'));
      // The dialog is drawn last: its „Loobu“ and „Eemalda“ are the last of their words
      expect(find.text(t('home.maintRemoveAsk')), findsOneWidget);
      await tester.tap(find.text(t('home.docCancel')).last);
      await tester.pumpAndSettle();
      expect(find.text(t('home.maintRemoveAsk')), findsNothing);
      expect(rig.calls.where((c) => c.method == 'POST'), isEmpty);
      await tapText(tester, t('home.docRemove'));
      expect(find.text(t('home.docRemove')), findsNWidgets(2));
      await tester.tap(find.text(t('home.docRemove')).last);
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.singleWhere((c) => c.method == 'POST').body), HomeView.maintRemove('m2'));
      expect(find.text('Suitsuandur'), findsNothing);
    });

    testWidgets('Hooldus: with no rows it says so and lists the suggestions open; one tap adds one, and they fold under „Vali nimekirjast“ with the reminders', (tester) async {
      final rig = await open(tester, extras: _upkeepExtras(const []), answer: server((b, rows) => [
            ...rows,
            _mi('m9', 'Vihmaveerennid', {'catalogId': b['catalogId'], 'intervalMonths': 12}),
          ], rows: [], suggestions: [_upkeepSuggestions.first]));
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      expect(find.text(t('home.nothingYet')), findsOneWidget);
      expect(find.text(t('home.upkeepLead')), findsOneWidget);
      expect(find.widgetWithText(PLink, t('home.fromList')), findsNothing);
      expect(find.byType(PCheck), findsNothing, reason: 'no row to remind of');
      await tapText(tester, 'Vihmaveerennid');
      expect(jsonDecode(rig.calls.singleWhere((c) => c.method == 'POST').body), HomeView.maintAddSuggestion('gutters'));
      expect(find.text(t('home.nothingYet')), findsNothing);
      expect(top(tester, find.text(t('home.youShort'))), lessThan(top(tester, find.text('Vihmaveerennid'))));
      expect(find.widgetWithText(PLink, t('home.fromList')), findsOneWidget);
      expect(find.byType(PCheck), findsOneWidget);
    });

    testWidgets('Hooldus: „Lisa oma töö“ opens the form and hides; „Lisa“ rests with no name; „Loobu“ closes and empties it; a refusal keeps it, added it closes and empties; the reminders\' line stands under it too', (tester) async {
      var own = 0;
      var held = [..._upkeepRows];
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) async {
        if (req.method != 'POST') return json(200, _upkeepExtras(held));
        final b = jsonDecode(req.body) as Map<String, dynamic>;
        if (b['action'] == 'reminders') return json(400, {});
        if (own++ == 0) return json(429, {'error': 'Too many requests'});
        held = [...held, _mi('m9', 'Sifoon')];
        return json(200, {'success': true, 'maintenance': _upkeep(held)});
      });
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      final v = s.home!.view;
      final add = find.widgetWithText(PLink, t('home.addOwn'));
      await tapText(tester, t('home.addOwn'));
      expect(add, findsNothing);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull, reason: 'no name');
      await tester.enterText(find.byType(TextField), 'Sifoon');
      await tester.pump();
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNotNull);
      await tapAt(tester, selectNamed(t('home.howOften')));
      await tester.tap(inSheet(v.intervalLabel(3)));
      await tester.pumpAndSettle();
      await tapAt(tester, selectNamed(t('home.lastDoneField')));
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text('2')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('desk.doneClose')));
      await tester.pumpAndSettle();
      expect(tester.widget<PSelect>(selectNamed(t('home.lastDoneField'))).value, v.pickedDay('2026-12-02'));
      await tapText(tester, t('home.docCancel'));
      expect(find.byType(TextField), findsNothing);
      await tapText(tester, t('home.addOwn'));
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(tester.widget<PSelect>(selectNamed(t('home.howOften'))).value, v.intervalLabel(6));
      expect(tester.widget<PSelect>(selectNamed(t('home.lastDoneField'))).value, '');
      await tester.enterText(find.byType(TextField), ' Sifoon ');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.ensureVisible(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(ErrLine, t('home.errMany')), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, ' Sifoon ', reason: 'a refusal keeps the form');
      await tapAt(tester, selectNamed(t('home.howOften')));
      await tester.tap(inSheet(v.intervalLabel(3)));
      await tester.pumpAndSettle();
      await tapAt(tester, selectNamed(t('home.lastDoneField')));
      await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text('2')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('desk.doneClose')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      expect(jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST').body), HomeView.maintAddOwn(' Sifoon ', 3, '2026-12-02'));
      expect(find.byType(TextField), findsNothing);
      expect(add, findsOneWidget);
      expect(find.text('Sifoon'), findsOneWidget);
      // Added, the form opens again empty with the web's maintForm defaults
      await tapText(tester, t('home.addOwn'));
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(tester.widget<PSelect>(selectNamed(t('home.howOften'))).value, v.intervalLabel(6));
      expect(tester.widget<PSelect>(selectNamed(t('home.lastDoneField'))).value, '');
      await tapText(tester, t('home.docCancel'));
      await tester.ensureVisible(find.byType(PCheck));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PCheck));
      await tester.pumpAndSettle();
      final line = find.widgetWithText(ErrLine, t('home.maintFailed'));
      expect(line, findsOneWidget);
      expect(top(tester, add), lessThan(top(tester, line)));
      expect(top(tester, line), lessThan(top(tester, find.byType(PCheck))));
    });

    testWidgets('Hooldus: the open row comes back into view after „Tehtud“ moves it down the list, and a refusal\'s line under the own row is brought into view', (tester) async {
      final many = [_upkeepRows[0], for (var i = 10; i <= 29; i++) _mi('x$i', 'Töö $i', {'nextDueAt': '2027-02-$i'})];
      var held = many;
      var posts = 0;
      final rig = await open(tester, extras: _upkeepExtras(many), answer: (req) async {
        if (req.method != 'POST') return json(200, _upkeepExtras(held));
        if (posts++ > 0) return json(429, {'error': 'Too many requests'});
        // The server sorts by the next date: the filters go last
        held = [...many.skip(1), {...many.first, 'lastDoneAt': '2026-12-11', 'nextDueAt': '2027-12-11', 'state': 'ok'}];
        return json(200, {'success': true, 'maintenance': _upkeep(held)});
      });
      final s = rig.state, t = s.t;
      bool inView(Finder f) => tester.getTopLeft(f).dy >= 0 && tester.getBottomLeft(f).dy <= 844;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Ventilatsiooni filtrid');
      await tapText(tester, t('home.doneWord'));
      final last = find.text(s.home!.view.lastDoneLine(held.last));
      expect(last, findsOneWidget);
      expect(inView(last), isTrue, reason: 'the open row followed');
      // A row at the top refused: its line is twenty rows down
      await tapText(tester, 'Töö 10');
      await tapText(tester, t('home.doneWord'));
      expect(find.byType(ErrLine), findsOneWidget);
      expect(inView(find.byType(ErrLine)), isTrue);
    });

    testWidgets('Hooldus for a screen reader: the own row\'s field is named by its label, „Muu kuupäev“ and the suggestions\' „Vali nimekirjast“ say whether they are open', (tester) async {
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) async => json(200, _upkeepExtras()));
      final s = rig.state, t = s.t;
      final semantics = tester.ensureSemantics();
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      bool expanded(String label) => tester.getSemantics(find.widgetWithText(PLink, label)).getSemanticsData().flagsCollection.isExpanded.toBoolOrNull() == true;
      expect(expanded(t('home.fromList')), isFalse);
      await tapText(tester, t('home.fromList'));
      expect(expanded(t('home.hideIt')), isTrue);
      await tapText(tester, 'Ventilatsiooni filtrid');
      expect(expanded(t('home.otherDate')), isFalse);
      await tapText(tester, t('home.otherDate'));
      expect(expanded(t('home.otherDate')), isTrue);
      await tapText(tester, t('home.addOwn'));
      final field = tester.getSemantics(find.byType(EditableText)).getSemanticsData();
      expect('${field.label} ${field.hint}', contains(t('home.whatLabel')));
      semantics.dispose();
    });

    testWidgets('Hooldus: while „Lisa“ runs the name field takes no tap and no focus', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, extras: _upkeepExtras(), answer: (req) => req.method == 'POST' ? hold.future : Future.value(json(200, _upkeepExtras())));
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, t('home.addOwn'));
      await tester.enterText(find.byType(TextField), 'Sifoon');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.ensureVisible(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PGo));
      await tester.pump();
      expect(s.home!.kontoBusy, 'maint');
      expect(tester.widget<IgnorePointer>(find.ancestor(of: find.byType(TextField), matching: find.byType(IgnorePointer)).first).ignoring, isTrue);
      expect(tester.widget<ExcludeFocus>(find.ancestor(of: find.byType(TextField), matching: find.byType(ExcludeFocus)).first).excluding, isTrue);
      hold.complete(json(200, {'success': true, 'maintenance': _upkeep()}));
      await tester.pumpAndSettle();
    });

    testWidgets('Hooldus before the extras: the lead and „Lisa oma töö“; a failed load says it with „Proovi uuesti“', (tester) async {
      final rig = await open(tester, noExtras: true, answer: (_) async => json(500, {}));
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      expect(find.text(t('home.upkeepLead')), findsOneWidget);
      expect(find.widgetWithText(PLink, t('home.addOwn')), findsOneWidget);
      expect(find.text(t('home.youShort')), findsNothing);
      expect(find.text(t('home.nothingYet')), findsNothing, reason: 'unknown until the extras say');
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(find.text(t('app.retry')), findsOneWidget);
    });

    // ---- osa 7h1: Anna kodu üle and Kustuta konto ----

    testWidgets('the owner has Anna kodu üle and Kustuta konto after Hooldus; each opens its screen', (tester) async {
      final rig = await open(tester, viewer: _owner);
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      expect(rowNames(tester).skip(rowNames(tester).indexOf('Hooldus')), ['Hooldus', 'Anna kodu üle', 'Kustuta konto']);
      await tapText(tester, 'Anna kodu üle');
      expect(find.byType(HomeHandoverScreen), findsOneWidget);
      expect(find.text(t('home.handoverBody')), findsOneWidget);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await tapText(tester, 'Kustuta konto');
      expect(find.byType(HomeDeleteScreen), findsOneWidget);
      expect(find.text(t('home.deleteOwnerBody')), findsOneWidget, reason: 'the owner\'s sentence');
      expect(rig.calls, isEmpty);
    });

    testWidgets('Anna kodu üle: the button wakes with a name of two letters and an address; it asks first, „Loobu“ sends nothing, „Anna üle“ hands over and the sign-in screen says so', (tester) async {
      final rig = await open(tester, viewer: _owner, answer: (req) async =>
          req.url.path == '/api/me/handover' ? json(200, {'success': true, 'mailed': true, 'cardStopped': true}) : json(200, {}));
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Anna kodu üle');
      PGo go() => tester.widget<PGo>(find.byType(PGo));
      expect(go().onPressed, isNull);
      await tester.enterText(find.byType(TextField).at(0), ' J ');
      await tester.enterText(find.byType(TextField).at(1), 'uus@example.test');
      await tester.pump();
      expect(go().onPressed, isNull, reason: 'the server wants two letters of a name');
      await tester.enterText(find.byType(TextField).at(0), 'Jaan Uus');
      await tester.enterText(find.byType(TextField).at(1), '  ');
      await tester.pump();
      expect(go().onPressed, isNull, reason: 'no address');
      await tester.enterText(find.byType(TextField).at(1), 'uus@example.test');
      await tester.pump();
      expect(go().onPressed, isNotNull);
      // The phone offers no address of its own: a handover to oneself deletes the contacts too
      expect(tester.widget<TextField>(find.byType(TextField).at(1)).autofillHints, anyOf(isNull, isEmpty));
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      expect(find.text(t('app.handoverAsk', {'email': 'uus@example.test'})), findsOneWidget);
      await tester.tap(find.text(t('home.docCancel')));
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty);
      // A tap outside the question closes it and sends nothing either
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(8, 8));
      await tester.pumpAndSettle();
      expect(find.text(t('app.handoverAsk', {'email': 'uus@example.test'})), findsNothing);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty);
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.handoverGo')).last);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/me/handover']);
      expect(jsonDecode(rig.calls.single.body), {'name': 'Jaan Uus', 'email': 'uus@example.test', 'confirm': true});
      expect(rig.state.phase, Phase.signedOut);
      expect(find.text(t('home.handoverSent')), findsOneWidget);
      expect(tester.getSemantics(find.text(t('home.handoverSent'))).flagsCollection.isLiveRegion, isTrue);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '', reason: 'no address kept');
    });

    testWidgets('Anna kodu üle: while it runs the way back waits and a second press sends nothing; a refusal stays on the screen with its line', (tester) async {
      final held = Completer<http.Response>();
      final rig = await open(tester, viewer: _owner, answer: (req) => req.url.path == '/api/me/handover' ? held.future : Future.value(json(200, {})));
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Anna kodu üle');
      await tester.enterText(find.byType(TextField).at(0), 'Jaan Uus');
      await tester.enterText(find.byType(TextField).at(1), 'uus@example.test');
      await tester.pump();
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.handoverGo')).last);
      await tester.runAsync(settle);
      await tester.pump();
      expect(find.text(t('home.handingOver')), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeHandoverScreen), findsOneWidget, reason: 'back waits for the answer');
      held.complete(json(502, {'error': 'mail'}));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/me/handover']);
      expect(find.text(t('home.handoverFail')), findsOneWidget);
      expect(rig.state.phase, Phase.home);
      expect(rig.state.home!.endNote, '');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeHandoverScreen), findsNothing);
    });

    testWidgets('Kustuta konto: a member\'s sentence, the code to the address, six digits and a paste send nothing, a wrong code says so, „Saada uus kood“ rests a minute, the right one ends on the sign-in screen', (tester) async {
      var good = false;
      final rig = await open(tester, answer: (req) async => switch (req.url.path) {
            '/api/haldus/account/delete-code' => json(200, {'sent': true, 'email': 'liis@example.test'}),
            '/api/haldus/account/delete' => good ? json(200, {'deleted': true}) : json(401, wrongDeleteCode),
            _ => json(200, {}),
          });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Kustuta konto');
      expect(find.text(t('home.deleteMemberBody')), findsOneWidget);
      await tester.tap(find.text(t('home.deleteSendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      final sentLine = t('home.deleteCodeSent', {'email': 'liis@example.test'});
      expect(find.text(sentLine), findsOneWidget);
      expect(tester.getSemantics(find.text(sentLine)).flagsCollection.isLiveRegion, isTrue);
      PGo go() => tester.widget<PGo>(find.byType(PGo));
      PLink resend() => tester.widget<PLink>(find.widgetWithText(PLink, t('desk.resendCode')));
      expect(go().onPressed, isNull);
      expect(resend().onPressed, isNull, reason: 'a minute after a code');
      await tester.enterText(find.byType(TextField), '12345');
      await tester.pump();
      expect(go().onPressed, isNull, reason: 'five digits');
      await tester.enterText(find.byType(TextField), '123 456');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '123456');
      expect(rig.paths, ['POST /api/haldus/account/delete-code'], reason: 'the sixth digit sends nothing');
      await tester.tap(find.text(t('home.deleteGo')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text(wrongDeleteCode['error']!['et']!), findsOneWidget);
      expect(rig.state.phase, Phase.home);
      await tester.pump(const Duration(seconds: 55));
      expect(resend().onPressed, isNull, reason: 'still within the minute');
      await tester.pump(const Duration(seconds: 6));
      expect(resend().onPressed, isNotNull);
      // A new code replaces the old one: the field is empty and the minute starts again
      await tester.tap(find.text(t('desk.resendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
      expect(go().onPressed, isNull);
      expect(resend().onPressed, isNull);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      good = true;
      await tester.tap(find.text(t('home.deleteGo')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.state.phase, Phase.signedOut);
      expect(find.text(t('home.deleteDone')), findsOneWidget);
      expect(rig.paths, isNot(contains('POST /api/haldus/logout')));
    });

    testWidgets('Kustuta konto: while it runs the way back waits and a second press sends nothing; a refusal stays with its line', (tester) async {
      final held = Completer<http.Response>();
      final rig = await open(tester, answer: (req) => switch (req.url.path) {
            '/api/haldus/account/delete-code' => Future.value(json(200, {'sent': true, 'email': 'liis@example.test'})),
            '/api/haldus/account/delete' => held.future,
            _ => Future.value(json(200, {})),
          });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      await tapText(tester, 'Kustuta konto');
      await tester.tap(find.text(t('home.deleteSendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.deleteGo')));
      await tester.runAsync(settle);
      await tester.pump();
      expect(find.text(t('home.deleting')), findsOneWidget);
      expect(tester.widget<PGo>(find.byType(PGo)).onPressed, isNull);
      await tester.tap(find.byType(PGo), warnIfMissed: false);
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeDeleteScreen), findsOneWidget, reason: 'back waits for the answer');
      held.complete(json(429, {'error': 'Too many requests'}));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths.where((p) => p == 'POST /api/haldus/account/delete').length, 1);
      expect(find.text(t('home.errMany')), findsOneWidget);
      expect([rig.state.phase, rig.state.home!.endNote], [Phase.home, '']);
    });

    testWidgets('Anna kodu üle: a lost answer keeps its note while the screen is open; leaving the screen takes it down', (tester) async {
      final rig = await open(tester, viewer: _owner, answer: (req) async {
        if (req.url.path == '/api/me/handover') throw http.ClientException('down');
        return json(200, {});
      });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Anna kodu üle');
      await tester.enterText(find.byType(TextField).at(0), 'Jaan Uus');
      await tester.enterText(find.byType(TextField).at(1), 'uus@example.test');
      await tester.pump();
      await tester.tap(find.byType(PGo));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.handoverGo')).last);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/me/handover', 'GET /api/me']);
      expect(find.text(t('home.netFail')), findsOneWidget);
      expect(rig.state.home!.endNote, 'home.handoverSent', reason: 'the server may still hand over');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeHandoverScreen), findsNothing);
      expect(rig.state.home!.endNote, '', reason: 'a later 401 is a plain sign-out, not „Link on saadetud“');
    });

    testWidgets('Kustuta konto: a lost answer keeps its note while the screen is open; leaving the screen takes it down', (tester) async {
      final rig = await open(tester, answer: (req) async => switch (req.url.path) {
            '/api/haldus/account/delete-code' => json(200, {'sent': true, 'email': 'liis@example.test'}),
            '/api/haldus/account/delete' => throw http.ClientException('down'),
            _ => json(200, {}),
          });
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Kustuta konto');
      await tester.tap(find.text(t('home.deleteSendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.tap(find.text(t('home.deleteGo')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths, ['POST /api/haldus/account/delete-code', 'POST /api/haldus/account/delete', 'GET /api/me']);
      expect(find.text(t('home.netFail')), findsOneWidget);
      expect(rig.state.home!.endNote, 'home.deleteDone', reason: 'the server may still delete');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(HomeDeleteScreen), findsNothing);
      expect(rig.state.home!.endNote, '', reason: 'a later 401 is a plain sign-out, not „Konto on kustutatud“');
    });

    testWidgets('Kustuta konto: a refused code request stays on the first step with its line', (tester) async {
      final rig = await open(tester, answer: (req) async =>
          req.url.path == '/api/haldus/account/delete-code' ? json(429, {'error': 'Too many requests'}) : json(200, {}));
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      rig.calls.clear(); // Konto's own homes load (osa 7h2)
      await tapText(tester, 'Kustuta konto');
      await tester.tap(find.text(t('home.deleteSendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text(t('home.errMany')), findsOneWidget);
      expect(find.text(t('home.deleteSendCode')), findsOneWidget, reason: 'the first step stays');
      expect(find.byType(TextField), findsNothing);
      expect(find.textContaining(t('home.deleteCodeSent', {'email': ''})), findsNothing);
      expect(rig.paths, ['POST /api/haldus/account/delete-code']);
    });

    testWidgets('Kustuta konto: signed out by a 401 while it runs, a late halfway answer still corrects the sign-in line', (tester) async {
      const halfway = {'error': {'et': 'Kustutamine jäi pooleli. Küsi uus kood.', 'en': 'Deleting stopped halfway.'}};
      final held = Completer<http.Response>();
      var gone = false;
      final rig = await open(tester, answer: (req) => switch (req.url.path) {
            '/api/haldus/account/delete-code' => Future.value(json(200, {'sent': true, 'email': 'liis@example.test'})),
            '/api/haldus/account/delete' => held.future,
            _ => Future.value(gone ? json(401, {'error': 'Unauthorized'}) : json(200, {})),
          });
      // A session of its own, so a 401 reaches Api.onUnauthorized
      rig.api.token = 'a' * 40;
      final t = rig.state.t;
      await tapText(tester, 'Konto');
      await tapText(tester, 'Kustuta konto');
      await tester.tap(find.text(t('home.deleteSendCode')));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.tap(find.text(t('home.deleteGo')));
      await tester.runAsync(settle);
      await tester.pump();
      // The server ends the sessions mid-way (haldus.js:3977): a load hears it first, and the screen closes
      gone = true;
      await tester.runAsync(() async {
        await rig.state.home!.reload();
        await settle();
      });
      await tester.pumpAndSettle();
      expect([rig.state.phase, rig.state.signNote], [Phase.signedOut, 'home.deleteDone']);
      expect(find.byType(HomeDeleteScreen), findsNothing);
      // Then the deletion stops halfway: the line says it did not go through
      held.complete(json(500, halfway));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.state.signNote, 'home.deleteFail');
      expect(find.text(t('home.deleteFail')), findsOneWidget);
    });


    // Kodud (osa 7h2)
    Map<String, dynamic> homesOf(String current) => {
          'homes': [
            {'id': 'o1', 'address': 'Kristiina Tammekivi-Lepasaare põik 112-45, 10141 Tallinn', 'role': 'owner', 'current': current == 'o1'},
            {'id': 'o2', 'address': 'Pärna 72, 10134 Tallinn', 'role': 'member', 'current': current == 'o2'},
          ],
        };
    final pearl = find.text('Pärna 72, 10134 Tallinn');
    final openGo = find.widgetWithText(PGo2, 'Ava see kodu');

    // Beside or under the address is measured with the app's fonts in row_words_test
    testWidgets('Kodud: „See kodu“ under the open home, „Ava see kodu“ on the other; it opens that home on Kodu, where a member has no Anna kodu üle', (tester) async {
      var current = 'o1';
      final rig = await open(tester, viewer: _owner, answer: (req) async => switch (req.url.path) {
            '/api/me/homes' => json(200, homesOf(current)),
            '/api/me/homes/open' => json(200, {'token': 'b' * 40}),
            '/api/me' => json(200, {
                'viewer': {'name': 'Kristiina Tammekivi-Lepasaar', 'role': 'member', 'email': 'kristiina@example.com'},
                'order': {..._kontoOrder, 'id': 'o2', 'status': 'active', 'source': 'provider', 'customerAddress': 'Pärna 72, 10134 Tallinn'},
                'bookings': [],
              }),
            _ => json(200, _kontoExtras()),
          });
      await tapText(tester, 'Konto');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rowNames(tester), contains('Anna kodu üle'));
      expect(find.text('Kodud'), findsOneWidget);
      expect(tester.getSemantics(find.text('Kodud')), isSemantics(isHeader: true, label: 'Kodud'));
      expect(tester.widget<Text>(find.text('Kodud')).style, Txt.sectionTitle);
      expect(find.text('SEE KODU'), findsOneWidget);
      expect(openGo, findsOneWidget, reason: 'the open home has no button');
      expect(tester.widget<PGo2>(openGo).small, isTrue, reason: 'the web\'s p-go-2 is-sm; the 65 % rule counts its padding');
      expect(tester.getTopLeft(find.text('Kodud')).dy, greaterThan(tester.getBottomLeft(find.text('Kustuta konto')).dy));
      expect(tester.getTopLeft(find.text('Logi välja')).dy, greaterThan(tester.getBottomLeft(pearl).dy));
      current = 'o2';
      rig.calls.clear();
      await tester.ensureVisible(openGo);
      await tester.pumpAndSettle();
      await tester.tap(openGo);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.paths.take(2), ['POST /api/me/homes/open', 'GET /api/me']);
      expect(jsonDecode(rig.calls.first.body), {'orderId': 'o2'});
      expect(rig.calls[1].headers['Authorization'], 'Bearer ${'b' * 40}');
      expect(find.byType(KoduTab), findsOneWidget, reason: 'the other home opens on Kodu');
      await tapText(tester, 'Konto');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rowNames(tester), isNot(contains('Anna kodu üle')), reason: 'a member there');
      expect(find.widgetWithText(PGo2, 'Ava see kodu'), findsOneWidget);
      expect(tester.getTopLeft(find.text('SEE KODU')).dy, greaterThan(tester.getBottomLeft(pearl.last).dy), reason: 'now under Pärna');
    });

    testWidgets('Kodud: one home has no card; „Ava see kodu“ waits while it runs and a refusal says why under the card', (tester) async {
      final held = Completer<http.Response>();
      Map<String, dynamic> list = {'homes': [homesOf('o1')['homes'][0]]};
      final rig = await open(tester, answer: (req) => switch (req.url.path) {
            '/api/me/homes' => Future.value(json(200, list)),
            '/api/me/homes/open' => held.future,
            _ => Future.value(json(200, {})),
          });
      await tapText(tester, 'Konto');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Kodud'), findsNothing, reason: 'one home');
      list = homesOf('o1');
      rig.calls.clear();
      await tester.tap(find.text('Kodu').last);
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(rig.calls, isEmpty, reason: 'only Konto asks for the homes');
      await tapText(tester, 'Konto');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('Kodud'), findsOneWidget, reason: 'each opening of Konto reads the list');
      PGo2 go() => tester.widget<PGo2>(openGo);
      await tester.ensureVisible(openGo);
      await tester.pumpAndSettle();
      await tester.tap(openGo);
      await tester.pump();
      final opening = find.widgetWithText(PGo2, 'Avan…');
      expect(tester.widget<PGo2>(opening).onPressed, isNull, reason: 'it waits while the request runs and says so');
      held.complete(json(500, {'error': {'et': 'Proovi hiljem.', 'en': 'Try later.'}}));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(go().onPressed, isNotNull);
      expect(find.widgetWithText(ErrLine, 'Proovi hiljem.'), findsOneWidget);
      expect(tester.getTopLeft(find.byType(ErrLine)).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byType(PRows).last).dy), reason: 'under the card, not in it');
      expect(rig.state.phase, Phase.home);
      expect(rig.state.home!.me['order']['id'], 'o1');
      // Konto opened again: the line of that press is gone
      await tester.tap(find.text('Kodu').last);
      await tester.pumpAndSettle();
      await tapText(tester, 'Konto');
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.byType(ErrLine), findsNothing);
    });

    testWidgets('Kodud on a small phone at large text: „Открыть этот дом“ stands under the address, a home without one reads Главная', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.94;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final rig = Rig(prefs: {AppState.langKey: 'ru'}, answer: (req) async => req.url.path == '/api/me/homes' ? json(200, _homesLong) : json(200, {}));
      await show(tester, _home(rig.state, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner), 320, height: 568);
      await tapText(tester, rig.state.t('home.tabMine'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final card = find.byType(PRows).last;
      expect(find.descendant(of: card, matching: find.text('Главная')), findsOneWidget);
      final long = find.text('Suur-Ameerika 75-12, Kesklinna linnaosa, 10122 Tallinn');
      final go = find.widgetWithText(PGo2, 'Открыть этот дом').last;
      expect(tester.getTopLeft(go).dy, greaterThan(tester.getBottomLeft(long).dy), reason: 'under the address');
      expect([tester.widget<Text>(long).maxLines, tester.widget<Text>(long).overflow], [1, TextOverflow.ellipsis]);
    });

    // The keyboard is up and the screen is small: the button that sends stays above it, also at larger text where
    // „Удалить окончательно“ wraps. At larger text the name field leaves „Anna üle“ under the keyboard: it waits for the
    // address, whose field shows it. On 320 at ×1.94 „окончательно“ alone is wider than the button (row_words_test)
    for (final (lang, scale, w, h, kb) in [
      ('et', 1.0, 320.0, 568.0, 250.0),
      ('ru', 1.0, 320.0, 568.0, 250.0),
      ('ru', 1.5, 320.0, 568.0, 250.0),
      ('es', 1.5, 320.0, 568.0, 250.0),
      ('ru', 1.94, 390.0, 844.0, 336.0),
    ]) {
      testWidgets('with the keyboard open on a small phone, „Anna üle“ and „Kustuta lõplikult“ stay above it, $lang ${w.toInt()} ×$scale', (tester) async {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async =>
            req.url.path == '/api/haldus/account/delete-code' ? json(200, {'sent': true, 'email': 'liis@example.test'}) : json(200, {}));
        await show(tester, _home(rig.state, order: _kontoOrder, extras: _kontoExtras(), viewer: _owner), w, height: h);
        final t = rig.state.t;
        for (final field in scale > 1 ? [1] : [0, 1]) {
          await _push(tester, HomeHandoverScreen(state: rig.state, home: rig.state.home!));
          tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
          await tester.showKeyboard(find.byType(TextField).at(field));
          await tester.pumpAndSettle();
          expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(h - kb), reason: 'field $field');
          tester.view.resetViewInsets();
          FocusManager.instance.primaryFocus?.unfocus();
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byType(PBack));
          await tester.pumpAndSettle();
          await tester.tap(find.byType(PBack));
          await tester.pumpAndSettle();
        }
        await _push(tester, HomeDeleteScreen(state: rig.state, home: rig.state.home!));
        // The owner's sentence is long: the button is under it on a small phone
        await tester.ensureVisible(find.text(t('home.deleteSendCode')));
        await tester.pumpAndSettle();
        await tester.tap(find.text(t('home.deleteSendCode')));
        await tester.runAsync(settle);
        await tester.pumpAndSettle();
        tester.view.viewInsets = FakeViewPadding(bottom: kb * 3);
        await tester.showKeyboard(find.byType(TextField));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField), '654321');
        await tester.pumpAndSettle();
        expect(tester.getBottomLeft(find.byType(PGo)).dy, lessThanOrEqualTo(h - kb));
        tester.view.resetViewInsets();
      });
    }
  });

  group('Telli', () {
    final fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
    Map<String, dynamic> telliHome(String name) =>
        jsonDecode(jsonEncode((fixture['homes'] as List).cast<Map<String, dynamic>>().firstWhere((h) => h['name'] == name))) as Map<String, dynamic>;
    const every = 'telli: every kind of offer, wish and day';
    const member = 'telli: a SUKODA home that pays by card, a member';
    const hidden = 'telli: the housekeeper hidden, a lead in half days';

    /// The family on Telli: the home's me and extras from kodu-next.json, the server answering the extras and the quote
    Future<Rig> open(
      WidgetTester tester, {
      String name = every,
      bool noExtras = false,
      Future<http.Response> Function(http.Request req)? post,
      Future<http.Response> Function(http.Request req)? extras,
      bool handyman = false,
      double width = 390,
      Map<String, dynamic> quote = const {'total': '45 €', 'unpriced': false},
      Future<http.Response> Function(http.Request req)? quoted,
      void Function(Map<String, dynamic> home)? edit,
    }) async {
      final home = telliHome(name);
      edit?.call(home);
      // A handyman among the home's partners: Remondimees takes a day and a time
      if (handyman) {
        for (final c in (home['extras'] as Map<String, dynamic>)['categories'] as List) {
          if (c['id'] == 'handyman') c['orderable'] = true;
        }
      }
      final rig = Rig(
        prefs: {AppState.langKey: 'et'},
        answer: (req) async {
          final path = req.url.path;
          if (path == '/api/me/extras') return extras != null ? extras(req) : json(200, home['extras']);
          if (path == '/api/me/requests/quote') return quoted != null ? quoted(req) : json(200, quote);
          if (path == '/api/me/requests' && post != null) return post(req);
          if (path == '/api/me') return json(200, home['me']);
          return json(200, {});
        },
      );
      final s = rig.state;
      s.phase = Phase.home;
      s.home = HomeState(api: s.api, lang: () => s.lang, t: s.t, me: home['me'] as Map<String, dynamic>, clock: () => homeNow)
        ..extras = noExtras ? null : home['extras'] as Map<String, dynamic>;
      await show(tester, SukodaApp(state: s), width, height: 844);
      await tester.tap(find.text(s.t('home.tabServices')));
      await tester.pumpAndSettle();
      return rig;
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await tester.ensureVisible(_shown(text).last);
      await tester.pumpAndSettle();
      await tester.tap(_shown(text).last);
      await tester.pumpAndSettle();
    }

    Finder eyebrow(String text) => find.text(text.toUpperCase());
    PGo go(WidgetTester tester) => tester.widget<PGo>(find.byType(PGo).last);
    List<String> chosen(WidgetTester tester) => [for (final c in tester.widgetList<PChoice>(find.byType(PChoice))) if (c.on) c.label ?? ''];
    Map<String, dynamic> sent(Rig rig) => jsonDecode(rig.calls.lastWhere((c) => c.method == 'POST' && c.url.path == '/api/me/requests').body) as Map<String, dynamic>;

    testWidgets('Telli: the wishes in play with their state, the offers by the housekeeper with prices, „Rohkem“ and „Varasemad“ fold, a wish opens its thread with „‹ Telli“', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await open(tester);
      final t = rig.state.t;
      expect(eyebrow(t('home.inProgress')), findsOneWidget);
      expect(find.text('Akende pesu'), findsNWidgets(2), reason: 'the visit booked and the wish');
      expect(find.text('Ootab vastust'), findsOneWidget);
      expect(eyebrow(t('home.offersBy', {'name': 'Kristi'})), findsOneWidget);
      expect(find.text('Hinnad sisaldavad tarvikuid.'), findsOneWidget);
      for (final name in ['Aknad ja rõdu', 'Ahju puhastus', 'Riidekapp korda', t('home.otherWish')]) {
        expect(find.text(name), findsOneWidget, reason: name);
      }
      expect(find.text('alates 25 €'), findsOneWidget);
      // The clean first, its row's price as written; the flowers among the housekeeper's extras (osa 7f2)
      expect(find.text(t('home.extraCleanRow')), findsOneWidget);
      expect(find.text('60 €'), findsOneWidget);
      expect(find.text('Värsked lilled'), findsOneWidget);
      expect(tester.getTopLeft(find.text(t('home.extraCleanRow'))).dy, lessThan(tester.getTopLeft(find.text('Aknad ja rõdu')).dy));
      expect(find.text(t('home.orderFix')), findsNothing, reason: 'Kristi does no repairs and the handyman category has no one');
      expect(find.text('Pesupesemine'), findsNothing);
      await tapText(tester, t('home.moreExtrasShow'));
      expect(find.text('Pesupesemine'), findsOneWidget);
      expect(find.text(t('home.moreExtrasHide')), findsOneWidget);
      expect(tester.getSemantics(find.text(t('home.moreExtrasHide'))).getSemanticsData().flagsCollection.isExpanded.toBoolOrNull(), isTrue);
      expect(find.text('Voodipesu vahetus'), findsOneWidget, reason: 'the past is folded');
      await tapText(tester, t('home.orderPast'));
      expect(find.text('Voodipesu vahetus'), findsNWidgets(2));
      await tapText(tester, 'Akende pesu');
      expect(find.byType(ThreadScreen), findsOneWidget);
      expect(find.widgetWithText(PBack, t('home.tabServices')), findsOneWidget);
      handle.dispose();
    });

    testWidgets('Telli: no offers before the extras; the tab reads them, a failed read says so and „Proovi uuesti“ reads again', (tester) async {
      var fail = true;
      final home = telliHome(every);
      final rig = await open(tester, noExtras: true, extras: (_) async => fail ? json(500, {'error': 'x'}) : json(200, home['extras']));
      final t = rig.state.t;
      expect(rig.paths.where((p) => p == 'GET /api/me/extras').length, 1);
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(eyebrow(t('home.offersBy', {'name': 'Kristi'})), findsNothing);
      expect(find.text(t('home.otherWish')), findsNothing, reason: 'before the extras the app does not know who does what');
      fail = false;
      await tapText(tester, t('app.retry'));
      expect(find.text(t('app.loadFail')), findsNothing);
      expect(find.text('Aknad ja rõdu'), findsOneWidget);
    });

    testWidgets('Telli: an extra goes with the next clean by default, the door code with it; the check says it went and „Valmis“ closes the form', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'windows', 'serviceName': 'Aknad ja rõdu', 'status': 'requested'}, 'providerName': 'Kristi Kask'}));
      final s = rig.state, t = s.t;
      await tapText(tester, 'Aknad ja rõdu');
      expect(find.byType(TelliForm), findsOneWidget);
      expect(find.widgetWithText(PBack, t('home.tabServices')), findsOneWidget);
      expect(rig.calls.where((c) => c.url.path == '/api/me/requests/quote').map((c) => jsonDecode(c.body)), [
        {'serviceId': 'windows', 'addonIds': <Object>[], 'pay': false},
      ]);
      final v = s.home!.view;
      expect(chosen(tester), [t('home.withNextVisitBtn', {'date': v.nextCleanShort})]);
      expect(eyebrow(t('home.orderDay')), findsNothing);
      await tester.enterText(find.byType(TextField), '  Palun ka rõdu klaasid.  ');
      await tester.pump();
      await tapText(tester, go(tester).label);
      expect(sent(rig), {
        'serviceId': 'windows',
        'preferredDate': '2026-12-15',
        'timeWindow': 'with-visit',
        'note': 'Palun ka rõdu klaasid.',
        'access': 'Võti postkastis',
        'urgent': false,
        'addonIds': <Object>[],
      });
      expect(find.text(s.home!.view.telliDoneText('windows', {'providerName': 'Kristi Kask'})), findsOneWidget);
      expect(find.byType(DoneMark), findsOneWidget);
      expect(find.byType(TextField), findsNothing, reason: 'a second press would send a second wish');
      await tapText(tester, t('desk.doneClose'));
      expect(find.byType(TelliForm), findsNothing);
    });

    testWidgets('Telli: Remondimees needs five letters and a day; its wish says the family is home, not the door code', (tester) async {
      final rig = await open(tester, handyman: true, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'small-repairs', 'status': 'requested'}}));
      final t = rig.state.t;
      await tapText(tester, t('home.orderFix'));
      expect(rig.state.home!.view.telliGathering('fix'), isFalse);
      expect(go(tester).onPressed, isNull);
      await tester.enterText(find.byType(TextField), 'Kraan');
      await tester.pump();
      expect(go(tester).onPressed, isNull, reason: 'no day yet');
      final v = rig.state.home!.view;
      final days = v.telliSoonDays('fix');
      expect(days.first.iso, '2026-12-12', reason: 'tomorrow');
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine('2026-12-13', false)));
      await tester.pump();
      await tester.enterText(find.byType(TextField), 'Kraa');
      await tester.pump();
      expect(go(tester).onPressed, isNull, reason: 'four letters');
      await tester.enterText(find.byType(TextField), 'Kraan tilgub');
      await tester.pump();
      await tapText(tester, go(tester).label);
      final b = sent(rig);
      expect((b['serviceId'], b['preferredDate'], b['timeWindow'], b['access']), ('small-repairs', '2026-12-13', 'morning', t('home.telliHome')));
    });

    testWidgets('Telli: a refused press at the bottom of a long form brings its line into view at the top', (tester) async {
      final rig = await open(tester, handyman: true, post: (req) async => json(400, {'error': 'x'}));
      final t = rig.state.t, v = rig.state.home!.view;
      await tapText(tester, t('home.orderFix'));
      await tester.enterText(find.byType(TextField), 'Kraan tilgub');
      await tester.pump();
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine('2026-12-13', false)));
      await tester.pump();
      // A short phone: the button is below the fold, so the press scrolls the top of the form away
      tester.view.physicalSize = const Size(390 * 3, 480 * 3);
      await tester.pumpAndSettle();
      await tapText(tester, go(tester).label);
      expect(find.byType(ErrLine), findsOneWidget);
      expect(tester.getRect(find.byType(ErrLine)).top, inInclusiveRange(0, 240), reason: 'the line is brought into view, near the top');
    });

    testWidgets('Telli: a day the next form takes carries over; one before its lead starts empty', (tester) async {
      final rig = await open(tester, handyman: true);
      final t = rig.state.t, v = rig.state.home!.view;
      await tapText(tester, t('home.orderFix'));
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine('2026-12-12', false)));
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await tapText(tester, 'Aknad ja rõdu');
      await tapText(tester, t('home.pickSeparateDay'));
      expect(v.telliDayAllowed('windows', '2026-12-12'), isFalse);
      expect(chosen(tester), [t('home.pickSeparateDay'), t('home.orderMorning')], reason: 'tomorrow is before the clean\'s lead of three days');
      expect(go(tester).onPressed, isNull);
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine('2026-12-16', false)));
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await tapText(tester, t('home.orderFix'));
      expect(chosen(tester), [v.whenLine('2026-12-16', false), t('home.orderMorning')]);
    });

    testWidgets('Telli: „Muu päev“ opens a calendar only, from the first day the form takes to 120 days ahead', (tester) async {
      final rig = await open(tester, handyman: true);
      final t = rig.state.t;
      // The next clean, on the 15th, is after the clean's first day: the windows' calendar starts at the lead
      for (final (row, first) in [('Aknad ja rõdu', DateTime(2026, 12, 14)), (t('home.orderFix'), DateTime(2026, 12, 12))]) {
        await tapText(tester, row);
        if (row == 'Aknad ja rõdu') await tapText(tester, t('home.pickSeparateDay'));
        await tapText(tester, t('home.otherDay'));
        final picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
        expect((picker.firstDate, picker.lastDate, picker.initialEntryMode), (first, DateTime(2027, 4, 10), DatePickerEntryMode.calendarOnly), reason: row);
        expect(find.text(t('home.whenWord').toUpperCase()).evaluate().length + find.text(t('home.whenWord')).evaluate().length, greaterThan(0), reason: 'the app\'s own title');
        await tester.tap(find.text('20'));
        await tester.tap(find.text(t('desk.doneClose')));
        await tester.pumpAndSettle();
        expect(find.text(rig.state.home!.view.whenLine('2026-12-20', false)), findsWidgets, reason: 'the day off the row stands under it');
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
      }
    });

    testWidgets('Telli: a member asks for a service with no one („Soovin“) with five letters and no day', (tester) async {
      final rig = await open(tester, name: member, post: (req) async => json(200, {'success': true, 'interest': true, 'serviceId': 'small-repairs'}));
      final t = rig.state.t;
      await tapText(tester, t('home.orderFix'));
      expect(rig.state.home!.view.telliGathering('fix'), isTrue);
      expect(find.text(t('home.gatherLead')), findsOneWidget);
      expect(find.text(t('home.inviteSend')), findsNothing, reason: 'a member does not invite');
      expect(eyebrow(t('home.orderDay')), findsNothing);
      expect(go(tester).label, t('home.wantIt'));
      expect(go(tester).onPressed, isNull, reason: 'Remondimees needs five letters, as the web');
      await tester.enterText(find.byType(TextField), 'Kraan tilgub');
      await tester.pump();
      await tapText(tester, t('home.wantIt'));
      expect(sent(rig)['preferredDate'], isNull);
      expect(find.text(t('home.noted')), findsOneWidget);
      // The button goes and the line comes: a screen reader hears it
      expect(tester.getSemantics(find.text(t('home.noted'))).getSemanticsData().flagsCollection.isLiveRegion, isTrue);
      expect(find.byType(PGo), findsNothing);
    });

    testWidgets('Telli: the owner of a home with no one for the service sends their own person a link instead', (tester) async {
      final owner = await open(tester, name: hidden);
      expect(owner.state.home!.view.telliGathering('fix'), isTrue);
      // A link kept from an earlier press shows after this opening's press, as the web's inviteRole
      final was = shareSheet;
      shareSheet = (text, origin) async => true;
      addTearDown(() => shareSheet = was);
      owner.state.home!.inviteUrls[owner.state.home!.view.telliInviteRole('fix')] = 'https://sukoda.test/k/1';
      await tapText(tester, owner.state.t('home.orderFix'));
      expect(find.text(owner.state.t('home.inviteLead')), findsOneWidget);
      expect(go(tester).label, owner.state.t('home.inviteSend'));
      expect(find.byType(TextField), findsNothing, reason: 'the owner brings their own person');
      expect(find.text('https://sukoda.test/k/1'), findsNothing);
      await tapText(tester, owner.state.t('home.inviteSend'));
      expect(find.text('https://sukoda.test/k/1'), findsOneWidget);
    });

    testWidgets('Telli: „Muu soov“ waits for five letters, goes as Kodu\'s note and closes; the list says it went', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'cleaning-note', 'status': 'requested'}}));
      final t = rig.state.t;
      await tapText(tester, t('home.otherWish'));
      expect(rig.calls.where((c) => c.url.path == '/api/me/requests/quote'), isEmpty);
      await tester.enterText(find.byType(TextField), 'Palu');
      await tester.pump();
      expect(go(tester).onPressed, isNull);
      await tester.enterText(find.byType(TextField), 'Palun');
      await tester.pump();
      await tapText(tester, t('home.sendWord'));
      expect(sent(rig), HomeView.noteBody(rig.state.home!.view.noteText(null, 'Palun')));
      expect(find.byType(TelliForm), findsNothing);
      expect(find.text(t('home.noteSentCleaner')), findsOneWidget);
      await tester.pumpAndSettle();
      expect(tester.getRect(find.text(t('home.noteSentCleaner'))).bottom, lessThanOrEqualTo(tester.getRect(find.byType(PDock)).top),
          reason: 'the line is brought into view above the dock, not left behind it');
    });

    testWidgets('Telli: the card payment opens the browser and the form closes; a browser that does not open says so', (tester) async {
      final was = UrlLauncherPlatform.instance;
      final opened = _Launcher();
      UrlLauncherPlatform.instance = opened;
      addTearDown(() => UrlLauncherPlatform.instance = was);
      final rig = await open(tester, name: member, post: (req) async => json(200, {'checkoutUrl': 'https://checkout.stripe.test/c/1'}));
      final t = rig.state.t;
      final v = rig.state.home!.view;
      Future<void> pay() async {
        await tapText(tester, 'Aknad ja rõdu');
        expect(go(tester).label, v.telliButtonLabel('windows', {'total': '45 €', 'unpriced': false}));
        await tester.tap(find.byType(PChoice).first);
        await tester.pump();
        await tapText(tester, go(tester).label);
      }

      // While the browser opens, the wish is made: the button rests and says so
      final when = rig.state.home!.telliWhen
        ..addons.add('linens')
        ..flowerMode = 'own'
        ..flowerTone = 'Tulbid'
        ..flowerAmount = 40;
      opened.hold = Completer<bool>();
      await pay();
      expect(opened.urls, ['https://checkout.stripe.test/c/1']);
      expect(go(tester).onPressed, isNull, reason: 'a second press would make a second wish and a second payment');
      expect(go(tester).label, t('home.telliSending'));
      opened.hold!.complete(true);
      await tester.pumpAndSettle();
      opened.hold = null;
      expect(find.byType(TelliForm), findsNothing, reason: 'its button pressed again on the way back would pay twice');
      expect((when.date, when.window, when.flowerMode, when.flowerTone, when.flowerAmount), ('', 'morning', 'season', '', null),
          reason: "the web's page comes back from the payment anew");
      expect(when.addons, isEmpty, reason: 'not with the paid add-ons on');
      opened.refuse = true;
      when.addons.add('linens');
      await pay();
      expect(find.byType(TelliForm), findsOneWidget);
      expect(find.text(t('home.telliFailed')), findsOneWidget);
      expect(when.date, isNotEmpty, reason: 'a browser that did not open keeps the wish for its retry');
      expect(when.addons, {'linens'});
    });

    testWidgets('Telli: back from the card payment, the paid wish\'s line waits for Telli, stands under the list and goes with a form or another tab (osa 7g)', (tester) async {
      final was = UrlLauncherPlatform.instance;
      UrlLauncherPlatform.instance = _Launcher();
      addTearDown(() => UrlLauncherPlatform.instance = was);
      Map<String, dynamic>? paid;
      late Rig rig;
      rig = await open(
        tester,
        name: member,
        post: (req) async => json(200, {'checkoutUrl': 'https://checkout.stripe.test/c/1'}),
        extras: (req) async {
          final e = jsonDecode(jsonEncode(telliHome(member)['extras'])) as Map<String, dynamic>;
          if (paid != null) e['requests'] = [paid, ...e['requests'] as List];
          return json(200, e);
        },
      );
      final t = rig.state.t;
      final home = rig.state.home!;
      Future<Map<String, dynamic>> pay() async {
        await tapText(tester, 'Aknad ja rõdu');
        await tester.tap(find.byType(PChoice).first);
        await tester.pump();
        await tapText(tester, go(tester).label);
        expect(find.byType(TelliForm), findsNothing);
        final b = sent(rig);
        // What the webhook brings into the extras (haldus.js completeHomePayment, serializeRequest)
        return {
          'id': 'paid-${rig.calls.length}',
          'serviceId': b['serviceId'],
          'serviceName': 'Aknad ja rõdu',
          'preferredDate': b['preferredDate'],
          'timeWindow': b['timeWindow'],
          'note': b['note'],
          'addons': b['addonIds'],
          'submittedBy': {'name': '', 'email': '${home.view.viewer['email'] ?? ''}'},
          'status': 'confirmed',
          'bookingId': 'bk1',
          'messages': <Object>[],
        };
      }

      // Paid, then on Kodu when the app comes back: the line waits for Telli
      final first = await pay();
      await tester.tap(find.text(t('home.tabKodu')));
      await tester.pumpAndSettle();
      paid = first;
      await rig.state.resumed();
      await tester.pumpAndSettle();
      expect(find.text(t('home.paidBack')), findsNothing);
      await tester.tap(find.text(t('home.tabServices')).last);
      await tester.pumpAndSettle();
      expect(find.text(t('home.paidBack')), findsOneWidget);
      expect(tester.getRect(find.text(t('home.paidBack'))).bottom, lessThanOrEqualTo(tester.getRect(find.byType(PDock)).top),
          reason: 'under the list, above the dock');
      expect(tester.getSemantics(find.text(t('home.paidBack'))).getSemanticsData().flagsCollection.isLiveRegion, isTrue,
          reason: 'a screen reader hears it, as the web\'s role="status"');
      // Another tab: the tab's line goes (the web keeps telliDone across its tabs)
      await tester.tap(find.text(t('home.tabKodu')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.tabServices')).last);
      await tester.pumpAndSettle();
      expect(find.text(t('home.paidBack')), findsNothing);

      // Paid again and back while Telli is on the screen: the line comes there, and a form opened takes it away
      final second = await pay();
      paid = second;
      await rig.state.resumed();
      await tester.pumpAndSettle();
      expect(find.text(t('home.paidBack')), findsOneWidget);
      expect(tester.getRect(find.text(t('home.paidBack'))).bottom, lessThanOrEqualTo(tester.getRect(find.byType(PDock)).top),
          reason: 'a line that comes while Telli is on the screen scrolls above the dock too');
      await tapText(tester, 'Aknad ja rõdu');
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      expect(find.byType(TelliForm), findsNothing);
      expect(find.text(t('home.paidBack')), findsNothing);

      // A form opened from another screen (Ajad, Kokkulepe, Hooldus) keeps a line Telli has not shown yet: the person
      // who came back there has not read it
      final third = await pay();
      await tester.tap(find.text(t('home.tabKodu')));
      await tester.pumpAndSettle();
      paid = third;
      await rig.state.resumed();
      await tester.pumpAndSettle();
      unawaited(openTelli(tester.element(find.byType(KoduTab)), rig.state, home, 'windows', back: 'home.tabKodu'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t('home.tabServices')).last);
      await tester.pumpAndSettle();
      expect(find.text(t('home.paidBack')), findsOneWidget);
    });

    testWidgets('Telli: while a wish goes, its button says so and the way back, the field, the days and the time rest', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, handyman: true, post: (_) => hold.future);
      final t = rig.state.t;
      await tapText(tester, t('home.orderFix'));
      await tester.enterText(find.byType(TextField), 'Kraan tilgub');
      await tester.tap(find.byType(PChoice).first);
      await tester.pump();
      await tapText(tester, go(tester).label);
      await tester.pump();
      expect(go(tester).label, t('home.telliSending'));
      expect(go(tester).onPressed, isNull);
      expect(tester.widgetList<PChoice>(find.byType(PChoice)).every((c) => c.onTap == null), isTrue);
      expect(tester.widget<PLink>(find.widgetWithText(PLink, t('home.otherDay'))).onPressed, isNull);
      expect(find.ancestor(of: find.byType(PArea), matching: find.byWidgetPredicate((w) => w is IgnorePointer && w.ignoring)), findsOneWidget);
      // Nor a hardware keyboard's Tab reaches it, as Juhised' fields: a sent wish clears it
      expect(find.ancestor(of: find.byType(PArea), matching: find.byWidgetPredicate((w) => w is ExcludeFocus && w.excluding)), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(TelliForm), findsOneWidget, reason: 'the way back waits');
      hold.complete(json(200, {'request': {'id': 'n1', 'serviceId': 'small-repairs', 'status': 'requested'}}));
      await tester.pumpAndSettle();
      expect(go(tester).label, isNot(t('home.telliSending')));
    });

    // ---- lens 4 (mutation round): what the tab and the form do that the tests above leave open ----

    testWidgets('Telli: after a change of the home\'s type the tab reads the extras again, and a failed read says so', (tester) async {
      var fail = true;
      final home = telliHome(every);
      final rig = await open(tester, extras: (_) async => fail ? json(500, {'error': 'x'}) : json(200, home['extras']));
      final s = rig.state, t = s.t;
      int reads() => rig.paths.where((p) => p == 'GET /api/me/extras').length;
      final before = reads();
      await tester.tap(find.text(t('home.tabKodu')).last);
      await tester.pumpAndSettle();
      s.home!.typeChanged = true;
      await tester.tap(find.text(t('home.tabServices')).last);
      await tester.pumpAndSettle();
      expect(reads(), before + 1);
      expect(find.text(t('app.loadFail')), findsOneWidget);
      fail = false;
      await tapText(tester, t('app.retry'));
      expect(find.text(t('app.loadFail')), findsNothing);
      expect(s.home!.typeChanged, isFalse);
    });

    testWidgets('Telli: the line of an empty list (yoursEmpty) waits for the extras', (tester) async {
      final rig = await open(tester, name: member, noExtras: true, extras: (_) async => json(500, {'error': 'x'}));
      final t = rig.state.t;
      expect(find.text(t('app.loadFail')), findsOneWidget);
      expect(find.text(t('home.yoursEmpty')), findsNothing);
    });

    testWidgets('Telli: with nothing to offer there is no empty box', (tester) async {
      const name = 'telli: a home without a housekeeper';
      final home = telliHome(name);
      for (final c in (home['extras'] as Map<String, dynamic>)['categories'] as List) {
        if (c['id'] == 'handyman' || c['id'] == 'flowers') c['orderable'] = false;
      }
      final rig = await open(tester, name: name, noExtras: true, extras: (_) async => json(200, home['extras']));
      final t = rig.state.t;
      expect(find.text(t('home.yoursEmpty')), findsOneWidget);
      expect(eyebrow(t('home.offersPlain')), findsOneWidget);
      expect(find.byType(PRows), findsNothing);
    });

    testWidgets('Telli: „Rohkem“ and „Varasemad“ fold back, and say whether they are open', (tester) async {
      final handle = tester.ensureSemantics();
      final rig = await open(tester);
      final t = rig.state.t;
      await tapText(tester, t('home.moreExtrasShow'));
      await tapText(tester, t('home.moreExtrasHide'));
      expect(find.text('Pesupesemine'), findsNothing);
      expect(find.text('Voodipesu vahetus'), findsNothing, reason: 'the offers under „Rohkem“ and the past are folded');
      await tapText(tester, t('home.orderPast'));
      expect(find.text('Voodipesu vahetus'), findsOneWidget);
      expect(tester.getSemantics(find.text(t('home.hideIt'))).getSemanticsData().flagsCollection.isExpanded.toBoolOrNull(), isTrue);
      await tapText(tester, t('home.hideIt'));
      expect(find.text('Voodipesu vahetus'), findsNothing);
      expect(tester.getSemantics(find.text(t('home.orderPast'))).getSemanticsData().flagsCollection.isExpanded.toBoolOrNull(), isFalse);
      handle.dispose();
    });

    testWidgets('Telli: a visit\'s row is not a button, a wish\'s row is', (tester) async {
      await open(tester);
      InkWell row(String name) => tester.widget<InkWell>(find.ancestor(of: find.text(name).first, matching: find.byType(InkWell)).first);
      expect(row('Koristus').onTap, isNull);
      expect(row('Süvapuhastus').onTap, isNotNull);
    });

    testWidgets('Telli: the line that „Muu soov“ went goes when the next form opens', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'cleaning-note', 'status': 'requested'}}));
      final t = rig.state.t;
      await tapText(tester, t('home.otherWish'));
      await tester.enterText(find.byType(TextField), 'Palun');
      await tester.pump();
      await tapText(tester, t('home.sendWord'));
      expect(find.text(t('home.noteSentCleaner')), findsOneWidget);
      await tapText(tester, 'Aknad ja rõdu');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(t('home.noteSentCleaner')), findsNothing);
    });

    testWidgets('Telli: Remondimees asks the price of small-repairs', (tester) async {
      final rig = await open(tester, handyman: true);
      await tapText(tester, rig.state.t('home.orderFix'));
      expect(rig.calls.where((c) => c.url.path == '/api/me/requests/quote').map((c) => jsonDecode(c.body)['serviceId']), ['small-repairs']);
    });

    testWidgets('Telli: a refused wish says why and keeps what was written', (tester) async {
      final rig = await open(tester, post: (req) async => json(429, {'error': 'Too many requests'}));
      final t = rig.state.t;
      await tapText(tester, 'Aknad ja rõdu');
      await tester.enterText(find.byType(TextField), 'Palun ka rõdu klaasid.');
      await tester.pump();
      await tapText(tester, go(tester).label);
      expect(find.text(t('home.errMany')), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'Palun ka rõdu klaasid.');
    });

    testWidgets('Telli: where the next clean comes before the housekeeper\'s lead, the calendar starts at it and skips the days between', (tester) async {
      final rig = await open(tester, name: hidden);
      final t = rig.state.t;
      await tapText(tester, 'Aknad ja rõdu');
      await tapText(tester, t('home.pickSeparateDay'));
      await tapText(tester, t('home.otherDay'));
      final picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
      expect(picker.firstDate, DateTime(2026, 12, 15));
      final allowed = picker.selectableDayPredicate!;
      expect([allowed(DateTime(2026, 12, 15)), allowed(DateTime(2026, 12, 16)), allowed(DateTime(2026, 12, 25))], [true, false, true]);
    });

    testWidgets('Telli: a day picked on the row has no line under it', (tester) async {
      final rig = await open(tester, handyman: true);
      final v = rig.state.home!.view;
      await tapText(tester, rig.state.t('home.orderFix'));
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine('2026-12-13', false)));
      await tester.pump();
      expect(chosen(tester), [v.whenLine('2026-12-13', false), rig.state.t('home.orderMorning')]);
      expect(find.text(v.whenLine('2026-12-13', false)), findsNothing);
    });

    testWidgets('Telli: while „Muu soov“ goes, its field and button rest', (tester) async {
      final hold = Completer<http.Response>();
      final rig = await open(tester, post: (_) => hold.future);
      final t = rig.state.t;
      await tapText(tester, t('home.otherWish'));
      await tester.enterText(find.byType(TextField), 'Palun');
      await tester.pump();
      await tapText(tester, t('home.sendWord'));
      expect(go(tester).label, t('home.telliSending'));
      expect(go(tester).onPressed, isNull);
      expect(find.ancestor(of: find.byType(PArea), matching: find.byWidgetPredicate((w) => w is IgnorePointer && w.ignoring)), findsOneWidget);
      hold.complete(json(200, {'request': {'id': 'n1', 'serviceId': 'cleaning-note', 'status': 'requested'}}));
      await tester.pumpAndSettle();
    });

    testWidgets('Telli: an unpriced service waits in a SUKODA home and says so', (tester) async {
      final rig = await open(tester, name: member, quote: const {'unpriced': true});
      await tapText(tester, 'Aknad ja rõdu');
      await tester.tap(find.byType(PChoice).first);
      await tester.pump();
      expect(find.text(rig.state.t('home.noPrice')), findsOneWidget);
      expect(go(tester).onPressed, isNull);
    });

    testWidgets('Telli: an unpriced service goes in the housekeeper\'s own home, without the line', (tester) async {
      final rig = await open(tester, quote: const {'unpriced': true});
      await tapText(tester, 'Aknad ja rõdu');
      expect(find.text(rig.state.t('home.noPrice')), findsNothing);
      expect(go(tester).onPressed, isNotNull);
    });

    // Osa 7f2: the clean and the flowers
    List<bool> switches(WidgetTester tester) => [for (final w in tester.widgetList<PSwitch>(find.byType(PSwitch))) w.on];
    List<Object?> quotes(Rig rig) => [for (final c in rig.calls.where((c) => c.url.path == '/api/me/requests/quote')) jsonDecode(c.body)];
    PStepper stepper(WidgetTester tester, String label) => tester.widget<PStepper>(find.byWidgetPredicate((w) => w is PStepper && w.label == label));
    Future<void> step(WidgetTester tester, String label) async {
      final f = find.byWidgetPredicate((w) => w is PStepper && w.label == label);
      await tester.ensureVisible(f);
      await tester.pumpAndSettle();
      await tester.tap(f);
      await tester.pumpAndSettle();
    }
    Future<void> day(WidgetTester tester, HomeView v, String open) async {
      final iso = v.telliSoonDays(open).first.iso;
      await tester.ensureVisible(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine(iso, false)));
      await tester.tap(find.byWidgetPredicate((w) => w is PChoice && w.label == v.whenLine(iso, false)));
      await tester.pumpAndSettle();
    }

    testWidgets('Telli: the clean opens first on the list; a switch asks its price again with the add-ons, the bouquet comes with the flowers, and the wish goes with them', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'extra-clean', 'status': 'requested'}, 'providerName': 'Kristi Kask'}));
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      await tapText(tester, v.telliScreenTitle('clean'));
      expect(find.byType(TelliForm), findsOneWidget);
      expect(find.widgetWithText(PBack, t('home.tabServices')), findsOneWidget);
      expect(quotes(rig), [{'serviceId': 'extra-clean', 'addonIds': <Object>[], 'pay': true}]);
      expect(eyebrow(t('home.rhythmLabel')), findsOneWidget);
      expect(find.text(t('home.rhythmOnce')), findsOneWidget);
      expect(eyebrow(t('home.addonsLabel')), findsOneWidget);
      for (final name in ['Värsked lilled', 'Aknad ja rõdu', 'Voodipesu vahetus', 'Kodumasinate hooldus']) {
        expect(find.text(name), findsOneWidget, reason: name);
      }
      expect(switches(tester), [false, false, false, false]);
      expect(eyebrow(t('home.bouquet')), findsNothing);
      // The housekeeper's own client: her row's price and who confirms it; no day yet, so the button rests
      expect(find.text('60 €'), findsOneWidget);
      expect(find.text(v.telliConfirms('clean')), findsOneWidget);
      expect(go(tester).label, t('home.confirmOrder'));
      expect(go(tester).onPressed, isNull);
      await day(tester, v, 'clean');
      expect(go(tester).onPressed, isNotNull);
      await tapText(tester, 'Aknad ja rõdu');
      await tapText(tester, 'Värsked lilled');
      expect(switches(tester), [true, true, false, false]);
      expect(quotes(rig).skip(1), [
        {'serviceId': 'extra-clean', 'addonIds': ['windows'], 'pay': true},
        {'serviceId': 'extra-clean', 'addonIds': ['flowers', 'windows'], 'pay': true},
      ]);
      expect(eyebrow(t('home.bouquet')), findsOneWidget);
      expect(find.text('35 €'), findsOneWidget, reason: 'the flowers\' own price');
      // „Oma valik“ takes two letters
      await tapText(tester, t('home.addonTone'));
      await tester.enterText(find.byType(TextField), 'R');
      await tester.pump();
      expect(go(tester).onPressed, isNull);
      await tester.enterText(find.byType(TextField), 'Roosad tulbid');
      await tester.pump();
      await step(tester, t('home.amountMore'));
      expect(find.text('40 €'), findsOneWidget);
      await tapText(tester, go(tester).label);
      final b = sent(rig);
      expect((b['serviceId'], b['pay'], b['flowerAmount']), ('extra-clean', true, 40));
      expect(b['addonIds'], ['flowers', 'windows']);
      expect(b['note'], 'Üks koristus. Lisad: Värsked lilled, Aknad ja rõdu. Lilled: Roosad tulbid.');
      expect(find.text(v.telliDoneText('clean', {'providerName': 'Kristi Kask'})), findsOneWidget);
      // The add-ons went with the wish: the next clean opens with the switches off
      await tapText(tester, t('desk.doneClose'));
      await tapText(tester, v.telliScreenTitle('clean'));
      expect(switches(tester), [false, false, false, false]);
      expect(quotes(rig).last, {'serviceId': 'extra-clean', 'addonIds': <Object>[], 'pay': true});
    });

    testWidgets('Telli: in a SUKODA home the clean\'s bar shows the price of the add-ons on, and an answer for the add-ons before is left', (tester) async {
      final held = <Completer<http.Response>>[];
      final rig = await open(tester, name: member, quoted: (_) {
        held.add(Completer<http.Response>());
        return held.last.future;
      });
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      Map<String, dynamic> q(int cents) => {'residentCents': cents, 'cardRequired': true, 'unpriced': false, 'lines': [{'covered': false, 'hint': '60 €'}]};
      await tapText(tester, v.telliScreenTitle('clean'));
      expect(find.text(v.telliConfirms('clean')), findsNothing, reason: 'SUKODA confirms, not a name');
      held[0].complete(json(200, q(7000)));
      await tester.pumpAndSettle();
      expect(find.text('70 €'), findsOneWidget);
      expect(go(tester).label, v.cleanButtonText(q(7000)));
      await tapText(tester, 'Aknad ja rõdu');
      expect(find.text('70 €'), findsNothing);
      expect(find.text(v.cleanShelfPrice), findsOneWidget, reason: 'the row\'s price until the sum comes');
      expect(go(tester).label, t('home.confirmOrder'));
      await tapText(tester, 'Voodipesu vahetus');
      held[1].complete(json(200, q(11500)));
      await tester.pumpAndSettle();
      expect(find.text('115 €'), findsNothing, reason: 'that sum was for the windows alone');
      held[2].complete(json(200, q(13000)));
      await tester.pumpAndSettle();
      expect(find.text('130 €'), findsOneWidget);
      expect(go(tester).label, v.cleanButtonText(q(13000)));
    });

    testWidgets('Telli: the bar keeps „€“ on its sum\'s line, stays at the bottom of a form longer than the screen, and ends the scroll with the keyboard up, as the web\'s sticky .is-flow', (tester) async {
      const q = {'residentCents': 22950, 'cardRequired': true, 'unpriced': false, 'lines': [{'covered': false, 'hint': '60 €'}]};
      final rig = await open(tester, name: member, width: 320, quote: q);
      final v = rig.state.home!.view;
      await tapText(tester, v.telliScreenTitle('clean'));
      expect(go(tester).label, v.cleanButtonText(q));
      final p = tester.renderObject<RenderParagraph>(find.descendant(of: find.byType(PGo).last, matching: find.byType(RichText)));
      final plain = p.text.toPlainText();
      double top(int i) => p.getBoxesForSelection(TextSelection(baseOffset: i, extentOffset: i + 1)).first.top;
      final euro = plain.indexOf('€');
      expect(top(euro), top(euro - 2), reason: '„$plain“: no „€“ on a line of its own');
      // Longer than the screen: the button at its bottom without a scroll
      final form = find.descendant(of: find.byType(TelliForm), matching: find.byType(Scrollable));
      expect(tester.state<ScrollableState>(form).position.maxScrollExtent, greaterThan(0));
      expect(tester.getRect(find.byType(PGo).last).bottom, lessThanOrEqualTo(844));
      expect(find.ancestor(of: find.byType(PGo).last, matching: find.byType(SingleChildScrollView)), findsNothing);
      // The keyboard up: the bar goes to the scroll's end, not over the field
      tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 3);
      await tester.pumpAndSettle();
      expect(find.ancestor(of: find.byType(PGo).last, matching: find.byType(SingleChildScrollView)), findsOneWidget);
    });

    testWidgets('Telli: the flowers go with the next clean at their price; −/+ rest at 5 and 500, and the sum carries to the next form', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'flowers', 'status': 'requested'}, 'providerName': 'Kristi Kask'}));
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      await tapText(tester, 'Värsked lilled');
      expect(find.byType(TelliForm), findsOneWidget);
      expect(quotes(rig), [{'serviceId': 'flowers', 'addonIds': <Object>[], 'pay': false}]);
      expect(eyebrow(t('home.bouquet')), findsOneWidget);
      expect(eyebrow(t('home.whenWord')), findsOneWidget);
      expect(chosen(tester), [t('home.addonSeason'), t('home.withNextVisitBtn', {'date': v.nextCleanShort})]);
      expect(find.text(v.telliConfirms('flowers')), findsOneWidget);
      expect(go(tester).label, t('home.orderFlowersPriced', {'amount': '35 €'}));
      await tapText(tester, go(tester).label);
      final b = sent(rig);
      expect((b['serviceId'], b['timeWindow'], b['preferredDate'], b['flowerAmount'], b['note']), ('flowers', 'with-visit', '2026-12-15', 35, 'Lilled: Hooajaline kimp.'));
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      // The ends: a sum turned in one form is the next form's
      s.home!.telliWhen.flowerAmount = 495;
      await tapText(tester, 'Värsked lilled');
      await step(tester, t('home.amountMore'));
      expect(find.text('500 €'), findsOneWidget);
      expect(stepper(tester, t('home.amountMore')).onTap, isNull);
      expect(go(tester).label, t('home.orderFlowersPriced', {'amount': '500 €'}));
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      s.home!.telliWhen.flowerAmount = 10;
      await tapText(tester, 'Värsked lilled');
      await step(tester, t('home.amountLess'));
      expect(find.text('5 €'), findsOneWidget);
      expect(stepper(tester, t('home.amountLess')).onTap, isNull);
      expect(stepper(tester, t('home.amountMore')).onTap, isNotNull);
    });

    testWidgets('Telli: the flowers with no one for them gather the bouquet without a day or a name, and „Oma valik“ still takes two letters', (tester) async {
      final rig = await open(tester, name: 'telli: the flowers with no one for them', post: (req) async => json(200, {'interest': true}));
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      expect(v.telliGathering('flowers'), isTrue);
      await _push(tester, TelliForm(state: s, home: s.home!, open: 'flowers', when: s.home!.telliWhen));
      expect(eyebrow(t('home.bouquet')), findsOneWidget);
      expect(eyebrow(t('home.whenWord')), findsNothing);
      expect(eyebrow(t('home.orderDay')), findsNothing);
      expect(find.text(v.telliConfirms('flowers')), findsNothing);
      expect(go(tester).label, t('home.wantIt'));
      await tapText(tester, t('home.addonTone'));
      await tester.enterText(find.byType(TextField), 'R');
      await tester.pump();
      expect(go(tester).onPressed, isNull, reason: 'minu.html:1122 returns also when it gathers');
      await tester.enterText(find.byType(TextField), 'Roosad');
      await tester.pump();
      await tapText(tester, go(tester).label);
      final b = sent(rig);
      expect((b['serviceId'], b['preferredDate'], b['flowerAmount'], b['note']), ('flowers', null, 35, 'Lilled: Roosad.'));
      expect(find.text(t('home.noted')), findsOneWidget);
    });

    testWidgets('Telli: a member\'s clean with no housekeeper gathers: no rhythm, day or add-ons, „Soovin“ at once', (tester) async {
      final rig = await open(
        tester,
        name: 'telli: a home without a housekeeper',
        post: (req) async => json(200, {'interest': true}),
        edit: (h) => (h['me'] as Map<String, dynamic>)['viewer'] = {'name': 'Jaan', 'role': 'household', 'primary': false},
      );
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      expect((v.telliGathering('clean'), v.telliInvitable('clean')), (true, false));
      await _push(tester, TelliForm(state: s, home: s.home!, open: 'clean', when: s.home!.telliWhen));
      // A short form too: the bar is at the screen's foot, not a white band in the middle of the page
      expect(tester.getRect(find.byType(PGo).last).bottom, greaterThan(tester.getSize(find.byType(Scaffold).last).height - 80));
      for (final key in ['home.rhythmLabel', 'home.addonsLabel', 'home.orderDay', 'home.bouquet']) {
        expect(eyebrow(t(key)), findsNothing, reason: key);
      }
      expect(find.byType(PSwitch), findsNothing);
      expect((go(tester).label, go(tester).onPressed != null), (t('home.wantIt'), true));
      await tapText(tester, go(tester).label);
      final b = sent(rig);
      expect((b['serviceId'], b['preferredDate'], b['pay']), ('extra-clean', null, true));
      expect(b['addonIds'], isEmpty);
      expect(find.text(t('home.noted')), findsOneWidget);
    });

    testWidgets('Telli: Kokkulepe\'s „Lilled“ opens the flowers over itself, and back to it', (tester) async {
      final rig = await open(tester);
      final s = rig.state, t = s.t;
      await _push(tester, DealScreen(state: s, home: s.home!));
      expect(eyebrow(t('home.alsoEach')), findsOneWidget);
      await tapText(tester, t('home.addonFlowers'));
      expect(find.byType(TelliForm), findsOneWidget);
      expect(find.text(s.home!.view.telliScreenTitle('flowers')), findsOneWidget);
      await tapText(tester, t('home.dealPlain'));
      expect(find.byType(DealScreen), findsOneWidget);
    });

    testWidgets('Telli: Ajad\'s „Telli koristus“ with no visits ahead opens the clean over itself, and back to it', (tester) async {
      final rig = await open(tester, name: 'telli: the flowers with no one for them');
      final s = rig.state, t = s.t;
      await _push(tester, TimesScreen(state: s, home: s.home!));
      expect(find.text(t('home.upcomingEmpty')), findsOneWidget);
      // The web's inline-flex .p-go: as wide as its label with 28 px on each side, not the column's width (a tablet, so
      // the test font's wide label leaves room to tell them apart)
      tester.view.physicalSize = const Size(700 * 3, 844 * 3);
      await tester.pumpAndSettle();
      final label = tester.getSize(find.text(t('home.orderCleanBtn'))).width;
      expect(tester.getSize(find.widgetWithText(PGo, t('home.orderCleanBtn'))).width, lessThanOrEqualTo(label + 56 + 1));
      await tapText(tester, t('home.orderCleanBtn'));
      expect(find.text(s.home!.view.telliScreenTitle('clean')), findsOneWidget);
      expect(quotes(rig).last, {'serviceId': 'extra-clean', 'addonIds': <Object>[], 'pay': true});
      await tapText(tester, t('home.tabCalendar'));
      expect(find.byType(TimesScreen), findsOneWidget);
    });

    testWidgets('Telli: Hooldus\' „Telli“ is there for what the catalogue has, opens its form over Hooldus with the item\'s name, and back to it', (tester) async {
      final rig = await open(tester, name: 'hooldus: a catalogue to order from');
      final s = rig.state, t = s.t;
      final v = s.home!.view;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      // A warranty defect and a service the catalogue lacks have no „Telli“
      for (final (name, link) in [
        ('Silikoonvuukide kontroll', null),
        ('Ventilatsiooni filtrid', null),
        ('Garantiiülevaatus', t('home.agreeTime')),
        ('Muru niitmine', t('home.wantDoer')),
        ('Pesumasina hooldus', t('home.orderVerb')),
      ]) {
        await tapText(tester, name);
        for (final word in [t('home.orderVerb'), t('home.agreeTime'), t('home.wantDoer')]) {
          expect(find.widgetWithText(PLink, word), word == link ? findsOneWidget : findsNothing, reason: '$name $word');
        }
      }
      // A partner's repair opens Remondimees with the item's name as its note
      await tapText(tester, 'Suitsuanduri kontroll');
      await tapText(tester, t('home.orderVerb'));
      expect(find.text(v.telliScreenTitle('fix')), findsOneWidget);
      expect(find.widgetWithText(PBack, t('home.upkeep')), findsOneWidget);
      final fields = tester.widgetList<TextField>(find.byType(TextField));
      expect([for (final f in fields) f.controller!.text], v.telliInvitable('fix') ? isEmpty : ['Suitsuanduri kontroll']);
      await tapText(tester, t('home.upkeep'));
      expect(find.byType(HomeUpkeepScreen), findsOneWidget);
    });

    testWidgets('Telli: with the keyboard up for „Oma valik“, the flowers\' bar scrolls to above it', (tester) async {
      final rig = await open(tester);
      tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 3);
      await tapText(tester, 'Värsked lilled');
      await tapText(tester, rig.state.t('home.addonTone'));
      await tester.tap(find.byType(TextField));
      await tester.pumpAndSettle();
      expect(tester.testTextInput.isVisible, isTrue);
      expect(tester.getRect(find.byType(TextField)).bottom, lessThanOrEqualTo(844 - 300));
      await tester.ensureVisible(find.byType(PGo).last);
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byType(PGo).last).bottom, lessThanOrEqualTo(844 - 300));
      expect(tester.testTextInput.isVisible, isTrue, reason: 'the field keeps its keyboard');
    });

    testWidgets('Telli: a switch turns an add-on off again and asks the price without it (osa 7f2)', (tester) async {
      final rig = await open(tester, post: (req) async => json(200, {'request': {'id': 'n1', 'serviceId': 'extra-clean', 'status': 'requested'}, 'providerName': 'Kristi Kask'}));
      final v = rig.state.home!.view;
      await tapText(tester, v.telliScreenTitle('clean'));
      await day(tester, v, 'clean');
      await tapText(tester, 'Aknad ja rõdu');
      await tapText(tester, 'Aknad ja rõdu');
      expect(switches(tester), [false, false, false, false]);
      expect(quotes(rig).last, {'serviceId': 'extra-clean', 'addonIds': <Object>[], 'pay': true});
      await tapText(tester, go(tester).label);
      expect(sent(rig)['addonIds'], isEmpty);
      final done = v.telliDoneText('clean', {'providerName': 'Kristi Kask'});
      expect(find.text(done), findsOneWidget);
    });

    testWidgets('Telli: while the clean goes its switches rest and read as resting; the screen reader hears each add-on\'s name and state, and the bouquet\'s sum as it turns (osa 7f2)', (tester) async {
      final handle = tester.ensureSemantics();
      final held = Completer<http.Response>();
      final rig = await open(tester, post: (req) => held.future);
      final v = rig.state.home!.view;
      await tapText(tester, v.telliScreenTitle('clean'));
      SemanticsNode line(String name) => tester.getSemantics(find.bySemanticsLabel(name).last);
      expect(line('Aknad ja rõdu'), isSemantics(label: 'Aknad ja rõdu', isButton: true, hasToggledState: true, isToggled: false, hasEnabledState: true, isEnabled: true, hasTapAction: true));
      await tapText(tester, 'Värsked lilled');
      expect(line('Värsked lilled'), isSemantics(label: 'Värsked lilled', isButton: true, hasToggledState: true, isToggled: true, hasEnabledState: true, isEnabled: true, hasTapAction: true));
      expect(tester.getSemantics(find.bySemanticsLabel('35 €').last), isSemantics(label: '35 €', isLiveRegion: true));
      await day(tester, v, 'clean');
      await tester.ensureVisible(find.byType(PGo).last);
      await tester.pumpAndSettle();
      await tester.tap(find.byType(PGo).last);
      await tester.pump();
      expect(line('Aknad ja rõdu'), isSemantics(label: 'Aknad ja rõdu', isToggled: false, hasEnabledState: true, isEnabled: false, hasTapAction: false));
      await tester.tap(find.text('Aknad ja rõdu').last, warnIfMissed: false);
      await tester.pump();
      expect(switches(tester), [true, false, false, false], reason: 'the add-ons of the wish that goes do not change');
      held.complete(json(200, {'request': {'id': 'n1', 'serviceId': 'extra-clean', 'status': 'requested'}}));
      await tester.pumpAndSettle();
      handle.dispose();
    });

    testWidgets('Telli: „Oma valik“ starts with Juhised\' flowers, takes 200 letters, and the words written carry to the next form (osa 7f2)', (tester) async {
      final rig = await open(tester);
      final s = rig.state, t = s.t;
      TextField field() => tester.widget<TextField>(find.byType(TextField));
      await tapText(tester, 'Värsked lilled');
      await tapText(tester, t('home.addonTone'));
      expect(field().controller!.text, 'Tulbid', reason: 'minu.html:949');
      expect(field().maxLength, 200);
      await tester.enterText(find.byType(TextField), 'Valged roosid');
      await tester.pump();
      await tester.tap(find.byType(PBack));
      await tester.pumpAndSettle();
      await tapText(tester, s.home!.view.telliScreenTitle('clean'));
      await tapText(tester, 'Värsked lilled');
      expect(chosen(tester), contains(t('home.addonTone')));
      expect(field().controller!.text, 'Valged roosid');
    });

    testWidgets('Telli: under a quota the clean has no „Kui tihti“, and a priced clean the card does not pay says it is not paid for (osa 7f2)', (tester) async {
      final rig = await open(tester, name: 'telli: a SUKODA home with a quota of cleans', quote: const {'residentCents': 6000, 'cardRequired': false, 'unpriced': false, 'lines': []});
      final t = rig.state.t;
      await tapText(tester, rig.state.home!.view.telliScreenTitle('clean'));
      expect(eyebrow(t('home.rhythmLabel')), findsNothing);
      expect(find.text(t('home.giftCovers')), findsOneWidget);
    });

    testWidgets('Telli: where the card pays the clean, „Kui tihti · Üks kord“ and no „not paid for“ line (osa 7f2)', (tester) async {
      final rig = await open(tester, name: member, quote: const {'residentCents': 14000, 'cardRequired': true, 'unpriced': false, 'lines': []});
      final t = rig.state.t;
      await tapText(tester, rig.state.home!.view.telliScreenTitle('clean'));
      expect(eyebrow(t('home.rhythmLabel')), findsOneWidget);
      expect(find.text(t('home.giftCovers')), findsNothing);
    });

    testWidgets('Telli: the owner\'s clean with no housekeeper is the invite alone, no order bar (osa 7f2)', (tester) async {
      final rig = await open(tester, name: 'telli: a home without a housekeeper');
      final s = rig.state, t = s.t;
      expect((s.home!.view.telliGathering('clean'), s.home!.view.telliInvitable('clean')), (true, true));
      await _push(tester, TelliForm(state: s, home: s.home!, open: 'clean', when: s.home!.telliWhen));
      expect([for (final g in tester.widgetList<PGo>(find.byType(PGo))) g.label], [t('home.inviteSend')]);
    });

    testWidgets('Telli: Ajad offers „Telli koristus“ only where the housekeeper takes a clean; Kokkulepe\'s flowers only where the home has them (osa 7f2)', (tester) async {
      var rig = await open(tester, name: 'telli: a home without a housekeeper');
      var s = rig.state;
      expect(s.home!.view.canOrderCleanRow, isFalse);
      await _push(tester, TimesScreen(state: s, home: s.home!));
      expect(find.text(s.t('home.upcomingEmpty')), findsOneWidget);
      expect(find.text(s.t('home.orderCleanBtn')), findsNothing);
      await tester.pumpWidget(const SizedBox());
      rig = await open(tester, name: 'telli: a home in Spain, no flowers');
      s = rig.state;
      await _push(tester, DealScreen(state: s, home: s.home!));
      expect(eyebrow(s.t('home.alsoEach')), findsNothing);
      expect(find.text(s.t('home.addonFlowers')), findsNothing);
    });

    testWidgets('Telli: the clean\'s bar keeps its button above the phone\'s home bar at the end of the form (osa 7f2)', (tester) async {
      tester.view.padding = const FakeViewPadding(bottom: 34 * 3);
      addTearDown(tester.view.resetPadding);
      final rig = await open(tester);
      await tapText(tester, rig.state.home!.view.telliScreenTitle('clean'));
      await tapText(tester, 'Värsked lilled');
      await tester.drag(find.byType(SingleChildScrollView).last, const Offset(0, -4000));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.byType(PGo).last).bottom, lessThanOrEqualTo(844 - 34 - 20 + 0.5));
    });

    testWidgets('Telli: Hooldus\' „Telli“ rests while a Hooldus request runs, as the row\'s other links (osa 7f2)', (tester) async {
      final rig = await open(tester, name: 'hooldus: a catalogue to order from');
      final s = rig.state, t = s.t;
      await _push(tester, HomeUpkeepScreen(state: s, home: s.home!));
      await tapText(tester, 'Pesumasina hooldus');
      expect(tester.widget<PLink>(find.widgetWithText(PLink, t('home.orderVerb'))).onPressed, isNotNull);
      s.home!.kontoBusy = 'maint';
      // ignore: invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
      s.home!.notifyListeners();
      await tester.pump();
      expect(tester.widget<PLink>(find.widgetWithText(PLink, t('home.orderVerb'))).onPressed, isNull);
      s.home!.kontoBusy = '';
    });

    testWidgets('Telli: a switch draws its ring on the right when on, on the left when off (osa 7f2)', (tester) async {
      final rig = await open(tester);
      await tapText(tester, rig.state.home!.view.telliScreenTitle('clean'));
      await tapText(tester, 'Aknad ja rõdu');
      expect(switches(tester), [false, true, false, false]);
      double ringRight(int i) {
        final sw = find.byType(PSwitch).at(i);
        return tester.getCenter(find.descendant(of: sw, matching: find.byType(Container)).last).dx - tester.getCenter(sw).dx;
      }
      expect((ringRight(0) < 0, ringRight(1) > 0), (true, true));
    });

    // Fails on the reviewed snapshot (report: w_pgo_wide): PGo's Center without widthFactor filled the width; passes with
    // Center(widthFactor: wide ? null : 1), as the working tree has it now
    testWidgets('Telli: Ajad\'s „Telli koristus“ is a plain button as wide as its label, not the screen\'s (osa 7f2)', (tester) async {
      final rig = await open(tester, name: 'telli: the flowers with no one for them', width: 600);
      final s = rig.state;
      await _push(tester, TimesScreen(state: s, home: s.home!));
      final label = s.t('home.orderCleanBtn');
      expect(tester.getSize(find.widgetWithText(PGo, label)).width, lessThanOrEqualTo(tester.getSize(find.text(label)).width + 56 + 0.5));
    });
  });
}

/// The phone's link opener: records what the app asked it to open
class _Launcher extends UrlLauncherPlatform with MockPlatformInterfaceMixin {
  final urls = <String>[];

  /// The phone has nothing to open the link with
  bool refuse = false;

  /// The browser takes its time to open
  Completer<bool>? hold;

  @override
  LinkDelegate? get linkDelegate => null;

  @override
  Future<bool> canLaunch(String url) async => true;

  @override
  Future<bool> launchUrl(String url, LaunchOptions options) async {
    if (refuse) return false;
    urls.add(url);
    return hold?.future ?? true;
  }
}
