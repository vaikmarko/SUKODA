import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'session.dart';

/// What the app needs of Firebase Messaging; the tests put a fake in its place
abstract class Messaging {
  /// The system's answer now: allowed, refused, or null when it has not asked on this phone
  Future<bool?> allowed();

  /// The system's own question; at once the answer where it was asked before, or on Android 12 and older
  Future<bool> ask();

  /// Whether this phone's system has such a question: Android has it from 13 on
  Future<bool> asks();

  /// This app's page of the phone's settings
  Future<void> openSettings();

  /// This phone's address for notices, or null when the system gives none yet
  Future<String?> token();
  Future<void> deleteToken();
  Stream<String> get onToken;

  /// A notice came while the app is open
  Stream<void> get onNotice;

  /// `data.url` of a notice the person tapped: the one that started the app, then each later one
  Future<String?> firstTap();
  Stream<String> get onTap;
}

/// The values of the Firebase apps come with --dart-define at build time (plan osa 8c), never from the repository.
/// Without them (tests, a pull request's build) the app has no notices and shows no card.
class FirebaseNotices implements Messaging {
  FirebaseNotices._();

  static const _sender = String.fromEnvironment('FCM_SENDER_ID');
  static const _project = String.fromEnvironment('FCM_PROJECT_ID');
  static const _androidApp = String.fromEnvironment('FCM_APP_ID_ANDROID');
  static const _androidKey = String.fromEnvironment('FCM_API_KEY_ANDROID');
  static const _iosApp = String.fromEnvironment('FCM_APP_ID_IOS');
  static const _iosKey = String.fromEnvironment('FCM_API_KEY_IOS');

  static Future<Messaging?> open() async {
    final ios = defaultTargetPlatform == TargetPlatform.iOS;
    final app = ios ? _iosApp : _androidApp, key = ios ? _iosKey : _androidKey;
    if ([_sender, _project, app, key].any((v) => v.isEmpty)) return null;
    try {
      await Firebase.initializeApp(
        options: FirebaseOptions(apiKey: key, appId: app, messagingSenderId: _sender, projectId: _project, iosBundleId: ios ? 'ee.sukoda.app' : null),
      );
      return FirebaseNotices._();
    } catch (e) {
      // A phone without Google Play services: the app works without notices
      debugPrint('notices off: $e');
      return null;
    }
  }

  FirebaseMessaging get _fm => FirebaseMessaging.instance;

  static bool _yes(NotificationSettings s) =>
      s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;

  @override
  Future<bool?> allowed() async {
    final s = await _fm.getNotificationSettings();
    return s.authorizationStatus == AuthorizationStatus.notDetermined ? null : _yes(s);
  }

  @override
  Future<bool> ask() async => _yes(await _fm.requestPermission());

  static const _phone = MethodChannel('sukoda/notices');

  @override
  Future<bool> asks() async => defaultTargetPlatform == TargetPlatform.iOS || await _phone.invokeMethod<bool>('asks') == true;

  @override
  Future<void> openSettings() async => defaultTargetPlatform == TargetPlatform.iOS
      // UIApplication.openSettingsURLString
      ? await launchUrl(Uri.parse('app-settings:'))
      // MainActivity.kt
      : await _phone.invokeMethod<void>('open');

  /// Off in AndroidManifest.xml and Info.plist until the person allows. On iOS this also asks Apple for the phone's
  /// address, which comes a moment after each start and without which the token can be neither asked nor deleted.
  Future<bool> _ready() async {
    await _fm.setAutoInitEnabled(true);
    if (defaultTargetPlatform != TargetPlatform.iOS) return true;
    for (var i = 0; await _fm.getAPNSToken() == null; i++) {
      if (i == 10) return false;
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    return true;
  }

  @override
  Future<String?> token() async {
    if (!await _ready()) return null;
    // The installation-id API that replaces it needs the server's sends moved over first
    // ignore: deprecated_member_use
    return _fm.getToken();
  }

  @override
  Future<void> deleteToken() async {
    if (!await _ready()) throw StateError('no address from Apple yet');
    // ignore: deprecated_member_use
    await _fm.deleteToken();
    // After the deletion: with it off, iOS withholds the address the deletion needs
    await _fm.setAutoInitEnabled(false);
  }

  @override
  // ignore: deprecated_member_use
  Stream<String> get onToken => _fm.onTokenRefresh;

  @override
  Stream<void> get onNotice => FirebaseMessaging.onMessage;

  static String _url(RemoteMessage m) => '${m.data['url'] ?? ''}';

  @override
  Future<String?> firstTap() async {
    final m = await _fm.getInitialMessage();
    return m == null ? null : _url(m);
  }

  @override
  Stream<String> get onTap => FirebaseMessaging.onMessageOpenedApp.map(_url);
}

/// Where a tapped notice leads: the desk's tab, or the home's wish
typedef LinkTarget = ({bool desk, int tab, String request});

/// The links functions/haldus.js puts into notices: /haldus?tab=today|requests|customers and `/minu?request=…`.
/// Null: any other link, which opens the app as it is.
LinkTarget? linkTarget(String url) {
  final uri = Uri.tryParse(url);
  if (uri == null) return null;
  final q = uri.queryParameters;
  return switch (uri.path) {
    '/haldus' => (desk: true, tab: switch (q['tab']) { 'requests' => 1, 'customers' => 2, _ => 0 }, request: ''),
    '/minu' => (desk: false, tab: (q['request'] ?? '').isEmpty ? 0 : 1, request: q['request'] ?? ''),
    _ => null,
  };
}

/// This phone's notices (plan osa 8c): the consent of each view, the phone on the signed-in account's list, and off it
/// when the session ends. The work on the token runs one at a time, so a late deletion cannot take a new session's.
class Push extends ChangeNotifier {
  Push({required this.messaging, required this.api, required this.prefs}) {
    messaging.onToken.listen((token) {
      unawaited(_run(() async {
        // The first token is told here too
        if (token == prefs.getString(tokenKey) || prefs.getString(tokenKey) == null) return;
        _synced = null;
        await _register();
      }));
    });
  }

  final Messaging messaging;
  final Api api;
  final Prefs prefs;

  static const tokenKey = 'sukoda_push_token';

  /// A deletion that has not gone through: a sign-out without a connection must not leave the next person this
  /// phone's old notices
  static const dropKey = 'sukoda_push_drop';

  /// The view's answer to the card: `on`, `no` (refused in the system's question) or `later`
  static String askedKey(bool desk) => 'sukoda_push_asked_${desk ? 'desk' : 'home'}';

  bool? _desk;

  /// The session this phone is registered for
  String? _synced;

  /// The address the server has or is getting: „Logi välja“ names it
  String? get token => prefs.getString(tokenKey);

  Future<void> _queue = Future.value();
  Future<void> _run(Future<void> Function() job) => _queue = _queue.then((_) => job()).catchError((Object e) {
        // No Play services, no connection, no answer from Apple: tried again on the next return or start
        debugPrint('notices: $e');
      });

  bool unanswered({required bool desk}) => prefs.getString(askedKey(desk)) == null;

  Future<void> later({required bool desk}) => prefs.setString(askedKey(desk), 'later');

  /// „Luba teavitused“: the system's question, then the phone goes on the list
  Future<void> allow({required bool desk}) async {
    var yes = false;
    try {
      yes = await messaging.ask();
    } catch (e) {
      debugPrint('notices: $e');
    }
    await prefs.setString(askedKey(desk), yes ? 'on' : 'no');
    // Not awaited: the card is answered, the phone's address may take seconds
    if (yes) unawaited(signedIn(desk: desk));
  }

  Future<bool?> _allowed() async {
    try {
      return await messaging.allowed();
    } catch (e) {
      debugPrint('notices: $e');
      return false;
    }
  }

  /// Whether this view's notices come to this phone: the same answers as [_register] goes by
  Future<bool> on({required bool desk}) async =>
      await _allowed() == true && const ['on', 'no'].contains(prefs.getString(askedKey(desk)));

  /// Konto's row pressed. Where they are on, or the system answers no without asking the person, only the phone's
  /// settings can change it. Android asks a second time after one refusal, iOS never.
  Future<void> change({required bool desk}) async {
    final refused = await _allowed() == false &&
        (api.platform == 'ios' || prefs.getString(askedKey(desk)) == 'no' || !await messaging.asks().catchError((Object _) => true));
    if (!await on(desk: desk)) {
      await allow(desk: desk);
      if (!refused || await _allowed() == true) return;
    }
    try {
      await messaging.openSettings();
    } catch (e) {
      debugPrint('notices: $e');
    }
  }

  /// A desk or a home is open: at sign-in, at every start and on a return from the background
  Future<void> signedIn({required bool desk}) {
    _desk = desk;
    return _run(_register);
  }

  Future<void> _register() async {
    final bearer = api.token, desk = _desk;
    if (bearer == null || desk == null || _synced == bearer) return;
    // First, whatever this view's answer is: the token may still be on the list of the account before
    if (prefs.getString(dropKey) != null) await _drop();
    var asked = prefs.getString(askedKey(desk));
    // A yes that came to a new phone with its backup: this phone's system has not asked, so the card asks again
    if (asked == 'on' && await messaging.allowed() == null) {
      asked = null;
      await prefs.remove(askedKey(desk));
      await prefs.remove(tokenKey);
      notifyListeners();
    }
    // Android 12 and older allow without a question, so the person's own yes decides; a refusal counts until the
    // person turns notices on in the phone's settings
    if (asked != 'on' && !(asked == 'no' && await messaging.allowed() == true)) return;
    final address = await messaging.token();
    if (address == null || api.token != bearer) return;
    // Before the server hears it, so a sign-out in the meantime knows there is one to take back
    await prefs.setString(tokenKey, address);
    final r = await api.post('/api/haldus/push', {'token': address, 'platform': api.platform});
    if (r.ok) _synced = bearer;
  }

  Future<void> _drop() async {
    await messaging.deleteToken();
    await prefs.remove(tokenKey);
    await prefs.remove(dropKey);
  }

  /// The session is over, however it ended: the token goes, so even a server that did not hear reaches nobody
  Future<void> signedOut() {
    _synced = null;
    _desk = null;
    if (token != null) unawaited(prefs.setString(dropKey, '1'));
    return _run(() async {
      // Also one that a registration under way stored after the line above
      if (token != null || prefs.getString(dropKey) != null) await _drop();
    });
  }

  /// „Ava see kodu“, called while the old home's session is still the app's: the phone leaves the old home's list
  /// (decision 6), and a server that did not hear costs the phone its token, so the new home gets another
  void leaveHome() {
    // A registration still on its way could reach the server after the removal, so then the token goes as well
    final old = token, settled = _synced == api.token;
    _synced = null;
    if (old == null) return;
    unawaited(prefs.setString(dropKey, '1'));
    final left = api.post('/api/haldus/push/remove', {'token': old});
    unawaited(_run(() async {
      if ((await left).ok && settled) await prefs.remove(dropKey);
    }));
  }
}
