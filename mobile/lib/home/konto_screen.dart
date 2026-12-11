import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../desk/homes_screen.dart' show adaptiveAction, shareSheet;
import '../theme.dart';
import '../widgets.dart';
import '../desk/confirm_screen.dart' show Labelled;
import 'home_state.dart';
import 'kodu.dart';
import 'note_screen.dart';

const _chev = Icon24(Icons24.chevRight, size: 18, color: C.muted);

/// Konto of the home (minu.js:137–212; plan osa 7a–7c): the family's card, the rows whose screen the app has, in the
/// web's order, and Logi välja. Pere, the third group and the homes card come with their screens.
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
        if (rows['away']!) PRow(name: v.minePaneTitle('away'), side: v.awayRowValue, trailing: _chev, onTap: () => open('away')),
        if (rows['notes']!) PRow(name: v.minePaneTitle('notes'), trailing: _chev, onTap: () => open('notes')),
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

/// A Konto screen over the tab, „‹ Konto“ back (minu.html openMine); Kodu's „Täida“ opens Juhised as a form over Kodu
void openKonto(BuildContext context, AppState state, HomeState home, String pane, {bool edit = false, String back = 'home.tabMine'}) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (pane) {
        'deal' => DealScreen(state: state, home: home),
        'away' => HomeAwayScreen(state: state, home: home, back: back),
        'notes' => HomeNotesScreen(state: state, home: home, edit: edit, back: back),
        'share' => ShareScreen(state: state, home: home),
        _ => NotifyScreen(state: state, home: home),
      },
    ),
  );
}

/// The web's .p-sub on a Konto screen: „‹ Konto“, the title, the screen, and its .p-order-bar when it has one. The way
/// back waits for a Konto request (HomeState.kontoBusy).
class _KontoFrame extends StatelessWidget {
  const _KontoFrame({required this.state, required this.home, required this.title, required this.children, this.bar, this.back = 'home.tabMine'});
  final AppState state;
  final HomeState home;
  final String title;

  /// The text key of the way back: „‹ Konto“, or „‹ Kodu“ from Kodu's „Täida“
  final String back;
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
                PBack(label: state.t(back)),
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

/// Olen eemal (minu.js:243–265; plan osa 7c): the periods with „Eemalda“, the start and the end from the phone's
/// calendar in the home's days, a note, „Järgmine kuu“ and „See kuu“, then „Märgi eemalolek“. The form and its lines
/// are the screen's, as the desk's Eemalolek (osa 4e): leaving it empties them. Kodu's „Muuda eemalolekut“ opens it
/// over Kodu.
class HomeAwayScreen extends StatefulWidget {
  const HomeAwayScreen({super.key, required this.state, required this.home, this.back = 'home.tabMine'});
  final AppState state;
  final HomeState home;

  /// „‹ Konto“, or „‹ Kodu“ from Kodu's card
  final String back;

  @override
  State<HomeAwayScreen> createState() => _HomeAwayScreenState();
}

class _HomeAwayScreenState extends State<HomeAwayScreen> {
  final _note = TextEditingController();
  String _from = '', _to = '', _error = '', _done = '';

  @override
  void initState() {
    super.initState();
    // The list is the extras'
    _loadExtras(widget.home);
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  /// The web's two <input type="date">: the start from today, the end from the start, both in the home's days, the
  /// calendar's last day two years ahead as Muuda aega's (osa 6c), the end's no further than the server's longest
  /// period. A new start after the end, or too far before it, empties the end: the phone's calendar cannot clear it as
  /// the web's field can.
  Future<void> _pick(bool start) async {
    final t = widget.state.t;
    final v = widget.home.view;
    final today = v.todayStr;
    final first = start || _from.isEmpty ? today : _from;
    var last = shiftDateString(today, 730);
    final cap = shiftDateString(first, v.maxAwayDays);
    if (!start && cap.compareTo(last) < 0) last = cap;
    var at = start ? _from : (_to.isEmpty ? _from : _to);
    if (at.isEmpty || at.compareTo(first) < 0) at = first;
    if (at.compareTo(last) > 0) at = last;
    FocusManager.instance.primaryFocus?.unfocus();
    final picked = await showDatePicker(
      context: context,
      // Its own words, as Muuda aega's: the field's label, „Loobu“ and „Valmis“; English as the app writes a day, its
      // week from Monday
      helpText: t(start ? 'home.fromLabel' : 'home.untilLabel'),
      cancelText: t('home.docCancel'),
      confirmText: t('desk.doneClose'),
      locale: widget.state.lang == 'en' ? const Locale('en', 'GB') : null,
      initialDate: DateTime.parse(at),
      firstDate: DateTime.parse(first),
      lastDate: DateTime.parse(last),
      // The calendar only: the pencil's typing mode speaks Material's own Estonian in the teie-form („Sisestage kuupäev“)
      initialEntryMode: DatePickerEntryMode.calendarOnly,
    );
    if (picked == null || !mounted) return;
    final day = picked.toIso8601String().substring(0, 10);
    setState(() {
      if (!start) {
        _to = day;
        return;
      }
      _from = day;
      if (_to.isNotEmpty && (_to.compareTo(day) < 0 || _to.compareTo(shiftDateString(day, v.maxAwayDays)) > 0)) _to = '';
    });
  }

  void _preset(int offset) {
    final p = widget.home.view.awayPreset(offset);
    setState(() {
      _from = p.from;
      _to = p.to;
    });
  }

  Future<void> _add() async {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _error = '';
      _done = '';
    });
    final r = await widget.home.addAway(_from, _to, _note.text);
    // null: one runs, or signed out
    if (!mounted || r == null) return;
    setState(() {
      _error = r.error;
      _done = r.done;
      if (r.error.isEmpty) {
        _from = '';
        _to = '';
        _note.clear();
      }
    });
  }

  /// The web's confirm(awayRemoveAsk): „Loobu“ and „Eemalda“, as Võta tagasi's (osa 6b)
  Future<void> _remove(Map<String, dynamic> p) async {
    final t = widget.state.t;
    FocusManager.instance.primaryFocus?.unfocus();
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('home.awayRemoveAsk')),
        actions: [
          adaptiveAction(context, label: t('home.docCancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.docRemove'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() {
      _error = '';
      _done = '';
    });
    final r = await widget.home.removeAway(p);
    if (!mounted || r == null) return;
    setState(() {
      _error = r.error;
      _done = r.done;
    });
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final v = home.view;
      final free = home.kontoBusy.isEmpty;
      final busy = !free;
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('away'),
        back: widget.back,
        children: [
          const SizedBox(height: 16),
          Text(t('home.awayLead'), style: _muted14),
          if (!v.extrasLoaded && home.extrasError.isNotEmpty && !home.extrasLoading) ...[const SizedBox(height: 12), ..._failed(widget.state, home)],
          if (v.away.isNotEmpty) ...[
            const SizedBox(height: 16),
            PRows(
              children: [
                for (final p in v.away)
                  Padding(
                    key: ValueKey(p['id']),
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                    child: LayoutBuilder(builder: (context, box) {
                      // The days and „Eemalda“ side by side as the web's flex line. Where the days' longest word would
                      // then break („декабря“ at 320 px and the phone's larger text), the link stands under the days.
                      // The link keeps the width of the longer of its two labels, so the days do not move while it runs
                      final days = Text(v.awayRange(p), style: sans(16));
                      PLink link({bool end = false}) => PLink(
                        label: home.kontoBusy == 'away:${p['id']}' ? t('home.removing') : t('home.docRemove'),
                        onPressed: free ? () => _remove(p) : null,
                        end: end,
                      );
                      final linkWidth = math.max(
                        drawnWord(context, t('home.docRemove'), Txt.link, whole: true),
                        drawnWord(context, t('home.removing'), Txt.link, whole: true),
                      ).ceilToDouble() + 1;
                      if (drawnWord(context, v.awayRange(p), sans(16)) > box.maxWidth - 12 - linkWidth) {
                        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [days, link()]);
                      }
                      return Row(children: [Expanded(child: days), const SizedBox(width: 12), SizedBox(width: linkWidth, child: link(end: true))]);
                    }),
                  ),
              ],
            ),
          ],
          // One under the other, where the web's grid has two columns: a long day with its year keeps its size
          const SizedBox(height: 16),
          Labelled(
            label: t('home.fromLabel'),
            child: PSelect(label: t('home.fromLabel'), value: _from.isEmpty ? '' : v.pickedDay(_from), wrap: true, onTap: free ? () => _pick(true) : null),
          ),
          const SizedBox(height: 12),
          Labelled(
            label: t('home.untilLabel'),
            child: PSelect(label: t('home.untilLabel'), value: _to.isEmpty ? '' : v.pickedDay(_to), wrap: true, onTap: free ? () => _pick(false) : null),
          ),
          const SizedBox(height: 8),
          // Neither a tap nor a hardware keyboard's Tab reaches the note while a request runs, as Juhised' fields; the
          // server keeps 300 characters of it
          ExcludeFocus(
            excluding: busy,
            child: IgnorePointer(
              ignoring: busy,
              // The hint names it, as the web's aria-label; the same words as a label would be read twice
              child: PField(controller: _note, hint: t('home.awayNotePh'), maxLength: 300),
            ),
          ),
          Wrap(
            spacing: 20,
            children: [
              PLink(label: t('home.awayNextMonth'), onPressed: free ? () => _preset(1) : null),
              PLink(label: t('home.awayThisMonth'), onPressed: free ? () => _preset(0) : null),
            ],
          ),
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
          if (_done.isNotEmpty) ...[const SizedBox(height: 12), Semantics(liveRegion: true, child: Text(_done, style: sans(14)))],
          const SizedBox(height: 20),
          PGo(
            label: home.kontoBusy == 'away' ? t('home.marking') : t('home.awaySave'),
            onPressed: free && _from.isNotEmpty ? _add : null,
          ),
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

/// Juhised koduhoidjale (minu.js:303–337; plan osa 7b): what the housekeeper should know. The read view first; „Muuda“,
/// an empty profile or Kodu's „Täida“ open the form on the same screen. The form is filled from the last load as it
/// opens, after „Loobu“ and after a save; a load does not touch it. Leaving with unsaved text keeps it for the next
/// opening (HomeState.profileDraft), as the web's x-model keeps it on the page.
class HomeNotesScreen extends StatefulWidget {
  const HomeNotesScreen({super.key, required this.state, required this.home, this.edit = false, this.back = 'home.tabMine'});
  final AppState state;
  final HomeState home;

  /// Kodu's „Täida“: the form at once (minu.html runNext: profileEditing = true)
  final bool edit;
  final String back;

  @override
  State<HomeNotesScreen> createState() => _HomeNotesScreenState();
}

class _HomeNotesScreenState extends State<HomeNotesScreen> {
  final _fields = {for (final k in profileKeys) k: TextEditingController()};

  /// The fields as the last load had them when the form was filled: what profileBody calls untouched
  Map<String, String> _base = const {};
  late bool _editing = widget.edit || widget.home.profileDraft != null || widget.home.view.profileFilled.isEmpty;
  bool _saved = false;
  Timer? _savedTimer;
  String _error = '', _typeError = '';

  @override
  void initState() {
    super.initState();
    final draft = widget.home.profileDraft;
    if (draft == null) {
      _fill();
    } else {
      // What was typed and not saved, with the fields it was typed over
      _base = draft.base;
      for (final k in profileKeys) {
        _fields[k]!.text = draft.typed[k] ?? '';
      }
    }
    // The segments wait for the extras: asked here when they are missing, as Teavitused
    _loadExtras(widget.home);
  }

  @override
  void dispose() {
    _savedTimer?.cancel();
    final typed = {for (final e in _fields.entries) e.key: e.value.text};
    widget.home.profileDraft = _editing && profileKeys.any((k) => typed[k] != _base[k]) ? (typed: typed, base: _base) : null;
    for (final c in _fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _fill() {
    final hp = widget.home.view.homeProfile;
    _base = {for (final k in profileKeys) k: hp[k] is String ? hp[k] as String : ''};
    for (final k in profileKeys) {
      _fields[k]!.text = _base[k]!;
    }
  }

  Future<void> _save() async {
    // The fields rest while it runs: a word added meanwhile would be lost when the read view comes back
    FocusManager.instance.primaryFocus?.unfocus();
    _savedTimer?.cancel();
    setState(() {
      _error = '';
      _saved = false;
    });
    final res = await widget.home.saveProfile({for (final e in _fields.entries) e.key: e.value.text}, _base);
    // null: signed out
    if (!mounted || res == null) return;
    if (res.isNotEmpty) {
      setState(() => _error = res);
      return;
    }
    setState(() {
      _fill();
      _editing = false;
      _saved = true;
      _typeError = '';
    });
    _savedTimer = Timer(const Duration(seconds: 3), () {
      if (mounted) setState(() => _saved = false);
    });
  }

  Future<void> _type(String kind) async {
    setState(() => _typeError = '');
    final res = await widget.home.setHomeType(kind);
    if (!mounted || res == null) return;
    setState(() => _typeError = res);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final v = home.view;
      final busy = home.kontoBusy == 'profile';
      final free = home.kontoBusy.isEmpty;
      final filled = v.profileFilled;
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('notes'),
        back: widget.back,
        children: [
          const SizedBox(height: 12),
          Text(t('home.keeperSees'), style: _muted14),
          if (!_editing) ...[
            if (filled.isNotEmpty) ...[
              const SizedBox(height: 20),
              PSheet(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final (i, f) in filled.indexed) ...[
                      if (i > 0) const SizedBox(height: 16),
                      Eyebrow(f.label),
                      const SizedBox(height: 4),
                      // whitespace-pre-line: the lines as written; the door code stays off the screen (accessSaved)
                      Text(v.profileText(f.key), style: _noteText),
                    ],
                  ],
                ),
              ),
            ],
            if (_saved) ...[const SizedBox(height: 12), Semantics(liveRegion: true, child: Text(t('home.saved'), style: sans(14)))],
            const SizedBox(height: 8),
            PLink(
              label: t('home.edit'),
              onPressed: () => setState(() {
                _fill();
                _editing = true;
                _saved = false;
              }),
            ),
          ] else ...[
            if (v.homeTypeShown) ...[
              const SizedBox(height: 20),
              _segments(context, home, v),
              if (_typeError.isNotEmpty) ...[
                const SizedBox(height: 12),
                ErrLine(_typeError),
              ] else if (!v.extrasLoaded && home.extrasError.isNotEmpty && !home.extrasLoading) ...[
                const SizedBox(height: 12),
                ..._failed(widget.state, home),
              ],
            ],
            for (final f in v.profileFields) ...[
              const SizedBox(height: 20),
              Labelled(
                label: f.label,
                // Neither a tap nor a hardware keyboard's Tab reaches a field while it saves: what was sent is what shows
                child: ExcludeFocus(
                  excluding: busy,
                  child: IgnorePointer(
                    ignoring: busy,
                    child: f.long
                        ? PArea(controller: _fields[f.key]!, label: f.label, hint: f.hint, lines: 3, maxLength: 500)
                        : PField(controller: _fields[f.key]!, label: f.label, hint: f.hint, maxLength: 300),
                  ),
                ),
              ),
            ],
            if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
            const SizedBox(height: 24),
            PGo(label: busy ? t('home.docSaving') : t('home.save'), onPressed: free ? _save : null),
            const SizedBox(height: 4),
            Center(
              child: PLink(
                label: t('home.docCancel'),
                onPressed: free
                    ? () => setState(() {
                        _fill();
                        _editing = false;
                        _error = '';
                        _typeError = '';
                      })
                    : null,
              ),
            ),
          ],
        ],
      );
    },
  );

  /// .p-seg ×3 (minu.js:318–322): side by side as the web; under each other where a label's longest word would not fit
  /// its third („Apartamento“ up to 390 px, „Квартира“ at 320 px). The pressed one shows while it runs (kontoWant); they rest before the extras and while a request runs.
  Widget _segments(BuildContext context, HomeState home, HomeView v) => LayoutBuilder(
    builder: (context, box) {
      final style = sans(15);
      final third = (box.maxWidth - 16) / 3;
      // PChoice keeps 4 px and its 1 px border inside on each side
      final stack = homeTypes.any((k) => drawnWord(context, v.homeTypeLabel(k), style) > third - 10);
      // The server's type also before the extras, where the web shows none chosen
      final chosen = home.kontoBusy == 'type' ? home.kontoWant : v.savedHomeType;
      final rest = home.extras == null || home.kontoBusy.isNotEmpty;
      // Before the extras they wait and look it, as Teavitused' box; beside „Salvestan…“ the button says why
      Widget seg(String k) => Opacity(
        opacity: home.extras == null ? 0.4 : 1,
        child: PChoice(
          on: chosen == k,
          label: v.homeTypeLabel(k),
          onTap: rest ? null : () => _type(k),
          builder: (fg) => Text(
            v.homeTypeLabel(k),
            style: style.copyWith(color: fg),
            textAlign: TextAlign.center,
          ),
        ),
      );
      if (stack) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final (i, k) in homeTypes.indexed) ...[if (i > 0) const SizedBox(height: 8), seg(k)],
          ],
        );
      }
      // One height for the three, as the web's grid: „Casa de campo“ on two lines does not stand taller alone
      return IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final (i, k) in homeTypes.indexed) ...[if (i > 0) const SizedBox(width: 8), Expanded(child: seg(k))],
          ],
        ),
      );
    },
  );
}

/// The read view's text: text-sm leading-relaxed
final _noteText = sans(14, height: 1.625);
