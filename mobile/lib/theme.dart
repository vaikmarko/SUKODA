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

/// One page side for every screen, the desk's and the family's (Marko 23.12.2026: one style in the whole app)
const pageSide = 17.0;

/// The app's one type scale (Marko 23.12.2026: the medium names stood out too black beside the rest). Words are regular,
/// a name, a sum and a door code too; only a button and a screen's title are medium. The web's light weight, its medium row names and its 92 px
/// clock are left out on purpose.
abstract final class Txt {
  static final logo = serif(30, weight: FontWeight.w300, height: 1, spacing: 30 * 0.08); // .w-logo
  static final homeTitle = serif(40); // .p-home-title: a tab, the sign-in
  static final subTitle = serif(36); // .p-sub-title: a screen over a tab, the next visit's street or time
  static final bigSum = serif(40, weight: FontWeight.w400, height: 1); // .h-big-sum: a month's sum, a bouquet's
  static final lead = sans(16, color: C.muted); // .lead
  static final eyebrow = sans(11, height: 1.4, color: C.muted, spacing: 11 * 0.16); // .eyebrow, upper case
  static final rowName = sans(16, height: 1.3); // .p-row-name
  static final rowMeta = sans(14, height: 1.4, color: C.muted); // .p-row-meta
  static final rowSide = sans(15, color: C.muted); // .p-row-side.text-muted
  static final link = sans(14).copyWith(decoration: TextDecoration.underline, decorationColor: C.black); // .p-link, under the 16 px name it often stands beside
  static final small = sans(14, height: 1.45); // .err, .card-line, .note
  static final codeCell = serif(32, weight: FontWeight.w400, height: 1); // .cells span
  static final cardTitle = serif(24, weight: FontWeight.w400, height: 1.33); // a card's heading, a row's time, a month's name
  static final sectionTitle = serif(20.8, weight: FontWeight.w400, height: 1.15); // .p-h of a list
  static final quiet = sans(14, height: 1.43, color: C.muted); // text-sm text-muted
  static final dock = sans(11, weight: FontWeight.w500, height: 1); // .p-dock-btn
  static final go = sans(15, weight: FontWeight.w500, height: 1.2, color: C.paper); // .p-go, as the button beside it
  static final go2 = sans(15, weight: FontWeight.w500, height: 1.2); // .p-go-2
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
