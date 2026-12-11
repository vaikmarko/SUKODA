import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../desk/today_screen.dart' show openLink;
import '../theme.dart';
import '../widgets.dart';
import 'home_state.dart';
import 'kodu.dart';
import 'konto_screen.dart';
import 'new_time_screen.dart';
import 'note_screen.dart';
import 'thread_screen.dart';

/// Kodu of the family (minu.html 2194–2251, plan osa 6a): the address, the next visit or the one thing that waits, „Ava
/// kalender“ and the developer's emergency line. Only buttons whose screen exists are drawn: the offer and the thread
/// since 6b, „Muuda aega“ since 6c, the last visit and „Kirjuta {nimi}“ since 6d, „Täida“ since 7b, away and Telli in
/// slice 7.
class KoduTab extends StatelessWidget {
  const KoduTab({super.key, required this.state, required this.home, this.onOrder});
  final AppState state;
  final HomeState home;

  /// The calm card's „Telli teenus“: the Telli tab (osa 7f)
  final VoidCallback? onOrder;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = state.t;
      final v = home.view;
      final n = v.nextThing;
      final visit = v.homeVisit();
      // The web keeps „Vaatan, mis sind ootab“ hidden for ever when the extras fail; the app says so (plan osa 6a)
      final failed = home.extrasError.isNotEmpty;
      final action = _action(context, n);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (v.titleShown || failed) Semantics(header: true, child: Text(v.homeTitle(), style: Txt.homeTitle)),
          if (visit != null) ...[
            const SizedBox(height: 20),
            // minu.html:2211 runNext: „Muuda aega“ of the visit, which also clears the line of a failed „Sobib“
            _VisitCard(
              state: state,
              view: v,
              visit: visit,
              onChange: () => openNewTime(context, state, home, visit, back: 'home.tabKodu'),
            ),
          ],
          // minu.html:2214: why „Sobib“ did not take, between the visit card and the next card
          if (home.proposalError.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(home.proposalError)],
          if (v.nextShown) ...[
            const SizedBox(height: 20),
            PSheet(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Eyebrow(n.eyebrow),
                  const SizedBox(height: 12),
                  Semantics(header: true, child: Text(n.title, style: Txt.cardTitle)),
                  const SizedBox(height: 12),
                  Text(n.body, style: Txt.quiet),
                  if (n.thenLine.isNotEmpty) ...[const SizedBox(height: 16), Text(n.thenLine, style: Txt.quiet)],
                  if (n.kind == 'proposal' && action != null) ...[
                    const SizedBox(height: 24),
                    _TwoAnswers(
                      yes: home.proposalBusy ? t('home.confirming') : n.action,
                      yesWords: '${n.action} ${t('home.confirming')}',
                      other: n.action2 ?? '',
                      onYes: home.proposalBusy ? null : action,
                      onOther: home.proposalBusy ? null : _other(context, n),
                    ),
                  ] else if (action != null) ...[
                    const SizedBox(height: 24),
                    // Only the pressed button rests and says its verb (portal-html.mdc Words); a quiet reload leaves it be
                    PGo(
                      label: n.kind == 'unpaid' && home.checking ? t('shell.checking') : n.action,
                      onPressed: n.kind == 'unpaid' && home.checking ? null : action,
                    ),
                    if (n.kind == 'unpaid' && home.checkError.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      ErrLine(t(home.checkError)),
                    ],
                  ],
                ],
              ),
            ),
          ],
          // minu.html:2227–2242: the last visit, to leave feedback on, and a message to the housekeeper
          if (v.showLastVisit) ...[
            const SizedBox(height: 14),
            _SheetButton(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
              onTap: () => openNote(context, state, home, v.lastVisit, back: 'home.tabKodu'),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Eyebrow(t('home.lastVisitLabel')),
                  const SizedBox(height: 6),
                  Text(v.lastVisitLine(v.lastVisit!), style: sans(14)),
                  if ('${v.lastVisit!['completedNote'] ?? ''}'.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text('${v.lastVisit!['completedNote']}', style: Txt.quiet),
                  ],
                ],
              ),
            ),
          ],
          if (v.showWriteTo) ...[
            const SizedBox(height: 14),
            _SheetButton(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              minHeight: 64,
              onTap: () => openNote(context, state, home, null, back: 'home.tabKodu'),
              child: Row(
                children: [
                  const ExcludeSemantics(child: Icon24(Icons24.wishes, size: 20, color: C.black)),
                  const SizedBox(width: 12),
                  Flexible(
                    child: Text(t('home.writeTo', {'name': v.cleanerTo()}), style: sans(16, weight: FontWeight.w500)),
                  ),
                ],
              ),
            ),
          ],
          if (failed) ...[
            const SizedBox(height: 20),
            ErrLine(home.extrasError),
            PLink(label: t('app.retry'), onPressed: home.extrasLoading ? null : home.loadExtras),
          ],
          if (v.calendarShown) ...[
            const SizedBox(height: 24),
            PLink(label: t('home.seeCalendar'), onPressed: () => openTimes(context, state, home)),
          ],
          if (v.emergencyPhone.isNotEmpty) ...[
            const SizedBox(height: 12),
            // The web's tel: link (minu.html:2248); the whole line is the target, at least 48 px high
            Semantics(
              link: true,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => openLink(v.emergencyHref),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(text: '${t('home.emergency')}: '),
                          // Underlined as a link in a sentence (.p-text-link); the web's line has no underline
                          TextSpan(
                            text: v.emergencyPhone,
                            style: const TextStyle(color: C.black, decoration: TextDecoration.underline),
                          ),
                        ],
                      ),
                      style: Txt.quiet,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      );
    },
  );

  /// minu.html runNext: a button whose screen exists; every card but the offer's clears the line of a failed „Sobib“.
  /// An unpaid order loads again, a new time waiting opens Ajad, an offer and a wish open their thread (6b), a visit
  /// „Muuda aega“ (6c; the visit card stands in for this card, so it is drawn there), an away period Olen eemal (7c).
  VoidCallback? _action(BuildContext context, NextThing n) {
    if (n.action.isEmpty) return null;
    if (n.kind == 'unpaid') {
      return () {
        home.clearProposalError();
        home.reload(asked: true);
      };
    }
    if (n.kind == 'visit' && n.pending) {
      return () {
        home.clearProposalError();
        openTimes(context, state, home);
      };
    }
    if (n.kind == 'profile') {
      // runNext: Juhised as a form; over Kodu here, so „‹ Kodu“ leads back to the card it calms (osa 7b)
      return () {
        home.clearProposalError();
        openKonto(context, state, home, 'notes', edit: true, back: 'home.tabKodu');
      };
    }
    if (n.kind == 'away') {
      // runNext opens Ajad, whose side card holds the web's form; the app's form is Olen eemal, over Kodu (osa 7c)
      if (!home.view.mineRows['away']!) return null;
      return () {
        home.clearProposalError();
        openKonto(context, state, home, 'away', back: 'home.tabKodu');
      };
    }
    if (n.kind == 'calm') {
      final order = onOrder;
      if (order == null) return null;
      return () {
        home.clearProposalError();
        order();
      };
    }
    if (n.kind == 'visit') {
      final b = home.view.upcomingBookings.where((x) => x['id'] == n.refId).firstOrNull;
      // The screen clears the line as it opens (openNewTime)
      return b == null ? null : () => openNewTime(context, state, home, b, back: 'home.tabKodu');
    }
    final r = home.request(n.refId);
    if (r == null) return null;
    if (n.kind == 'proposal') return () => home.acceptProposal(r);
    // The thread clears the line as it opens (openThread)
    if (n.kind == 'request') return () => openThread(context, state, home, r);
    return null;
  }

  /// „Paku teist aega“: the thread, whose next message turns the offer down
  VoidCallback? _other(BuildContext context, NextThing n) {
    final r = home.request(n.refId);
    return r == null ? null : () => openThread(context, state, home, r, declines: true);
  }
}

/// The confirmed next visit (minu.html 2198–2212): the clock, the day, who comes and what, read out as one card, and
/// „Muuda aega“ under it, heard as a button of its own.
class _VisitCard extends StatelessWidget {
  const _VisitCard({required this.state, required this.view, required this.visit, required this.onChange});
  final AppState state;
  final HomeView view;
  final Map<String, dynamic> visit;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) {
    final at = visit['scheduledAt'];
    final who = view.cleanerFirst(visit);
    final n = view.nextThing;
    return PSheet(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MergeSemantics(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Eyebrow(state.t('home.nextVisitEyebrow')),
                const SizedBox(height: 10),
                // Large text makes the 92 px clock smaller rather than cut
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(view.formatTime(at), style: Txt.clock),
                ),
                const SizedBox(height: 6),
                Text(view.homeWeekdayDate(at), style: sans(18, height: 1.56)),
                if (who.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  const Divider(height: 1, thickness: 1, color: C.line),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      ExcludeSemantics(
                        child: Container(
                          width: 40,
                          height: 40,
                          alignment: Alignment.center,
                          decoration: const BoxDecoration(color: C.cream, shape: BoxShape.circle),
                          // Large text shrinks the letter into its circle rather than cutting it
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(who.characters.first, style: serif(20, weight: FontWeight.w400, height: 1.4)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(who, style: sans(16, weight: FontWeight.w500)),
                            Text(view.visitLabel(visit), style: Txt.quiet),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
                if (n.thenLine.isNotEmpty) ...[const SizedBox(height: 16), Text(n.thenLine, style: Txt.quiet)],
                if (n.away == true) ...[const SizedBox(height: 16), Text(state.t('home.visitAway'), style: Txt.quiet)],
              ],
            ),
          ),
          // p-go-2 is-wide mt-5
          const SizedBox(height: 20),
          // The small button's padding and line height keep a wrapped label off its edges at a large text size
          PGo2(label: state.t('home.reschedule'), small: true, onPressed: onChange),
        ],
      ),
    );
  }
}

void openTimes(BuildContext context, AppState state, HomeState home) => Navigator.of(context).push(
  MaterialPageRoute<void>(
    builder: (_) => TimesScreen(state: state, home: home),
  ),
);

/// The web's box of the visits ahead (`bg-white border border-line`, minu.html:2264): square, its rows from the left
class _Box extends StatelessWidget {
  const _Box({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: C.white,
      border: Border.all(color: C.line),
    ),
    // The border takes its pixel from the content, as in the browser's box model
    child: Padding(
      padding: const EdgeInsets.all(1),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(height: 1, thickness: 1, color: C.line),
            children[i],
          ],
        ],
      ),
    ),
  );
}

/// Ajad (minu.html 2262–2306): the new times waiting, the visits ahead and the visits done with „Tagasiside“, as a
/// screen over Kodu. The web's side column (standing clean, away, pause) comes in slice 7.
class TimesScreen extends StatelessWidget {
  const TimesScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = state.t;
      final v = home.view;
      final bottom = MediaQuery.paddingOf(context).bottom;
      const pad = EdgeInsets.symmetric(horizontal: 24, vertical: 16);
      return Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(24, 16, 24, 40 + bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PBack(label: t('home.tabKodu')),
                const SizedBox(height: 4),
                Semantics(header: true, child: Text(t('home.tabCalendar'), style: Txt.subTitle)),
                const SizedBox(height: 20),
                _Box(
                  children: [
                    Padding(
                      padding: pad,
                      child: Semantics(header: true, child: Text(t('home.upcomingTitle'), style: Txt.sectionTitle)),
                    ),
                    for (final r in v.pendingReschedules)
                      Padding(
                        padding: pad,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(v.askedLabel(r), style: sans(16)),
                            const SizedBox(height: 4),
                            Text(v.pendingLine, style: Txt.quiet),
                          ],
                        ),
                      ),
                    if (v.timesEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 40),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(t('home.upcomingEmpty'), style: Txt.quiet),
                          // The web shows it to every home; here where the housekeeper takes a clean, as Telli's row. The form
                          // opens over Ajad (osa 7f2)
                          if (v.canOrderCleanRow) ...[
                            const SizedBox(height: 20),
                            PGo(
                              label: t('home.orderCleanBtn'),
                              wide: false,
                              onPressed: () => openTelli(context, state, home, 'clean', back: 'home.tabCalendar'),
                            ),
                          ],
                        ]),
                      ),
                    for (final b in v.upcomingBookings)
                      Padding(padding: pad, child: _UpcomingRow(state: state, home: home, booking: b)),
                  ],
                ),
                if (v.pastBookings.isNotEmpty) ...[
                  const SizedBox(height: 40),
                  Eyebrow(t('home.pastTitle')),
                  const SizedBox(height: 8),
                  const Divider(height: 1, thickness: 1, color: C.line),
                  for (final b in v.pastBookings) ...[
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      child: _DoneRow(state: state, home: home, booking: b),
                    ),
                    const Divider(height: 1, thickness: 1, color: C.line),
                  ],
                ],
              ],
            ),
          ),
        ),
      );
    },
  );
}

/// The offer's „Sobib“ and „Paku teist aega“: side by side as the web's flex-1 pair, each half the row. On a narrow
/// phone, where a label would break inside a word in its half, the second goes under the first, the whole row wide.
class _TwoAnswers extends StatelessWidget {
  const _TwoAnswers({required this.yes, required this.yesWords, required this.other, required this.onYes, required this.onOther});
  final String yes, other;

  /// Every label „Sobib“ takes („Kinnitan…“ too), so the pair does not jump while it runs
  final String yesWords;
  final VoidCallback? onYes, onOther;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      // A half less the gap (12) and the small button's padding (2 × 12)
      final half = (box.maxWidth - 12) / 2 - 24;
      final need = math.max(
        drawnWord(context, yesWords, Txt.go.copyWith(fontSize: 15, height: 1.2)),
        drawnWord(context, other, Txt.go2.copyWith(height: 1.2)),
      );
      final a = PGo(label: yes, small: true, onPressed: onYes), b = PGo2(label: other, small: true, onPressed: onOther);
      if (need > half) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [a, const SizedBox(height: 12), b]);
      return IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [Expanded(child: a), const SizedBox(width: 12), Expanded(child: b)],
        ),
      );
    },
  );
}

/// A visit ahead in Ajad (minu.html:2284–2290, `flex items-baseline justify-between gap-4`): the day and what is done
/// take the row, „Muuda aega“ its own width, and the day may take two lines beside it as on the web. Where what is
/// done with its price does not fit whole beside the link, or the day would take more than two lines (Russian and
/// Spanish at 320 px, a long service, a large text size), the link stands under the words, so the price is not cut
/// off and no word breaks.
class _UpcomingRow extends StatelessWidget {
  const _UpcomingRow({required this.state, required this.home, required this.booking});
  final AppState state;
  final HomeState home;
  final Map<String, dynamic> booking;

  @override
  Widget build(BuildContext context) {
    final v = home.view, t = state.t;
    final when = v.whenLine(booking['scheduledAt']), meta = v.bookingMeta(booking);
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(when, style: sans(16)),
        const SizedBox(height: 4),
        Text(meta, style: Txt.quiet, maxLines: 1, overflow: TextOverflow.ellipsis),
      ],
    );
    final link = PLink(
      label: t('home.reschedule'),
      onPressed: () => openNewTime(context, state, home, booking, back: 'home.tabCalendar'),
    );
    return _WithLink(day: when, dayStyle: sans(16), meta: meta, link: t('home.reschedule'), words: words, button: link);
  }
}

/// A visit done in Ajad (minu.html:2296–2305, the same `flex items-baseline justify-between gap-4`): the day, what was
/// done with its price on one line, the housekeeper's note, and „Tagasiside“ where the home has a housekeeper and the
/// visit was not cancelled. It opens the note on this visit.
class _DoneRow extends StatelessWidget {
  const _DoneRow({required this.state, required this.home, required this.booking});
  final AppState state;
  final HomeState home;
  final Map<String, dynamic> booking;

  @override
  Widget build(BuildContext context) {
    final v = home.view, t = state.t, b = booking;
    final day = v.listDate(b['scheduledAt']), meta = v.bookingMeta(b);
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(day, style: sans(14)),
        Text(meta, style: Txt.quiet, maxLines: 1, overflow: TextOverflow.ellipsis),
        if ('${b['completedNote'] ?? ''}'.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            '${b['completedNote']}',
            style: sans(12, weight: FontWeight.w300, color: C.muted),
          ),
        ],
      ],
    );
    if (!v.canLeaveFeedback(b)) return words;
    final link = PLink(
      label: t('home.leaveFeedback'),
      onPressed: () => openNote(context, state, home, b, back: 'home.tabCalendar'),
    );
    return _WithLink(day: day, dayStyle: sans(14), meta: meta, link: t('home.leaveFeedback'), words: words, button: link);
  }
}

/// A row's words with its link beside them, its own width; where what is done with its price does not fit whole beside
/// the link, or the day would take more than two lines, the link stands under the words
class _WithLink extends StatelessWidget {
  const _WithLink({
    required this.day,
    required this.dayStyle,
    required this.meta,
    required this.link,
    required this.words,
    required this.button,
  });
  final String day, meta, link;
  final TextStyle dayStyle;
  final Widget words, button;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final room = box.maxWidth - 16 - drawnWord(context, link, Txt.link, whole: true);
      if (drawnWord(context, meta, Txt.quiet, whole: true) > room || _lines(context, day, dayStyle, room) > 2) {
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [words, button]);
      }
      return Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [Expanded(child: words), const SizedBox(width: 16), button],
      );
    },
  );
}

/// A Kodu card that is one button (the web's `<button class="p-sheet">`): what it says, and the arrow. A screen reader
/// hears one button; the icon and the arrow are drawn only.
class _SheetButton extends StatelessWidget {
  const _SheetButton({required this.padding, required this.onTap, required this.child, this.minHeight = 0});
  final EdgeInsets padding;
  final VoidCallback onTap;
  final Widget child;
  final double minHeight;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: C.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: C.line)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: minHeight, minWidth: double.infinity),
            child: Padding(
              padding: padding,
              child: Row(
                children: [
                  Expanded(child: child),
                  const SizedBox(width: 12),
                  const ExcludeSemantics(child: Icon24(Icons24.chevRight, size: 20, color: C.muted)),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// The lines `text` takes here in `width`, words whole, as drawn: bold text and the phone's text size. A word wider
/// than the width counts as more than two.
int _lines(BuildContext context, String text, TextStyle style, double width) {
  if (drawnWord(context, text, style) > width) return 3;
  final p = TextPainter(
    text: TextSpan(text: text, style: drawnStyle(context, style)),
    textDirection: TextDirection.ltr,
    textScaler: MediaQuery.textScalerOf(context),
  )..layout(maxWidth: width);
  final n = p.computeLineMetrics().length;
  p.dispose();
  return n;
}
