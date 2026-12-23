import 'dart:async';

import 'package:flutter/foundation.dart';

import '../api.dart';
import '../desk/today.dart' show Tr;
import '../desk/desk_state.dart' show serverText;
import 'kodu.dart';

/// The home's data (plan osa 6a): GET /api/me and GET /api/me/extras only in memory, as minu.html's loadProfile and
/// loadExtras. AppState keeps the sign-in and the language.
class HomeState extends ChangeNotifier {
  HomeState({
    required this.api,
    required this.lang,
    required this.t,
    required this.me,
    DateTime Function()? clock,
    Timer Function(Duration, void Function())? after,
  }) : clock = clock ?? DateTime.now,
       after = after ?? Timer.new {
    _loadedAt = this.clock();
  }

  final Api api;
  final String Function() lang;
  final Tr t;
  final DateTime Function() clock;

  /// A timer: the tests run the retries of a payment's return (osa 7g) themselves
  final Timer Function(Duration, void Function()) after;

  /// GET /api/me, which AppState loaded before the home was drawn
  Map<String, dynamic> me;

  /// GET /api/me/extras in the language it was asked in; null until the first answer, as the web's extrasLoaded false.
  /// A later failed load keeps the last answer, as the web's loadExtras does.
  Map<String, dynamic>? extras;

  /// The first extras load failed: the web keeps „Vaatan, mis sind ootab“ for ever; the app says so and offers to try
  /// again (plan osa 6a)
  String extrasError = '';

  /// The tab was pulled down and an answer failed: the text key of the line above it, as the desk's loadError. Without it
  /// the spinner came and went as if everything were new. A load nobody asked for stays silent.
  String pullError = '';

  /// Why the last GET of each answer failed, as a text key
  String _meFail = '', _extrasFail = '';

  int _meSeq = 0;
  DateTime? _loadedAt;
  HomeView? _view;
  String? _viewLang;

  /// The view at the moment it is drawn: the web's getters read new Date() every time
  HomeView get view {
    final l = lang();
    if (_view == null || _viewLang != l) {
      _view = HomeView(me: me, extras: extras, lang: l, now: clock(), t: t);
      _viewLang = l;
    }
    return _view!;
  }

  void _changed() {
    _view = null;
    notifyListeners();
  }

  /// loadExtras, in the app's language, so the services and their names come in it. One at a time: the server's
  /// answer releases a visit held by an old new-time request and mails the specialist without a transaction
  /// (haldus.js releaseOpenReschedules), so two at once could send two mails. A load asked for while one runs follows
  /// it in the language of that moment.
  Future<void> loadExtras() {
    final running = _extrasRun;
    if (running != null) {
      _extrasAgain = true;
      return running;
    }
    final run = _extrasRun = _runExtras();
    notifyListeners();
    return run;
  }

  Future<void>? _extrasRun;
  bool _extrasAgain = false;

  /// The extras GETs asked, and the last one whose answer was taken: a check after a lost answer knows whether it read
  /// the server after the answer, not a load asked before the press
  int _extrasAsked = 0, _extrasRead = 0;

  /// An extras load runs: „Proovi uuesti“ rests, and the line it answers stays until the answer
  bool get extrasLoading => _extrasRun != null;

  Future<void> _runExtras() async {
    try {
      do {
        // Another home opened (close): this one asks nothing more
        if (_closed) break;
        _extrasAgain = false;
        final merges = _merges;
        final asked = ++_extrasAsked;
        final r = await api.get('/api/me/extras?lang=${Uri.encodeQueryComponent(lang())}');
        if (r.ok && merges != _merges) {
          // Asked before a thread's answer was merged: it would bring the old wish back, so it is asked again
          _extrasAgain = true;
          continue;
        }
        if (r.ok) {
          extras = r.data;
          _view = null;
          _maintSeen();
          extrasError = _extrasFail = '';
          _extrasRead = asked;
          typeChanged = false;
          _paidCheck();
        } else {
          _extrasFail = r.status == 401 ? '' : _failKey(r);
        }
        if (!r.ok && r.status != 401 && (extras == null || typeChanged)) {
          // A 401 has already signed out through Api.onUnauthorized. After a change of the home's type the works held
          // are the old type's, so a failed load is said as when nothing loaded (osa 7d)
          extrasError = t(_extrasFail);
        }
        _changed();
      } while (_extrasAgain);
    } finally {
      _extrasRun = null;
      notifyListeners();
    }
  }

  static String _failKey(ApiResult r) => r.offline ? 'shell.netFail' : 'app.loadFail';

  /// The tab pulled down
  Future<void> pull() async {
    await reload();
    pullError = _meFail.isNotEmpty ? _meFail : _extrasFail;
    notifyListeners();
  }

  /// „Kontrolli uuesti“ (`asked`) and a return from the background: both answers again (the web's loadProfile). A failed
  /// GET /api/me keeps what is on the screen; the button says why, the background load says nothing. Every GET /api/me
  /// renews the home's session on the server (haldus.findHomeSession). False when a newer reload took over before the
  /// extras: they are that one's.
  Future<bool> reload({bool asked = false}) async {
    final seq = ++_meSeq;
    // A return from the background that takes over a pressed check answers for it
    final speak = asked || checking;
    if (asked) {
      checking = true;
      checkError = '';
      notifyListeners();
    }
    try {
      if (_closed) return false;
      final r = await api.get('/api/me');
      if (seq != _meSeq) return false;
      if (r.ok) {
        me = r.data;
        // An answer asked before a saved profile's 200 brings the old one back: the saved one goes over it. The first
        // load asked after the 200 has it from the server (plan osa 7b)
        final saved = _savedProfile;
        if (saved != null) {
          if (seq <= _savedSeq) {
            me = _withProfile(me, saved);
          } else {
            _savedProfile = null;
          }
        }
        // The same for Pere's list (osa 7d)
        final people = _savedContacts;
        if (people != null) {
          if (seq <= _contactsSeq) {
            me = _withContacts(me, people);
          } else {
            _savedContacts = null;
          }
        }
        _loadedAt = clock();
        checkError = pullError = _meFail = '';
      } else {
        _meFail = r.status == 401 ? '' : _failKey(r);
      }
      if (!r.ok && speak && r.status != 401) {
        // The web only logs it (minu.html loadProfile); a button that greys and comes back has not said whether it checked.
        // The key, so the line follows a change of language
        checkError = _meFail;
      }
      _changed();
      await loadExtras();
      return true;
    } finally {
      if (seq == _meSeq && checking) {
        checking = false;
        notifyListeners();
      }
    }
  }

  /// „Kontrolli uuesti“ runs: the button says „Kontrollin…“ and rests
  bool checking = false;

  /// „Kontrolli uuesti“ did not reach the server: the text key of the line under it
  String checkError = '';

  /// Back from the background: the clock at once, the data at most once a minute, as the desk. While a card payment
  /// is looked for, every return loads at once and, the paid wish not yet in, again 3 s and 7 s more after (osa 7g)
  Future<void> resumed() async {
    _changed();
    final gen = ++_payGen;
    _payRetry?.cancel();
    final at = _loadedAt;
    final paying = _paying;
    if (paying || at == null || clock().difference(at) >= const Duration(minutes: 1)) await reload();
    if (paying) _payAgain(const [Duration(seconds: 3), Duration(seconds: 7)], gen);
  }

  /// To the background or signed out (AppState): no retry runs behind it
  void pause() {
    _payGen++;
    _payRetry?.cancel();
  }

  /// „Ava see kodu“ opened another home (osa 7h2): this one sends nothing more. A reload or an extras round still
  /// running would ask with the new home's session beside the new home's own load, and GET /api/me/extras can mail
  /// the specialist (haldus.js releaseOpenReschedules)
  void close() {
    _closed = true;
    pause();
  }

  bool _closed = false;

  // ---- osa 7g: back from the card payment ----

  /// The wish whose card payment opened, until when it is looked for, and the session it was sent in. The webhook
  /// (haldus.js completeHomePayment) is the only writer that brings it out of awaiting_payment into the extras, with an
  /// id new since the press: the browser's link does not reach the app before slice 8, so only that makes the line
  ({_TelliWish wish, DateTime until, String? token})? _payWait;
  Timer? _payRetry;
  int _payGen = 0;

  /// The text key of the line Telli shows once the paid wish is in (the web's telliDone after makstud=1)
  String _paidLine = '';

  /// The line for Telli, taken once: it waits while Telli is away, and a new card payment drops it
  String takePaidLine() {
    final key = _paidLine;
    _paidLine = '';
    return key;
  }

  /// Looked for an hour, longer than a payment takes and shorter than Stripe's 24 h session, and only in the session
  /// it was sent in: a sign-out or another home ends it, and a later payment's wish comes with a load, without a line
  bool get _paying {
    final w = _payWait;
    return w != null && !clock().isAfter(w.until) && w.token == api.token;
  }

  /// After every extras answer: the paid wish found by what the server keeps (_telliIn, as a lost answer's check).
  /// „Aeg on näha Kodu vaates“ only when the housekeeper's calendar placed it; a wish that waits for her says it was sent.
  /// telliSentNamed says the invoice comes from her, which a card payment is not. A wish cancelled meanwhile says
  /// nothing: a housekeeper who deletes her account or a desk that ends the home cancels it unpaid too (haldus.js:4044,
  /// :6907)
  void _paidCheck() {
    final w = _payWait;
    if (w == null) return;
    final r = _paying ? _telliIn(w.wish) : null;
    if (_paying && r == null) return;
    _payWait = null;
    _payRetry?.cancel();
    if (r == null) return;
    final booking = '${r['bookingId'] ?? ''}';
    if (r['status'] == 'confirmed' && booking.isNotEmpty) {
      _paidLine = 'home.paidBack';
      // The webhook books the visit before it confirms the wish (haldus.js finishRequest), and GET /api/me went before
      // the extras: a webhook between the two leaves Kodu without the visit the line points at, so Kodu loads once more
      if (!view.bookings.any((b) => b['id'] == booking)) unawaited(reload());
    } else if (const {'requested', 'confirmed', 'answered'}.contains(r['status'])) {
      _paidLine = 'home.telliSent';
    }
  }

  /// One retry at a time, the next counted from the end of the load before; a newer return or a pause ends the chain
  void _payAgain(List<Duration> waits, int gen) {
    if (waits.isEmpty || gen != _payGen || !_paying) return;
    _payRetry = after(waits.first, () async {
      if (gen != _payGen || !_paying) return;
      await reload();
      _payAgain(waits.sublist(1), gen);
    });
  }

  // ---- osa 6b: the offer, the thread and withdrawing ----

  /// A wish of the extras by its id
  Map<String, dynamic>? request(Object? id) {
    for (final r in view.requests) {
      if (r['id'] == id) return r;
    }
    return null;
  }

  /// „Sobib“ runs, until Kodu has loaded again: both buttons of the offer card rest and „Sobib“ says „Kinnitan…“
  bool proposalBusy = false;

  /// The line over the Kodu card (minu.html proposalError): why „Sobib“ did not take. A card button or an opened
  /// thread clears it, as the web's runNext and openThread. Kept as the answer, so it reads in the language of the
  /// moment, as the 6a check line does.
  String get proposalError {
    final f = _proposalFail;
    if (f == null) return '';
    return f.offline ? t('home.netFail') : homeErrText(f.data, f.status, lang(), t, t('home.proposalFailed'));
  }

  ({Object? data, int status, bool offline})? _proposalFail;

  void clearProposalError() {
    if (_proposalFail == null) return;
    _proposalFail = null;
    notifyListeners();
  }

  /// acceptProposal (minu.html:1186–1207). Whatever the answer but a 401, the home loads again, also without a
  /// connection (the web loads nothing then): a lost answer or a 5xx may come after the visit was made (placeRequest
  /// mails the family unguarded, haldus.js:2730), and the card shows what is true now. The line is decided on that
  /// data: a wish now confirmed with its visit says nothing. The server takes a repeat as done (haldus.js:6792).
  Future<void> acceptProposal(Map<String, dynamic> r) async {
    if (proposalBusy) return;
    proposalBusy = true;
    _proposalFail = null;
    notifyListeners();
    try {
      final res = await api.post('/api/me/requests/accept-proposal', {'requestId': r['id']});
      // A 401 has signed out through Api.onUnauthorized
      if (res.status == 401) return;
      // A newer reload (a return from the background) took over before its extras: the line is decided on extras
      // asked after this answer, so they load here (a load that runs is asked again)
      if (!await reload()) await loadExtras();
      if (res.ok) return;
      final now = request(r['id']);
      if (now != null && const ['confirmed', 'completed'].contains(now['status']) && now['bookingId'] != null) return;
      _proposalFail = (data: res.data, status: res.status, offline: res.offline);
    } finally {
      proposalBusy = false;
      notifyListeners();
    }
  }

  /// The thread sends ('send') or withdraws ('cancel'): one at a time, and the way out of the thread waits for it
  String? threadBusy;

  /// A message whose answer was lost and whose check could not read the server: the wish, the text as the server
  /// keeps it, and how many of the family's messages had that text before
  ({Object? id, String text, int count})? _sendDoubt;

  /// Thread answers merged so far: an extras load asked before one is asked again (_runExtras)
  int _merges = 0;

  /// The last thread answer, also for a wish no longer among the extras' 30 newest: the thread shows it as the web's
  /// {...r, ...data.request}
  Map<String, dynamic>? lastMerged;

  /// The web's {...x, ...data.request}: a thread's fresh answer into the extras, so Kodu and the thread show it at once
  void mergeRequest(Map<String, dynamic> fresh) {
    lastMerged = fresh;
    final list = extras?['requests'];
    if (list is! List) return;
    _merges++;
    extras = {
      ...extras!,
      'requests': [for (final x in list) x is Map<String, dynamic> && x['id'] == fresh['id'] ? {...x, ...fresh} : x],
    };
    _changed();
  }

  /// Loads the extras and says whether the server answered
  Future<bool> _extrasFresh() async {
    final before = _extrasAsked;
    await loadExtras();
    return _extrasRead > before;
  }

  /// The server's 1500 UTF-16 units can end inside an emoji: its half would not store, so it goes, and the server
  /// keeps the text as sent
  static String _whole(String text) => wholeText(text);

  /// How many of the family's messages on the wish have this text, as the server keeps it
  static int _sameMessages(Map<String, dynamic>? r, String body) {
    final list = r?['messages'];
    if (list is! List) return 0;
    return list.where((m) => m is Map && m['by'] == 'client' && serverText('${m['text'] ?? ''}') == body).length;
  }

  /// sendThread (minu.html:1288–1316): '' when the message is in, a line to show when not, null when nothing is to be
  /// said (already sending, or signed out). The server is not idempotent: a repeat adds a second message and a second
  /// mail, and it writes before it mails (haldus.js:6740–6752), so a lost answer or a 5xx may come after the message is
  /// in. Then the thread loads at once: more of the family's messages with this text than before means it is in. If
  /// that load fails, the next send of the same text loads first and does not send what is already there.
  Future<String?> sendMessage(Map<String, dynamic> r, String text, {required bool declines}) async {
    final body = _whole(serverText(text));
    if (body.isEmpty || threadBusy != null) return null;
    threadBusy = 'send';
    notifyListeners();
    try {
      final id = r['id'];
      final doubt = _sendDoubt;
      if (doubt != null && doubt.id == id && doubt.text == body) {
        if (!await _extrasFresh()) return t('home.netFail');
        final now = request(id);
        if (now == null) return t('home.telliFailed');
        if (_sameMessages(now, body) > doubt.count) {
          _sendDoubt = null;
          return '';
        }
      }
      final count = _sameMessages(request(id) ?? r, body);
      final res = await api.post('/api/me/requests/message', {'requestId': id, 'text': body, if (declines) 'declineProposal': true});
      if (res.ok) {
        // Only its own doubt goes: an earlier lost text, typed again, is still checked first
        if (_sendDoubt?.id == id && _sendDoubt?.text == body) _sendDoubt = null;
        final fresh = res.data['request'];
        if (fresh is Map<String, dynamic>) {
          mergeRequest(fresh);
        } else {
          await loadExtras();
        }
        return '';
      }
      if (res.status == 401) return null;
      if (res.offline || res.status >= 500) {
        // Kept until a load shows the thread: the message may still reach the server after a load that missed it
        _sendDoubt = (id: id, text: body, count: count);
        if (await _extrasFresh() && _sameMessages(request(id), body) > count) {
          _sendDoubt = null;
          return '';
        }
        return res.offline ? t('home.netFail') : t('home.telliFailed');
      }
      // Nothing was written: a cancelled or missing wish loads, so the thread shows it as it is
      if (res.status == 400 || res.status == 404) await loadExtras();
      return homeErrText(res.data, res.status, lang(), t, t('home.telliFailed'));
    } finally {
      threadBusy = null;
      notifyListeners();
    }
  }

  /// cancelRequest (minu.html:1490–1506) after its question: '' when the wish is withdrawn, a line when not, null when
  /// signed out. A repeat changes nothing and mails nothing, but answers 400 „See aeg on juba kinnitatud…“, and the
  /// server writes before it mails (haldus.js:6765–6769). So every answer but a 401 loads the wish, and a wish found
  /// withdrawn (by this press, a lost one or another member of the family) is done; nothing is remembered.
  Future<String?> cancelRequest(Map<String, dynamic> r) async {
    if (threadBusy != null) return null;
    threadBusy = 'cancel';
    notifyListeners();
    try {
      final id = r['id'];
      final res = await api.post('/api/me/requests/cancel', {'requestId': id});
      if (res.status == 401) return null;
      if (res.ok) {
        // Kodu drops the wish now, also when the load after it fails, and the thread closes without waiting for it
        mergeRequest({'id': id, 'status': 'cancelled'});
        unawaited(loadExtras());
        return '';
      }
      final read = await _extrasFresh();
      if (request(id)?['status'] == 'cancelled') return '';
      // Without a fresh look the wish may be withdrawn already: a 400's „juba kinnitatud“ or a 5xx's line would be wrong
      if (res.offline || !read) return t('home.netFail');
      return homeErrText(res.data, res.status, lang(), t, t('home.withdrawFail'));
    } finally {
      threadBusy = null;
      notifyListeners();
    }
  }

  // ---- osa 6c: „Muuda aega“ ----

  /// A wish the server just made goes first in the extras, as the extras list them newest first: Kodu shows „Uus aeg on
  /// kinnitamisel“ and hides the visit at once, also when the load after it fails. A load asked before it is asked again.
  void addRequest(Map<String, dynamic> fresh) {
    final list = extras?['requests'];
    if (list is! List) return;
    _merges++;
    extras = {
      ...extras!,
      'requests': [fresh, for (final x in list) if (x is! Map || x['id'] != fresh['id']) x],
    };
    _changed();
  }

  /// This family's new time for the visit is among the extras and still waits: the same visit, day and time. Another
  /// member's wish for another day is not it, nor an earlier wish carried out to the same time (it stays `completed`
  /// with its day, and the visit is back at that time). The server keeps one open wish a visit, so a new one waits.
  bool _newTimeIn(Object? bookingId, String date, String time) => view.requests.any((r) =>
      r['type'] == 'reschedule' &&
      r['targetBookingId'] == bookingId &&
      r['preferredDate'] == date &&
      r['preferredTime'] == time &&
      r['status'] == 'requested');

  /// submitPropose (minu.html:1537–1557): '' when the wish is in, a line to show when not, null when signed out. `sent`
  /// runs as soon as the wish is known to be in, before the loads after it (the web shows its check at once). The
  /// server writes the wish, drops the visit and then mails (haldus.js:6654–6724); a repeat of the same visit answers
  /// 409, so a lost answer is checked on extras asked after it.
  Future<String?> askNewTime(
    Map<String, dynamic> b, {
    required String date,
    required String time,
    required String note,
    VoidCallback? sent,
  }) async {
    final id = b['id'];
    final n = note.trim();
    // The server keeps 500 UTF-16 units (haldus.js:6710); an emoji cut in half would not store
    final res = await api.post('/api/me/requests/reschedule', {
      'bookingId': id,
      'preferredDate': date,
      'preferredTime': time,
      'note': _whole((n.length > 500 ? n.substring(0, 500) : n).trim()),
    });
    if (res.status == 401) return null;
    if (res.ok) {
      final fresh = res.data['request'];
      if (fresh is Map<String, dynamic>) addRequest(fresh);
      sent?.call();
      // The visit was dropped: /api/me changed too
      await reload();
      return '';
    }
    if (res.offline || res.status >= 500) {
      final read = await _extrasFresh();
      // Only extras read after the answer can tell: the ones from before the press say nothing about it
      if (read && _newTimeIn(id, date, time)) {
        sent?.call();
        await reload();
        return '';
      }
      return res.offline || !read ? t('home.netFail') : t('home.telliFailed');
    }
    // A refusal: Kodu and Ajad show what is true now (a visit done or dropped, a new time asked by another member)
    if (res.status != 429) await reload();
    return homeErrText(res.data, res.status, lang(), t, t('home.telliFailed'));
  }

  // ---- osa 6d: a note to the housekeeper ----

  /// A note whose answer was lost and that no load has shown yet: its text as the server keeps it, and the notes there
  /// were before the press
  ({String note, Set<Object?> ids})? _noteDoubt;

  Set<Object?> _noteIds() => {for (final r in view.requests) if (r['serviceId'] == 'cleaning-note') r['id']};

  /// The note with this text that was not there before. Its status says nothing: a written answer makes it `answered`
  /// at once (haldus.js:5303)
  Map<String, dynamic>? _noteIn(String note, Set<Object?> before) => view.requests
      .where((r) => r['serviceId'] == 'cleaning-note' && r['note'] == note && !before.contains(r['id']))
      .firstOrNull;

  /// submitRequest for a note (minu.html:1449–1479): '' when the note is in, a line to show when not, null when signed
  /// out. `sent(request, providerName)` runs as soon as the note is known to be in, before the load after it. The
  /// server is not idempotent: a repeat makes a second wish and mails the family, the housekeeper and SUKODA again,
  /// and it writes before it mails. So a lost answer is checked on extras asked after it; when they cannot be read, the
  /// next send of the same text reads them first and does not send what is already there.
  Future<String?> sendNote(
    Map<String, dynamic>? visit,
    String text, {
    required void Function(Map<String, dynamic>? request, Object? providerName) sent,
  }) async {
    final note = view.noteText(visit, text);
    final doubt = _noteDoubt;
    if (doubt != null && doubt.note == note) {
      if (!await _extrasFresh()) return t('home.netFail');
      final found = _noteIn(note, doubt.ids);
      if (found != null) {
        _noteDoubt = null;
        sent(found, null);
        return '';
      }
    }
    // Unread extras leave the notes already there unknown, and after a lost answer an older note with this text would
    // count as this one: they are read before sending
    if (!view.extrasLoaded && !await _extrasFresh()) return t('home.netFail');
    // „Ava see kodu“ answered during the checks: the session is the other home's, and the note would become its wish
    if (_closed) return null;
    final before = _noteIds();
    final res = await api.post('/api/me/requests', HomeView.noteBody(note));
    if (res.status == 401) return null;
    if (res.ok) {
      // Only its own doubt goes: an earlier lost text, typed again, is still checked first
      if (_noteDoubt?.note == note) _noteDoubt = null;
      final fresh = res.data['request'];
      if (fresh is Map<String, dynamic>) addRequest(fresh);
      sent(fresh is Map<String, dynamic> ? fresh : null, res.data['providerName']);
      await loadExtras();
      return '';
    }
    if (res.offline || res.status >= 500) {
      // Kept until a load shows the note: it may still reach the server after a load that missed it
      _noteDoubt = (note: note, ids: before);
      final read = await _extrasFresh();
      final found = read ? _noteIn(note, before) : null;
      if (found != null) {
        _noteDoubt = null;
        sent(found, null);
        return '';
      }
      return res.offline || !read ? t('home.netFail') : t('home.telliFailed');
    }
    // A refusal wrote nothing (400 „Kirjuta oma küsimus“, a home that is not active; 429 five open wishes)
    return homeErrText(res.data, res.status, lang(), t, t('home.telliFailed'));
  }

  // ---- osa 7a: Konto ----

  /// The Konto request that runs ('reminders'): the box and the way back rest until it answers
  String kontoBusy = '';

  /// The value pressed while its request runs: the screen shows it, and the extras take only the server's answer, so an
  /// extras load asked before the press cannot turn the box back meanwhile (plan osa 7a)
  Object? kontoWant;

  /// The web's maintenanceAction({action: 'reminders', enabled}) (minu.js:287–292, haldus.js:6130): '' when the server
  /// holds the value, a line to show when not, null when signed out. The server only writes the flag, so a repeat is
  /// harmless; after a lost answer the extras say what it holds.
  Future<String?> setReminders(bool on) async {
    if (kontoBusy.isNotEmpty || extras == null) return '';
    kontoBusy = 'reminders';
    kontoWant = on;
    notifyListeners();
    try {
      final res = await api.post('/api/me/maintenance', {'action': 'reminders', 'enabled': on});
      if (res.status == 401) return null;
      if (res.ok) {
        _mergeMaintenance(res.data['maintenance']);
        return '';
      }
      if (res.offline || res.status >= 500) {
        final read = await _extrasFresh();
        if (read && view.remindersOn == on) return '';
        return res.offline || !read ? t('home.netFail') : t('home.maintFailed');
      }
      // failText, as the web's maintenanceAction
      return homeErrText(res.data, res.status, lang(), t, t('home.maintFailed'));
    } finally {
      kontoBusy = '';
      kontoWant = null;
      _changed();
    }
  }

  // ---- osa 7b: Juhised ----

  /// The profile of the last 200 and the GET /api/me asked before it: an answer to that or an earlier one gets it
  Map<String, dynamic>? _savedProfile;
  int _savedSeq = 0;

  static Map<String, dynamic> _withProfile(Map<String, dynamic> me, Map<String, dynamic> profile) {
    final order = me['order'];
    return {...me, 'order': {if (order is Map<String, dynamic>) ...order, 'homeProfile': profile}};
  }

  /// Juhised typed and not saved, with the fields as the form was filled: the web's x-model keeps them on the page when
  /// its screen closes, so a failed save and a way back do not lose them. Gone after a 200 and „Loobu“.
  ({Map<String, String> typed, Map<String, String> base})? profileDraft;

  /// saveHomeProfile (minu.html:1588) with profileBody: '' saved, the line to show, null signed out or nothing sent. The
  /// server writes the same again on a repeat, so the same press sends again. A lost answer loads the home, so a write
  /// that landed shows on Kodu and in the read view; the form keeps what was typed. The web says saveFailed on every
  /// refusal; a 429 here says errMany.
  Future<String?> saveProfile(Map<String, String> typed, Map<String, String> base) async {
    if (kontoBusy.isNotEmpty) return null;
    final body = view.profileBody(typed, base);
    kontoBusy = 'profile';
    notifyListeners();
    try {
      final res = await api.post('/api/me/home-profile', {'homeProfile': body});
      if (res.status == 401) return null;
      if (res.ok) {
        // Kodu's card follows at once, as the web's homeProfile does, without a load
        _savedProfile = body;
        _savedSeq = _meSeq;
        me = _withProfile(me, body);
        profileDraft = null;
        return '';
      }
      if (res.offline || res.status >= 500) unawaited(reload());
      if (res.offline) return t('home.netFail');
      return t(res.status == 429 ? 'home.errMany' : 'home.saveFailed');
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// The home's type changed since the extras were read: their categories follow it (no garden for an apartment,
  /// haldus.js:6083) and the type's 200 brings only the upkeep, so Inimesed reads them again on open (plan osa 7b, 7d)
  bool typeChanged = false;

  /// setHomeType (minu.html:1383): the segment shows the pressed type while it runs (kontoWant). A lost answer reads the
  /// extras: the server's type is what the segments show, and a line only when it is not the pressed one.
  Future<String?> setHomeType(String kind) async {
    if (kontoBusy.isNotEmpty || extras == null || view.maintenance['homeType'] == kind) return '';
    kontoBusy = 'type';
    kontoWant = kind;
    notifyListeners();
    try {
      final res = await api.post('/api/me/home-type', {'homeType': kind});
      if (res.status == 401) return null;
      if (res.ok) {
        _mergeMaintenance(res.data['maintenance']);
        _keepType(kind);
        typeChanged = true;
        return '';
      }
      if (res.offline || res.status >= 500) {
        final read = await _extrasFresh();
        if (read && view.maintenance['homeType'] == kind) {
          _keepType(kind);
          return '';
        }
        return res.offline || !read ? t('home.netFail') : t('home.saveFailed');
      }
      return t(res.status == 429 ? 'home.errMany' : 'home.saveFailed');
    } finally {
      kontoBusy = '';
      kontoWant = null;
      _changed();
    }
  }

  /// The web's homeProfile.homeType = homeType: the order's profile, and a saved one waiting for its load, keep it
  void _keepType(String kind) {
    final order = me['order'];
    final profile = order is Map<String, dynamic> ? order['homeProfile'] : null;
    me = _withProfile(me, {if (profile is Map<String, dynamic>) ...profile, 'homeType': kind});
    final saved = _savedProfile;
    if (saved != null) _savedProfile = {...saved, 'homeType': kind};
  }

  /// The web's {...extras, maintenance}: an extras load asked before it is asked again, as a thread's answer (_runExtras)
  void _mergeMaintenance(Object? fresh) {
    if (fresh is! Map<String, dynamic> || extras == null) return;
    _merges++;
    extras = {...extras!, 'maintenance': fresh};
    _view = null;
    _maintSeen();
  }

  // ---- osa 7c: Olen eemal ----

  /// A press whose answer was lost and whose check did not find its period: its days and the periods before it. The
  /// server writes the period only after cancelling every visit in it, so it may land after the check: the next press
  /// of the same days reads the extras first, and a refusal of it reads them again (as 6b's _sendDoubt).
  ({String from, String to, Set<Object?> had})? _awayDoubt;

  /// addAway (minu.html:563–590), with `to` empty sent as `from`: `done` is the line under the form, `error` the line
  /// over the button, null when nothing is to be said (one runs, signed out). The server cancels the housekeeper's
  /// regular visits in the period and mails and pushes the family and mails the housekeeper; a repeat after a lost
  /// answer would be refused as an overlap or mail again. So a lost answer (offline, 5xx) reads the extras: a period
  /// with these days that was not there before the press is this one.
  Future<({String done, String error})?> addAway(String from, String to, String note) async {
    if (kontoBusy.isNotEmpty || from.isEmpty) return null;
    final body = HomeView.awayBody(from, to, note);
    final end = body['to'] as String;
    kontoBusy = 'away';
    notifyListeners();
    try {
      // The check compares with the periods before the press: without the extras an older period with the same days
      // would read as this one (osa 6d loads them first the same way)
      if (extras == null && !await _extrasFresh()) return (done: '', error: t('home.netFail'));
      final doubt = _awayDoubt;
      final same = doubt != null && doubt.from == from && doubt.to == end;
      final had = same ? doubt.had : {for (final p in view.away) p['id']};
      bool landed() => view.away.any((p) => p['from'] == from && p['to'] == end && !had.contains(p['id']));
      ({String done, String error}) found() {
        _awayDoubt = null;
        unawaited(reload());
        return (done: t('home.saved'), error: '');
      }

      if (same) {
        if (!await _extrasFresh()) return (done: '', error: t('home.netFail'));
        if (landed()) return found();
      }
      final res = await api.post('/api/me/away', body);
      if (res.status == 401) return null;
      if (res.ok) {
        if (same) _awayDoubt = null;
        _cancel(res.data['cancelled']);
        _setAway(res.data['away']);
        // The web's loadProfile: Kodu, Ajad and the list as the server holds them
        unawaited(reload());
        return (done: view.awaySavedText(res.data), error: '');
      }
      if (res.offline || res.status >= 500) {
        _awayDoubt = (from: from, to: end, had: had);
        final read = await _extrasFresh();
        if (read && landed()) return found();
        return (done: '', error: res.offline || !read ? t('home.netFail') : t('home.awaySaveFail'));
      }
      if (res.status == 400) {
        // A refusal of a doubted press may be its first landing late („See aeg kattub…“); any other refusal loads the
        // list, which may be older than the server's (an overlap, six periods), as 6b's sendMessage
        if (same) {
          if (await _extrasFresh() && landed()) return found();
        } else {
          unawaited(loadExtras());
        }
      }
      return (done: '', error: homeErrText(res.data, res.status, lang(), t, t('home.awaySaveFail')));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// removeAway (minu.html:591–610), after the screen asked: the row goes at once, and the load brings back the visits
  /// the server restored. The answer's awayPeriods holds the ended periods too, so the list keeps the live ones it has.
  /// A 404 is a period already gone (a repeat after a lost answer, another member's removal): a lost answer and a 404
  /// read the extras, and a period no longer there is removed.
  Future<({String done, String error})?> removeAway(Map<String, dynamic> p) async {
    if (kontoBusy.isNotEmpty) return null;
    final id = p['id'];
    kontoBusy = 'away:$id';
    notifyListeners();
    try {
      final res = await api.post('/api/me/away/remove', {'periodId': id});
      if (res.status == 401) return null;
      if (res.ok) {
        _setAway([for (final x in view.away) if (x['id'] != id) x]);
        unawaited(reload());
        return (done: view.awayRemovedText(res.data), error: '');
      }
      final lost = res.offline || res.status >= 500;
      if (lost || res.status == 404) {
        final read = await _extrasFresh();
        if (read && !view.away.any((x) => x['id'] == id)) {
          unawaited(reload());
          return (done: t('home.awayRemoved'), error: '');
        }
        if (lost) return (done: '', error: res.offline || !read ? t('home.netFail') : t('home.awayRemoveFail'));
      }
      return (done: '', error: homeErrText(res.data, res.status, lang(), t, t('home.awayRemoveFail')));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// The web's extras.away = …: an extras load asked before it is asked again, as a thread's answer (_runExtras)
  void _setAway(Object? list) {
    if (extras == null) return;
    _merges++;
    extras = {...extras!, 'away': list is List ? list : const []};
  }

  /// The visits the period cancelled leave Kodu and Ajad at once, also when the load after it fails, as the desk's
  /// addAway (osa 4e): the answer holds them as they were, so only their status changes here
  void _cancel(Object? cancelled) {
    final gone = {for (final b in cancelled is List ? cancelled : const []) if (b is Map) b['id']};
    final list = me['bookings'];
    if (gone.isEmpty || list is! List) return;
    me = {
      ...me,
      'bookings': [for (final b in list) b is Map<String, dynamic> && gone.contains(b['id']) ? {...b, 'status': 'cancelled'} : b],
    };
  }

  // ---- osa 7d: Pere and Kes sinu kodu eest hoolitseb ----

  /// The list of the last 200 and the GET /api/me asked before it: an answer to that one gets it (7b's _savedProfile)
  List<Object?>? _savedContacts;
  int _contactsSeq = 0;

  static Map<String, dynamic> _withContacts(Map<String, dynamic> me, List<Object?> contacts) {
    final order = me['order'];
    return {...me, 'order': {if (order is Map<String, dynamic>) ...order, 'contacts': contacts}};
  }

  /// saveContacts (minu.html:524): '' saved, the line to show, null signed out or one already running. The server writes
  /// the whole list again (haldus.js:6432), so the same press sends again after a lost answer, and the load shows what
  /// landed. A wrong address is the server's sentence, which names it; the web says contactsSaveFailed on every refusal.
  Future<String?> saveContacts(List<Map<String, dynamic>> cards) async {
    if (kontoBusy.isNotEmpty) return null;
    // A person with a phone alone would be dropped without a word: the server keeps who has a name or an address
    bool blank(Object? v) => '${v ?? ''}'.trim().isEmpty;
    if (cards.any((c) => blank(c['name']) && blank(c['email']) && !blank(c['phone']))) return t('home.contactNeedsName');
    kontoBusy = 'contacts';
    notifyListeners();
    try {
      final res = await api.post('/api/me/contacts', HomeView.contactsBody(cards));
      if (res.status == 401) return null;
      if (res.ok) {
        final list = res.data['contacts'];
        final saved = <Object?>[...list is List ? list : const []];
        _savedContacts = saved;
        _contactsSeq = _meSeq;
        me = _withContacts(me, saved);
        return '';
      }
      if (res.offline || res.status >= 500) unawaited(reload());
      if (res.offline) return t('home.netFail');
      if (res.status == 400 && res.data['error'] is Map) return homeErrText(res.data, 400, lang(), t, t('home.contactsSaveFailed'));
      return t(res.status == 429 ? 'home.errMany' : 'home.contactsSaveFailed');
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  bool _hasPartner(String category) {
    final list = extras?['partners'];
    return list is List && list.any((x) => x is Map && x['category'] == category);
  }

  /// disconnectPartner (minu.html:755) after the screen's question: '' removed, the line to show, null signed out or one
  /// running. The server cancels that specialist's visits to come and answers 200 for a home without them, so a repeat is
  /// harmless; a lost answer reads the extras. The web says nothing on a failure and keeps the cancelled visits on Kodu
  /// until the page loads.
  Future<String?> disconnectPartner(Map<String, dynamic> p) async {
    if (kontoBusy.isNotEmpty) return null;
    final category = '${p['category']}';
    kontoBusy = 'partner:$category';
    notifyListeners();
    try {
      final res = await api.post('/api/me/providers/disconnect', {'category': category});
      if (res.status == 401) return null;
      if (res.ok) {
        _dropPartner(category);
        return '';
      }
      if (res.offline || res.status >= 500) {
        final read = await _extrasFresh();
        if (read && !_hasPartner(category)) {
          _dropPartner(category);
          return '';
        }
        return res.offline || !read ? t('home.netFail') : t('home.maintFailed');
      }
      // 400 „Active subscription“ and „Invalid category“ are the server's English words
      return t(res.status == 429 ? 'home.errMany' : 'home.maintFailed');
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// The specialist leaves the list at once, and the work's invite link with him: it may be the one he claimed, which ties
  /// nobody any more (haldus-core.js:1636). The housekeeper also leaves the order and the extras, which `partners` falls
  /// back to and hasCleaner reads, so Kokkulepe, Soovita and Kodu's cards go at once. The answer has no cancelled ids and
  /// /api/me's visits no specialist, so the load takes his visits off Kodu and Ajad.
  void _dropPartner(String category) {
    inviteUrls.remove(category);
    final ex = extras;
    if (ex != null) {
      _merges++;
      final list = ex['partners'];
      extras = {
        ...ex,
        'partners': [for (final x in list is List ? list : const []) if (!(x is Map && x['category'] == category)) x],
        if (category == 'cleaning') 'provider': null,
      };
    }
    final order = me['order'];
    if (category == 'cleaning' && order is Map<String, dynamic>) me = {...me, 'order': {...order, 'provider': null}};
    unawaited(reload());
  }

  /// Pere's form as it was left, not saved: the next opening shows it (osa 7d)
  List<Map<String, dynamic>>? peopleDraft;

  /// The invite links of this sign-in by role, as the web's inviteUrls: the same role's press shows its link again
  final inviteUrls = <String, String>{};

  /// sendHomeInvite (minu.html:830): the link, or the line to show; null signed out or one running. The server keeps one
  /// open link per home and role (haldus.js:4536), so a press after a lost answer gets the same link.
  Future<({String url, String error})?> sendHomeInvite(String role) async {
    final known = inviteUrls[role];
    if (known != null) return (url: known, error: '');
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'invite:$role';
    notifyListeners();
    try {
      final res = await api.post('/api/haldus/invite-partner', {'role': role, 'lang': lang()});
      if (res.status == 401) return null;
      final url = res.ok ? res.data['url'] : null;
      if (url is String && url.isNotEmpty) {
        inviteUrls[role] = url;
        return (url: url, error: '');
      }
      if (res.offline) return (url: '', error: t('home.netFail'));
      return (url: '', error: homeErrText(res.data, res.status, lang(), t, t('home.telliFailed')));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  // ---- osa 7e: Hooldus ----

  /// maintenanceAction (minu.html:1357): '' when the server holds the press, a line to show when not, null when one
  /// runs or signed out. The server writes the list and mails nobody (haldus.js:6130); a repeat of an own row would
  /// add a second one, so a lost answer reads the extras and looks for the press (HomeView.maintLanded). The rows at
  /// the press come from the extras, so with none the extras are read first. The 200 is in the order's language and
  /// without the partners (haldus.js:6135, :6146): the extras are loaded after it, as the app says them.
  Future<String?> maintenanceAction(Map<String, dynamic> body) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'maint';
    notifyListeners();
    try {
      if (extras == null && !await _extrasFresh()) return t('home.netFail');
      final own = HomeView.maintOwnKey(body);
      final doubt = _maintDoubt;
      if (own != null && doubt != null && doubt.key == own) {
        // The same own row after a lost answer that was not found: its POST may have reached the server after the
        // check, so the list is read before a second one is sent (the desk's 4e)
        if (!await _extrasFresh()) return t('home.netFail');
        _maintDoubt = null;
        if (HomeView.maintOwnCount(view.maintItems, own) > doubt.count) return '';
      }
      final before = view.maintItems;
      final res = await api.post('/api/me/maintenance', body);
      if (res.status == 401) return null;
      if (res.ok) {
        _mergeMaintenance(res.data['maintenance']);
        unawaited(loadExtras());
        return '';
      }
      if (res.offline || res.status >= 500) {
        final read = await _extrasFresh();
        if (read && view.maintLanded(body, before)) return '';
        if (own != null) _maintDoubt = (key: own, count: HomeView.maintOwnCount(before, own));
        return res.offline || !read ? t('home.netFail') : t('home.maintFailed');
      }
      // „Tööd ei leitud“ comes only for a row the order no longer has (haldus.js:5525): a removal is done, and the row
      // goes at once; another press says it and the list is read again
      if (res.status == 404) {
        if (body['action'] == 'remove') _dropMaint('${body['itemId']}');
        unawaited(loadExtras());
        if (body['action'] == 'remove') return '';
      }
      // „See töö on juba nimekirjas“: a suggestion added by a lost answer or by another member is added
      if (res.status == 400 && body['action'] == 'add' && own == null && await _extrasFresh() && view.maintLanded(body, before)) return '';
      // failText, as the web's maintenanceAction
      return homeErrText(res.data, res.status, lang(), t, t('home.maintFailed'));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// An own row whose lost answer was not found: the row as the server would keep it, and how many such rows there were
  ({({String name, Object? months}) key, int count})? _maintDoubt;

  /// A list that holds the remembered row has answered the doubt: a later „Lisa“ of it is a new row (the desk's 4e).
  /// The view is read after the extras changed, so the caller drops the one built before
  void _maintSeen() {
    final doubt = _maintDoubt;
    if (doubt != null && HomeView.maintOwnCount(view.maintItems, doubt.key) > doubt.count) _maintDoubt = null;
  }

  void _dropMaint(String id) {
    final m = view.maintenance;
    if (extras == null) return;
    _mergeMaintenance({...m, 'items': [for (final i in view.maintItems) if (i['id'] != id) i]});
  }

  // ---- osa 7f: Telli ----

  /// A Telli form's send runs: its button, the invite and the way back rest until it answers (kontoBusy)
  bool get telliBusy => kontoBusy == 'telli';

  /// refreshTelliQuote (minu.html:1102) for a form other than „Muu soov“: the quote, or null where it failed. The clean
  /// asks with its add-ons and the card (openPaidClean). It writes nothing (haldus.js:6436)
  Future<Map<String, dynamic>?> telliQuote(String serviceId, {List<String> addonIds = const [], bool pay = false}) async {
    final res = await api.post('/api/me/requests/quote', {'serviceId': serviceId, 'addonIds': addonIds, 'pay': pay});
    return res.ok ? res.data : null;
  }

  /// A wish whose answer was lost: what the server keeps of it (haldus.js:6537–6580), and the wishes there before it.
  /// Only its own press, finding it or sending it, lets it go, as 6d's _noteDoubt: a load does not, since the form
  /// still shows the failed line and its press is the same wish (unlike 7e, where the list stands on the screen)
  _TelliWish? _telliDoubt;

  /// What a Telli form starts with: the day, the time of day, the clean's add-ons and the bouquet. The web keeps them
  /// on the page from form to form, so they live with the home, not with the tab, which a switch to Kodu builds anew
  final telliWhen = TelliWhen();

  _TelliWish _telliMark(String open, Map<String, dynamic> body) => (
    serviceId: '${body['serviceId']}',
    own: '${body['ownServiceId'] ?? ''}',
    date: body['preferredDate'],
    window: '${body['timeWindow']}',
    note: view.telliNoteKept(open, '${body['note']}'),
    email: '${view.viewer['email'] ?? ''}'.trim().toLowerCase(),
    addons: _addonKey(body['addonIds']),
    // The bouquet's sum as the server keeps it (haldus.js:6583–6584, core.flowerPrice): the flowers' price, or the
    // clean's flowerPrice
    flower: body['flowerAmount'] == null ? '' : '${body['flowerAmount']} €',
    ids: {for (final r in view.requests) r['id']},
  );

  /// Add-ons as a set: the server keeps them in the order sent, without repeats (core.telliAddons)
  static String _addonKey(Object? ids) => ((ids is List ? ids.map((x) => '$x').toSet().toList() : <String>[])..sort()).join(',');

  /// The wish of the mark among the extras: new since the press, of the same service, own service, day, time and note,
  /// and sent by this person where the app knows their e-mail. Its status says nothing: the server may confirm it at
  /// once (haldus.js:5943)
  Map<String, dynamic>? _telliIn(_TelliWish m) =>
      view.requests.where((r) {
        final own = r['ownService'];
        final by = r['submittedBy'];
        return !m.ids.contains(r['id']) &&
            r['serviceId'] == m.serviceId &&
            (own is Map ? '${own['id'] ?? ''}' : '') == m.own &&
            r['preferredDate'] == m.date &&
            r['timeWindow'] == m.window &&
            r['note'] == m.note &&
            _addonKey(r['addons']) == m.addons &&
            // Another wish's price is not compared: the server sets an own service's (haldus.js:6585)
            '${(r['serviceId'] == 'flowers' ? r['price'] : r['flowerPrice']) ?? ''}' == m.flower &&
            (m.email.isEmpty || (by is Map && '${by['email'] ?? ''}'.toLowerCase() == m.email));
      }).firstOrNull;

  static bool _sameWish(_TelliWish a, _TelliWish b) =>
      (a.serviceId, a.own, a.date, a.window, a.note, a.email, a.addons, a.flower) ==
      (b.serviceId, b.own, b.date, b.window, b.note, b.email, b.addons, b.flower);

  /// „Muu soov“ is the note of osa 6d (sendNote): Kodu's „Kirjuta …“ and this share its lost-answer check, so the same
  /// text is not sent twice from either. '' when it is in, a line when not, null when one runs or signed out
  Future<String?> sendTelliNote(String text) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'telli';
    notifyListeners();
    try {
      return await sendNote(null, text, sent: (_, _) {});
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// submitTelli (minu.html:1115–1175) for Remondimees and an extra: `done` the line after a wish that is in, `error`
  /// the line when it is not, `checkoutUrl` the card payment to open; null when one runs or signed out. The server is
  /// not idempotent: a repeat makes a second wish and mails again (haldus.js:6594, :5960). So a lost answer reads the
  /// extras and looks for the wish (_telliIn); not found, the next press of the same wish reads them first, and a
  /// press of another day, time or text sends. An interest needs no memory: the server keeps one per service and mails
  /// only a new note (haldus.js:6499). A wish that waits for the card is not among the extras (haldus.js:6114): after
  /// a lost answer it says so, and a repeat opens a new payment.
  Future<({String done, String error, String checkoutUrl})?> sendTelli(String open, Map<String, dynamic> body) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'telli';
    notifyListeners();
    try {
      // Unread extras leave the wishes already there unknown: a lost answer could not be told apart
      if (!view.extrasLoaded && !await _extrasFresh()) return (done: '', error: t('home.netFail'), checkoutUrl: '');
      final interest = view.telliGathering(open);
      var mark = _telliMark(open, body);
      final doubt = _telliDoubt;
      if (!interest && doubt != null && _sameWish(doubt, mark)) {
        // The same wish after a lost answer that was not found: it may have reached the server after the check
        if (!await _extrasFresh()) return (done: '', error: t('home.netFail'), checkoutUrl: '');
        if (_telliIn(doubt) != null) {
          _telliDoubt = null;
          telliWhen.addons.clear();
          // As the 200: the server may have placed the visit at once (haldus.js:5918)
          unawaited(reload());
          return (done: view.telliDoneText(open, const {}), error: '', checkoutUrl: '');
        }
        mark = _telliMark(open, body);
      }
      final res = await api.post('/api/me/requests', body);
      if (res.status == 401) return null;
      if (res.ok) {
        // Only its own doubt goes: an earlier lost wish, pressed again, is still checked first
        final left = _telliDoubt;
        if (left != null && _sameWish(left, mark)) _telliDoubt = null;
        final url = res.data['checkoutUrl'];
        if (url is String && url.isNotEmpty) {
          // The paid wish comes with the webhook: every return from the browser loads the home at once and looks for it
          // (osa 7g). A page that did not open leaves a wish nobody can pay, which is never found
          _payWait = (wish: mark, until: clock().add(const Duration(hours: 1)), token: api.token);
          _paidLine = '';
          return (done: '', error: '', checkoutUrl: url);
        }
        // The add-ons go once a wish or an interest is in (minu.html:1169)
        telliWhen.addons.clear();
        final fresh = res.data['request'];
        if (fresh is Map<String, dynamic>) addRequest(fresh);
        final done = view.telliDoneText(open, res.data);
        // The server may place the visit at once (haldus.js:5918): Kodu and Ajad have it with the load
        unawaited(reload());
        return (done: done, error: '', checkoutUrl: '');
      }
      // The card that did not open: the server took the wish back and says so in the asked language, a string
      // (haldus.js:6634 core.pick). The router's own 500 is 'Server error', technical, so a lost answer
      final said = res.offline ? '' : homeErrText(res.data, res.status, lang(), t, '');
      if (res.status >= 500 && said.isNotEmpty) return (done: '', error: said, checkoutUrl: '');
      if (res.offline || res.status >= 500) {
        final read = await _extrasFresh();
        if (interest) {
          final list = extras?['interests'];
          if (read && list is List && list.contains(mark.serviceId)) return (done: t('home.noted'), error: '', checkoutUrl: '');
        } else {
          if (read && _telliIn(mark) != null) {
            telliWhen.addons.clear();
            unawaited(reload());
            return (done: view.telliDoneText(open, const {}), error: '', checkoutUrl: '');
          }
          // Kept until its own press finds it or sends it: the wish may still reach the server after the read that missed it
          _telliDoubt = mark;
        }
        return (done: '', error: res.offline || !read ? t('home.netFail') : t('home.telliFailed'), checkoutUrl: '');
      }
      return (done: '', error: homeErrText(res.data, res.status, lang(), t, t('home.telliFailed')), checkoutUrl: '');
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  // ---- osa 7h1: Anna kodu üle and Kustuta konto ----

  /// The sign-in screen's line when the session ends during a handover or a deletion, or after its lost answer
  /// (AppState.onUnauthorized). The server ends the sessions before it answers (haldus.js:6398 before :6421, :3977 and
  /// :4014 before :4372), and the home's loads do not wait for the lock as the desk's do: a return from the background,
  /// a 7g retry or the extras can hear the 401 first. So it is up before the POST; a refusal that ended nothing takes
  /// down only its own, and a lost answer's stays while the screen is open (the screen's dispose ends it).
  String endNote = '';

  /// „Anna üle“ (minu.html handOverHome; haldus.js:6368). `end` is the sign-in line once the home is handed over: every
  /// 200 is, as the server answers only after the sessions are gone. Null while another Konto request runs. The server
  /// mails the new owner before it ends the sessions, so a check right after a lost answer can still find the home,
  /// and a second POST would mail a second link: the press after a lost answer asks the server first.
  Future<({String end, String error})?> handOver(String name, String email) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'handover';
    final mine = endNote.isEmpty;
    endNote = 'home.handoverSent';
    notifyListeners();
    try {
      if (!mine) {
        final me = await api.get('/api/me');
        if (me.status == 401) return (end: 'home.handoverSent', error: '');
        if (!me.ok) return (end: '', error: me.offline ? t('home.netFail') : t('home.handoverFail'));
      }
      final res = await api.post('/api/me/handover', {'name': name.trim(), 'email': email.trim(), 'confirm': true});
      if (res.ok) return (end: 'home.handoverSent', error: '');
      // 502 `mail`: the letter did not go and nothing was written
      if (res.offline || (res.status >= 500 && res.data['error'] != 'mail')) {
        final me = await api.get('/api/me');
        if (me.status == 401) return (end: 'home.handoverSent', error: '');
        return (end: '', error: res.offline ? t('home.netFail') : t('home.handoverFail'));
      }
      if (mine) endNote = '';
      // The web says handoverFail for every refusal, a name too short (400 `name`) too; errMany for the limit
      return (end: '', error: res.status == 429 ? t('home.errMany') : t('home.handoverFail'));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// „Saada kinnituskood“ and „Saada uus kood“ (minu.html askDeleteCode). The address the code went to, or the line to
  /// show; null while another Konto request runs or when the session has ended (its 401 signs out). Within a minute of
  /// the last code the server answers the same and mails nothing, so a second press after a lost answer mails no one.
  Future<({String sentTo, String error})?> askDeleteCode() async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'delete code';
    notifyListeners();
    try {
      final r = await api.post('/api/haldus/account/delete-code');
      if (r.ok) return (sentTo: '${r.data['email'] ?? ''}', error: '');
      if (r.status == 401) return null;
      return (sentTo: '', error: r.offline ? t('home.netFail') : homeErrText(r.data, r.status, lang(), t, t('home.deleteFail')));
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  /// „Kustuta lõplikult“ (minu.html deleteAccount; haldus.js:4350). A wrong code's 401 is a sentence and keeps the
  /// session (Api.postCode). A lost answer (no network, a 5xx with no sentence) may have deleted: the check's 401 says
  /// so. A 500 with its sentence stopped halfway, maybe after this home's sessions ended: its 401 says the deletion did
  /// not go through. The code is spent before any work, so a second press deletes nothing twice.
  Future<({String end, String error})?> deleteAccount(String code) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'delete';
    // A refusal puts back the note the press found: an earlier lost press may still have deleted or stopped halfway
    final before = endNote;
    endNote = 'home.deleteDone';
    notifyListeners();
    try {
      final res = await api.postCode('/api/haldus/account/delete', {'code': code.trim()});
      // As DeleteScreen: SUKODA still stands on the person's Apple account
      if (res.ok) return (end: res.data['appleManual'] == true ? 'app.deletedApple' : 'home.deleteDone', error: '');
      final said = res.data['error'] is Map;
      final error = res.offline ? t('home.netFail') : homeErrText(res.data, res.status, lang(), t, t('home.deleteFail'));
      if (res.offline || res.status >= 500) {
        final end = said ? 'home.deleteFail' : 'home.deleteDone';
        endNote = end;
        final me = await api.get('/api/me');
        // Its own line, not the field: a screen closed by a 401 meanwhile has reset it
        if (me.status == 401) return (end: end, error: '');
        return (end: '', error: error);
      }
      endNote = before;
      return (end: '', error: error);
    } finally {
      kontoBusy = '';
      _changed();
    }
  }

  // ---- osa 7h2: Kodud ----

  /// The address's homes (GET /api/me/homes: id, address, role, current), loaded each time Konto opens. The web loads
  /// them after every extras load; only Konto shows them
  List<Map<String, dynamic>> homes = const [];
  int _homesSeq = 0;

  Future<void> loadHomes() async {
    if (_closed) return;
    final seq = ++_homesSeq;
    final r = await api.get('/api/me/homes');
    // The last asked wins. A failed load keeps the list, as the web's; a 401 has signed out through Api.onUnauthorized
    if (seq != _homesSeq || !r.ok || _closed) return;
    final list = r.data['homes'];
    homes = [
      for (final h in list is List ? list : const [])
        if (h is Map<String, dynamic> && h['id'] is String) h,
    ];
    notifyListeners();
  }

  /// „Ava see kodu“ that did not open: the home and the answer, read in the language of the moment
  ({String id, Object? data, int status, bool offline})? _homeFail;

  /// The line under Kodud, while the home it is about is still on the card: one that left the list (it ended, or the
  /// person was taken off it) goes with its line
  String get homesError {
    final f = _homeFail;
    if (f == null || !homes.any((h) => h['id'] == f.id)) return '';
    return f.offline ? t('home.netFail') : homeErrText(f.data, f.status, lang(), t, t('app.openHomeFail'));
  }

  /// Konto opened from the dock: the list as it is now, and the line of an earlier press goes. Not in loadHomes: a
  /// refusal loads the list itself and keeps its line
  void kontoOpened() {
    if (_homeFail != null) {
      _homeFail = null;
      notifyListeners();
    }
    unawaited(loadHomes());
  }

  /// POST /api/me/homes/open: a new session of the same address for another home, under the Konto lock, so no Telli
  /// or Konto request runs across the switch. The open session stays valid, so a lost answer only leaves an unused
  /// session on the server and a new press asks again. The token, or null when there is none.
  Future<String?> openHome(String id) async {
    if (kontoBusy.isNotEmpty) return null;
    kontoBusy = 'home:$id';
    _homeFail = null;
    notifyListeners();
    try {
      final r = await api.post('/api/me/homes/open', {'orderId': id});
      final token = r.data['token'];
      if (r.ok && token is String && token.isNotEmpty) return token;
      // A 401 has signed out through Api.onUnauthorized
      if (r.status == 401) return null;
      _homeFail = (id: id, data: r.data, status: r.status, offline: r.offline);
      // A 404 is a home that left the list: the load takes it off the card
      if (!r.offline) unawaited(loadHomes());
      return null;
    } finally {
      kontoBusy = '';
      _changed();
    }
  }
}

/// A Telli wish as the server keeps it, and the wishes there before its press (HomeState._telliMark)
typedef _TelliWish = ({
  String serviceId,
  String own,
  Object? date,
  String window,
  String note,
  String email,
  String addons,
  String flower,
  Set<Object?> ids,
});

/// What the Telli forms carry from form to form, as the web's page: telliDate, telliWindow, telliAddons (gone once a
/// wish is in), and the bouquet (flowerMode, flowerTone, flowerAmount; null until turned)
class TelliWhen {
  String date = '';
  String window = 'morning';
  final addons = <String>{};
  String flowerMode = 'season';
  String flowerTone = '';
  int? flowerAmount;

  /// The web's page leaves for the payment and comes back anew (minu.html:1161, haldus.js:6625): the next form starts
  /// from nothing, not with the add-ons just paid for
  void reset() {
    date = '';
    window = 'morning';
    addons.clear();
    flowerMode = 'season';
    flowerTone = '';
    flowerAmount = null;
  }
}
