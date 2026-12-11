import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/today.dart' show Tr;
import 'package:sukoda/home/kodu.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/kodu-next.json: homes and what minu.html's Kodu and Ajad show on them, written by the page's
/// own methods, kodu.js's pickNextThing and the page's markup (functions/test/kodu-kopia.test.js). The same questions
/// asked of the Dart copy. Plan osa 6a.
final _fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

Tr _tr(String lang) => (key, [vars = const {}]) => _texts.get(key, lang, vars);

HomeView _home(Map<String, dynamic> home, String lang, String now) => HomeView(
  me: home['me'] as Map<String, dynamic>,
  extras: home['extras'] as Map<String, dynamic>?,
  lang: lang,
  now: DateTime.parse(now),
  t: _tr(lang),
);

/// Everything the page answered, in the fixture's shape
Map<String, dynamic> _view(Map<String, dynamic> home, Map<String, dynamic> view) {
  final v = _home(home, view['lang'] as String, view['now'] as String);
  final visit = v.homeVisit();
  return {
    'title': v.homeTitle(),
    'shown': {'title': v.titleShown, 'visit': visit != null, 'next': v.nextShown, 'calendar': v.calendarShown},
    'emergency': v.emergencyPhone.isEmpty ? null : v.emergencyPhone,
    'next': v.nextThing.toJson(),
    'visit': visit == null
        ? null
        : {
            'id': visit['id'],
            'clock': v.formatTime(visit['scheduledAt']),
            'day': v.homeWeekdayDate(visit['scheduledAt']),
            'cleaner': v.cleanerFirst(visit),
            'label': v.visitLabel(visit),
          },
    'last': v.lastVisit?['id'],
    'cards': {
      'last': v.showLastVisit ? v.lastVisitLine(v.lastVisit!) : null,
      'write': v.showWriteTo ? v.t('home.writeTo', {'name': v.cleanerTo()}) : null,
    },
    'notes': {'write': _note(v, null), 'last': v.lastVisit == null ? null : _note(v, v.lastVisit)},
    'times': {
      'pending': [for (final r in v.pendingReschedules) v.askedLabel(r)],
      'pendingLine': v.pendingLine,
      'empty': v.timesEmpty,
      'upcoming': [
        for (final b in v.upcomingBookings)
          {
            'id': b['id'],
            'line': v.whenLine(b['scheduledAt']),
            'meta': v.bookingMeta(b),
            'newTime': {'date': v.newTimeStart(b).date, 'time': v.newTimeStart(b).time, 'line': v.newTimeLine(b)},
          },
      ],
      'newTimeMin': v.minRequestDate,
      'past': [
        for (final b in v.pastBookings)
          {
            'id': b['id'],
            'date': v.listDate(b['scheduledAt']),
            'meta': v.bookingMeta(b),
            'note': b['completedNote'] ?? '',
            'feedback': v.canLeaveFeedback(b),
          },
      ],
    },
    'threads': [
      for (final r in v.requests)
        {
          'id': r['id'],
          'dot': HomeView.partnerDot(r['category']),
          'eyebrow': v.threadEyebrow(r),
          'title': v.threadTitle(r),
          'sent': v.formatMsgTime(r['createdAt']),
          'when': v.threadWhen(r),
          'price': v.threadPrice(r),
          'access': v.threadAccess(r),
          'messages': [
            for (final m in v.threadMessages(r))
              {'name': v.messageName(m, r), 'time': v.messageTime(m), 'text': m['text'], 'boxed': HomeView.messageBoxed(m)},
          ],
          'form': v.canReplyTo(r),
          'withdraw': v.canWithdraw(r),
          'placeholder': v.t('home.threadPh'),
          'placeholderOffer': v.t('home.proposalOtherPh'),
        },
    ],
    'mine': _mine(v),
  };
}

/// Konto and its screens of osa 7a and 7b: the rows the web shows, the names, the titles, Kokkulepe, Soovita, the box and
/// Juhised
Map<String, dynamic> _mine(HomeView v) => {
  'card': {'initial': v.accountInitial, 'name': v.accountName, 'address': v.accountAddress.isEmpty ? null : v.accountAddress},
  'rows': v.mineRows,
  'third': v.mineThird,
  'names': {
    'deal': v.minePaneTitle('deal'),
    'away': v.t('home.awayRow'),
    'awaySide': v.awayRowValue,
    'notes': v.t('home.profileTitle'),
    'share': v.minePaneTitle('share'),
    'notify': v.t('home.notifyRow'),
    'notifySide': v.notifyState,
    'lang': v.t('home.langLabel'),
    'langSide': languageName(v.lang),
  },
  'titles': {for (final p in ['deal', 'away', 'notes', 'share', 'notify', 'lang']) p: v.minePaneTitle(p), 'none': v.minePaneTitle('')},
  'deal': {'rhythm': v.dealRhythm, 'price': v.dealPrice, 'includes': v.dealIncludes.isEmpty ? null : v.dealIncludes, 'write': v.dealWrite},
  'share': {
    'lead': v.shareLead,
    'initial': v.shareInitial,
    'name': v.shareName,
    'recommends': v.recommendsLine.isEmpty ? null : v.recommendsLine,
    'link': v.inviteUrl.isEmpty ? null : v.inviteUrl,
    'noLink': v.inviteUrl.isEmpty,
  },
  'notify': v.remindersOn,
  // Juhised (osa 7b): the chosen segment is the upkeep's, as the web's; savedHomeType is what a save keeps
  'notes': {
    'lead': v.t('home.keeperSees'),
    'filled': [for (final f in v.profileFilled) {'label': f.label, 'text': v.profileText(f.key)}],
    'fields': [for (final f in v.profileFields) {'key': f.key, 'label': f.label, 'hint': f.hint, 'long': f.long}],
    'segments': v.homeTypeShown ? [for (final k in homeTypes) {'label': v.homeTypeLabel(k), 'on': v.maintenance['homeType'] == k}] : null,
  },
  // Olen eemal (osa 7c): the lead, the periods, „Järgmine kuu“ and „See kuu“
  'away': {
    'lead': v.t('home.awayLead'),
    'list': [for (final p in v.away) v.awayRange(p)],
    'presets': [for (final o in [1, 0]) {'from': v.awayPreset(o).from, 'to': v.awayPreset(o).to}],
  },
};

/// The note screen (osa 6d) as kodu-kopia asks the web's: `locked` is the web's lock, which waits for five characters
/// only where the home has a housekeeper (the app's button always waits: screens_test); `body` is what the server keeps
Map<String, dynamic> _note(HomeView v, Map<String, dynamic>? visit) {
  final long = v.noteText(visit, 'Aitäh! ${'a' * 600}');
  Map<String, dynamic> done(String name) =>
      {'title': v.t('home.doneFeedback'), 'name': v.noteTitle(visit), 'body': v.noteDoneBody(name), 'open': true};
  return {
    'eyebrow': v.noteEyebrow,
    'title': v.noteTitle(visit),
    'lead': v.noteLead(visit),
    'notOrderable': !v.isOrderable('cleaning'),
    'label': v.t('home.noteMessage'),
    'placeholder': v.t('home.phCleaningNote'),
    'foot': v.noteFoot,
    'button': v.noteButton,
    'locked': [for (final x in ['', 'abcd', 'abcde', '   abcd   ']) v.isOrderable('cleaning') && HomeView.noteShort(x)],
    'body': {'url': '/api/me/requests', ...HomeView.noteBody(v.noteText(visit, '  Aitäh, kõik oli hea  '))},
    'long': {'length': long.length, 'end': long.substring(long.length - 12)},
    'done': done('Kristi Kask'),
    'doneNoName': done(''),
  };
}

void main() {
  setUpAll(initDates);

  test('Kodu and Ajad answer as minu.html does on every home of kodu-next.json', () {
    final homes = [for (final h in _fixture['homes'] as List) h as Map<String, dynamic>];
    // Every list has a floor: an emptied fixture would pass on both sides
    expect(homes.length, greaterThanOrEqualTo(25));
    var n = 0;
    for (final home in homes) {
      for (final view in (home['views'] as List).cast<Map<String, dynamic>>()) {
        expect(_view(home, view), view['want'], reason: '${home['name']}, ${view['lang']} ${view['now']}');
        // The phone's clock gives local time: the same moment must answer the same
        final local = DateTime.parse(view['now'] as String).toLocal().toIso8601String();
        expect(_view(home, {...view, 'now': local}), view['want'], reason: 'local now: ${home['name']}');
        n++;
      }
    }
    expect(n, greaterThanOrEqualTo(40));
  });

  test('a server\'s answer reads as minu.html\'s failText says it', () {
    final errors = [for (final c in _fixture['errors'] as List) c as Map<String, dynamic>];
    expect(errors.length, greaterThanOrEqualTo(12));
    for (final c in errors) {
      final lang = c['lang'] as String;
      final t = _tr(lang);
      expect(homeErrText(c['data'], c['status'] as int, lang, t, t('home.${c['fallback']}')), c['want'], reason: '${c['data']}');
    }
  });

  test('„Märgi eemalolek“ and „Eemalda“ say what minu.html\'s addAway and removeAway say after an answer (osa 7c)', () {
    final cases = [for (final c in _fixture['aways'] as List) c as Map<String, dynamic>];
    expect(cases.length, greaterThanOrEqualTo(15));
    for (final c in cases) {
      final lang = c['lang'] as String;
      final t = _tr(lang);
      final v = HomeView(me: {'order': {'timeZone': c['zone']}}, extras: null, lang: lang, now: DateTime.parse(c['now'] as String), t: t);
      final data = (c['data'] as Map<String, dynamic>?) ?? const <String, dynamic>{}, status = c['status'] as int, add = c['kind'] == 'add';
      final ok = status >= 200 && status < 300;
      // Status 0: no answer at all. The app first looks whether the period landed; what it says when it did not is this
      final said = {
        'done': ok ? (add ? v.awaySavedText(data) : v.awayRemovedText(data)) : '',
        'error': ok
            ? ''
            : status == 0
                ? t('home.netFail')
                : homeErrText(data, status, lang, t, t(add ? 'home.awaySaveFail' : 'home.awayRemoveFail')),
        'request': add ? {'url': '/api/me/away', ...HomeView.awayBody('2026-12-20', '', 'Oleme maal')} : {'url': '/api/me/away/remove', 'periodId': 'p1'},
      };
      expect(said, c['want'], reason: '${c['kind']} $lang $status');
    }
  });

  test('the long day and the visit card\'s weekday read as minu.html writes them', () {
    final dates = [for (final c in _fixture['dates'] as List) c as Map<String, dynamic>];
    expect(dates.length, greaterThanOrEqualTo(19 * dateLanguages.length));
    for (final c in dates) {
      final v = HomeView(
        me: {
          'order': {'timeZone': c['zone']},
        },
        extras: null,
        lang: c['lang'] as String,
        now: DateTime.parse(c['now'] as String),
        t: _tr(c['lang'] as String),
      );
      expect({'long': v.formatDate(c['at']), 'day': v.homeWeekdayDate(c['at'])}, c['want'], reason: '${c['lang']} ${c['at']} ${c['zone']}');
    }
  });

  test('a picked day is that calendar day in every zone, with the year only when it is not the home\'s year (osa 6c)', () {
    String picked(String zone, String now, String day) =>
        HomeView(me: {'order': {'timeZone': zone}}, extras: null, lang: 'et', now: DateTime.parse(now), t: _tr('et')).pickedDay(day);
    // East of UTC+12 the home's zone would show the day after; west of UTC the day before never comes either
    expect(picked('Pacific/Auckland', '2026-12-11T08:00:00Z', '2026-12-16'), '16. detsember');
    expect(picked('America/New_York', '2026-12-11T08:00:00Z', '2026-12-16'), '16. detsember');
    // New Year's Eve in New York is still 2026 at home: tomorrow is next year
    expect(picked('America/New_York', '2027-01-01T01:00:00Z', '2027-01-01'), '1. jaanuar 2027');
    // New Year's morning in Auckland is 2027 at home: the 2nd is this year
    expect(picked('Pacific/Auckland', '2026-12-31T20:00:00Z', '2027-01-02'), '2. jaanuar');
    // the home's tomorrow, the earliest day, in the same homes
    String min(String zone, String now) =>
        HomeView(me: {'order': {'timeZone': zone}}, extras: null, lang: 'et', now: DateTime.parse(now), t: _tr('et')).minRequestDate;
    expect(min('America/New_York', '2027-01-01T01:00:00Z'), '2027-01-01');
    expect(min('Pacific/Auckland', '2026-12-31T20:00:00Z'), '2027-01-02');
  });

  test('a name that starts with an emoji gives the whole emoji as its initial, where the web\'s charAt(0) takes half (osa 7a)', () {
    HomeView v(String name) => HomeView(
      me: {'order': {'customerName': name}},
      extras: {'provider': {'name': name}},
      lang: 'et',
      now: DateTime.parse('2026-12-11T08:00:00Z'),
      t: _tr('et'),
    );
    expect((v('👵 Mari').accountInitial, v('👵 Mari').shareInitial), ('👵', '👵'));
    expect((v('Ülle Kask').accountInitial, v('Ülle Kask').shareInitial), ('Ü', 'Ü'));
  });
}
