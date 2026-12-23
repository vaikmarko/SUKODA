import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'dates.dart';
import 'app_state.dart';
import 'desk/money_screen.dart' show sweepStatements;
import 'identity.dart';
import 'languages.dart';
import 'push.dart';
import 'session.dart';
import 'shells.dart';
import 'sign_in.dart';
import 'texts.dart';
import 'theme.dart';
import 'widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks(['Cormorant Garamond', 'Inter'], await rootBundle.loadString('assets/fonts/OFL.txt'));
  });
  initDates();
  // A month's statement left on the phone by an app closed while sharing it (plan osa 5c)
  unawaited(sweepStatements());
  final prefs = await SharedPrefs.load();
  final texts = await Texts.load();
  String? zone;
  try {
    zone = (await FlutterTimezone.getLocalTimezone()).identifier;
  } catch (_) {
    // No zone: the phone's languages decide
  }
  final state = AppState(
    api: Api(),
    store: SecureSessionStore(prefs),
    prefs: prefs,
    texts: texts,
    deviceZone: zone,
    deviceLanguages: [for (final l in PlatformDispatcher.instance.locales) l.toLanguageTag()],
    identity: PhoneIdentity(),
  );
  runApp(SukodaApp(state: state));
  // Firebase opens behind the first screen: before it, an iPhone's launch picture faded to black
  await WidgetsBinding.instance.waitUntilFirstFrameRasterized;
  final messaging = await FirebaseNotices.open();
  if (messaging != null) state.connect(messaging);
  state.start();
}

class SukodaApp extends StatefulWidget {
  const SukodaApp({super.key, required this.state});
  final AppState state;

  @override
  State<SukodaApp> createState() => _SukodaAppState();
}

class _SukodaAppState extends State<SukodaApp> {
  final _nav = GlobalKey<NavigatorState>();
  late Phase _phase = widget.state.phase;
  late String _lang = widget.state.lang;
  late final AppLifecycleListener _life;

  @override
  void initState() {
    super.initState();
    widget.state.addListener(_onState);
    _life = AppLifecycleListener(onResume: widget.state.resumed, onHide: widget.state.paused);
  }

  @override
  void dispose() {
    _life.dispose();
    widget.state.removeListener(_onState);
    super.dispose();
  }

  /// A new phase (signed out, the other view) closes the screens opened over the old one, such as Konto
  void _onState() {
    // The phone's own words (Kleebi, Vali kõik) follow the app's language
    if (widget.state.lang != _lang) setState(() => _lang = widget.state.lang);
    if (widget.state.phase == _phase) return;
    setState(() => _phase = widget.state.phase);
    _nav.currentState?.popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
        navigatorKey: _nav,
        title: 'SUKODA',
        debugShowCheckedModeBanner: false,
        theme: sukodaTheme(),
        locale: Locale(_lang),
        supportedLocales: [for (final l in languages) Locale(l.code)],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        // The desk and the home are drawn on the web portals' 17 px base, so their text is 17/16 of the portal-html.mdc
        // table (Marko 10.12.2026, plan otsus 8). Sign-in keeps app.js's 16 px. The person's own text size still counts.
        builder: (context, child) {
          if (_phase != Phase.desk && _phase != Phase.home) return child!;
          final mq = MediaQuery.of(context);
          return MediaQuery(data: mq.copyWith(textScaler: PortalScale(mq.textScaler)), child: child!);
        },
        home: ListenableBuilder(listenable: widget.state, builder: (context, _) => _phaseScreen(widget.state)),
      );
}

Widget _phaseScreen(AppState s) => switch (s.phase) {
      Phase.loading => const Scaffold(body: Center(child: WLogo())),
      // A new note builds the screen anew: it reads the address only when built, and the account deleted after a
      // sign-out elsewhere leaves no address to show (plan osa 5d)
      Phase.signedOut => SignInScreen(key: ValueKey(s.signNote), state: s),
      Phase.desk => DeskShell(state: s),
      // Its own shell per home: „Ava see kodu“ opens the other home on Kodu even when no frame drew the loading screen
      Phase.home => HomeShell(key: ObjectKey(s.home), state: s),
      Phase.failed => FailedScreen(state: s),
    };

/// The session stays when the server cannot be reached: the reason and „Proovi uuesti“ (Marko 10.12.2026)
class FailedScreen extends StatelessWidget {
  const FailedScreen({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const WLogo(),
              const SizedBox(height: 24),
              Semantics(liveRegion: true, child: Text(state.failText, style: Txt.lead)),
              const Spacer(),
              PGo(label: state.t('app.retry'), onPressed: state.retry),
            ]),
          ),
        ),
      );
}
