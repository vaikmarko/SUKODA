import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/main.dart';

import 'fakes.dart';
import 'screens_test.dart' show deskKonto, expectWholeNames, show;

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
}
