import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/today.dart' show Tr;
import 'package:sukoda/home/kodu.dart';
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
          {'id': b['id'], 'date': v.listDate(b['scheduledAt']), 'meta': v.bookingMeta(b), 'note': b['completedNote'] ?? ''},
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
}
