import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';

import 'fakes.dart';
import 'screens_test.dart' show actions, answers, screens, show;

/// „10:30 PM“ is longer than „22:30“: every screen that shows a clock, with the app's own letters
/// (docs/plaanid/2026-12-23-usa-valmis.md, lõik 3)
const _shown = [
  'tööd',
  'soovid',
  'kinnita, overlap',
  'paku, overlap',
  'kalender, a full day',
  'lisa visiit, away and overlap',
  'muuda aega',
  'graafik, monthly and the error',
  'tööaeg and the error',
  'lisa klient, every field and the warning',
  'konto, every row',
  'home',
  'kodu, an offer',
  'ajad, every row',
  'uus aeg and the error',
  'vestlus, confirmed with every fact',
];

Future<void> _loadFonts() async {
  for (final (family, files) in [
    ('Inter', ['Inter-400.ttf', 'Inter-500.ttf', 'Inter-600.ttf']),
    ('CormorantGaramond', ['CormorantGaramond-500.ttf']),
  ]) {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File('assets/fonts/$f').readAsBytesSync().buffer)));
    }
    await l.load();
  }
}

/// The widest piece Text may not break. „2:30 PM“ is one piece: the space in it does not break
double _piece(RenderParagraph p) {
  var widest = 0.0;
  for (final w in p.text.toPlainText().split(RegExp(r'[ \n]+|(?<=[-–])'))) {
    final tp = TextPainter(text: TextSpan(text: w, style: p.text.style), textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout();
    widest = widest > tp.width ? widest : tp.width;
    tp.dispose();
  }
  return widest;
}

String _noClock(String text) => text.replaceAll(RegExp(r'\d+:\d\d(\u00A0[AP]M)?'), '').trim();

/// The same line apart from its clock and the order of its day: „Tue 15 December 10:00“ and „Tue, December 15, 10:00 AM“;
/// an Estonian day's heading carries the holiday's name after the same words
bool _sameLine(String us, String elsewhere) {
  Set<String> words(String s) => {for (final m in RegExp(r'[\p{L}\d]+', unicode: true).allMatches(_noClock(s))) m[0]!};
  return elsewhere.startsWith(us) || (us.contains(RegExp(r'\p{L}', unicode: true)) && words(elsewhere).containsAll(words(us)));
}

void main() {
  setUpAll(_loadFonts);

  // One test per screen and width, so `--total-shards` splits the work
  for (final (key, width) in [for (final k in _shown) for (final w in [320.0, 390.0]) (k, w)]) {
    testWidgets('$key at $width px: a US screen breaks no word the same screen elsewhere keeps whole, and no 24-hour clock is left', (tester) async {
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      var clocks = 0;
      for (final scale in [1.0, 1.35, 1.94]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        for (final lang in ['en', 'es']) {
          final cut = <String, Set<String>>{};
          for (final country in ['EE', 'US']) {
            final why = '$key $country $lang $width ×$scale';
            final rig = Rig(prefs: {AppState.langKey: lang}, answer: (req) async => answers[key]?.call(req) ?? json(200, {}));
            final app = screens[key]!(rig.state);
            final provider = rig.state.desk?.me['provider'];
            final order = rig.state.home?.me['order'];
            if (provider is Map) provider['country'] = country;
            if (order is Map) order['country'] = country;
            await show(tester, app, width, height: 2400);
            await actions[key]?.call(tester, rig.state);
            await tester.pump();
            expect(tester.takeException(), isNull, reason: why);
            cut[country] = {};
            for (final e in find.byType(RichText).evaluate()) {
              final p = e.renderObject! as RenderParagraph;
              final text = p.text.toPlainText();
              if (country == 'US') {
                if (RegExp(r'\d:\d\d\u00A0[AP]M').hasMatch(text)) clocks++;
                // An example inside a field („e.g. not before 10:00“) is a translated text, not a clock
                if (!text.startsWith(rig.state.t('home.proposeNotePh').split(' ').first)) expect(RegExp(r'\d:\d\d(?!\d|\u00A0[AP]M)').hasMatch(text), isFalse, reason: '$why „$text“');
              }
              if (p.maxLines != 1 && p.softWrap && p.constraints.maxWidth < _piece(p) - 0.01) cut[country]!.add(text);
            }
            await tester.pumpWidget(const SizedBox());
          }
          final more = cut['US']!.where((s) => _noClock(s).isEmpty || !cut['EE']!.map(_noClock).any((e) => _sameLine(_noClock(s), e))).toList();
          expect(more, isEmpty, reason: '$key $lang $width ×$scale');
        }
      }
      expect(clocks, greaterThan(0), reason: 'the screen shows a clock');
    });
  }
}
