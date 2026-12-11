import 'package:material_ui/material_ui.dart';

/// The tokens of assets/css/main.css (@theme). No other colour is used in the app.
abstract final class C {
  static const black = Color(0xFF141312);
  static const paper = Color(0xFFFAF8F5);
  static const cream = Color(0xFFF3EFE9);
  static const accent = Color(0xFF8F6E43);
  static const muted = Color(0xFF5F5A54);
  static const mutedLight = Color(0xFFAEAAA3); // --color-muted-light: a wish's dot of „other“
  static const line = Color(0xFFE6E0D8);
  static const lineStrong = Color(0xFFD1C9BF);
  static const err = Color(0xFF9E382B);
  // .p-badge-ok and .p-badge-warn: a wish's status chip
  static const ok = Color(0xFF285943);
  static const okBg = Color(0xFFECF4F0);
  static const warn = Color(0xFF8A5A19);
  static const warnBg = Color(0xFFFAF3E6);
  // Cards and fields are plain white in the web too (no token there)
  static const white = Color(0xFFFFFFFF);
}

/// The two families of the web, each with its Cyrillic file as the fallback (the web splits them by unicode-range)
abstract final class F {
  static const serif = 'CormorantGaramond';
  static const sans = 'Inter';
  static const serifFallback = ['CormorantGaramondCyrillic', 'Georgia'];
  static const sansFallback = ['InterCyrillic'];
}

TextStyle serif(double size, {FontWeight weight = FontWeight.w500, double height = 1.05, Color color = C.black, double? spacing}) =>
    TextStyle(
      fontFamily: F.serif,
      fontFamilyFallback: F.serifFallback,
      fontSize: size,
      fontWeight: weight,
      height: height,
      color: color,
      letterSpacing: spacing,
      fontFeatures: const [FontFeature.liningFigures()],
    );

TextStyle sans(double size, {FontWeight weight = FontWeight.w400, double height = 1.5, Color color = C.black, double? spacing}) =>
    TextStyle(
      fontFamily: F.sans,
      fontFamilyFallback: F.sansFallback,
      fontSize: size,
      fontWeight: weight,
      height: height,
      color: color,
      letterSpacing: spacing,
    );

/// The type scale of the portal classes (main.css, app-shell.css)
abstract final class Txt {
  static final logo = serif(30, weight: FontWeight.w300, height: 1, spacing: 30 * 0.08); // .w-logo
  static final shellTitle = serif(44); // .p-h in app-shell.css
  static final homeTitle = serif(40); // .p-home-title
  static final subTitle = serif(36); // .p-sub-title
  static final lead = sans(16, color: C.muted); // .lead
  static final eyebrow = sans(11, height: 1.4, color: C.muted, spacing: 11 * 0.16); // .eyebrow, upper case
  static final rowName = sans(16, weight: FontWeight.w500, height: 1.3); // .p-row-name
  static final rowMeta = sans(14, height: 1.4, color: C.muted); // .p-row-meta
  static final rowSide = sans(15, color: C.muted); // .p-row-side.text-muted
  static final link = sans(15).copyWith(decoration: TextDecoration.underline, decorationColor: C.black); // .p-link
  static final small = sans(14, height: 1.45); // .err, .card-line, .note
  static final codeCell = serif(32, weight: FontWeight.w400, height: 1); // .cells span
  static final clock = serif(92, height: 1, spacing: 92 * -0.01); // .p-clock, the next visit's time on Kodu
  static final cardTitle = serif(24, weight: FontWeight.w300, height: 1.33); // font-serif text-2xl font-light of a card
  static final sectionTitle = serif(20.8, weight: FontWeight.w400, height: 1.15); // .p-h of a list
  static final quiet = sans(14, weight: FontWeight.w300, height: 1.43, color: C.muted); // text-sm text-muted font-light
  static final dock = sans(11, weight: FontWeight.w500, height: 1); // .p-dock-btn
  // .p-go asks for Inter 600, which the web has no file for; the browser draws it bold from the 500 face
  static final go = sans(16, weight: FontWeight.w600, height: 1, color: C.paper);
  static final go2 = sans(15, weight: FontWeight.w500, height: 1); // .p-go-2
}

ThemeData sukodaTheme() {
  final base = ThemeData(useMaterial3: true, brightness: Brightness.light);
  return base.copyWith(
    scaffoldBackgroundColor: C.paper,
    colorScheme: base.colorScheme.copyWith(
      primary: C.black,
      onPrimary: C.paper,
      secondary: C.accent,
      surface: C.paper,
      onSurface: C.black,
      error: C.err,
    ),
    textTheme: base.textTheme.apply(fontFamily: F.sans, fontFamilyFallback: F.sansFallback, bodyColor: C.black, displayColor: C.black),
    textSelectionTheme: const TextSelectionThemeData(cursorColor: C.accent, selectionColor: C.cream, selectionHandleColor: C.accent),
    // The day and time pickers on the tokens, as a .p-sheet: white, black, cream for what is chosen. Material's own
    // lavender and purple are no colour of the portals.
    datePickerTheme: const DatePickerThemeData(
      backgroundColor: C.white,
      surfaceTintColor: Colors.transparent,
      headerForegroundColor: C.black,
      dividerColor: C.line,
    ),
    timePickerTheme: TimePickerThemeData(
      backgroundColor: C.white,
      hourMinuteColor: WidgetStateColor.resolveWith((s) => s.contains(WidgetState.selected) ? C.cream : C.paper),
      hourMinuteTextColor: C.black,
      dialBackgroundColor: C.paper,
      dialHandColor: C.black,
      dialTextColor: WidgetStateColor.resolveWith((s) => s.contains(WidgetState.selected) ? C.paper : C.black),
      entryModeIconColor: C.muted,
    ),
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
  );
}

/// The web portals' 17 px root over the person's own text size: every portal text is 17/16 of the table
class PortalScale extends TextScaler {
  const PortalScale(this.inner);
  final TextScaler inner;
  static const factor = 17 / 16;

  @override
  double scale(double fontSize) => inner.scale(fontSize * factor);

  @Deprecated('Use scale instead.')
  @override
  double get textScaleFactor => scale(14) / 14;

  @override
  bool operator ==(Object other) => other is PortalScale && other.inner == inner;

  @override
  int get hashCode => inner.hashCode;
}
