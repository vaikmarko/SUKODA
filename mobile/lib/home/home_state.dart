import 'package:flutter/foundation.dart';

import '../api.dart';
import '../desk/today.dart' show Tr;
import 'kodu.dart';

/// The home's data (plan osa 6a): GET /api/me and GET /api/me/extras only in memory, as minu.html's loadProfile and
/// loadExtras. AppState keeps the sign-in and the language.
class HomeState extends ChangeNotifier {
  HomeState({required this.api, required this.lang, required this.t, required this.me, DateTime Function()? clock})
    : clock = clock ?? DateTime.now {
    _loadedAt = this.clock();
  }

  final Api api;
  final String Function() lang;
  final Tr t;
  final DateTime Function() clock;

  /// GET /api/me, which AppState loaded before the home was drawn
  Map<String, dynamic> me;

  /// GET /api/me/extras in the language it was asked in; null until the first answer, as the web's extrasLoaded false.
  /// A later failed load keeps the last answer, as the web's loadExtras does.
  Map<String, dynamic>? extras;

  /// The first extras load failed: the web keeps „Vaatan, mis sind ootab“ for ever; the app says so and offers to try
  /// again (plan osa 6a)
  String extrasError = '';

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

  /// An extras load runs: „Proovi uuesti“ rests, and the line it answers stays until the answer
  bool get extrasLoading => _extrasRun != null;

  Future<void> _runExtras() async {
    try {
      do {
        _extrasAgain = false;
        final r = await api.get('/api/me/extras?lang=${Uri.encodeQueryComponent(lang())}');
        if (r.ok) {
          extras = r.data;
          extrasError = '';
        } else if (r.status != 401 && extras == null) {
          // A 401 has already signed out through Api.onUnauthorized
          extrasError = r.offline ? t('shell.netFail') : t('app.loadFail');
        }
        _changed();
      } while (_extrasAgain);
    } finally {
      _extrasRun = null;
      notifyListeners();
    }
  }

  /// „Kontrolli uuesti“ (`asked`) and a return from the background: both answers again (the web's loadProfile). A failed
  /// GET /api/me keeps what is on the screen; the button says why, the background load says nothing. Every GET /api/me
  /// renews the home's session on the server (haldus.findHomeSession).
  Future<void> reload({bool asked = false}) async {
    final seq = ++_meSeq;
    // A return from the background that takes over a pressed check answers for it
    final speak = asked || checking;
    if (asked) {
      checking = true;
      checkError = '';
      notifyListeners();
    }
    try {
      final r = await api.get('/api/me');
      if (seq != _meSeq) return;
      if (r.ok) {
        me = r.data;
        _loadedAt = clock();
        checkError = '';
      } else if (speak && r.status != 401) {
        // The web only logs it (minu.html loadProfile); a button that greys and comes back has not said whether it checked.
        // The key, so the line follows a change of language
        checkError = r.offline ? 'shell.netFail' : 'app.loadFail';
      }
      _changed();
      await loadExtras();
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

  /// Back from the background: the clock at once, the data at most once a minute, as the desk
  Future<void> resumed() async {
    _changed();
    final at = _loadedAt;
    if (at == null || clock().difference(at) >= const Duration(minutes: 1)) await reload();
  }
}
