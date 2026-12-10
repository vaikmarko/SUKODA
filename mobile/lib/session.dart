import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The session of this device: the token the server gave at sign-in and which view it opens.
class Session {
  const Session(this.token, {required this.desk});
  final String token;
  final bool desk;
}

/// Where the session lives. The app keeps it in the Keychain and the Keystore; the tests use a map.
abstract class SessionStore {
  Future<Session?> read();
  Future<void> write(Session session);
  Future<void> clear();
}

/// Small values that are not secret: the chosen language, the e-mail waiting for its code, the install mark.
abstract class Prefs {
  String? getString(String key);
  Future<void> setString(String key, String value);
  Future<void> remove(String key);
}

class SharedPrefs implements Prefs {
  SharedPrefs(this._prefs);
  final SharedPreferences _prefs;

  static Future<SharedPrefs> load() async => SharedPrefs(await SharedPreferences.getInstance());

  @override
  String? getString(String key) => _prefs.getString(key);
  @override
  Future<void> setString(String key, String value) => _prefs.setString(key, value);
  @override
  Future<void> remove(String key) => _prefs.remove(key);
}

class SecureSessionStore implements SessionStore {
  SecureSessionStore(this._prefs);

  final Prefs _prefs;

  // This device only: a backup restored onto a new iPhone carries no session, so every device signs in on its own
  // (Marko 9.12.2026), as the Android Keystore does. An item keeps the class it was written with.
  final _storage = const FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  static const _token = 'sukoda_token';
  static const _desk = 'sukoda_desk';
  // The key and the plain SharedPreferences API must survive every update: a mark the app cannot find signs
  // everyone out once
  static const _installed = 'sukoda_installed';

  @override
  Future<Session?> read() async {
    // The iOS Keychain outlives the app: after a reinstall the person signs in again, as the Android Keystore does.
    // The mark lives in the app's own preferences, which an uninstall removes.
    if (_prefs.getString(_installed) == null) {
      await clear();
      await _prefs.setString(_installed, '1');
      return null;
    }
    final token = await _storage.read(key: _token);
    if (token == null || token.trim().isEmpty) return null;
    return Session(token.trim(), desk: await _storage.read(key: _desk) == '1');
  }

  @override
  Future<void> write(Session session) async {
    await _storage.write(key: _token, value: session.token);
    await _storage.write(key: _desk, value: session.desk ? '1' : '0');
  }

  @override
  Future<void> clear() async {
    await _storage.delete(key: _token);
    await _storage.delete(key: _desk);
  }
}
