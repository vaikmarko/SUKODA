import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../api.dart';
import '../dates.dart';
import 'account.dart';
import 'add_client.dart';
import 'home_parts.dart';
import 'requests.dart';
import 'calendar.dart';
import 'homes.dart';
import 'today.dart';

/// The desk's data and its actions (plan lõik 3): GET /api/haldus/me only in memory, one action at a time, and the web
/// desk's reload after every answer. AppState keeps the sign-in and the language.
class DeskState extends ChangeNotifier {
  DeskState({required this.api, required this.lang, required this.t, DateTime Function()? clock}) : clock = clock ?? DateTime.now {
    now = this.clock();
  }

  final Api api;
  final String Function() lang;
  final Tr t;
  final DateTime Function() clock;

  Map<String, dynamic> me = const {};
  late DateTime now;

  /// The visit whose call runs, the web's todaySavingId. One action at a time matters most for „Ei saanud sisse“:
  /// visits/missed moves the visit one more day on every request.
  String busyId = '';

  /// The error line of the last action (the web's globalError) and of the last reload
  String error = '';
  String loadError = '';
  String toast = '';

  /// What the person typed, by visit id: a reload or a failed call keeps it
  final notes = <String, String>{};
  final sheetTexts = <String, String>{};

  /// Kodud's search stays when the dock switches views, as the web's customerSearch
  String homesSearch = '';

  /// The Tehtud screen. `doneAlready` hides the notice row: for a visit marked before, the web's
  /// „Klient teadet ei saanud“ may be untrue.
  DoneInfo? done;
  bool doneAlready = false;

  int _seq = 0;
  DateTime? _loadedAt;
  Timer? _tick;
  Timer? _toastTimer;
  DeskView? _view;
  String? _viewLang;

  DeskView get view {
    final l = lang();
    if (_view == null || _viewLang != l) {
      _view = DeskView(me: me, lang: l, now: now, t: t, done: done);
      _viewLang = l;
    }
    return _view!;
  }

  void _changed() {
    _view = null;
    notifyListeners();
  }

  /// The web's range (haldus.html:2017): 70 days back for the unmarked visits, 100 ahead. Without it the server gives
  /// 35 days back. Kalender's month beyond it and a far day of the visit form widen it until Kalender is left.
  String get _mePath {
    final r = _range;
    return '/api/haldus/me?from=${r.from}&to=${r.to}';
  }

  String? _wideFrom, _wideTo;

  ({String from, String to}) get _range {
    final today = view.todayStr;
    var from = shiftDateString(today, -70), to = shiftDateString(today, 100);
    final wf = _wideFrom, wt = _wideTo;
    if (wf != null && wf.compareTo(from) < 0) from = wf;
    if (wt != null && wt.compareTo(to) > 0) to = wt;
    return (from: from, to: to);
  }

  /// Whether the last good answer holds the day (its `range`, as the web's loadData keeps it): a day outside it is not
  /// known to be empty
  bool dayLoaded(String date) {
    final l = me['range'];
    if (l is! Map || l['from'] is! String || l['to'] is! String) return false;
    return date.compareTo(l['from'] as String) >= 0 && date.compareTo(l['to'] as String) <= 0;
  }

  /// The next request asks for 40 days past a first or last day it would leave out; true when the last answer lacks
  /// one of them and a load is due now. Both are checked: after Kalender is left the last answer can hold a month the
  /// next request no longer asks for, and a reload would drop it.
  bool _widen(String first, String last) {
    if (first.compareTo(_range.from) < 0) _wideFrom = shiftDateString(first, -40);
    if (last.compareTo(_range.to) > 0) _wideTo = shiftDateString(last, 40);
    return !dayLoaded(first) || !dayLoaded(last);
  }

  /// Kalender closed: the next load asks for the usual range again
  void leaveCalendar() => _wideFrom = _wideTo = null;

  /// Kalender's month (haldus.html ensureRange): a month whose first or last day the last answer does not hold loads it
  /// with 40 days to each side. The web checks the 1st going back and the 28th going forward, so its 29th–31st can be
  /// missing; this checks both ends. The month replaces the one before, where the web adds them up: every reload asks
  /// for the range (after each action and each return to the app), and the months stepped through would add up. While
  /// Kalender shows a far month a reload still reads from it to today+100; leaving Kalender ends that. A failed load
  /// leaves the month unloaded, so the next arrow tries again. While an action runs the load waits for its end, as a
  /// pull does, and that reload asks for the month.
  Future<void> ensureMonth(String month) async {
    final y = int.parse(month.substring(0, 4)), m = int.parse(month.substring(5, 7));
    final first = '$month-01', last = '$month-${DateTime.utc(y, m + 1, 0).day.toString().padLeft(2, '0')}';
    _wideFrom = _wideTo = null;
    if (!_widen(first, last)) return;
    if (busyId.isNotEmpty) {
      _reloadAfter = true;
      return;
    }
    await load(keepError: true);
  }

  /// The first load (AppState shows the failed screen when it fails) and every reload. An older answer never
  /// overwrites a newer one; a failed reload keeps the day and the door code on the screen.
  Future<ApiResult> load({bool keepError = false}) async {
    final seq = ++_seq;
    // The web's loadData clears globalError when it starts: an action that fails during a reload keeps its line
    if (!keepError) error = '';
    final ApiResult r;
    _loading++;
    try {
      r = await api.get(_mePath);
    } finally {
      _loading--;
    }
    if (seq != _seq) return r;
    if (r.ok) {
      me = r.data;
      _loadedAt = clock();
      loadError = '';
      // A good reload shows where every visit is: a lost „Ei saanud sisse“ answer needs no more care
      _unsure.clear();
    } else if (r.status != 401) {
      loadError = r.offline ? t('desk.netFail') : t('app.loadFail');
    }
    _changed();
    // A lost press of Kodu rütm or Eemalolek this load finds done is over: the same button later is a new press
    if (r.ok) _lostPress.removeWhere((_, landed) => landed());
    return r;
  }

  /// A pull on Tööd or a return from the background. While an action runs it waits for the action's end
  Future<void> reload() async {
    if (busyId.isNotEmpty) {
      _reloadAfter = true;
      return;
    }
    await load();
  }

  bool _reloadAfter = false;

  /// Loads on their way: a change to a home drops their answer (_patchHome), and the action's end loads again
  int _loading = 0;

  // ---- The clock ----

  /// Every 30 s „Praegu“, the code window and today are counted again, so the screen turns to the next day at midnight.
  /// The web counts today once per load.
  void start() {
    _tick?.cancel();
    _tick = Timer.periodic(const Duration(seconds: 30), (_) => tick());
  }

  /// In the background nothing ticks
  void pause() {
    _tick?.cancel();
    _tick = null;
    _toastTimer?.cancel();
    _toastTimer = null;
    toast = '';
  }

  void tick() {
    now = clock();
    _changed();
  }

  /// Back from the background: the clock at once, the data quietly at most once a minute
  Future<void> resumed() async {
    tick();
    start();
    final at = _loadedAt;
    if (at == null || clock().difference(at) >= const Duration(minutes: 1)) await reload();
  }

  /// A toast from a screen: „Kopeeritud“ under the invite link
  void say(String text) {
    _say(text);
    notifyListeners();
  }

  /// The web's showToast (haldus.html:2227): a long sentence stays long enough to read, 70 ms a character between 3.2
  /// and 9 s, and a newer toast is not cut short by an older timer
  void _say(String text) {
    toast = text;
    _toastTimer?.cancel();
    _toastTimer = Timer(Duration(milliseconds: (text.length * 70).clamp(3200, 9000)), () {
      toast = '';
      notifyListeners();
    });
  }

  // ---- Actions ----

  Map<String, dynamic>? booking(String id) {
    final list = me['bookings'];
    if (list is! List) return null;
    for (final b in list) {
      if (b is Map<String, dynamic> && '${b['id']}' == id) return b;
    }
    return null;
  }

  String _errOf(ApiResult r, String fallbackKey) =>
      r.offline ? t('desk.netFail') : deskErrText(r.data, r.status, lang(), t, t(fallbackKey));

  /// A screen's error line for an answer it holds (the web's failText)
  String errOf(ApiResult r, String fallbackKey) => _errOf(r, fallbackKey);

  bool _begin(String id) {
    if (busyId.isNotEmpty) return false;
    busyId = id;
    error = '';
    notifyListeners();
    return true;
  }

  void _end() {
    busyId = '';
    _changed();
    if (_reloadAfter) {
      _reloadAfter = false;
      // The pull came before the action's answer: the action's error line stays
      unawaited(load(keepError: true));
    }
  }

  /// „Tehtud“ (haldus.html:2567 completeVisit, 2595 markTodayDone). On the first card and the visit card it opens the
  /// Tehtud screen (true); on an unmarked row it says the web's toast. The amount is read before the reload, the next
  /// visit after it, as on the web.
  Future<bool> markDone(Map<String, dynamic> b, {bool screen = true}) async {
    final id = '${b['id']}';
    if (!_begin(id)) return false;
    try {
      final before = view;
      // An unmarked row sends no note, as the web's completeVisit(b); the note belongs to the visit card
      final note = screen ? (notes[id] ?? '').trim() : '';
      final r = await api.post('/api/haldus/visits/${Uri.encodeComponent(id)}/done', {if (note.isNotEmpty) 'note': note});
      Map<String, dynamic>? res = r.ok ? r.data : null;
      if (r.offline) {
        // The answer was lost, not the request: when the visit is done, it is the same as a repeat
        await load();
        if (booking(id)?['status'] == 'completed') res = const {'already': true};
      } else if (res != null) {
        await load();
      }
      if (res == null) {
        if (r.status != 401) error = _errOf(r, 'desk.saveFailed');
        return false;
      }
      notes.remove(id);
      if (!screen) {
        _say(t(before.markedToast(res)));
        return false;
      }
      done = before.doneInfo(b, res, view);
      doneAlready = res['already'] == true;
      return true;
    } finally {
      _end();
    }
  }

  /// Visits whose „Ei saanud sisse“ answer was lost and could not be checked, with their time before the request
  final Map<String, String> _unsure = {};

  /// „Ei saanud sisse“ (haldus.html:2655): the server moves the visit to tomorrow at the same hour. True: back to Tööd.
  /// The toast says the client was notified only when the server says it mailed; the web always says it. The server
  /// moves and mails again on every request, so after a lost answer nothing is sent before the visit is seen unmoved.
  Future<bool> markNoEntry(Map<String, dynamic> b) async {
    final id = '${b['id']}';
    if (!_begin(id)) return false;
    try {
      final at = _unsure[id] ?? '${b['scheduledAt']}';
      bool movedNow() {
        final now = booking(id);
        return now != null && '${now['scheduledAt']}' != at;
      }

      if (_unsure.containsKey(id)) {
        final l = await load();
        if (!l.ok) {
          if (l.status != 401) error = _errOf(l, 'desk.saveFailed');
          return false;
        }
        _unsure.remove(id);
        if (movedNow()) {
          notes.remove(id); // it went with the move, not again with „Tehtud“ on the new day
          _say(t('app.noEntryMoved'));
          return true;
        }
      }
      // The note under the visit goes into the client's letter, as „Tehtud“ takes it
      final note = (notes[id] ?? '').trim();
      final r = await api.post('/api/haldus/visits/missed', {'bookingId': id, if (note.isNotEmpty) 'note': note});
      if (r.offline || r.status >= 500) {
        // The answer was lost, or broke after the move and the mail: the toast claims no mail either way
        if (!(await load()).ok) _unsure[id] = at;
        if (!movedNow()) {
          error = r.offline ? t('desk.netFail') : _errOf(r, 'desk.saveFailed');
          return false;
        }
        notes.remove(id);
        _say(t('app.noEntryMoved'));
        return true;
      }
      if (!r.ok) {
        if (r.status != 401) error = _errOf(r, 'desk.saveFailed');
        return false;
      }
      notes.remove(id);
      await load();
      _say(t(r.data['mailed'] == true ? 'desk.noEntryDone' : 'app.noEntryQuiet'));
      return true;
    } finally {
      _end();
    }
  }

  /// „Jäi ära“ on an unmarked visit (haldus.html:2915 cancelVisit). Null: done, the sheet closes. A text: the sheet's
  /// error line, and the reason stays in the field.
  Future<String?> cancelVisit(Map<String, dynamic> b, String reason) async {
    final id = '${b['id']}';
    // Another action runs: the sheet stays open with the reason in it (null would close it as done)
    if (!_begin(id)) return '';
    var reload = false;
    try {
      final r = await api.post('/api/haldus/visits/cancel', {'bookingId': id, 'reason': reason});
      var ok = r.ok;
      if (r.offline) {
        // A second cancel would answer in Estonian „See visiit on juba tehtud või tühistatud“
        await load();
        ok = booking(id)?['status'] == 'cancelled';
      }
      if (!ok) return r.status == 401 ? '' : _errOf(r, 'desk.sendFailed');
      sheetTexts.remove(id);
      _say(t('desk.visitCancelled'));
      reload = r.ok;
      return null;
    } finally {
      _end();
      // The sheet's lock ends with the action's own answer; the reload is not awaited, as on the web
      if (reload) unawaited(load());
    }
  }

  // ---- Soovid (slice 3b) ----

  Map<String, dynamic>? wish(String id) {
    final list = me['requests'];
    if (list is! List) return null;
    for (final r in list) {
      if (r is Map<String, dynamic> && '${r['id']}' == id) return r;
    }
    return null;
  }

  /// Her own messages in the wish's thread, or those with this text as the server keeps it. A lost answer landed when
  /// the count grew: the family may write after it, and the same short „Aitäh“ may be in the thread from before.
  int _mine(String id, [String? text]) {
    final list = wish(id)?['messages'];
    if (list is! List) return 0;
    final kept = text == null ? null : serverText(text);
    return list.where((m) => m is Map && m['by'] == 'provider' && (kept == null || m['text'] == kept)).length;
  }

  /// Wish actions whose answer was lost and could not be checked, by action and wish: what was sent, the check that tells
  /// whether it landed, and the sheet that holds its text. A good load keeps it: the sheet still holds the text, and
  /// the next tap must not mail the family twice. An edit of that sheet ends it (keepText); another action leaves it.
  final Map<String, ({String sent, bool Function() landed, String? sheet})> _unsureWish = {};

  /// Where a sheet keeps what was typed: by action and wish, so „Vasta“ never fills „Ütle ära“
  static String sheetKey(String action, Object? id) => '$action:$id';

  /// What she types in a wish sheet. An edit ends a lost answer's check: what she sends next is a new message, even
  /// in the same words. Sent again untouched, it is checked first.
  void keepText(String key, String text) {
    sheetTexts[key] = text;
    _unsureWish.removeWhere((_, e) => e.sheet == key);
  }

  /// One wish action (haldus.html:3610–3720).
  /// - The server guards „Paku“, „Kirjuta“ and a visit wish's „Vasta“ against no repeat: each adds a message and mails
  ///   the family. A repeated „Kinnita“, „Ütle ära“ or a question's „Vasta“ gets 400 answered.
  /// - So after a lost answer (no network, or a 5xx after the write) the data is loaded again and `landed`, made before
  ///   the request, decides. When that load fails too, the next same action on the wish loads and decides first.
  /// - A refusal loads too (the web does not): a wish answered meanwhile on the web leaves the screen.
  /// - After a lost answer the toast claims no notice (`quiet`), as 3a's „Ei saanud sisse“.
  Future<WishResult> _wishAction(
    Map<String, dynamic> r, {
    required String path,
    required Map<String, dynamic> body,
    required bool Function() Function() landedCheck,
    required String toast,
    required String quiet,
    required String fallbackKey,
    bool Function(Map<String, dynamic> w)? open,
    String? sheet,
  }) async {
    final id = '${r['id']}';
    final guard = '$path $id';
    if (!_begin(id)) return const WishResult(error: '');
    var reloadAfter = false;
    bool stillOpen() {
      final w = wish(id);
      if (w == null) return false;
      return open != null ? open(w) : w['status'] == 'requested';
    }

    try {
      String err(ApiResult a) => a.status == 401 ? '' : _errOf(a, fallbackKey);
      final sent = jsonEncode(body);
      final unsure = _unsureWish.remove(guard);
      if (unsure != null) {
        final l = await load(keepError: true);
        if (!l.ok) {
          if (l.status != 401) _unsureWish[guard] = unsure;
          return WishResult(error: err(l));
        }
        // The same thing sent again after a lost answer: when the first one landed, it is done. Anything else is new
        if (unsure.sent == sent && unsure.landed()) {
          _say(t(quiet));
          return const WishResult(ok: true);
        }
      }
      final landed = landedCheck();
      final res = await api.post(path, body);
      if (res.offline || res.status >= 500) {
        final l = await load(keepError: true);
        if (!l.ok && l.status != 401) _unsureWish[guard] = (sent: sent, landed: landed, sheet: sheet);
        if (l.ok && landed()) {
          _say(t(quiet));
          return const WishResult(ok: true);
        }
        // Out of the 100 newest that GET me gives: nothing more is sent from a screen that cannot see it
        if (l.ok && wish(id) == null) return const WishResult(gone: true);
        return WishResult(error: res.offline ? t('desk.netFail') : err(res));
      }
      if (res.status == 409 && res.data['code'] == 'CONFLICT') {
        return WishResult(conflicts: [for (final c in (res.data['conflicts'] as List?) ?? const []) if (c is Map<String, dynamic>) c]);
      }
      if (!res.ok) {
        final e = err(res);
        if (res.status == 401) return const WishResult();
        if ((await load(keepError: true)).ok && !stillOpen()) {
          _say(e);
          return WishResult(gone: true, error: e);
        }
        return WishResult(error: e);
      }
      _say(t(toast));
      reloadAfter = true;
      return const WishResult(ok: true);
    } finally {
      _end();
      // The screen closes on the action's own answer; the reload is not awaited, as the web's sheets
      if (reloadAfter) unawaited(load());
    }
  }

  /// „Kinnita“ (haldus.html:3610 confirmRequest). `price` is what is sent: the screen works it out with requestPriceSent
  /// from the home's terms as it opened, so terms that end while it is open never send the words „hinnas sees“.
  /// It landed when confirmedAt changed: a time change ends as completed, not confirmed (functions/haldus.js:2703).
  Future<WishResult> confirmRequest(
    Map<String, dynamic> r, {
    required String date,
    required String time,
    required int durationMin,
    required String price,
    required String message,
    required bool force,
  }) {
    final id = '${r['id']}';
    return _wishAction(
      r,
      path: '/api/haldus/requests/confirm',
      body: {
        'requestId': id,
        'date': date,
        'time': time,
        'durationMin': durationMin,
        'price': price,
        'message': message,
        'force': force,
      },
      landedCheck: () {
        final before = wish(id)?['confirmedAt'];
        return () {
          final now = wish(id)?['confirmedAt'];
          return now != null && now != before;
        };
      },
      toast: 'desk.confirmedToast',
      quiet: 'app.confirmedQuiet',
      fallbackKey: 'desk.actionFailed',
    );
  }

  /// „Paku teist aega“ (haldus.html:3644 sendProposal). `price` is the screen's requestPriceSent of the shown price.
  Future<WishResult> proposeRequest(
    Map<String, dynamic> r, {
    required String date,
    required String time,
    required String price,
    required String message,
    required bool force,
  }) {
    final id = '${r['id']}';
    bool offered() {
      final p = wish(id)?['proposal'];
      return p is Map && p['date'] == date && p['time'] == time;
    }

    return _wishAction(
      r,
      path: '/api/haldus/requests/propose',
      body: {
        'requestId': id,
        'date': date,
        'time': time,
        'price': price,
        'message': message,
        'force': force,
      },
      landedCheck: () {
        // The same day and time offered again shows only in the thread's new note
        final had = offered();
        final mine = _mine(id);
        return () => offered() && (!had || _mine(id) > mine);
      },
      toast: 'desk.proposedToast',
      quiet: 'app.proposedQuiet',
      fallbackKey: 'desk.actionFailed',
    );
  }

  /// The sheets' three: „Vasta“ (haldus.html:3657), „Kirjuta kliendile“ (3672) and „Ütle ära“ (3686). Null: done, the
  /// sheet closes. A text: the sheet's error line ('' shows none), and what was typed stays in the field.
  Future<String?> replyRequest(Map<String, dynamic> r, String text) =>
      _sheetAction(r, 'reply', {'message': text}, text, 'desk.replySent', 'app.replyQuiet');

  /// A cancelled wish or one gone from the list takes no more messages (functions/haldus.js requests/message)
  Future<String?> messageRequest(Map<String, dynamic> r, String text) => _sheetAction(
        r,
        'message',
        {'text': text},
        text,
        'desk.messageSent',
        'desk.messageSent',
        open: (w) => w['status'] != 'cancelled',
      );

  /// A reason landed when one more of her messages has its words; an empty reason when declinedAt changed. The status
  /// says nothing: a message from the family puts a declined wish back to requested (haldus.js:6742), and a decline on
  /// the web meanwhile would move declinedAt from the data the app had.
  Future<String?> declineRequest(Map<String, dynamic> r, String text) {
    final id = '${r['id']}';
    return _wishAction(
      r,
      path: '/api/haldus/requests/decline',
      body: {'requestId': id, 'message': text},
      landedCheck: () {
        if (text.trim().isNotEmpty) {
          final had = _mine(id, text);
          return () => _mine(id, text) > had;
        }
        final before = wish(id)?['declinedAt'];
        return () {
          final now = wish(id)?['declinedAt'];
          return now != null && now != before;
        };
      },
      toast: 'desk.sentToClient',
      quiet: 'app.declinedQuiet',
      fallbackKey: 'desk.sendFailed',
      sheet: sheetKey('decline', id),
    ).then(_sheetAnswer);
  }

  Future<String?> _sheetAction(
    Map<String, dynamic> r,
    String action,
    Map<String, dynamic> fields,
    String text,
    String toast,
    String quiet, {
    bool Function(Map<String, dynamic> w)? open,
  }) {
    final id = '${r['id']}';
    return _wishAction(
      r,
      path: '/api/haldus/requests/$action',
      body: {'requestId': id, ...fields},
      landedCheck: () {
        final had = _mine(id, text);
        return () => _mine(id, text) > had;
      },
      toast: toast,
      quiet: quiet,
      fallbackKey: 'desk.sendFailed',
      open: open,
      sheet: sheetKey(action, id),
    ).then(_sheetAnswer);
  }

  /// A wish gone meanwhile closes the sheet: its sentence is the toast
  static String? _sheetAnswer(WishResult w) => w.ok || w.gone ? null : w.error;

  // ---- Kalender: the visit form (plan lõik 4a) ----

  /// Visit saves whose answer was lost and could not be checked, by the visit: the home, day, clock and type of a new
  /// one, the visit, day, clock and length of a move. The check made before the request and its quiet toast. A good
  /// load keeps them, and a changed note, price, message, tick or `completed` is the same visit: the same save again must
  /// not add a second visit (a done one skips the server's overlap check, haldus.js:5046) or mail the client twice.
  final Map<String, ({bool Function() landed, String quiet})> _unsureVisits = {};

  /// The visits this app added and saw answered: never the lost one a later check looks for
  final Set<String> _ownAdded = {};

  /// The visit a 200 carries goes into the data at once: the next save's check must see it even when the reload after
  /// this one fails
  void _keep(Object? b) {
    final list = me['bookings'];
    if (b is! Map<String, dynamic> || list is! List) return;
    // A load already on its way read the server before this write: its answer would take the visit away again
    _seq++;
    final i = list.indexWhere((x) => x is Map && x['id'] == b['id']);
    if (i < 0) {
      list.add(b);
    } else {
      list[i] = b;
    }
    _changed();
  }

  /// „Salvesta“ of the visit form (haldus.html:2555 saveVisit): a new visit (POST /api/haldus/visits) or a new time
  /// (visits/reschedule, with `bookingId`).
  /// - Neither is guarded against a repeat: a second add is a second visit, and every move mails the client again. So a
  ///   lost answer (no network, or a 5xx after the write) loads the data and `landed`, made before the request, decides,
  ///   as with the wishes; when that load fails too, the next same save loads and decides first.
  /// - A past time is added as done (`completed`), with no notice; the server checks it again.
  /// - A move with the notice off says only that the time is changed: the web's „Klient sai teate“ would be untrue.
  Future<VisitSave> saveVisit({
    String? bookingId,
    String orderId = '',
    required String date,
    required String time,
    required int durationMin,
    String serviceId = '',
    String price = '',
    String note = '',
    String customerNote = '',
    bool force = false,
    bool notify = true,
  }) async {
    if (!_begin('visit')) return const VisitSave(error: '');
    var reloadAfter = false;
    try {
      final moves = bookingId != null;
      String err(ApiResult a) => a.status == 401 ? '' : _errOf(a, 'desk.actionFailed');
      // A day beyond what was loaded is loaded first, with the days next to it (a home in another zone): the check after
      // a lost answer needs the visits that were there
      if (_widen(shiftDateString(date, -1), shiftDateString(date, 1))) {
        final l = await load(keepError: true);
        if (!l.ok) return VisitSave(error: err(l));
      }
      final past = !moves && view.isPastStart(date, time);
      final path = moves ? '/api/haldus/visits/reschedule' : '/api/haldus/visits';
      final body = moves
          ? {'bookingId': bookingId, 'date': date, 'time': time, 'durationMin': durationMin, 'note': note, 'force': force, 'notify': notify}
          : {
              'orderId': orderId,
              'date': date,
              'time': time,
              'durationMin': durationMin,
              'serviceId': serviceId.isEmpty ? null : serviceId,
              'price': price,
              'note': note,
              'customerNote': customerNote,
              'force': force,
              'notify': notify,
              'completed': past,
            };
      final quiet = moves ? 'app.movedQuiet' : (past ? 'desk.visitAddedDone' : 'desk.visitAddedQuiet');
      final toast = moves
          ? (notify ? 'desk.visitMoved' : 'app.movedQuiet')
          : (past ? 'desk.visitAddedDone' : (notify ? 'desk.visitAdded' : 'desk.visitAddedQuiet'));
      final key = moves ? 'move $bookingId $date $time $durationMin' : 'add $orderId $date $time $serviceId';
      // A visit cancelled or gone meanwhile takes no new time: the form closes with a sentence, nothing more is sent
      VisitSave? gone() {
        if (!moves || view.visitIsLive(booking(bookingId) ?? const {})) return null;
        _say(t('app.visitGone'));
        return const VisitSave(gone: true);
      }

      final unsure = _unsureVisits.remove(key);
      if (unsure != null) {
        final l = await load(keepError: true);
        if (!l.ok) {
          if (l.status != 401) _unsureVisits[key] = unsure;
          return VisitSave(error: err(l));
        }
        final g = gone();
        if (g != null) return g;
        if (unsure.landed()) {
          _say(t(unsure.quiet));
          return const VisitSave(ok: true);
        }
      }
      final landed = moves ? _movedCheck(bookingId, durationMin) : _addedCheck(orderId, date, time, serviceId, durationMin);
      final res = await api.post(path, body);
      if (res.offline || res.status >= 500) {
        final l = await load(keepError: true);
        final g = l.ok ? gone() : null;
        if (g != null) return g;
        if (l.ok && landed()) {
          _say(t(quiet));
          return const VisitSave(ok: true);
        }
        if (!l.ok && l.status != 401) _unsureVisits[key] = (landed: landed, quiet: quiet);
        return VisitSave(error: res.offline ? t('desk.netFail') : err(res));
      }
      if (res.status == 409 && res.data['code'] == 'CONFLICT') {
        return VisitSave(conflicts: [for (final c in (res.data['conflicts'] as List?) ?? const []) if (c is Map<String, dynamic>) c]);
      }
      if (res.status == 409 && res.data['code'] == 'AWAY') return const VisitSave(away: true);
      if (!res.ok) return VisitSave(error: err(res));
      final saved = res.data['booking'];
      if (saved is Map && !moves) _ownAdded.add('${saved['id']}');
      // A later move answered: a check left from a lost move of this visit would compare with an older time
      if (moves) _unsureVisits.removeWhere((k, _) => k.startsWith('move $bookingId '));
      // The move's answer is the visit read before the write with the new start and end (haldus.js:2021): the old start
      // and the note are put in as the server wrote them, or the next lost move would compare with stale marks
      final was = moves ? booking(bookingId) : null;
      _keep(saved is Map<String, dynamic> && was != null ? {...saved, 'previousScheduledAt': was['scheduledAt'], 'note': note} : saved);
      _say(t(toast));
      reloadAfter = true;
      return const VisitSave(ok: true);
    } finally {
      _end();
      if (reloadAfter) unawaited(load());
    }
  }

  /// A new visit landed when the home has a live or done visit she added that was not there before and that this app did
  /// not see answered, of the same type and length, starting within 14 hours of the day and clock sent. The server reads
  /// the day and clock in the home's zone (haldus.js:5030), the form in the desk's, and zones are at most 14 hours apart;
  /// the same clock on the next day is another visit. An extra saved onto a clean with „Salvesta siiski“ is found by its
  /// new id.
  bool Function() _addedCheck(String orderId, String date, String time, String serviceId, int durationMin) {
    final had = {for (final b in view.bookings) '${b['id']}'};
    final at = zonedMoment(date, time, view.zone);
    return () {
      return view.bookings.any((b) {
        final s = toDate(b['scheduledAt']), e = toDate(b['endTime']);
        return !had.contains('${b['id']}') &&
            !_ownAdded.contains('${b['id']}') &&
            b['orderId'] == orderId &&
            b['source'] == 'provider' &&
            b['status'] != 'cancelled' &&
            '${b['serviceId'] ?? ''}' == serviceId &&
            s != null &&
            e != null &&
            at != null &&
            e.difference(s).inMinutes == durationMin &&
            s.difference(at).inMinutes.abs() < 14 * 60;
      });
    };
  }

  /// A move landed when the visit's start, end or previous start (written on every move, haldus.js:2003) differs from
  /// before the request and its length is the one sent. A change of length alone is not called moved before it lands.
  bool Function() _movedCheck(String bookingId, int durationMin) {
    String marks(Map? b) => '${b?['scheduledAt']} ${b?['endTime']} ${b?['previousScheduledAt']}';
    final before = marks(booking(bookingId));
    return () {
      final b = booking(bookingId);
      if (b == null) return false;
      final s = toDate(b['scheduledAt']), e = toDate(b['endTime']);
      return marks(b) != before && s != null && e != null && e.difference(s).inMinutes == durationMin;
    };
  }

  // ---- Kodud (osa 4b) ----

  /// „Saada rakenduse link uuesti“ (haldus.html:3559 resendPortal). The new link, or null; the toast says where it went
  /// or why not. The server makes a new link and mails it on every request, so a lost answer says netFail and sends
  /// nothing again by itself.
  Future<String?> resendPortal(Map<String, dynamic> c) async {
    if (!_begin('resend ${c['id']}')) return null;
    try {
      final r = await api.post('/api/haldus/customers/resend-portal', {'orderId': c['id']});
      if (!r.ok) {
        if (r.status != 401) _say(_errOf(r, 'desk.sendFailed'));
        return null;
      }
      _say(t('desk.linkResent', {'email': '${c['email'] ?? ''}'}));
      return '${r.data['inviteUrl'] ?? ''}';
    } finally {
      _end();
    }
  }

  // ---- Kodud: Lisa klient (plan osa 4c) ----

  /// Adds whose answer was lost, by e-mail: the homes the data held before the first send. The next add with that
  /// e-mail loads and decides by that picture before it sends: a load meanwhile would put the home in a newer picture,
  /// and the repeat would read the server's ALREADY_MINE as a client already there. A desk at her plan's cap would
  /// also get 402 and the plan letter for a client already in: the cap is checked before the repeat (haldus.js:3098).
  final Map<String, Set<String>> _unsureClients = {};

  /// „Lisa klient“ (haldus.html:3074 saveCustomer): POST /api/haldus/customers, then each ticked extra.
  /// - The server answers a repeat with ALREADY_MINE (a live home of hers with that e-mail). A 5xx can come after the
  ///   home is written (a Firestore error in production; in the emulator every mail throws, index.js:236). So a lost
  ///   answer loads and looks for a home with the e-mail that was not there before: that is the client added, said
  ///   without the link.
  /// - The extras go only to a home that exists: after the answer, or once the home is found.
  Future<ClientAdd> addClient(ClientForm f) async {
    if (!_begin('add-client')) return const ClientAdd();
    var reloadAfter = false;
    try {
      String err(ApiResult a) => a.status == 401 ? '' : _errOf(a, 'desk.saveFailed');
      // normalizeEmail (haldus-core.js:625): the ends trimmed, lower case
      final key = f.email.trim().toLowerCase();
      // Counted once, as the web's saveCustomer does: the extras' first dates
      final anchor = view.anchorOf(f);
      final unsure = _unsureClients[key];
      final had = unsure ?? {for (final c in view.customers) '${c['id']}'};
      // As the server's ALREADY_MINE: a live home of her own with the e-mail, never an ended one or another trade's
      String? found() => view.customers
          .where((c) =>
              !had.contains('${c['id']}') &&
              const ['paid', 'cancelling'].contains(c['status']) &&
              c['canEditHome'] == true &&
              '${c['email'] ?? ''}'.trim().toLowerCase() == key)
          .map((c) => '${c['id']}')
          .firstOrNull;
      Future<ClientAdd> landed(String id) async {
        _unsureClients.remove(key);
        final missed = await _addExtras(id, f, anchor);
        reloadAfter = true;
        final visits = [for (final b in view.bookings) if (b['orderId'] == id) b]
          ..sort((a, b) => '${a['scheduledAt']}'.compareTo('${b['scheduledAt']}'));
        // Only a visit the load found: the home can be written before its visits (syncSchedule after the order)
        return ClientAdd(
          done: ClientDone(name: f.name, email: f.email, when: visits.isEmpty ? '' : view.addedWhen(visits, f), missed: missed, unsure: true),
        );
      }

      if (unsure != null) {
        final l = await load(keepError: true);
        if (!l.ok) return ClientAdd(error: err(l));
        final id = found();
        if (id != null) return await landed(id);
      }
      final res = await api.post('/api/haldus/customers', view.customerBody(f));
      if (res.offline || res.status >= 500) {
        _unsureClients[key] = had;
        final l = await load(keepError: true);
        final id = l.ok ? found() : null;
        if (id != null) return await landed(id);
        return ClientAdd(error: res.offline ? t('desk.netFail') : err(res));
      }
      if (res.status == 409 && res.data['code'] == 'ALREADY_MINE') {
        final id = '${res.data['orderId'] ?? ''}';
        await load(keepError: true);
        // A home of hers the picture did not hold: an earlier add that landed after its check, or one from another device
        if (id.isNotEmpty && !had.contains(id)) return await landed(id);
        _unsureClients.remove(key);
        return ClientAdd(error: t('desk.clientMine'));
      }
      // 402, 429, 400 and EXISTING_ORDER say nothing of an earlier add still on its way: its picture stays
      if (res.status == 409 && res.data['code'] == 'EXISTING_ORDER') return const ClientAdd(existing: true);
      if (!res.ok) return ClientAdd(error: err(res));
      _unsureClients.remove(key);
      // The home and its visits go into the data at once: the list holds the client even when the reload fails
      final customer = res.data['customer'];
      final created = res.data['createdVisits'];
      _keepHome(customer);
      if (created is List) created.forEach(_keep);
      final id = customer is Map ? '${customer['id'] ?? ''}' : '';
      final missed = id.isEmpty ? false : await _addExtras(id, f, anchor);
      reloadAfter = true;
      return ClientAdd(
        done: ClientDone(
          name: f.name,
          email: f.email,
          when: view.addedWhen(created is List ? created : const [], f),
          inviteUrl: '${res.data['inviteUrl'] ?? ''}',
          welcomeSent: res.data['welcomeSent'] == true,
          missed: missed,
        ),
      );
    } finally {
      _end();
      if (reloadAfter) unawaited(load());
    }
  }

  /// A home a 200 carries goes into the data at once, as a visit does (_keep)
  void _keepHome(Object? c) {
    final list = me['customers'];
    if (c is! Map<String, dynamic> || list is! List || list.any((x) => x is Map && x['id'] == c['id'])) return;
    // As _keep: an older load's answer would take the home away again
    _seq++;
    list.add(c);
    _changed();
  }

  /// The ticked extras, one after another, each first due its interval after the first visit's day; any that fails
  /// makes the done view say so
  Future<bool> _addExtras(String orderId, ClientForm f, String anchor) async {
    var missed = false;
    for (final id in f.services) {
      final r = await api.post('/api/haldus/customers/maintenance', {
        'orderId': orderId,
        'action': 'add',
        'catalogId': id,
        'startsAt': view.addMonthsStr(anchor, view.intervalOf(id)),
      });
      if (!r.ok) missed = true;
    }
    return missed;
  }

  /// „Lõpeta koostöö“ after its dialog (haldus.html:3568 archiveCustomer). True: the home has ended and the card closes.
  /// The server ends the home of the one who added it, or takes a specialist who does not manage it off the home
  /// (haldus.js:4906): it leaves her list. A repeat mails no one, and on a home she has left it is a 404. So a lost
  /// answer, a 5xx and a 404 reload and look: the home ended or is gone, or the error is said.
  Future<bool> archiveCustomer(Map<String, dynamic> c) async {
    if (!_begin('end ${c['id']}')) return false;
    var reload = false;
    try {
      final r = await api.post('/api/haldus/customers/archive', {'orderId': c['id']});
      var ok = r.ok;
      if ((r.offline || r.status >= 500 || r.status == 404) && (await load()).ok) {
        final now = view.customers.where((x) => x['id'] == c['id']).firstOrNull;
        ok = now == null || now['status'] != 'paid';
      }
      if (!ok) {
        if (r.status != 401) _say(_errOf(r, 'desk.saveFailed'));
        return false;
      }
      _say(t('desk.clientEndedToast'));
      reload = r.ok;
      return true;
    } finally {
      _end();
      // The card closes with the answer; the list reloads behind it, as on the web
      if (reload) unawaited(load());
    }
  }

  // ---- Kodu kaart: graafik, kes saab teated, märkmed (plan osa 4d) ----

  /// A home's fields a 200 carries go into the data at once, as a visit does (_keep): the card says them even when the
  /// reload after the save fails
  void _patchHome(Object? id, Map<String, dynamic> fields) {
    final list = me['customers'];
    if (list is! List) return;
    final i = list.indexWhere((x) => x is Map && x['id'] == id);
    if (i < 0) return;
    // As _keep: an older load's answer would take the change away again. One on its way may bring what an action before
    // this one changed elsewhere (the visits an away period's removal brought back), so the action's end loads again.
    if (_loading > 0) _reloadAfter = true;
    _seq++;
    list[i] = {...list[i] as Map<String, dynamic>, ...fields};
    _changed();
  }

  /// Schedule saves whose answer was lost and not seen landed, by home: the schedule's updatedAt before the first of them
  /// and the rule sent last. Kept until a 200 or a load that finds the rule; a good reload alone does not end it, as the
  /// request may still be on its way.
  final Map<Object?, (Object?, Map<String, dynamic>)> _lostSchedule = {};

  /// The schedule `rule` landed: switched on, its updatedAt moved from `before` and the rule is the one sent; switched
  /// off, it is off. The server keeps the rule as sent (haldus-core.js sanitizeSchedule), so strings and an int compare.
  /// The price it keeps trimmed and cut to 60, and only where it is hers to set (placedPrice, the app's priceApplies).
  bool _scheduleLanded(Object? id, Object? before, Map<String, dynamic> rule) {
    final s = view.customer(id)?['schedule'];
    if (s is! Map) return false;
    if (rule['active'] == false) return s['active'] == false;
    var price = view.priceApplies({'orderId': id}, null) ? '${rule['price'] ?? ''}'.trim() : '';
    if (price.length > 60) price = price.substring(0, 60);
    return s['active'] != false &&
        s['updatedAt'] != before &&
        const ['frequency', 'anchorDate', 'time', 'durationMin'].every((k) => s[k] == rule[k]) &&
        '${s['price'] ?? ''}' == price;
  }

  static bool _off(Object? s) => !(s is Map && s['active'] != false);

  /// „Salvesta“ of Korduv graafik (haldus.html:3218 saveSchedule). Null: done, the screen goes back to the card and the
  /// toast says it. Otherwise the error line ('' when another action runs or the session ended).
  /// - Off stays off: nothing is posted, so no empty schedule is written and no toast speaks of a mail.
  /// - The server is not guarded against a repeat: it cancels the visits the first save made, makes them again and mails
  ///   the family a second time. So a lost answer (no network, or a 5xx) loads and looks (_scheduleLanded); a landed
  ///   save says the plain „Salvestatud“, as the counts of the answer are not known. A home added with a schedule has no
  ///   updatedAt (haldus.js:3124): null before, a time after.
  /// - A lost answer not seen landed is remembered: the next press loads first and sends nothing when that load fails,
  ///   or when the server holds what she sends since then (the same test as the lost one: a reopened form brings the
  ///   price as the server kept it). Only a landing seen ends it: a switch-off said saved on the old data keeps it, as
  ///   the switch-on may still land.
  Future<String?> saveSchedule(Map<String, dynamic> c, ScheduleForm f) async {
    final id = c['id'];
    // Off stays off; after a lost switch-on it is decided on the data the load below brings
    if (!f.active && _off(c['schedule']) && !_lostSchedule.containsKey(id)) return null;
    if (!_begin('schedule $id')) return '';
    var reload = false;
    final rule = f.toJson();
    try {
      final lost = _lostSchedule[id];
      if (lost != null) {
        final l = await load(keepError: true);
        if (!l.ok) return l.status == 401 ? '' : _errOf(l, 'desk.saveFailed');
        if (_scheduleLanded(id, lost.$1, lost.$2)) _lostSchedule.remove(id);
        // The server holds what she sends (switched off: it is off), so nothing goes out a second time
        if (_scheduleLanded(id, lost.$1, rule)) {
          _say(t('desk.saved'));
          return null;
        }
        // Off stays off on a home with no schedule
        if (!f.active && _off(view.customer(id)?['schedule'])) return null;
      }
      final now = view.customer(id)?['schedule'];
      final before = now is Map ? now['updatedAt'] : null;
      final r = await api.post('/api/haldus/schedule', {'orderId': id, 'schedule': rule, 'notify': true});
      if (r.ok) {
        _lostSchedule.remove(id);
        if (r.data['schedule'] is Map) _patchHome(id, {'schedule': r.data['schedule']});
        _say(view.scheduleSavedText(r.data));
        reload = true;
        return null;
      }
      if (r.offline || r.status >= 500) {
        _lostSchedule[id] = (before, rule);
        if ((await load(keepError: true)).ok && _scheduleLanded(id, before, rule)) {
          _lostSchedule.remove(id);
          _say(t('desk.saved'));
          return null;
        }
      }
      return r.status == 401 ? '' : _errOf(r, 'desk.saveFailed');
    } finally {
      _end();
      // Not awaited, as on the web: the screen goes back with the answer and the card reloads behind it
      if (reload) unawaited(load());
    }
  }

  /// „Salvesta“ of Kes saab teated (haldus.html:3539 saveContacts): the rows with a name or an e-mail
  Future<String?> saveContacts(Map<String, dynamic> c, List<ContactRow> rows) =>
      _saveHome(c, 'contacts', {'contacts': view.contactsBody(rows)});

  /// „Salvesta“ of Märkmed (haldus.html:3549 saveNotes); an empty text is saved too
  Future<String?> saveNotes(Map<String, dynamic> c, String notes) => _saveHome(c, 'notes', {'providerNotes': notes});

  /// POST /api/haldus/customers/update. The server writes the whole list or the text and mails no one, so a repeat is
  /// safe: a lost answer is said and the same press saves the same again.
  Future<String?> _saveHome(Map<String, dynamic> c, String what, Map<String, dynamic> body) async {
    if (!_begin('$what ${c['id']}')) return '';
    var reload = false;
    try {
      final r = await api.post('/api/haldus/customers/update', {'orderId': c['id'], ...body});
      if (!r.ok) return r.status == 401 ? '' : _errOf(r, 'desk.saveFailed');
      // Only the field sent: the reply is the home as the server keeps it, the notes hers (serializeCustomer)
      final got = r.data['customer'];
      if (got is Map) _patchHome(c['id'], {for (final k in body.keys) k: got[k]});
      _say(t('desk.saved'));
      reload = true;
      return null;
    } finally {
      _end();
      if (reload) unawaited(load());
    }
  }

  // ---------- Kodu rütm and Eemalolek (osa 4e) ----------

  /// Presses of Kodu rütm and Eemalolek whose answer was lost and not seen landed, by the press and its target (the row,
  /// the own row's name and rhythm, the period's dates): whether its work is on the home now. Kept until a 200 or a load
  /// that finds the work, as _lostSchedule: „Tehtud“ mails the family each time and an own row is added again.
  final Map<String, bool Function()> _lostPress = {};

  List<Map<String, dynamic>> _homeList(Object? id, String field) {
    final v = view.customer(id)?[field];
    return v is List ? [for (final x in v) if (x is Map<String, dynamic>) x] : const [];
  }

  Map<String, dynamic>? _row(Object? id, Object? itemId) => _homeList(id, 'maintenance').where((x) => x['id'] == itemId).firstOrNull;

  /// One button of Kodu rütm or Eemalolek, its own request. Null: done; otherwise the error line ('' when another action
  /// runs or the session ended). `busy` names the button for its word while it runs (the web's detail.busy); `lost` is
  /// the press and its target. A lost answer (no network, or a 5xx) loads and asks `landed`; one not seen landed makes the
  /// same press load first next time and send nothing when that load fails or finds the work. Then `quiet` is the toast,
  /// as the answer's counts are not known. A 400 or 404 loads in the background: the screen has no pull, and the family
  /// writes the same lists from the portal, so „juba nimekirjas“ or „Tööd ei leitud“ says the screen is old (as osa 3b).
  Future<String?> _press(
    Map<String, dynamic>? c,
    String busy,
    String lost,
    String path,
    Map<String, dynamic> body,
    bool Function() landed, {
    required void Function(Map<String, dynamic> data) ok,
    String? quiet,
    bool reload = false,
  }) async {
    // Konto's own lists (osa 5a) have no home: their key is „me“ and the body no orderId
    final id = c == null ? 'me' : c['id'];
    if (!_begin('$busy $id')) return '';
    final key = '$lost $id';
    var again = false;
    try {
      final before = _lostPress[key];
      if (before != null) {
        final l = await load(keepError: true);
        if (!l.ok) return l.status == 401 ? '' : _errOf(l, 'desk.saveFailed');
        if (before()) {
          _lostPress.remove(key);
          if (quiet != null) _say(quiet);
          return null;
        }
      }
      final r = await api.post(path, {if (c != null) 'orderId': id, ...body});
      if (r.ok) {
        _lostPress.remove(key);
        ok(r.data);
        again = reload;
        return null;
      }
      if (r.status == 400 || r.status == 404) again = true;
      if (r.offline || r.status >= 500) {
        _lostPress[key] = landed;
        if ((await load(keepError: true)).ok && landed()) {
          _lostPress.remove(key);
          if (quiet != null) _say(quiet);
          return null;
        }
      }
      return r.status == 401 ? '' : _errOf(r, 'desk.saveFailed');
    } finally {
      _end();
      // Not awaited, as Lisa visiit: the visits an away period moved come with it
      if (again) unawaited(load());
    }
  }

  /// POST /api/haldus/customers/maintenance (haldus.html maintAction): the answer's list goes on the home at once, and
  /// the page does not reload
  Future<String?> _rhythm(Map<String, dynamic> c, String busy, String lost, Map<String, dynamic> body, bool Function() landed,
          {String? quiet}) =>
      _press(c, busy, lost, '/api/haldus/customers/maintenance', body, landed, quiet: quiet, ok: (d) {
        if (d['maintenance'] is List) _patchHome(c['id'], {'maintenance': d['maintenance']});
        if (body['action'] == 'done') _say(view.rhythmDoneText(d));
      });

  /// „Tehtud täna“: the row's last time is today. Landed when it is no longer what it was (the server dates it in the
  /// home's zone) or is today already. A load that finds it ends the memory, so the button on a later day sends.
  Future<String?> rhythmDone(Map<String, dynamic> c, Map<String, dynamic> it) {
    final was = it['lastDoneAt'];
    final at = view.todayStr;
    return _rhythm(c, 'done:${it['id']}', 'done:${it['id']}', {'action': 'done', 'itemId': it['id']}, () {
      final x = _row(c['id'], it['id']);
      return x != null && (x['lastDoneAt'] != was || x['lastDoneAt'] == at);
    }, quiet: t('desk.rhythmDone'));
  }

  /// „Klient teeb ise“ or „Teen mina“: the row changes hands
  Future<String?> rhythmSwitch(Map<String, dynamic> c, Map<String, dynamic> it) {
    final to = it['doneBy'] == 'provider' ? 'home' : 'provider';
    return _rhythm(c, 'update:${it['id']}', 'update:${it['id']}:$to', {'action': 'update', 'itemId': it['id'], 'doneBy': to},
        () => _row(c['id'], it['id'])?['doneBy'] == to);
  }

  /// A row's „Eemalda“, after the screen asked. A home that left the list says nothing of its rows.
  Future<String?> rhythmRemove(Map<String, dynamic> c, Map<String, dynamic> it) =>
      _rhythm(c, 'remove:${it['id']}', 'remove:${it['id']}', {'action': 'remove', 'itemId': it['id']},
          () => view.customer(c['id']) != null && _row(c['id'], it['id']) == null);

  /// A catalogue chip: the job comes on the list as hers
  Future<String?> rhythmAdd(Map<String, dynamic> c, Map<String, dynamic> m) =>
      _rhythm(c, 'add:${m['id']}', 'add:${m['id']}', {'action': 'add', 'catalogId': m['id']},
          () => _homeList(c['id'], 'maintenance').any((x) => x['catalogId'] == m['id']));

  /// „Lisa“ of an own row; its name empties when it is on the list. The server keeps the name trimmed to 80, so a
  /// landed one is a row of that name and rhythm more than there was.
  Future<String?> rhythmAddOwn(Map<String, dynamic> c, MaintForm f) async {
    var name = f.name.trim();
    if (name.length > 80) name = name.substring(0, 80);
    final every = f.intervalMonths;
    int same() => _homeList(c['id'], 'maintenance').where((x) => x['catalogId'] == null && x['name'] == name && x['intervalMonths'] == every).length;
    final had = same();
    final r = await _rhythm(c, 'add:own', 'add:own:$every:$name', {'action': 'add', 'name': f.name, 'intervalMonths': every}, () => same() > had);
    if (r == null) f.name = '';
    return r;
  }

  /// Eemalolek „Salvesta“ (haldus.html addCustomerAway): the period goes on the home at once in the order of its start,
  /// the form empties, and a load brings the visits it cancelled
  Future<String?> addAway(Map<String, dynamic> c, AwayForm f) async {
    final id = c['id'];
    final from = f.from, to = f.to.isEmpty ? f.from : f.to;
    final had = {for (final p in _homeList(id, 'awayPeriods')) p['id']};
    final r = await _press(c, 'away:add', 'away:add:$from:$to', '/api/haldus/customers/away', {'from': from, 'to': to, 'note': f.note},
        () => _homeList(id, 'awayPeriods').any((p) => p['from'] == from && p['to'] == to && !had.contains(p['id'])),
        quiet: t('desk.saved'), reload: true, ok: (d) {
      // The visits it cancelled leave Tööd and Kalender at once, also when the load after it fails: the answer holds them
      // as they were before (haldus.js:2118), so only their status changes here
      final gone = {for (final b in d['cancelled'] is List ? d['cancelled'] as List : const []) if (b is Map) b['id']};
      final list = me['bookings'];
      if (gone.isNotEmpty && list is List) {
        for (var i = 0; i < list.length; i++) {
          final b = list[i];
          if (b is Map<String, dynamic> && gone.contains(b['id'])) list[i] = {...b, 'status': 'cancelled'};
        }
      }
      if (d['period'] is Map) {
        final all = [..._homeList(id, 'awayPeriods'), d['period'] as Map<String, dynamic>]..sort((a, b) => '${a['from']}'.compareTo('${b['from']}'));
        _patchHome(id, {'awayPeriods': all});
      }
      _say(view.awaySavedText(d));
    });
    if (r == null) {
      f
        ..from = ''
        ..to = ''
        ..note = '';
    }
    return r;
  }

  /// A period's „Eemalda“, after the screen asked (haldus.html removeCustomerAway). The answer's awayPeriods holds the
  /// ended ones too, so the period is taken off the home here and the load brings the rest. A lost one that landed says
  /// nothing: the period is gone, and „Salvestatud“ would be wrong for a removal.
  Future<String?> removeAway(Map<String, dynamic> c, Map<String, dynamic> p) {
    final id = c['id'];
    return _press(c, 'away:${p['id']}', 'away:${p['id']}', '/api/haldus/customers/away/remove', {'periodId': p['id']},
        () => view.customer(id) != null && !_homeList(id, 'awayPeriods').any((x) => x['id'] == p['id']),
        reload: true, ok: (d) {
      _patchHome(id, {'awayPeriods': [for (final x in _homeList(id, 'awayPeriods')) if (x['id'] != p['id']) x]});
      _say(view.awayRemovedText(d));
    });
  }

  // ---------- Konto: Tööaeg, Eemalolek and Minu andmed (osa 5a) ----------

  /// The desk's own fields a 200 carries go on the provider at once, as _patchHome does on a home
  void _patchProvider(Map<String, dynamic> fields) {
    final p = me['provider'];
    if (p is! Map<String, dynamic>) return;
    if (_loading > 0) _reloadAfter = true;
    _seq++;
    me['provider'] = {...p, ...fields};
    _changed();
  }

  /// Tööaeg „Salvesta“ (haldus.html saveAvailability): the whole availability, the answer's on the desk at once and no
  /// load, as the web. It writes the same over and mails no one, so a lost answer is said, loads (_saveFailed), and the
  /// same press sends again.
  /// The services' fields come from the last load, not from the form's opening: a price changed on the web meanwhile
  /// stays (plan osa 5a, Veebist erineb).
  Future<String?> saveWork(AvailForm f) async {
    if (!_begin('work me')) return '';
    try {
      final latest = AvailForm.from(view.provider?['availability']).body();
      final r = await api.post('/api/haldus/availability', {...f.body(), for (final k in AvailForm.serviceKeys) k: latest[k]});
      if (!r.ok) return _saveFailed(r);
      if (r.data['availability'] is Map<String, dynamic>) _patchProvider({'availability': r.data['availability']});
      _say(t('desk.saved'));
      return null;
    } finally {
      _end();
    }
  }

  /// A failed Tööaeg or Teenused save, or an invoice's mark. A lost answer (no network, 5xx, the time limit) may have
  /// saved: the load after it brings what the server holds, or the other of Tööaeg and Teenused would send this one's
  /// old fields back (plan osa 5b), and Kuu kokkuvõte shows the mark that landed (5c). The open form stays as typed. A
  /// 4xx saved nothing, and 401 has ended the session.
  String _saveFailed(ApiResult r) {
    if (r.status == 401) return '';
    if (r.offline || r.status >= 500) _reloadAfter = true;
    return _errOf(r, 'desk.saveFailed');
  }

  /// Teenused ja hinnad „Salvesta“ (haldus.html saveAvailability, osa 5b): the form's four price fields and the rest as
  /// the last load has them, so working hours saved elsewhere meanwhile stay. As Tööaeg: the answer's on the desk at once
  /// with no load; a lost answer is said and then loads (_saveFailed). The same press again only writes the same and mails
  /// no one.
  /// [say] false: the price step closes on its own and says nothing (haldus.html:3489)
  Future<String?> saveServices(AvailForm f, {bool say = true}) async {
    if (!_begin('services me')) return '';
    try {
      final mine = f.body();
      final r = await api.post('/api/haldus/availability', {
        ...AvailForm.from(view.provider?['availability']).body(),
        for (final k in AvailForm.priceKeys) k: mine[k],
      });
      if (!r.ok) return _saveFailed(r);
      if (r.data['availability'] is Map<String, dynamic>) _patchProvider({'availability': r.data['availability']});
      if (say) _say(t('desk.saved'));
      return null;
    } finally {
      _end();
    }
  }

  /// Minu andmed „Salvesta“ (haldus.html saveProfile): the form, then a load, as the web. It mails no one. What was sent
  /// goes on the desk at once: if the load fails, the form reopens with the saved values, not the old ones, and a later
  /// save does not write the old name back (the web keeps its form until a load succeeds).
  Future<String?> saveProfile(ProfileForm f) async {
    if (!_begin('profile me')) return '';
    var reload = false;
    try {
      final sent = f.toJson();
      final r = await api.post('/api/haldus/profile', sent);
      if (!r.ok) return r.status == 401 ? '' : _errOf(r, 'desk.saveFailed');
      // As the server keeps them (haldus.js POST profile): trimmed, the e-mail in small letters, none: the sign-in one
      final notify = '${sent['notifyEmail']}'.trim().toLowerCase();
      _patchProvider({
        for (final k in ['name', 'businessName', 'phone', 'city']) k: '${sent[k]}'.trim(),
        'services': sent['services'],
        'notifyEmail': notify.isEmpty ? (view.provider?['email']) : notify,
      });
      _say(t('desk.saved'));
      reload = true;
      return null;
    } finally {
      _end();
      if (reload) unawaited(load());
    }
  }

  /// What the last „Märgi eemalolek“ that saved says under its form. The web's awaySaved tells her the families were
  /// mailed: only an answer that counts a moved visit knows that (haldus.js applyProviderAway mails those homes), so
  /// nothing moved or a lost answer says „Salvestatud“, as osa 4e (plan osa 5a, küsimus Markole 1).
  String myAwaySaid = '';

  /// „Märgi eemalolek“ (haldus.html saveProviderAway). The server moves the visits in the period and mails each family
  /// whose visit moved, so a lost answer loads and looks for a period of these dates that was not there, as osa 4e.
  /// The answer holds only counts: the period and the moved visits come with the load.
  Future<String?> addMyAway(AwayForm f) async {
    final from = f.from, to = f.to.isEmpty ? f.from : f.to;
    final had = {for (final p in view.myAwayPeriods) p['id']};
    var moved = false;
    final r = await _press(null, 'myaway:add', 'myaway:add:$from:$to', '/api/haldus/away', {'from': from, 'to': to},
        () => view.myAwayPeriods.any((p) => p['from'] == from && p['to'] == to && !had.contains(p['id'])),
        reload: true, ok: (d) => moved = d['moved'] is num && (d['moved'] as num) > 0);
    if (r == null) {
      myAwaySaid = t(moved ? 'desk.awaySaved' : 'desk.saved');
      f
        ..from = ''
        ..to = '';
    }
    return r;
  }

  /// A period's „Eemalda“ (haldus.html removeProviderAway), with no question, as the web. The period leaves her own list
  /// at once: the answer's list is cut by Tallinn's day (haldus.js liveAway gets no zone), so in Madrid at 23:30 it would
  /// hide a period that ends today. The visits it moved stay where they are.
  Future<String?> removeMyAway(Map<String, dynamic> p) =>
      _press(null, 'myaway:${p['id']}', 'myaway:${p['id']}', '/api/haldus/away/remove', {'periodId': p['id']},
          () => !view.myAwayPeriods.any((x) => x['id'] == p['id']),
          quiet: t('desk.awayRemovedProvider'), reload: true, ok: (_) {
        _patchProvider({'awayPeriods': [for (final x in view.myAwayPeriods) if (x['id'] != p['id']) x]});
        _say(t('desk.awayRemovedProvider'));
      });

  // ---------- Konto: Kuu kokkuvõte, Teenitud and Pakett (osa 5c) ----------

  /// Teenitud (haldus.html loadEarned): money paid in the app. None until the first answer, 0 when it does not come
  int? earnedCents;

  /// Pakett's paid invoices (loadInvoices): a refused load keeps the list
  List<Map<String, dynamic>> invoices = const [];

  int _moneySeq = 0;

  /// Konto opened from the header (haldus.html:1994): both reads at once and with no lock, as they only read. Neither
  /// says an error, as on the web, and an older answer never overwrites a newer one. The web reads them on every return
  /// to Konto; the app on its opening only (plan osa 5c, Veebist erineb).
  Future<void> loadMoney() async {
    final seq = ++_moneySeq;
    final rs = await Future.wait([api.get('/api/haldus/earned'), api.get('/api/haldus/billing/invoices')]);
    if (seq != _moneySeq) return;
    final earned = rs[0], paid = rs[1];
    // Number(d.cents) || 0 on an answer; 0 when none came or it was no JSON (Hosting's error page: the web's res.json()
    // throws into its catch); a refusal with the server's JSON keeps what was there
    if (earned.ok) {
      earnedCents = earned.data['cents'] is num ? (earned.data['cents'] as num).round() : 0;
    } else if (earned.offline || earned.data.isEmpty) {
      earnedCents = 0;
    }
    if (paid.ok) invoices = [for (final x in (paid.data['invoices'] as List?) ?? const []) if (x is Map<String, dynamic>) x];
    notifyListeners();
  }

  /// „Märgi arve saadetuks“ (haldus.html toggleInvoiceSent): `invoiced: true`, so a second press writes the same where
  /// the web's toggle takes the mark off (plan osa 5c, Veebist erineb). The answer's marks go on the desk at once; a
  /// failure is a toast, as on the web, and a lost answer loads (_saveFailed). No one is mailed.
  /// The lock is more than the screen's: the server writes the whole invoicedMonths from its own read, with no
  /// transaction, so two marks sent at once would keep one.
  Future<void> markInvoiced(String month, String orderId) async {
    if (month.isEmpty || orderId.isEmpty || !_begin('invoice:$month:$orderId')) return;
    try {
      final r = await api.post('/api/haldus/invoices/mark', {'month': month, 'orderId': orderId, 'invoiced': true});
      if (!r.ok) {
        final text = _saveFailed(r);
        if (text.isNotEmpty) _say(text);
        return;
      }
      if (r.data['invoicedMonths'] is Map<String, dynamic>) _patchProvider({'invoicedMonths': r.data['invoicedMonths']});
    } finally {
      _end();
    }
  }

  /// The first sign-in after a cleaner's signup: DeskShell opens Pane hinnad paika once and lowers this (plan osa 5e)
  bool pricingStep = false;

  /// Konto → Kustuta konto (plan osa 5d). A deletion whose answer was lost: the next 401, from any call, is the
  /// session the server ended with the account (AppState). A good load does not end it: the server spends the code
  /// first and ends the sessions only after Stripe, the homes and the visits. Leaving the screen ends it.
  bool deleteUnsure = false;

  /// „Saada kinnituskood“ (haldus.html askDeleteCode). Within a minute of the last code the server answers the same
  /// and sends nothing, so a second press after a lost answer mails no one.
  Future<ApiResult?> askDeleteCode() async {
    if (!_begin('delete code')) return null;
    try {
      return await api.post('/api/haldus/account/delete-code');
    } finally {
      _end();
    }
  }

  /// „Kustuta lõplikult“ (haldus.html deleteAccount). A wrong code's 401 keeps the session (Api.postCode). After 200
  /// nothing loads: the server has ended the session, and a load's 401 would come before the sign-in screen's line.
  /// A lost answer (no network, the time limit, a 5xx with no sentence of the server's) may have deleted: the flag
  /// goes up before the load, so that load's 401 is read as the deletion; its 200 leaves the error line and the flag
  /// (DeleteScreen.dispose ends it). The load answers inside the lock: back waits for it, so leaving the screen
  /// cannot end the doubt first. The code is gone on the server after one deletion, so a second press deletes
  /// nothing twice.
  Future<ApiResult?> deleteAccount(String code) async {
    if (!_begin('delete')) return null;
    try {
      final r = await api.postCode('/api/haldus/account/delete', {'code': code.trim()});
      if (r.ok) {
        _reloadAfter = false;
      } else if (r.offline || (r.status >= 500 && r.data['error'] is! Map)) {
        deleteUnsure = true;
        _reloadAfter = false;
        await load(keepError: true);
      }
      return r;
    } finally {
      _end();
    }
  }

  @override
  void dispose() {
    pause();
    super.dispose();
  }
}

/// A message as functions/haldus.js keeps it: trimmed, its first 1500 UTF-16 units, trimmed again (appendRequestMessage)
String serverText(String text) {
  final t = text.trim();
  return (t.length > 1500 ? t.substring(0, 1500) : t).trim();
}

/// A wish action's answer:
/// - ok: done;
/// - conflicts: the visits the time overlaps (409 CONFLICT), sent again with „siiski“;
/// - gone: the wish was answered or cancelled meanwhile, the screen goes back to Soovid;
/// - error: the error line ('' when there is nothing to say: another action runs, or the session ended).
class WishResult {
  const WishResult({this.ok = false, this.conflicts = const [], this.error = '', this.gone = false});
  final bool ok;
  final List<Map<String, dynamic>> conflicts;
  final String error;
  final bool gone;
}

/// The visit form's answer:
/// - ok: done, the form closes;
/// - conflicts: the visits the time overlaps (409 CONFLICT), saved again with „Salvesta siiski“;
/// - away: the client is away that day (409 AWAY), saved again with „Salvesta siiski“;
/// - gone: after a lost answer the visit is cancelled or out of the list, the form closes;
/// - error: the error line ('' when there is nothing to say: another action runs, or the session ended).
class VisitSave {
  const VisitSave({this.ok = false, this.conflicts = const [], this.away = false, this.error = '', this.gone = false});
  final bool ok;
  final bool gone;
  final List<Map<String, dynamic>> conflicts;
  final bool away;
  final String error;
}
