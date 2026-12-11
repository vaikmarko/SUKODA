import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../desk/homes_screen.dart' show shareSheet;
import '../theme.dart';
import '../widgets.dart';
import 'home_state.dart';
import 'note_screen.dart';

const _chev = Icon24(Icons24.chevRight, size: 18, color: C.muted);

/// Konto of the home (minu.js:137–212; plan osa 7a): the family's card, the rows whose screen the app has, in the web's
/// order, and Logi välja. Pere, Olen eemal, Juhised, the third group and the homes card come with their screens.
class KontoTab extends StatelessWidget {
  const KontoTab({super.key, required this.state, required this.home, required this.langRow});
  final AppState state;
  final HomeState home;

  /// Keel, the row the shell already draws
  final Widget langRow;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = state.t;
      final v = home.view;
      final rows = v.mineRows;
      void open(String pane) => openKonto(context, state, home, pane);
      final first = [
        if (rows['deal']!) PRow(name: v.minePaneTitle('deal'), trailing: _chev, onTap: () => open('deal')),
        if (rows['share']!) PRow(name: v.minePaneTitle('share'), trailing: _chev, onTap: () => open('share')),
      ];
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(header: true, child: Text(t('home.tabMine'), style: Txt.homeTitle)),
          const SizedBox(height: 20),
          PSheet(
            child: Row(
              children: [
                _Initial(v.accountInitial),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // truncate: one line each, as the web's card
                      if (v.accountName.isNotEmpty)
                        Text(v.accountName, style: _cardName, maxLines: 1, overflow: TextOverflow.ellipsis),
                      if (v.accountAddress.isNotEmpty)
                        Text(v.accountAddress, style: _muted14, maxLines: 1, overflow: TextOverflow.ellipsis),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (first.isNotEmpty) ...[const SizedBox(height: 14), PRows(children: first)],
          const SizedBox(height: 14),
          PRows(
            children: [
              PRow(name: t('home.notifyRow'), side: v.notifyState, trailing: _chev, onTap: () => open('notify')),
              langRow,
            ],
          ),
          const SizedBox(height: 12),
          PLink(label: t('home.logOut'), onPressed: state.signOut),
        ],
      );
    },
  );
}

final _cardName = sans(18, weight: FontWeight.w500);
final _muted14 = sans(14, color: C.muted);

/// A Konto screen over the tab, „‹ Konto“ back (minu.html openMine)
void openKonto(BuildContext context, AppState state, HomeState home, String pane) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (pane) {
        'deal' => DealScreen(state: state, home: home),
        'share' => ShareScreen(state: state, home: home),
        _ => NotifyScreen(state: state, home: home),
      },
    ),
  );
}

/// The web's .p-sub on a Konto screen: „‹ Konto“, the title, the screen, and its .p-order-bar when it has one. The way
/// back waits for a Konto request (HomeState.kontoBusy).
class _KontoFrame extends StatelessWidget {
  const _KontoFrame({required this.state, required this.home, required this.title, required this.children, this.bar});
  final AppState state;
  final HomeState home;
  final String title;
  final List<Widget> children;
  final Widget? bar;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final bar = this.bar;
    return PopScope(
      canPop: home.kontoBusy.isEmpty,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(24, 16, 24, bar == null ? 40 + bottom : 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PBack(label: state.t('home.tabMine')),
                const SizedBox(height: 4),
                Semantics(header: true, child: _Title(title)),
                ...children,
              ],
            ),
          ),
        ),
        // .p-order-bar.is-stack: a screen without fields, so the button stays under the thumb
        bottomNavigationBar: bar == null
            ? null
            : Container(
                padding: EdgeInsets.fromLTRB(24, 16, 24, 20 + bottom),
                decoration: const BoxDecoration(color: C.white, border: Border(top: BorderSide(color: C.line))),
                child: Column(mainAxisSize: MainAxisSize.min, children: [bar]),
              ),
      ),
    );
  }
}

/// Kokkulepe (minu.js:219–242): the rhythm, the price and what is included, then „Kirjuta …, kui midagi muutub“. Its
/// „Lisaks iga korraga · Lilled“ leads to Telli, which comes in osa 7f.
class DealScreen extends StatelessWidget {
  const DealScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = state.t;
      final v = home.view;
      return _KontoFrame(
        state: state,
        home: home,
        title: v.minePaneTitle('deal'),
        children: [
          const SizedBox(height: 20),
          PRows(
            children: [
              PLine(label: t('home.rhythmWord'), value: v.dealRhythm, mutedLabel: true),
              PLine(label: t('home.priceWord'), value: v.dealPrice, mutedLabel: true),
              if (v.dealIncludes.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(t('home.includedLabel'), style: sans(16, color: C.muted)),
                      const SizedBox(height: 6),
                      Text(v.dealIncludes, style: sans(16)),
                    ],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 20),
          // .p-go-2.is-wide: the note screen with no visit, back to Kokkulepe
          SizedBox(
            width: double.infinity,
            child: PGo2(label: v.dealWrite, onPressed: () => openNote(context, state, home, null, back: 'home.dealPlain')),
          ),
        ],
      );
    },
  );
}

/// Soovita (minu.js:266–286): what a friend sees, the housekeeper's link to copy and „Jaga linki“ through the phone's
/// share sheet; a sheet that does not open copies, as the web's shareCleanerLink.
class ShareScreen extends StatefulWidget {
  const ShareScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<ShareScreen> createState() => _ShareScreenState();
}

class _ShareScreenState extends State<ShareScreen> {
  /// The web's linkCopied: „Kopeeritud“ until the screen closes
  bool _copied = false;

  @override
  void initState() {
    super.initState();
    _loadExtras(widget.home);
  }

  /// copyCleanerLink: a failed copy leaves the link on the screen and says nothing, as the web
  Future<void> _copy(String url) async {
    try {
      await Clipboard.setData(ClipboardData(text: url));
      if (mounted) setState(() => _copied = true);
    } catch (_) {}
  }

  Future<void> _share(BuildContext context, String url) async {
    final box = context.findRenderObject() as RenderBox?;
    final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
    if (!await shareSheet(url, origin)) await _copy(url);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final t = widget.state.t;
      final v = widget.home.view;
      final url = v.inviteUrl;
      return _KontoFrame(
        state: widget.state,
        home: widget.home,
        title: v.minePaneTitle('share'),
        bar: url.isEmpty
            ? null
            : Builder(builder: (context) => PGo(label: t('home.shareLink'), onPressed: () => _share(context, url))),
        children: [
          const SizedBox(height: 12),
          Text(v.shareLead, style: _muted14),
          const SizedBox(height: 24),
          Eyebrow(t('home.friendSees')),
          const SizedBox(height: 10),
          PSheet(
            child: Row(
              children: [
                _Initial(v.shareInitial),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (v.shareName.isNotEmpty) Text(v.shareName, style: _cardName),
                      Text(t('home.cleaning'), style: _muted14),
                      if (v.recommendsLine.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text(v.recommendsLine, style: sans(14, color: C.accent)),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (url.isNotEmpty) ...[
            const SizedBox(height: 14),
            PSheet(
              padding: const EdgeInsets.fromLTRB(20, 6, 6, 6),
              // The button keeps its whole word, as the web's shrink-0; the link takes what is left. Where that would
              // leave the link under 72 px (the phone's larger text), the link stands over a button as wide as the
              // card, so it stays readable and nothing is pushed past the edge. The wider of its two words decides, so
              // the row does not jump when „Kopeeri“ becomes „Kopeeritud“.
              child: LayoutBuilder(builder: (context, box) {
                final link = Text(url, style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis);
                final copy = PGo2(label: t(_copied ? 'home.copiedWord' : 'home.copyWord'), onPressed: () => _copy(url));
                final button = 40 + math.max(drawnWord(context, t('home.copyWord'), Txt.go2, whole: true), drawnWord(context, t('home.copiedWord'), Txt.go2, whole: true));
                if (box.maxWidth - button - 12 < 72) {
                  return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Padding(padding: const EdgeInsets.fromLTRB(0, 8, 14, 8), child: link),
                    copy,
                  ]);
                }
                return Row(children: [Expanded(child: link), const SizedBox(width: 12), copy]);
              }),
            ),
          ] else if (v.extrasLoaded) ...[
            const SizedBox(height: 16),
            Text(t('home.noInviteYet'), style: _muted14),
          ] else if (widget.home.extrasError.isNotEmpty && !widget.home.extrasLoading) ...[
            const SizedBox(height: 16),
            ..._failed(widget.state, widget.home),
          ],
        ],
      );
    },
  );
}

/// Teavitused (minu.js:287–292): the upkeep reminders by mail. The box rests until the extras say what the server holds
/// and while its request runs; an error says so under it, where the web stays silent.
class NotifyScreen extends StatefulWidget {
  const NotifyScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<NotifyScreen> createState() => _NotifyScreenState();
}

class _NotifyScreenState extends State<NotifyScreen> {
  String _error = '';

  @override
  void initState() {
    super.initState();
    _loadExtras(widget.home);
  }

  Future<void> _set(bool on) async {
    setState(() => _error = '');
    final res = await widget.home.setReminders(on);
    // null: signed out
    if (!mounted || res == null) return;
    setState(() => _error = res);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final v = home.view;
      final want = home.kontoBusy == 'reminders' ? home.kontoWant : null;
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('notify'),
        children: [
          const SizedBox(height: 20),
          PCheck(
            label: widget.state.t('home.reminderMail'),
            value: want is bool ? want : v.remindersOn,
            enabled: v.extrasLoaded && home.kontoBusy.isEmpty,
            onChanged: _set,
          ),
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)]
          // The box rests on the page's „Sees“ until the server says: a failed load says why
          else if (!v.extrasLoaded && home.extrasError.isNotEmpty && !home.extrasLoading) ...[const SizedBox(height: 12), ..._failed(widget.state, home)],
        ],
      );
    },
  );
}

/// Teavitused and Soovita show what only the extras know (the reminders, the link): a screen opened while they are missing,
/// after a failed load, asks for them again, after the frame, so no listener is told during a build
void _loadExtras(HomeState home) {
  if (home.extras != null || home.extrasLoading) return;
  WidgetsBinding.instance.addPostFrameCallback((_) {
    if (home.extras == null && !home.extrasLoading) home.loadExtras();
  });
}

/// A failed load of the extras, as Kodu says it (kodu_screen.dart): the line and „Proovi uuesti“. Shown only while no
/// load runs, so a retry under way does not read as a failure
List<Widget> _failed(AppState state, HomeState home) => [
  ErrLine(home.extrasError),
  PLink(label: state.t('app.retry'), onPressed: home.loadExtras),
];

/// The web's round initial: w-14 h-14 rounded-full bg-cream, font-serif text-2xl
class _Initial extends StatelessWidget {
  const _Initial(this.letter);
  final String letter;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Container(
      width: 56,
      height: 56,
      alignment: Alignment.center,
      decoration: const BoxDecoration(color: C.cream, shape: BoxShape.circle),
      child: Text(letter, style: serif(24), maxLines: 1),
    ),
  );
}

/// .p-sub-title. Where its longest word is wider than the screen („Порекомендовать“ on a 320 px phone) the letters get
/// smaller until it fits, so no word is cut in two; the web lets that word spill past the edge
class _Title extends StatelessWidget {
  const _Title(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        var style = Txt.subTitle;
        var size = style.fontSize!;
        // Never under the body's 16, so the title stays a title; past that a word that long breaks
        while (size > 16 && drawnWord(context, text, style) > box.maxWidth) {
          size -= 1;
          style = style.copyWith(fontSize: size);
        }
        return Text(text, style: style);
      });
}
