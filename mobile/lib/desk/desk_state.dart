import 'dart:async';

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

  @override
  void dispose() {
    pause();
    super.dispose();
  }
}
