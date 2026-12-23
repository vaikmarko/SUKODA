import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart' show sha256;
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

/// „Jätka Apple'iga“ and „Jätka Google'iga“ (docs/plaanid/2026-12-23-apple-google-sisenemine.md)
enum IdProvider { apple, google }

/// What the phone's sheet gave: the server checks it (functions/lib/identiteet.js) and decides who this is. It lives in
/// memory only.
class Proof {
  const Proof({required this.provider, required this.idToken, required this.nonce, this.code, this.name = ''});
  final IdProvider provider;
  final String idToken;

  /// As made here; Apple and Google got its sha256
  final String nonce;

  /// Apple's one-time code, which the server trades for the token it revokes when the account is deleted
  final String? code;

  /// Apple tells the name to the app and only the first time; Google's stands in its token
  final String name;

  Map<String, Object?> get body => {'provider': provider.name, 'idToken': idToken, 'nonce': nonce, 'code': ?code};
}

/// What the app needs of the two packages; the tests put a fake in its place
abstract class Identity {
  /// The buttons of this phone, in their order
  List<IdProvider> get providers;

  /// The phone's own sheet; null when the person closed it
  Future<Proof?> ask(IdProvider provider);

  /// So the next person on this phone can pick another Google account and does not get this one's name
  Future<void> signOut();
}

class PhoneIdentity implements Identity {
  // Not secrets: every installed app carries them. The server's own list is functions/.env GOOGLE_CLIENT_IDS.
  static const _googleServer = '1009340030516-5f66kqb8qmtnjk1jqrs59gn2rd59hce5.apps.googleusercontent.com';
  static const _googleIos = '1009340030516-e7eh66t11upq1ie8jvle190bn535nfth.apps.googleusercontent.com';

  /// iPhone: never Google without Apple beside it (Apple 4.8). Android: Apple would need a web page of ours.
  @override
  List<IdProvider> get providers =>
      defaultTargetPlatform == TargetPlatform.iOS ? const [IdProvider.apple, IdProvider.google] : const [IdProvider.google];

  static String _random() {
    final r = Random.secure();
    return base64UrlEncode([for (var i = 0; i < 32; i++) r.nextInt(256)]).replaceAll('=', '');
  }

  static String _hash(String nonce) => sha256.convert(utf8.encode(nonce)).toString();

  /// Google's package takes the nonce once per run of the app
  final _googleNonce = _random();
  Future<void>? _google;
  Future<void> _googleReady() => _google ??= GoogleSignIn.instance
      .initialize(
        clientId: defaultTargetPlatform == TargetPlatform.iOS ? _googleIos : null,
        serverClientId: _googleServer,
        nonce: _hash(_googleNonce),
      )
      .onError<Object>((e, _) {
        _google = null;
        throw e;
      });

  /// The name Apple gave earlier in this run: a second press gets none
  String _appleName = '';

  @override
  Future<Proof?> ask(IdProvider provider) => provider == IdProvider.apple ? _askApple() : _askGoogle();

  Future<Proof?> _askApple() async {
    final nonce = _random();
    try {
      final c = await SignInWithApple.getAppleIDCredential(
        scopes: const [AppleIDAuthorizationScopes.email, AppleIDAuthorizationScopes.fullName],
        nonce: _hash(nonce),
      );
      final name = [c.givenName, c.familyName].nonNulls.map((n) => n.trim()).where((n) => n.isNotEmpty).join(' ');
      if (name.isNotEmpty) _appleName = name;
      final token = c.identityToken;
      if (token == null) throw Exception('no token from Apple');
      return Proof(provider: IdProvider.apple, idToken: token, nonce: nonce, code: c.authorizationCode, name: _appleName);
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) return null;
      rethrow;
    }
  }

  Future<Proof?> _askGoogle() async {
    await _googleReady();
    try {
      final account = await GoogleSignIn.instance.authenticate();
      final token = account.authentication.idToken;
      if (token == null) throw Exception('no token from Google');
      return Proof(provider: IdProvider.google, idToken: token, nonce: _googleNonce);
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled || e.code == GoogleSignInExceptionCode.interrupted) return null;
      rethrow;
    }
  }

  @override
  Future<void> signOut() async {
    _appleName = '';
    await _googleReady();
    await GoogleSignIn.instance.signOut();
  }
}
