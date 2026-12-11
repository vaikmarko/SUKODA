import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// One answer of the server. `offline` covers every failure to reach it and the 45 s limit: there is no status then.
class ApiResult {
  const ApiResult(this.status, this.data, {this.offline = false});
  const ApiResult.offline() : this(0, const {}, offline: true);

  final int status;
  final Map<String, dynamic> data;
  final bool offline;

  bool get ok => !offline && status >= 200 && status < 300;
}

/// The same JSON API as the web, always through Hosting (sukoda.ee), never cloudfunctions.net: the rate limiter
/// keys on the address Hosting forwards, the same as for the web.
class Api {
  Api({http.Client? client, String? base, String? platform})
      : _client = client ?? http.Client(),
        base = base ?? baseFor(const String.fromEnvironment('SUKODA_API'), release: kReleaseMode),
        platform = platform ?? (defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android');

  final http.Client _client;
  final String base;

  static const production = 'https://sukoda.ee';

  /// `--dart-define=SUKODA_API` points a debug build at the local emulator. dart:io follows neither Android's
  /// cleartext setting nor iOS ATS, so a release build refuses anything but https here.
  static String baseFor(String value, {required bool release}) {
    if (value.isEmpty || (release && !value.startsWith('https://'))) return production;
    return value;
  }

  /// `X-Sukoda-App`: with it the server hides plan prices and purchase (Apple 3.1.1, docs/NATIIVNE-RAKENDUS.md)
  final String platform;

  /// The session of this device; null before sign-in
  String? token;

  /// Called with the token a request carried when the server answers it with 401: one place ends the session for
  /// every desk and home call, as the web desk's okJson does (haldus.html:2709). Sign-in calls carry no token.
  void Function(String bearer)? onUnauthorized;

  static const timeout = Duration(seconds: 45);

  Future<ApiResult> get(String path) => _send('GET', path, null);

  Future<ApiResult> post(String path, [Map<String, Object?>? body]) => _send('POST', path, body ?? const {});

  /// A code check (Konto → Kustuta konto, plan osa 5d): a 401 whose error is a sentence in the languages is the
  /// code's answer („Kood ei kehti…“) and keeps the session, as the web's own fetch there. A bare 401 ends it as
  /// everywhere. Only this route: elsewhere a sentence can mean the session is gone (functions/haldus.js „Sisene uuesti.“)
  Future<ApiResult> postCode(String path, Map<String, Object?> body) => _send('POST', path, body, codeCheck: true);

  Future<ApiResult> _send(String method, String path, Map<String, Object?>? body, {bool codeCheck = false}) async {
    // Read before the first await: a logout that clears the token right after still sends this device's session
    final bearer = token;
    final headers = {
      'X-Sukoda-App': platform,
      'Accept': 'application/json',
      if (body != null) 'Content-Type': 'application/json',
      if (bearer != null) 'Authorization': 'Bearer $bearer',
    };
    final uri = Uri.parse('$base$path');
    try {
      final res = await (method == 'GET'
              ? _client.get(uri, headers: headers)
              : _client.post(uri, headers: headers, body: jsonEncode(body)))
          .timeout(timeout);
      Map<String, dynamic> data = const {};
      try {
        final decoded = jsonDecode(utf8.decode(res.bodyBytes));
        if (decoded is Map<String, dynamic>) data = decoded;
      } on FormatException {
        // An HTML error page or an empty body: the status alone decides
      }
      if (res.statusCode == 401 && bearer != null && !(codeCheck && data['error'] is Map)) onUnauthorized?.call(bearer);
      return ApiResult(res.statusCode, data);
    } on Exception {
      // The 45 s limit, a dropped connection, and the errors package:http passes through unwrapped: a failed TLS
      // handshake (a hotel Wi-Fi login page, a wrong phone clock) or a reset while the body arrives
      return const ApiResult.offline();
    }
  }
}
