import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../api.dart';
import '../dates.dart';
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
  /// 35 days back.
  String get _mePath {
    final today = view.todayStr;
    return '/api/haldus/me?from=${shiftDateString(today, -70)}&to=${shiftDateString(today, 100)}';
  }

  /// The first load (AppState shows the failed screen when it fails) and every reload. An older answer never
  /// overwrites a newer one; a failed reload keeps the day and the door code on the screen.
  Future<ApiResult> load({bool keepError = false}) async {
    final seq = ++_seq;
    // The web's loadData clears globalError when it starts: an action that fails during a reload keeps its line
    if (!keepError) error = '';
    final r = await api.get(_mePath);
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
          _say(t('app.noEntryMoved'));
          return true;
        }
      }
      final r = await api.post('/api/haldus/visits/missed', {'bookingId': id});
      if (r.offline || r.status >= 500) {
        // The answer was lost, or broke after the move and the mail: the toast claims no mail either way
        if (!(await load()).ok) _unsure[id] = at;
        if (!movedNow()) {
          error = r.offline ? t('desk.netFail') : _errOf(r, 'desk.saveFailed');
          return false;
        }
        _say(t('app.noEntryMoved'));
        return true;
      }
      if (!r.ok) {
        if (r.status != 401) error = _errOf(r, 'desk.saveFailed');
        return false;
      }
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
