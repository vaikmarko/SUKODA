import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/dates.dart';
import 'package:sukoda/desk/today.dart' show Tr;
import 'package:sukoda/desk/homes_screen.dart' show shareParams;
import 'package:sukoda/home/kodu.dart';
import 'package:sukoda/languages.dart';
import 'package:sukoda/texts.dart';

/// functions/test/fixtures/kodu-next.json: homes and what minu.html's Kodu and Ajad show on them, written by the page's
/// own methods, kodu.js's pickNextThing and the page's markup (functions/test/kodu-kopia.test.js). The same questions
/// asked of the Dart copy. Plan osa 6a.
final _fixture = jsonDecode(File('../functions/test/fixtures/kodu-next.json').readAsStringSync()) as Map<String, dynamic>;
final _texts = Texts.parse(File('assets/texts.json').readAsStringSync());

bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0);

Tr _tr(String lang) => (key, [vars = const {}]) => _texts.get(key, lang, vars);

HomeView _home(Map<String, dynamic> home, String lang, String now) => HomeView(
  me: home['me'] as Map<String, dynamic>,
  extras: home['extras'] as Map<String, dynamic>?,
  lang: lang,
  now: DateTime.parse(now),
  t: _tr(lang),
);

/// Everything the page answered, in the fixture's shape
/// Where the app differs from minu.html on purpose: a card the web saved keeps its „new-“ id, and the web leaves its
/// fields open for good (minu.js:482); the app opens them with „Muuda“ (plan osa 7d, Veebist erineb). Only those cards'
/// closed fields are turned; [turned] counts them, so the case cannot fall out of the fixture unseen
var _turned = 0;

/// The differences of osa 7f2 (plan, Veebist erineb), each counted: the clean's bar in the housekeeper's own home shows
/// her row's price, where the web shows SUKODA's quote; the bouquet on the clean starts from the flowers' price, where the
/// web's starts from the clean's sum (140 €); Hooldus' „Telli“ is not there for a warranty defect or a service the
/// home's catalogue lacks, where the web's link does nothing
var _shelf = 0, _bouquet = 0, _noOrder = 0;

Map<String, dynamic> _onPurpose(Map<String, dynamic> home, Map<String, dynamic> want) {
  final extras = home['extras'] as Map<String, dynamic>?;
  final catalogue = {for (final s in (extras?['catalogue'] as List?) ?? const []) (s as Map)['id']};
  final telli = want['telli'] as Map<String, dynamic>?;
  final clean = telli?['clean'] as Map<String, dynamic>?;
  if (clean != null) {
    final quotes = {...clean['quotes'] as Map<String, dynamic>};
    if (extras?['showProvider'] == true) {
      final shelf = '${(extras!['catalogue'] as List).cast<Map>().firstWhere((s) => s['id'] == 'extra-clean')['priceHint'] ?? ''}'.trim();
      for (final k in quotes.keys.toList()) {
        final q = quotes[k] as Map<String, dynamic>;
        if (q['shown'] != shelf) _shelf++;
        quotes[k] = {...q, 'shown': shelf};
      }
    }
    if (clean['sumCard'] != clean['sum']) _bouquet++;
    want = {...want, 'telli': {...telli!, 'clean': {...clean, 'quotes': quotes, 'sumCard': clean['sum']}}};
  }
  final mine = want['mine'] as Map<String, dynamic>?;
  final upkeep = mine?['upkeep'] as Map<String, dynamic>?;
  if (upkeep != null) {
    final items = (home['extras'] as Map<String, dynamic>?)?['maintenance']?['items'] as List? ?? const [];
    final rows = [
      for (final row in (upkeep['mine'] as List).cast<Map<String, dynamic>>())
        () {
          final id = items.cast<Map>().firstWhere((x) => x['name'] == row['name'])['serviceId'];
          if (row['order'] != null && (id == 'warranty-claim' || !catalogue.contains(id))) {
            _noOrder++;
            return {...row, 'order': null};
          }
          return row;
        }(),
    ];
    want = {...want, 'mine': {...mine!, 'upkeep': {...upkeep, 'mine': rows}}};
  }
  final people = (want['mine'] as Map<String, dynamic>?)?['people'] as Map<String, dynamic>?;
  final closed = people?['closed'] as Map<String, dynamic>?;
  if (closed == null) return want;
  final order = (home['me'] as Map<String, dynamic>)['order'] as Map<String, dynamic>?;
  final ids = [for (final c in (order?['contacts'] as List?) ?? const []) '${(c as Map)['id'] ?? ''}'];
  final fields = [...closed['fields'] as List];
  for (var i = 0; i < fields.length && i < ids.length; i++) {
    if (ids[i].startsWith('new-') && fields[i] == true) {
      fields[i] = false;
      _turned++;
    }
  }
  return {
    ...want,
    'mine': {
      ...want['mine'] as Map<String, dynamic>,
      'people': {...people!, 'closed': {...closed, 'fields': fields}},
    },
  };
}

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
    'telli': _telli(v),
  };
}

// The web's form takes a rhythm too, the app's only one clean: this one line differs on purpose (app.blurbClean)
const _webBlurbClean = {
  'et': 'Üks kord või kindla rütmiga',
  'en': 'One-off or regular',
  'ru': 'Один раз или по графику',
  'es': 'Una vez o con una frecuencia fija',
};

String? _blurb(HomeView v, String id) => id == 'extra-clean' ? _webBlurbClean[v.lang] : v.offerBlurb(id);

/// Telli (osa 7f): the list, the offers, „Rohkem lisateenuseid“, „Varasemad“ and each form as it opens, in telliView's shape
Map<String, dynamic> _telli(HomeView v) {
  Map<String, dynamic> offer(Map<String, dynamic> s) {
    final id = '${s['id']}';
    return {'id': s['id'], 'name': s['name'], 'meta': _blurb(v, id), 'side': v.addonPrice(id)};
  }

  final offers = [
    for (final s in [...v.telliPrimaryExtras, ...v.telliConnectedPartnerServices]) offer(s),
    if (v.telliFixRow) {'id': 'fix', 'name': v.t('home.orderFix'), 'meta': _blurb(v, 'small-repairs'), 'side': v.addonPrice('small-repairs')},
    if (v.hasCleaner) {'id': 'note', 'name': v.t('home.otherWish'), 'meta': _blurb(v, 'note'), 'side': ''},
  ];
  final more = [for (final s in v.telliMoreExtras) offer(s)];
  Map<String, dynamic> form(String id) {
    final description = '${v.serviceById(id)?['description'] ?? ''}';
    return {
      'id': id,
      'title': v.telliScreenTitle(id),
      'serviceId': HomeView.telliServiceId(id),
      'gathering': v.telliGathering(id),
      'invitable': v.telliInvitable(id),
      'role': v.telliInviteRole(id),
      'noted': v.telliNoted(id, ''),
      'attach': v.canAttachToNextClean(id),
      'timing': v.nextCleanDay.isNotEmpty ? 'next' : 'pick',
      'nextShort': v.nextCleanShort,
      'soon': [for (final d in v.telliSoonDays(id)) '${d.letter} ${d.label} ${d.iso}'],
      'label': v.telliButtonLabel(id, null),
      'labelPay': v.telliButtonLabel(id, const {'residentCents': 4550, 'cardRequired': true, 'lines': []}),
      'labelFloor': v.telliButtonLabel(id, const {
        'residentCents': 4550,
        'cardRequired': true,
        'lines': [
          {'covered': false, 'hint': 'alates 30 €'},
        ],
      }),
      'description': id == 'fix' || id == 'note' || description.isEmpty ? null : description,
      'field': v.t(id == 'fix' ? 'home.orderNote' : id == 'note' ? 'home.noteMessage' : id == 'other' ? 'home.noteWhatNeed' : 'home.detailsLabel'),
      'placeholder': id == 'fix' ? v.t('home.orderNotePhFix') : id == 'note' ? v.t('home.phOther') : v.telliExtraPlaceholder(id),
    };
  }

  return {
    'empty': v.extrasLoaded && v.serviceRows.isEmpty,
    'rows': [for (final r in v.serviceRows) {'id': r.id, 'name': r.name, 'meta': r.meta, 'status': r.status, 'opens': r.request != null}],
    'eyebrow': v.providerFirstName.isNotEmpty ? v.t('home.offersBy', {'name': v.providerFirstName}) : v.t('home.offersPlain'),
    'priceNote': v.telliPriceNote.isEmpty ? null : v.telliPriceNote,
    'cleanRow': v.canOrderCleanRow,
    'offers': offers,
    'more': more.isEmpty ? null : {'closed': v.t('home.moreExtrasShow'), 'open': v.t('home.moreExtrasHide'), 'rows': more},
    'past': [for (final r in v.pastRequests) {'name': r['serviceName'], 'pill': v.requestStatusLabel(r)}],
    'forms': v.catalogue.isEmpty ? null : [for (final o in [...offers, ...more]) form('${o['id']}')],
    'clean': v.canOrderCleanRow ? _clean(v) : null,
    'flowers': v.serviceById('flowers') == null ? null : _flowers(v),
  };
}

/// The clean (osa 7f2) in telliView's shape: its row, the form as it opens, the bar at each kind of quote, the bouquet
Map<String, dynamic> _clean(HomeView v) {
  Map<String, dynamic> at(Map<String, dynamic>? q) => {
    'shown': v.cleanShownPrice(q),
    'button': v.cleanButtonText(q),
    'gift': !v.telliGathering('clean') && HomeView.telliGift(q),
  };
  return {
    'row': {'name': v.telliScreenTitle('clean'), 'meta': _blurb(v, 'extra-clean'), 'side': v.cleanShelfPrice},
    'title': v.telliScreenTitle('clean'),
    'gathering': v.telliGathering('clean'),
    'invitable': v.telliInvitable('clean'),
    'rhythm': !v.telliGathering('clean') && v.includedCleanLine.isEmpty,
    'min': v.telliMinDay('clean'),
    'addons': v.telliGathering('clean') ? [] : [for (final id in v.telliAddonRows) [id, v.addonName(id)]],
    'confirms': v.telliConfirms('clean').isEmpty ? null : v.telliConfirms('clean'),
    'quotes': {
      'none': at(null),
      'card': at(const {'residentCents': 14000, 'cardRequired': true, 'unpriced': false, 'lines': [{'covered': false, 'hint': '60 €'}]}),
      'gift': at(const {'residentCents': 6000, 'cardRequired': false, 'unpriced': false, 'lines': [{'covered': true, 'hint': '60 €'}]}),
      'floor': at(const {
        'residentCents': 18500,
        'cardRequired': true,
        'unpriced': false,
        'lines': [{'covered': false, 'hint': '60 €'}, {'covered': false, 'hint': 'alates 120 €'}],
      }),
      'unpriced': at(const {'unpriced': true, 'lines': []}),
    },
    'sum': v.flowerSumStart,
    'sumCard': v.flowerSumStart,
  };
}

/// Lilled (osa 7f2) in telliView's shape: the sum, the button, the steps at the ends, who brings it, Kokkulepe's row
Map<String, dynamic> _flowers(HomeView v) => {
  'title': v.telliScreenTitle('flowers'),
  'gathering': v.telliGathering('flowers'),
  'attach': v.canAttachToNextClean('flowers'),
  'sum': v.flowerSumStart,
  'button': v.flowerButtonText(v.flowerSumStart),
  'steps': [HomeView.flowerStep(500, 5), HomeView.flowerStep(5, -5), HomeView.flowerStep(v.flowerSumStart, 5), HomeView.flowerStep(v.flowerSumStart, -5)],
  'confirms': v.telliConfirms('flowers').isEmpty ? null : v.telliConfirms('flowers'),
  'deal': [v.t('home.alsoEach'), v.t('home.addonFlowers'), v.t('home.addShort')],
};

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
    'people': v.minePaneTitle('people'),
    'peopleSide': v.peopleRowValue.isEmpty ? null : v.peopleRowValue,
    'partners': v.minePaneTitle('partners'),
    'upkeep': v.minePaneTitle('upkeep'),
  },
  'titles': {
    for (final p in ['deal', 'away', 'notes', 'share', 'notify', 'lang', 'people', 'partners', 'upkeep']) p: v.minePaneTitle(p),
    'none': v.minePaneTitle(''),
  },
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
  // Pere (osa 7d): the cards, and the form as „Muuda“ opens it. The app draws the fields for the owner while the form is
  // open; the web also for a card whose id starts with „new-“ (its own id for a new card, which the server keeps)
  'people': {
    'lead': v.t('home.whoElse'),
    'owner': {'initial': v.accountInitial, 'name': v.accountName, 'email': v.ownerEmail, 'badge': v.ownerBadge},
    'contacts': [
      for (final c in v.contacts) {'initial': v.contactInitial(c), 'name': v.contactName(c), 'line': v.contactLine(c), 'badge': v.contactBadge(c)},
    ],
    'buttons': v.peopleButtons,
    'addRests': v.contacts.length >= v.maxContacts,
    for (final open in [false, true])
      open ? 'open' : 'closed': {
        'fields': [for (final _ in v.contacts) v.peopleButtons && open],
        'hints': [for (final c in v.contacts) c['role'] == 'tenant'],
        'roles': [for (final c in v.contacts) v.roleLink('${c['role']}')],
        'edit': v.peopleButtons && v.contacts.isNotEmpty && !open,
        'save': v.peopleButtons && open,
      },
  },
  // Kes sinu kodu eest hoolitseb (osa 7d): 32 px over the invite after the list, 20 px without it
  'partners': {
    'list': [
      for (final p in v.partners)
        {'label': p['label'], 'name': v.partnerLine(p), 'contact': v.partnerContact(p), 'remove': v.canDisconnect(p)},
    ],
    'invite': v.inviteShown
        ? {
            'space': v.partners.isNotEmpty ? 'mt-8' : 'mt-5',
            'roles': [for (final c in v.invitableRoles) {'id': c['id'], 'label': c['label']}],
          }
        : null,
  },
  // Hooldus (osa 7e): what HomeUpkeepScreen draws, and the household row opened
  'upkeep': {
    'lead': v.upkeepLead,
    'mine': [
      for (final item in v.maintHomeItems)
        {
          'name': item['name'],
          'due': v.dueLabel(item),
          'tone': 'text-${v.dueTone(item)}',
          'hint': _truthy(item['hint']) ? item['hint'] : null,
          'note': _truthy(item['note']) ? item['note'] : null,
          'interval': v.intervalLabel(item['intervalMonths']),
          'lastDone': _truthy(item['lastDoneAt']) ? v.lastDoneLine(item) : null,
          'give': v.giveToProvider(item),
          'order': v.upkeepOrderLabel(item),
        },
    ],
    'theirs': v.maintProviderItems.isEmpty
        ? null
        : {
            'title': v.upkeepProviderTitle,
            'rows': [
              for (final item in v.maintProviderItems)
                {'name': item['name'], 'interval': v.intervalLabel(item['intervalMonths']), 'line': v.providerItemLine(item)},
            ],
          },
    'nothing': v.upkeepNothing,
    'suggestions': v.upkeepSuggestions.isEmpty
        ? null
        : {
            for (final open in [false, true])
              open ? 'open' : 'closed': {
                'toggle': v.suggestToggle(open),
                'list': v.suggestionsListed(open)
                    ? [for (final s in v.upkeepSuggestions) {'name': s['name'], 'interval': v.intervalLabel(s['intervalMonths'])}]
                    : <Object>[],
              },
          },
    'reminders': v.maintHomeItems.isEmpty ? null : v.remindersOn,
    'intervals': [for (final m in v.maintIntervals) v.intervalLabel(m)],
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
    'placeholder': v.notePlaceholder(visit),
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
        final want = _onPurpose(home, view['want'] as Map<String, dynamic>);
        expect(_view(home, view), want, reason: '${home['name']}, ${view['lang']} ${view['now']}');
        // The phone's clock gives local time: the same moment must answer the same
        final local = DateTime.parse(view['now'] as String).toLocal().toIso8601String();
        expect(_view(home, {...view, 'now': local}), want, reason: 'local now: ${home['name']}');
        n++;
      }
    }
    expect(n, greaterThanOrEqualTo(40));
    expect(_turned, greaterThanOrEqualTo(2), reason: 'the web\'s „new-“ card is in the fixture');
    // The differences of osa 7f2 are in the fixture
    for (final n in [_shelf, _bouquet, _noOrder]) {
      expect(n, greaterThanOrEqualTo(4));
    }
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

  test('Pere\'s „Salvesta“ and an invite link build what minu.html sends and shares (osa 7d); the lines are HomeState\'s, held against the same cases in home_state_test', () {
    final cases = [for (final c in _fixture['people'] as List) c as Map<String, dynamic>];
    expect(cases.length, greaterThanOrEqualTo(16));
    // The form as the web's case holds it: a saved person, a new one from „Lisa inimene“ (no id in the app), a phone alone
    final form = [
      {'id': 'k1', 'name': 'Jaan Maasikas', 'email': 'jaan@example.com', 'phone': '', 'notify': true, 'role': 'household'},
      {'name': 'Liis Lepp', 'email': 'liis@example.com', 'phone': '+372 5555 1234', 'notify': true, 'role': 'tenant'},
      {'name': '', 'email': '', 'phone': '', 'notify': true, 'role': 'household'},
    ];
    var shared = 0;
    for (final c in cases) {
      final lang = c['lang'] as String, kind = c['kind'] as String, status = c['status'] as int;
      final t = _tr(lang);
      final v = HomeView(me: const {'order': <String, dynamic>{}}, extras: null, lang: lang, now: DateTime.utc(2026, 12, 11), t: t);
      final want = c['want'] as Map<String, dynamic>;
      if (kind == 'save') {
        // Differs from the web on purpose: a new card has no id
        final request = {...want['request'] as Map<String, dynamic>}..remove('url');
        request['contacts'] = [
          for (final x in (request['contacts'] as List).cast<Map<String, dynamic>>())
            {for (final e in x.entries) if (!(e.key == 'id' && '${e.value}'.startsWith('new-'))) e.key: e.value},
        ];
        expect(HomeView.contactsBody(form), request, reason: '$kind $lang $status');
      } else if (kind == 'invite' && want['url'] != null) {
        final url = want['url'] as String;
        // The app shares one text, the web the words and the link apart (Veebist erineb); both are the words and the link
        expect(v.inviteText(url), '${(want['shared'] as Map)['text']} ${(want['shared'] as Map)['url']}', reason: '$kind $lang');
        expect(v.inviteText(url), want['copied'], reason: '$kind $lang');
        shared++;
      }
    }
    expect(shared, greaterThanOrEqualTo(2));
  });

  // ---- lens 4 (mutation round): Telli's pure rules that the fixture's short notes and quotes leave open ----

  HomeView telliView(String name, {void Function(Map<String, dynamic> extras)? change}) {
    final home = jsonDecode(jsonEncode((_fixture['homes'] as List).firstWhere((h) => h['name'] == name))) as Map<String, dynamic>;
    change?.call(home['extras'] as Map<String, dynamic>);
    return _home(home, 'et', '2026-12-11T08:00:00Z');
  }

  test('Telli\'s note goes as the server keeps it: trimmed, 500 UTF-16 units, a cut emoji\'s half left out; an own service\'s name before 400 (osa 7f)', () {
    expect(HomeView.serverCut('  ${'a' * 600}  ', 500), 'a' * 500);
    expect(HomeView.serverCut('${'a' * 499}😀', 500), 'a' * 499);
    final v = telliView('telli: every kind of offer, wish and day');
    expect(v.telliBody(open: 'windows', note: 'b' * 700, date: '2026-12-20', window: 'morning', timing: 'pick')['note'], 'b' * 500);
    expect(v.telliNoteKept('own-oven', 'c' * 700), 'Ahju puhastus. ${'c' * 400}');
  });

  test('Telli waits for five letters without the spaces, a price in a SUKODA home, and a day only where it books one (osa 7f)', () {
    final every = telliView('telli: every kind of offer, wish and day');
    expect(every.telliCanSend(open: 'note', note: '   abcd   ', date: '', timing: 'pick'), isFalse);
    expect(every.telliCanSend(open: 'note', note: ' abcde ', date: '', timing: 'pick'), isTrue);
    // An unpriced service waits in a SUKODA home; in the housekeeper's own home she prices it
    const unpriced = {'unpriced': true};
    expect(every.telliCanSend(open: 'windows', note: '', date: '2026-12-20', timing: 'pick', quote: unpriced), isTrue);
    final member = telliView('telli: a SUKODA home that pays by card, a member');
    expect(member.telliCanSend(open: 'windows', note: '', date: '2026-12-20', timing: 'pick', quote: unpriced), isFalse);
    expect(member.telliCanSend(open: 'windows', note: '', date: '2026-12-20', timing: 'pick', quote: const {'unpriced': false}), isTrue);
    // An extra with no one for it gathers interest: the form has no day, so it does not wait for one
    final gathering = telliView('telli: a SUKODA home that pays by card, a member', change: (e) {
      for (final c in e['categories'] as List) {
        if (c['id'] == 'cleaning') c['orderable'] = false;
      }
    });
    expect(gathering.telliGathering('windows'), isTrue);
    expect(gathering.telliCanSend(open: 'windows', note: '', date: '', timing: 'pick'), isTrue);
  });

  test('Telli\'s button pays only where the card is required, and „from“ is a floor price too (osa 7f)', () {
    final t = _tr('et');
    final member = telliView('telli: a SUKODA home that pays by card, a member');
    expect(member.telliButtonLabel('windows', const {'residentCents': 4500, 'cardRequired': false}), t('home.confirmOrder'));
    expect(member.telliButtonLabel('windows', const {'residentCents': 4500, 'cardRequired': true}), t('home.confirmPay', {'amount': '45 €'}));
    expect(HomeView.isFloorPrice('from 30 €'), isTrue);
    expect(HomeView.isFloorPrice('30 €'), isFalse);
  });

  test('Telli\'s calendar takes the next clean\'s day before the housekeeper\'s lead, and not the days between (osa 7f)', () {
    final v = telliView('telli: the housekeeper hidden, a lead in half days');
    expect((v.telliMinDay('windows'), v.nextCleanDay), ('2026-12-25', '2026-12-15'));
    expect([for (final d in ['2026-12-15', '2026-12-16', '2026-12-24', '2026-12-25']) v.telliDayAllowed('windows', d)], [true, false, false, true]);
  });

  test('each Telli button sends what minu.html sends, and says what it says after the answer (osa 7f); HomeState\'s lost answer is held in home_state_test', () {
    final cases = [for (final c in _fixture['tellis'] as List) c as Map<String, dynamic>];
    expect(cases.length, greaterThanOrEqualTo(20));
    var paid = 0, withoutCode = 0, early = 0;
    for (final c in cases) {
      final lang = c['lang'] as String, open = c['open'] as String, status = c['status'] as int;
      final t = _tr(lang);
      final home = c['home'] as Map<String, dynamic>;
      final v = HomeView(
        me: home['me'] as Map<String, dynamic>,
        extras: home['extras'] as Map<String, dynamic>?,
        lang: lang,
        now: DateTime.parse(c['now'] as String),
        t: t,
      );
      final want = c['want'] as Map<String, dynamic>;
      final why = '$open $lang $status';
      // The bouquet and the add-ons as the case turned them (osa 7f2)
      final addons = {for (final id in (c['addons'] as List?) ?? const []) '$id'};
      final mode = '${c['flowerMode'] ?? 'season'}', tone = '${c['flowerTone'] ?? ''}';
      if (want['request'] == null) {
        // One letter of „Oma valik“: the web returns before it sends, the app's button waits
        expect(v.telliCanSend(open: open, note: '', date: c['date'] as String, timing: c['timing'] as String, flowerMode: mode, flowerTone: tone), isFalse,
            reason: why);
        early++;
        continue;
      }
      final request = {...want['request'] as Map<String, dynamic>};
      if (open == 'note') {
        // „Muu soov“ goes as the note of osa 6d: the web adds addonIds [], which the server leaves for a question
        expect(request.remove('addonIds'), isEmpty, reason: why);
        expect({'url': '/api/me/requests', ...HomeView.noteBody(v.noteText(null, c['note'] as String))}, request, reason: why);
      } else {
        // Where the app differs from minu.html on purpose: the door code goes only with a clean and the flowers, as the
        // hint of Juhised promises (plan osa 7f, Veebist erineb); the web sends it with every wish
        if (!v.telliTakesAccess(open) && request['access'] != t('home.telliHome')) {
          request['access'] = t('home.telliHome');
          withoutCode++;
        }
        final body = v.telliBody(
          open: open,
          note: c['note'] as String,
          date: c['date'] as String,
          window: c['window'] as String,
          timing: c['timing'] as String,
          addons: addons,
          flowerMode: mode,
          flowerTone: tone,
          flowerAmount: (c['flowerAmount'] as int?) ?? v.flowerSumStart,
        );
        expect(
          v.telliCanSend(open: open, note: c['note'] as String, date: c['date'] as String, timing: c['timing'] as String, addons: addons, flowerMode: mode, flowerTone: tone),
          isTrue,
          reason: why,
        );
        expect({'url': '/api/me/requests', ...body}, request, reason: why);
      }
      final data = c['data'] as Map<String, dynamic>?;
      if (status == 200 && data!['checkoutUrl'] != null) {
        // The page goes to the payment and keeps the form as it was
        expect((want['paid'], want['done'], want['error'], want['note']), (data['checkoutUrl'], '', '', c['note']), reason: why);
        // The add-ons stay until the page leaves; the app's form starts anew once the browser opens (TelliWhen.reset)
        expect(want['addons'], [for (final id in HomeView.telliAddonOrder) if (addons.contains(id)) id], reason: why);
        paid++;
        continue;
      }
      final done = status == 200 ? v.telliDoneText(open, data!) : '';
      final said = status == 200 ? '' : status == 0 ? t('home.netFail') : homeErrText(data, status, lang, t, t('home.telliFailed'));
      expect((done, said), (want['done'], want['error']), reason: why);
      // „Muu soov“ closes once sent; another form stays open with its field empty; a refused one keeps what was written
      expect(want['open'], status == 200 && open == 'note' ? '' : open, reason: why);
      expect(want['note'], status == 200 ? '' : c['note'], reason: why);
      // The add-ons go once a wish or an interest is in (minu.html:1169): HomeState.sendTelli clears them
      expect(want['addons'], status == 200 ? [] : [for (final id in HomeView.telliAddonOrder) if (addons.contains(id)) id], reason: why);
    }
    expect((paid, early), (2, 1));
    expect(cases.where((c) => c['open'] == 'clean' || c['open'] == 'flowers').length, greaterThanOrEqualTo(10));
    expect(withoutCode, greaterThanOrEqualTo(4));
  });

  test('the bouquet starts at the flowers\' own price, its first number from 5 to 500, else 35 (osa 7f2)', () {
    for (final (price, want) in [('50 €', 50), ('alates 45 €', 45), ('35–60 €', 35), ('Hinnas sees', 35), ('3 €', 35), ('5 €', 5), ('500 €', 500), ('600 €', 35)]) {
      final v = telliView('telli: every kind of offer, wish and day', change: (e) {
        for (final s in (e['catalogue'] as List).cast<Map<String, dynamic>>()) {
          if (s['id'] == 'flowers') {
            s['priceHint'] = price;
            s.remove('priceLabel');
          }
        }
      });
      expect(v.flowerSumStart, want, reason: price);
    }
  });

  test('only the clean sends the add-ons: a form opened while the clean\'s switches are on sends none, as minu.html:1126 (osa 7f2)', () {
    final v = telliView('telli: every kind of offer, wish and day');
    const on = {'windows', 'flowers'};
    for (final open in ['flowers', 'windows', 'fix', 'other']) {
      final b = v.telliBody(open: open, note: 'Palun tule', date: '2026-12-20', window: 'morning', timing: 'pick', addons: on, flowerAmount: 35);
      expect(b['addonIds'], isEmpty, reason: open);
      expect(b.containsKey('flowerAmount'), open == 'flowers', reason: open);
    }
  });

  test('the clean and the flowers wait for a day of their own, a priced quote where SUKODA prices, and two letters of „Oma valik“ only where the bouquet goes (osa 7f2)', () {
    final own = telliView('telli: every kind of offer, wish and day');
    final member = telliView('telli: a SUKODA home that pays by card, a member');
    const day = '2026-12-20', unpriced = {'unpriced': true};
    // „Eraldi päeval“ with no day picked: the server would keep a bouquet with no day (haldus.js:6463)
    expect(own.telliCanSend(open: 'flowers', note: '', date: '', timing: 'pick'), isFalse);
    expect(own.telliCanSend(open: 'flowers', note: '', date: '', timing: 'next'), isTrue, reason: 'with the next clean');
    expect(member.telliCanSend(open: 'clean', note: '', date: day, timing: 'pick', quote: unpriced), isFalse);
    expect(member.telliCanSend(open: 'flowers', note: '', date: day, timing: 'pick', quote: unpriced), isFalse);
    expect(own.telliCanSend(open: 'clean', note: '', date: day, timing: 'pick', quote: unpriced), isTrue, reason: 'she prices it herself');
    expect(own.telliCanSend(open: 'clean', note: '', date: day, timing: 'pick', addons: {'windows'}, flowerMode: 'tone', flowerTone: ''), isTrue);
    expect(own.telliCanSend(open: 'clean', note: '', date: day, timing: 'pick', addons: {'flowers'}, flowerMode: 'tone', flowerTone: 'Ro'), isTrue);
    expect(own.telliCanSend(open: 'flowers', note: '', date: day, timing: 'pick', flowerMode: 'tone', flowerTone: ' Ro '), isTrue);
  });

  test('„{nimi} kinnitab aja“ and „toob kimbu“ only with the housekeeper\'s name; a card quote without a sum is „Kinnita aeg“ (osa 7f2)', () {
    final t = _tr('et');
    final nameless = telliView('telli: every kind of offer, wish and day', change: (e) {
      e['provider'] = {'name': ''};
      (e['maintenance'] as Map<String, dynamic>?)?.remove('provider');
    });
    expect(nameless.showProvider, isTrue);
    expect((nameless.telliConfirms('clean'), nameless.telliConfirms('flowers')), ('', ''));
    final member = telliView('telli: a SUKODA home that pays by card, a member');
    expect(member.cleanButtonText(const {'cardRequired': true, 'unpriced': false}), t('home.confirmOrder'));
  });

  test('Hooldus\' „Telli“ is not there for a warranty defect, also where the home\'s catalogue has the claim (osa 7f2)', () {
    final v = telliView('hooldus: a catalogue to order from', change: (e) {
      (e['catalogue'] as List).add({'id': 'warranty-claim', 'kind': 'issue', 'category': 'warranty', 'name': 'Garantiiviga', 'priceHint': 'Garantii korras'});
    });
    expect(v.serviceById('warranty-claim'), isNotNull);
    final claim = v.maintHomeItems.firstWhere((i) => i['serviceId'] == 'warranty-claim');
    expect(v.upkeepOrderLabel(claim), isNull);
  });
  test('Telli\'s button waits for five letters of „Muu soov“ also when it gathers, and for a priced quote where SUKODA prices (osa 7f)', () {
    Map<String, dynamic> home(String name) =>
        jsonDecode(jsonEncode((_fixture['homes'] as List).cast<Map<String, dynamic>>().firstWhere((h) => h['name'] == name))) as Map<String, dynamic>;
    HomeView view(Map<String, dynamic> h) =>
        HomeView(me: h['me'] as Map<String, dynamic>, extras: h['extras'] as Map<String, dynamic>, lang: 'et', now: DateTime.parse('2026-12-11T10:00:00Z'), t: _tr('et'));
    const hidden = 'telli: the housekeeper hidden, a lead in half days';
    // The catalogue's „Muu soov“ where no one does cleaning is an interest: still five letters, the server's rule
    final h = home(hidden);
    for (final c in ((h['extras'] as Map<String, dynamic>)['categories'] as List).cast<Map<String, dynamic>>()) {
      if (c['id'] == 'cleaning') c['orderable'] = false;
    }
    final g = view(h);
    expect(g.telliGathering('other'), isTrue);
    expect(g.telliCanSend(open: 'other', note: 'Kraa', date: '', timing: 'pick'), isFalse);
    expect(g.telliCanSend(open: 'other', note: 'Kraan', date: '', timing: 'pick'), isTrue);
    // An unpriced quote where the housekeeper is not shown: SUKODA has no price, so the button waits (minu.html:1146)
    final p = view(home(hidden));
    final day = p.telliSoonDays('windows').first.iso;
    expect(p.telliCanSend(open: 'windows', note: '', date: day, timing: 'pick', quote: const {'unpriced': false}), isTrue);
    expect(p.telliCanSend(open: 'windows', note: '', date: day, timing: 'pick', quote: const {'unpriced': true}), isFalse);
    // Where she is shown she prices it herself: the button goes
    final shown = view(home('telli: every kind of offer, wish and day'));
    final first = shown.telliSoonDays('windows').first.iso;
    expect(shown.telliCanSend(open: 'windows', note: '', date: first, timing: 'pick', quote: const {'unpriced': true}), isTrue);
  });

  test('each Hooldus press sends what minu.html sends, and says what it says when the press did not land (osa 7e); HomeState\'s lines are held against the same cases in home_state_test', () {
    final cases = [for (final c in _fixture['upkeeps'] as List) c as Map<String, dynamic>];
    expect(cases.length, greaterThanOrEqualTo(19));
    for (final c in cases) {
      final lang = c['lang'] as String, kind = c['kind'] as String, status = c['status'] as int;
      final t = _tr(lang);
      final body = switch (kind) {
        'suggest' => HomeView.maintAddSuggestion('gutters'),
        'own' => HomeView.maintAddOwn('  Rõduukse tihend  ', 3, '2026-11-02'),
        'ownNoDate' => HomeView.maintAddOwn('Kraanikausi sifoon', 12, ''),
        'done' => HomeView.maintDone('m1'),
        'doneOn' => HomeView.maintDone('m1', '2026-12-01'),
        'interval' => HomeView.maintInterval('m1', 12),
        'give' => HomeView.maintAssign('m1', 'provider'),
        'take' => HomeView.maintAssign('m1', 'home'),
        _ => HomeView.maintRemove('m1'),
      };
      final want = c['want'] as Map<String, dynamic>;
      expect({'url': '/api/me/maintenance', ...body}, want['request'], reason: '$kind $lang $status');
      final data = c['data'] as Map<String, dynamic>?;
      final said = status == 200 ? '' : status == 0 ? t('home.netFail') : homeErrText(data, status, lang, t, t('home.maintFailed'));
      expect(said, want['error'], reason: '$kind $lang $status');
    }
  });

  test('Pere holds six people where the extras do not say, as minu.html (osa 7d)', () {
    HomeView v(Map<String, dynamic>? extras) => HomeView(me: const {'order': <String, dynamic>{}}, extras: extras, lang: 'et', now: DateTime.utc(2026, 12, 11), t: _tr('et'));
    expect((v(null).maxContacts, v(const {}).maxContacts, v(const {'maxContacts': 3}).maxContacts), (6, 6, 3));
  });

  test('the share sheet gets a bare link as a link and words with a link as text, since ShareParams takes one (osa 7d)', () {
    const url = 'https://sukoda.ee/haldus?alusta&kutse=AB12&role=pets&lang=et';
    final bare = shareParams(url, null);
    expect((bare.uri, bare.text), (Uri.parse(url), null));
    for (final words in ['Meie kodu on nüüd SUKODA-s. $url', 'Наш дом\n$url']) {
      final p = shareParams(words, null);
      expect((p.uri, p.text), (null, words));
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

  test('Hooldus\'s today is the server\'s; the phone\'s only before the extras (osa 7e)', () {
    HomeView v(Map<String, dynamic>? m) =>
        HomeView(me: const {'order': <String, dynamic>{}}, extras: m == null ? null : {'maintenance': m}, lang: 'et', now: DateTime.utc(2026, 12, 12, 8), t: _tr('et'));
    expect(v({'items': <Object>[], 'today': '2026-12-11'}).maintToday, '2026-12-11');
    expect(v(null).maintToday, '2026-12-12');
  });
}
