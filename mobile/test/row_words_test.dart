import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/account.dart';
import 'package:sukoda/desk/account_screen.dart';
import 'package:sukoda/desk/calendar.dart' show Calendar;
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/main.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskKonto, deskServices, expectWholeNames, show;

/// The app's own fonts, so a word is as wide as on the phone. The other screen tests keep the test font, whose square
/// letters are wider than Inter: there a word that fits fits on the phone too, but a row's name would break where the
/// phone's does not.
Future<void> _loadFonts() async {
  for (final (family, files) in [
    ('Inter', ['Inter-400.ttf', 'Inter-500.ttf', 'Inter-600.ttf']),
    ('InterCyrillic', ['InterCyrillic-400.ttf', 'InterCyrillic-500.ttf', 'InterCyrillic-600.ttf']),
    ('CormorantGaramond', ['CormorantGaramond-500.ttf']),
    ('CormorantGaramondCyrillic', ['CormorantGaramondCyrillic-500.ttf']),
  ]) {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File('assets/fonts/$f').readAsBytesSync().buffer)));
    }
    await l.load();
  }
}

void main() {
  setUpAll(_loadFonts);
  // .p-row (osa 5a): the name keeps its longest word whatever the side holds, five periods beside „Puhkus või eemalolek“ too
  for (final width in [320.0, 360.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final bold in [false, true]) {
      testWidgets('Konto\'s row names keep whole words at $width px in $lang${bold ? ', bold text' : ''}', (tester) async {
        if (bold) tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(boldText: true);
        addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
        final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
        rig.state.phase = Phase.desk;
        rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)..me = deskKonto();
        await show(tester, SukodaApp(state: rig.state), width);
        await tester.tap(find.bySemanticsLabel(rig.state.t('desk.tabAccount')));
        await tester.pumpAndSettle();
        expectWholeNames(tester);
      });
      }
    }
  }
  // Teenused ja hinnad (osa 5b): every service name and „Hinnas sees“ keeps its longest word beside a 104 px price field,
  // or the field goes under them. The overflow matrix cannot see a word broken in the middle: it is no overflow.
  // 368 px: „Süvapuhastus“ fits beside the field in regular letters and only bold text sends the field under it
  for (final width in [320.0, 360.0, 368.0, 390.0]) {
    for (final lang in ['et', 'en', 'ru', 'es']) {
      for (final bold in [false, true]) {
        testWidgets('Teenused ja hinnad keeps whole words at $width px in $lang${bold ? ', bold text' : ''}', (tester) async {
          if (bold) tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(boldText: true);
          addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
          final rig = Rig(prefs: {AppState.langKey: lang}, answer: (_) async => json(200, {}));
          rig.state.phase = Phase.desk;
          final desk = rig.state.desk = DeskState(api: rig.state.api, lang: () => rig.state.lang, t: rig.state.t, clock: () => deskMorning)
            ..me = deskServices();
          await show(tester, SukodaApp(state: rig.state), width, height: 3000);
          tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute<void>(builder: (_) => ServicesScreen(state: rig.state, desk: desk)));
          await tester.pumpAndSettle();
          final words = {rig.state.t('desk.includedPrice'), for (final ex in desk.view.offeredRows(desk.view.savedWork)) desk.view.svcName(ex)};
          var seen = 0;
          for (final e in find.byType(RichText).evaluate()) {
            final p = e.renderObject! as RenderParagraph;
            final text = p.text.toPlainText();
            if (!words.contains(text)) continue;
            seen++;
            var word = 0.0;
            for (final w in text.split(RegExp(r'\s+'))) {
              final tp = TextPainter(text: TextSpan(text: w, style: p.text.style), textDirection: TextDirection.ltr, textScaler: p.textScaler)..layout();
              word = word > tp.width ? word : tp.width;
              tp.dispose();
            }
            expect(p.constraints.maxWidth, greaterThanOrEqualTo(word - 0.01), reason: '„$text“ keeps its longest word');
          }
          // Nine offered rows and seven boxes (Koristus and flowers have none, linens is ticked and keeps its box)
          expect(seen, greaterThanOrEqualTo(9 + 7));
          for (final f in find.byWidgetPredicate((w) => w is TextField && w.maxLength == 40).evaluate()) {
            expect(tester.getSize(find.byWidget(f.widget)).width, 104);
          }
        });
      }
    }
  }
}
