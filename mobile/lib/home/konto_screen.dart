import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../dates.dart';
import '../desk/homes_screen.dart' show adaptiveAction, shareSheet;
import '../theme.dart';
import '../widgets.dart';
import '../desk/confirm_screen.dart' show Labelled;
import '../desk/today.dart' show Tr;
import 'home_state.dart';
import 'kodu.dart';
import 'note_screen.dart';
import 'thread_screen.dart';

part 'telli_screen.dart';
part 'upkeep_screen.dart';

const _chev = Icon24(Icons24.chevRight, size: 18, color: C.muted);

/// Konto of the home (minu.js:137–212; plan osa 7a–7h2): the family's card, the rows whose screen the app has, in the
/// web's order, Kodud, and Logi välja.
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
        if (rows['people']!)
          PRow(name: v.minePaneTitle('people'), side: v.peopleRowValue.isEmpty ? null : v.peopleRowValue, trailing: _chev, onTap: () => open('people')),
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
          // The third group: Inimesed, Hooldus, Anna kodu üle (the owner) and Kustuta konto
          if (v.mineThird) ...[
            const SizedBox(height: 14),
            PRows(children: [
              if (rows['partners']!) PRow(name: v.minePaneTitle('partners'), trailing: _chev, onTap: () => open('partners')),
              if (rows['upkeep']!) PRow(name: v.minePaneTitle('upkeep'), trailing: _chev, onTap: () => open('upkeep')),
              if (rows['handover']!) PRow(name: v.minePaneTitle('handover'), trailing: _chev, onTap: () => open('handover')),
              if (rows['delete']!) PRow(name: v.minePaneTitle('delete'), trailing: _chev, onTap: () => open('delete')),
            ]),
          ],
          // Kodud (minu.js:197–212), with more than one home: one card, the title's line is the web's border-b
          if (home.homes.length > 1) ...[
            const SizedBox(height: 14),
            PRows(children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Semantics(header: true, child: Text(t('home.homesTitle'), style: Txt.sectionTitle)),
                ),
              ),
              for (final h in home.homes) _HomeLine(state: state, home: home, row: h),
            ]),
            if (home.homesError.isNotEmpty) ...[const SizedBox(height: 8), ErrLine(home.homesError)],
          ],
          const SizedBox(height: 12),
          PLink(label: t('home.logOut'), onPressed: state.signOut),
        ],
      );
    },
  );
}

/// A home of Kodud: its address on one line (the web's truncate), „See kodu“ under the open one and „Ava see kodu“
/// beside the others, as the web's shrink-0
class _HomeLine extends StatelessWidget {
  const _HomeLine({required this.state, required this.home, required this.row});
  final AppState state;
  final HomeState home;
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final address = '${row['address'] ?? ''}'.trim();
    final current = row['current'] == true;
    final text = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(address.isEmpty ? t('home.tabKodu') : address, style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis),
        if (current) ...[const SizedBox(height: 4), Eyebrow(t('home.currentHome'))],
      ],
    );
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      child: current
          ? Align(alignment: Alignment.centerLeft, child: text)
          : LayoutBuilder(builder: (context, box) {
              final label = t('home.openThisHome');
              final go = PGo2(
                label: home.kontoBusy == 'home:${row['id']}' ? t('desk.opening') : label,
                small: true,
                onPressed: home.kontoBusy.isEmpty ? () => state.openHome(home, '${row['id']}') : null,
              );
              // The button takes up to 65 % of the row, as PRow's side does; only where its whole label does not fit
              // there (320 px in Russian, the phone's larger text) does it stand under the address. Beside it the
              // address keeps what is left, as the web's truncate. 26: the button's padding and border
              if (drawnWord(context, label, Txt.go2, whole: true) + 26 > box.maxWidth * 0.65) {
                return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [text, const SizedBox(height: 8), go]);
              }
              return Row(children: [Expanded(child: text), const SizedBox(width: 16), go]);
            }),
    );
  }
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
        'people' => HomePeopleScreen(state: state, home: home),
        'partners' => HomePartnersScreen(state: state, home: home),
        'upkeep' => HomeUpkeepScreen(state: state, home: home),
        'handover' => HomeHandoverScreen(state: state, home: home),
        'delete' => HomeDeleteScreen(state: state, home: home),
        _ => NotifyScreen(state: state, home: home),
      },
    ),
  );
}

/// The web's .p-sub on a Konto screen: „‹ Konto“, the title, the screen, and its .p-order-bar when it has one. The way
/// back waits for a Konto request (HomeState.kontoBusy).
class _KontoFrame extends StatelessWidget {
  const _KontoFrame({
    required this.state,
    required this.home,
    required this.title,
    required this.children,
    this.bar,
    this.flowBar,
    this.back = 'home.tabMine',
  });
  final AppState state;
  final HomeState home;
  final String title;

  /// The text key of the way back: „‹ Konto“, or „‹ Kodu“ from Kodu's „Täida“
  final String back;
  final List<Widget> children;
  final Widget? bar;

  /// .p-order-bar.is-flow (Koristus, Lilled), sticky: right after a short form, at the bottom while the form is longer
  /// than the screen (main.css:650). With the keyboard up it ends the scroll instead, as the web's under the iOS
  /// keyboard: at 320 px ×1.94 the clean's bar is taller than the room above the keyboard
  final Widget? flowBar;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    // Read above the Scaffold: its body's MediaQuery has the keyboard taken out
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final bar = this.bar, flowBar = this.flowBar;
    final column = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PBack(label: state.t(back)),
        const SizedBox(height: 4),
        Semantics(header: true, child: _Title(title)),
        ...children,
      ],
    );
    return PopScope(
      canPop: home.kontoBusy.isEmpty,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: flowBar == null
              ? SingleChildScrollView(padding: EdgeInsets.fromLTRB(24, 16, 24, bar == null ? 40 + bottom : 24), child: column)
              // The scroll stays the first child either way, so the field in it keeps its focus as the keyboard comes
              : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Flexible(
                    child: SingleChildScrollView(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Padding(padding: const EdgeInsets.fromLTRB(24, 16, 24, 0), child: column),
                        // .is-flow's mt-6
                        const SizedBox(height: 24),
                        if (keyboard) _flowBox(flowBar, 0),
                      ]),
                    ),
                  ),
                  if (!keyboard) _flowBox(flowBar, bottom),
                ]),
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

Widget _flowBox(Widget bar, double bottom) => Container(
      padding: EdgeInsets.fromLTRB(24, 16, 24, 20 + bottom),
      decoration: const BoxDecoration(color: C.white, border: Border(top: BorderSide(color: C.line))),
      child: bar,
    );

/// Kokkulepe (minu.js:219–242): the rhythm, the price and what is included, „Lisaks iga korraga · Lilled“, then „Kirjuta
/// …, kui midagi muutub“. The flowers' row opens their Telli form over Kokkulepe (osa 7f2).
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
          if (v.serviceById('flowers') != null) ...[
            const SizedBox(height: 20),
            Eyebrow(t('home.alsoEach')),
            const SizedBox(height: 10),
            PRows(children: [
              PRow(
                name: t('home.addonFlowers'),
                side: t('home.addShort'),
                trailing: _chev,
                onTap: () => openTelli(context, state, home, 'flowers', back: 'home.dealPlain'),
              ),
            ]),
          ],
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
            _LinkBox(t: t, url: url, copied: _copied, onCopy: () => _copy(url)),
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

/// The link in a sheet with „Kopeeri“ / „Kopeeritud“ (the web's .p-sheet with .p-go-2): Soovita's link and Inimesed's
/// invite link
class _LinkBox extends StatelessWidget {
  const _LinkBox({required this.t, required this.url, required this.copied, required this.onCopy});
  final Tr t;
  final String url;
  final bool copied;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) => PSheet(
    padding: const EdgeInsets.fromLTRB(20, 6, 6, 6),
    // The button keeps its whole word, as the web's shrink-0; the link takes what is left. Where that would leave the
    // link under 72 px (the phone's larger text), the link stands over a button as wide as the card, so it stays
    // readable and nothing is pushed past the edge. The wider of its two words decides, so the row does not jump when
    // „Kopeeri“ becomes „Kopeeritud“.
    child: LayoutBuilder(builder: (context, box) {
      final link = Text(url, style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis);
      final copy = PGo2(label: t(copied ? 'home.copiedWord' : 'home.copyWord'), onPressed: onCopy);
      final button = 40 + math.max(drawnWord(context, t('home.copyWord'), Txt.go2, whole: true), drawnWord(context, t('home.copiedWord'), Txt.go2, whole: true));
      if (box.maxWidth - button - 12 < 72) {
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(0, 8, 14, 8), child: link),
          copy,
        ]);
      }
      return Row(children: [Expanded(child: link), const SizedBox(width: 12), copy]);
    }),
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
  const _Title(this.text, [this.own]);
  final String text;

  /// The sub-title's by default; Telli's tab title is the home title
  final TextStyle? own;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        var style = own ?? Txt.subTitle;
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

/// A card of Pere's form: the contact's id (none for a new one, so the server gives it one), its role and notify as the
/// server holds them, and its three fields
class _Card {
  _Card(Map<String, dynamic> c)
    : id = c['id'] == null ? '' : '${c['id']}',
      notify = c['notify'] != false,
      role = c['role'] == 'tenant' ? 'tenant' : 'household',
      name = TextEditingController(text: c['name'] is String ? c['name'] as String : ''),
      phone = TextEditingController(text: c['phone'] is String ? c['phone'] as String : ''),
      email = TextEditingController(text: c['email'] is String ? c['email'] as String : '');
  final String id;
  final bool notify;
  String role;
  final TextEditingController name, phone, email;

  Map<String, dynamic> get value =>
      {if (id.isNotEmpty) 'id': id, 'name': name.text, 'email': email.text, 'phone': phone.text, 'notify': notify, 'role': role};

  void dispose() {
    name.dispose();
    phone.dispose();
    email.dispose();
  }
}

/// A person's line on Pere (minu.js:465–479): the round initial, the name and its line, the badge on the right
class _Person extends StatelessWidget {
  const _Person({required this.initial, required this.name, required this.line, required this.badge, this.dark = false});
  final String initial, name, line, badge;

  /// The owner's dot is black (bg-black text-paper), a contact's cream
  final bool dark;

  @override
  Widget build(BuildContext context) {
    // The web's w-8 h-8 is in rem, so the circle grows with the text and the letter stays inside
    final d = math.max(32.0, MediaQuery.textScalerOf(context).scale(12) * 2.5);
    final dot = ExcludeSemantics(
      child: Container(
        width: d,
        height: d,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: dark ? C.black : C.cream, shape: BoxShape.circle),
        child: Text(initial, style: sans(12, color: dark ? C.paper : C.black), maxLines: 1),
      ),
    );
    // truncate: one line each, as the web's card
    final lines = [
      if (name.isNotEmpty) Text(name, style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis),
      if (line.isNotEmpty) Text(line, style: _muted14, maxLines: 1, overflow: TextOverflow.ellipsis),
    ];
    return LayoutBuilder(builder: (context, box) {
      // The badge beside the lines, as the web's flex row. Where the name's longest word would then not fit (the phone's
      // larger text, a long badge such as „PROPIETARIO“), the badge stands under the lines and the name keeps the row
      final word = drawnWord(context, badge.toUpperCase(), Txt.eyebrow, whole: true);
      if (drawnWord(context, name, sans(16)) > box.maxWidth - d - 24 - word) {
        // Under the lines, or from the card's edge where even the lines' width would cut it („PROPIETARIO“ at ×1.94)
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                dot,
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: lines)),
              ],
            ),
            const SizedBox(height: 4),
            Padding(padding: EdgeInsets.only(left: word > box.maxWidth - d - 12 ? 0 : d + 12), child: Eyebrow(badge)),
          ],
        );
      }
      return Row(
        children: [
          dot,
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: lines)),
          const SizedBox(width: 12),
          Eyebrow(badge),
        ],
      );
    });
  }
}

/// Pere (minu.js:461–510; plan osa 7d): the owner's card and a card per person. The owner adds, changes, marks a tenant
/// and removes on a form saved in one press: „Muuda“ and „Lisa inimene“ copy the list. Leaving with an open form keeps
/// it for the next opening (HomeState.peopleDraft), as the web's x-model keeps it on the page; „Loobu“ drops it, as
/// Juhised' (osa 7b). A member or a tenant reads the list.
class HomePeopleScreen extends StatefulWidget {
  const HomePeopleScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<HomePeopleScreen> createState() => _HomePeopleScreenState();
}

class _HomePeopleScreenState extends State<HomePeopleScreen> {
  /// The open form; null while the list is read
  List<_Card>? _form;
  bool _saved = false;
  Timer? _savedTimer;
  String _error = '';

  @override
  void initState() {
    super.initState();
    final draft = widget.home.peopleDraft;
    if (draft != null && widget.home.view.peopleButtons) _form = [for (final c in draft) _Card(c)];
  }

  @override
  void dispose() {
    _savedTimer?.cancel();
    final form = _form;
    widget.home.peopleDraft = form == null ? null : [for (final c in form) c.value];
    for (final c in form ?? const <_Card>[]) {
      c.dispose();
    }
    super.dispose();
  }

  /// „Loobu“: the list as the last load has it
  void _cancel() {
    final form = _form!;
    setState(() {
      _form = null;
      _error = '';
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final c in form) {
        c.dispose();
      }
    });
  }

  /// addContact and „Muuda“ (minu.html:412): the form from the list, a new empty card at its end for „Lisa inimene“
  void _open({bool add = false}) => setState(() {
    _form ??= [for (final c in widget.home.view.contacts) _Card(c)];
    if (add) _form!.add(_Card(const {}));
  });

  /// removeContact: the card leaves the form; its fields go after the frame that drops them
  void _drop(_Card card) {
    setState(() => _form!.remove(card));
    WidgetsBinding.instance.addPostFrameCallback((_) => card.dispose());
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    _savedTimer?.cancel();
    setState(() {
      _error = '';
      _saved = false;
    });
    final res = await widget.home.saveContacts([for (final c in _form!) c.value]);
    // null: signed out
    if (!mounted || res == null) return;
    if (res.isNotEmpty) {
      setState(() => _error = res);
      return;
    }
    final form = _form!;
    setState(() {
      _form = null;
      _saved = true;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final c in form) {
        c.dispose();
      }
    });
    _savedTimer = Timer(const Duration(seconds: 3), () {
      if (mounted) setState(() => _saved = false);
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
      final form = v.peopleButtons ? _form : null;
      final cards = form == null ? v.contacts : [for (final c in form) c.value];
      // Neither a tap nor a hardware keyboard's Tab reaches a field while it saves, as Juhised' fields
      Widget field(String label, Widget child) =>
          Labelled(label: label, child: ExcludeFocus(excluding: !free, child: IgnorePointer(ignoring: !free, child: child)));
      void typed(String _) => setState(() {});
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('people'),
        children: [
          const SizedBox(height: 12),
          Text(t('home.whoElse'), style: _muted14),
          const SizedBox(height: 20),
          PSheet(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
            child: _Person(initial: v.accountInitial, name: v.accountName, line: v.ownerEmail, badge: v.ownerBadge, dark: true),
          ),
          for (var i = 0; i < cards.length; i++) ...[
            const SizedBox(height: 12),
            PSheet(
              key: form == null ? ValueKey(cards[i]['id']) : ObjectKey(form[i]),
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Person(initial: v.contactInitial(cards[i]), name: v.contactName(cards[i]), line: v.contactLine(cards[i]), badge: v.contactBadge(cards[i])),
                  if (form != null) ...[
                    const SizedBox(height: 16),
                    Container(height: 1, color: C.line),
                    const SizedBox(height: 16),
                    field(
                      t('home.nameLabel'),
                      PField(controller: form[i].name, label: t('home.nameLabel'), hint: t('home.namePh'), maxLength: 120,
                          textCapitalization: TextCapitalization.words, onChanged: typed),
                    ),
                    const SizedBox(height: 16),
                    field(
                      t('home.phoneLabel'),
                      PField(controller: form[i].phone, label: t('home.phoneLabel'), hint: t('home.phonePh'), maxLength: 40,
                          keyboardType: TextInputType.phone, onChanged: typed),
                    ),
                    const SizedBox(height: 16),
                    // The server keeps 320 characters of an address (haldus-core.js sanitizeContacts)
                    field(
                      t('home.emailLabel'),
                      PField(controller: form[i].email, label: t('home.emailLabel'), maxLength: 320, keyboardType: TextInputType.emailAddress,
                          onChanged: typed),
                    ),
                    if (form[i].role == 'tenant') ...[const SizedBox(height: 12), Text(t('home.tenantHint'), style: _muted14)],
                    const SizedBox(height: 4),
                    // The web's flex justify-between: the two links at the card's edges, one under the other where they do not fit
                    SizedBox(
                      width: double.infinity,
                      child: Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        spacing: 16,
                        children: [
                          PLink(
                            label: v.roleLink(form[i].role),
                            onPressed: free ? () => setState(() => form[i].role = form[i].role == 'tenant' ? 'household' : 'tenant') : null,
                          ),
                          PLink(label: t('home.docRemove'), onPressed: free ? () => _drop(form[i]) : null),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
          if (v.peopleButtons) ...[
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 16,
                children: [
                  PLink(label: t('home.addPerson'), onPressed: free && cards.length < v.maxContacts ? () => _open(add: true) : null),
                  if (cards.isNotEmpty && form == null) PLink(label: t('home.edit'), onPressed: free ? _open : null),
                ],
              ),
            ),
          ],
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
          if (_saved) ...[const SizedBox(height: 12), Semantics(liveRegion: true, child: Text(t('home.saved'), style: sans(14)))],
          if (form != null) ...[
            const SizedBox(height: 16),
            PGo(label: home.kontoBusy == 'contacts' ? t('home.docSaving') : t('home.save'), onPressed: free ? _save : null),
            const SizedBox(height: 4),
            Center(child: PLink(label: t('home.docCancel'), onPressed: free ? _cancel : null)),
          ],
        ],
      );
    },
  );
}

/// Inimesed sinu kodu juures (minu.js:434–458; plan osa 7d): the specialists who come to the home, „Eemalda“ for the
/// owner where the server allows it, and the invite link for work nobody holds yet, sent through the phone's share sheet
class HomePartnersScreen extends StatefulWidget {
  const HomePartnersScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<HomePartnersScreen> createState() => _HomePartnersScreenState();
}

class _HomePartnersScreenState extends State<HomePartnersScreen> {
  /// The role last pressed, whose link the box shows (the web's inviteRole), and its „Kopeeritud“ (inviteDidCopy)
  String _role = '';
  bool _copied = false;
  String _error = '', _inviteError = '';

  @override
  void initState() {
    super.initState();
    final home = widget.home;
    if (home.typeChanged && !home.extrasLoading) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (home.typeChanged && !home.extrasLoading) home.loadExtras();
      });
    } else {
      _loadExtras(home);
    }
  }

  Future<void> _remove(Map<String, dynamic> p) async {
    final t = widget.state.t;
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('home.disconnectAsk')),
        actions: [
          adaptiveAction(context, label: t('home.docCancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.docRemove'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _error = '');
    final r = await widget.home.disconnectPartner(p);
    if (!mounted || r == null) return;
    setState(() => _error = r);
  }

  /// sendHomeInvite: the link in the box, then the phone's share sheet with the words „Kopeeri“ copies. A sheet that does
  /// not open leaves the link in the box, as the web
  Future<void> _invite(BuildContext context, String role) async {
    final box = context.findRenderObject() as RenderBox?;
    final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
    setState(() {
      _role = role;
      _inviteError = '';
      _copied = false;
    });
    final r = await widget.home.sendHomeInvite(role);
    if (!mounted || r == null) return;
    if (r.error.isNotEmpty) {
      setState(() => _inviteError = r.error);
      return;
    }
    await shareSheet(widget.home.view.inviteText(r.url), origin);
  }

  /// copyHomeInvite: a failed copy leaves the link on the screen and says nothing, as the web
  Future<void> _copy(String text) async {
    try {
      await Clipboard.setData(ClipboardData(text: text));
      if (mounted) setState(() => _copied = true);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final v = home.view;
      final free = home.kontoBusy.isEmpty;
      final url = home.inviteUrls[_role] ?? '';
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('partners'),
        children: [
          if ((!v.extrasLoaded || home.typeChanged) && home.extrasError.isNotEmpty && !home.extrasLoading) ...[
            const SizedBox(height: 16),
            ..._failed(widget.state, home),
          ],
          if (v.partners.isNotEmpty) ...[
            const SizedBox(height: 20),
            PRows(
              children: [
                for (final p in v.partners)
                  Padding(
                    key: ValueKey(p['category']),
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                    child: LayoutBuilder(builder: (context, box) {
                      final label = '${p['label'] ?? ''}';
                      final contact = v.partnerContact(p);
                      final phone = '${p['phone'] ?? ''}', email = '${p['email'] ?? ''}';
                      // „phone · e-mail“ on one line as the web's truncate. Where it does not fit, the phone, which the
                      // owner calls, has its own line and breaks at its spaces rather than lose a digit
                      Widget who(double width) => Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (label.isNotEmpty) ...[Eyebrow(label), const SizedBox(height: 4)],
                          Text(v.partnerLine(p), style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis),
                          if (contact.isNotEmpty) const SizedBox(height: 2),
                          if (contact.isNotEmpty && (phone.isEmpty || drawnWord(context, contact, _muted14, whole: true) <= width))
                            Text(contact, style: _muted14, maxLines: 1, overflow: TextOverflow.ellipsis)
                          else if (contact.isNotEmpty) ...[
                            Text(phone, style: _muted14),
                            if (email.isNotEmpty) Text(email, style: _muted14, maxLines: 1, overflow: TextOverflow.ellipsis),
                          ],
                        ],
                      );
                      if (!v.canDisconnect(p)) return who(box.maxWidth);
                      // „Eemalda“ beside the lines as the web's flex line, keeping the width of „Eemaldan…“ so the lines
                      // do not move while it runs. Where the work's longest word would then break, the link stands under
                      PLink link({bool end = false}) => PLink(
                        label: home.kontoBusy == 'partner:${p['category']}' ? t('home.removing') : t('home.docRemove'),
                        onPressed: free ? () => _remove(p) : null,
                        end: end,
                      );
                      final linkWidth = math.max(
                        drawnWord(context, t('home.docRemove'), Txt.link, whole: true),
                        drawnWord(context, t('home.removing'), Txt.link, whole: true),
                      ).ceilToDouble() + 1;
                      // The phone is what the owner calls: where it would break beside the link, the link goes under
                      final room = box.maxWidth - 12 - linkWidth;
                      if (drawnWord(context, label.toUpperCase(), Txt.eyebrow) > room || drawnWord(context, phone, _muted14, whole: true) > room) {
                        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [who(box.maxWidth), link()]);
                      }
                      return Row(children: [Expanded(child: who(room)), const SizedBox(width: 12), SizedBox(width: linkWidth, child: link(end: true))]);
                    }),
                  ),
              ],
            ),
          ],
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
          if (v.inviteShown) ...[
            SizedBox(height: v.partners.isNotEmpty ? 32 : 20),
            Eyebrow(t('home.whoElseComes')),
            const SizedBox(height: 8),
            Text(t('home.invitePeopleLead'), style: _muted14),
            const SizedBox(height: 4),
            Wrap(
              spacing: 20,
              children: [
                for (final c in v.invitableRoles)
                  // The wider of the work and „Saadan…“, measured where the link is drawn, so the next work does not
                  // move while it sends
                  Builder(
                    builder: (context) => SizedBox(
                      width: math.max(
                        drawnWord(context, '${c['label'] ?? ''}', Txt.link, whole: true),
                        drawnWord(context, t('home.telliSending'), Txt.link, whole: true),
                      ).ceilToDouble() + 1,
                      child: PLink(
                        label: home.kontoBusy == 'invite:${c['id']}' ? t('home.telliSending') : '${c['label'] ?? ''}',
                        // The works of the old type rest until the new type's have loaded
                        onPressed: free && !home.typeChanged ? () => _invite(context, '${c['id']}') : null,
                      ),
                    ),
                  ),
              ],
            ),
            if (url.isNotEmpty) ...[
              const SizedBox(height: 14),
              _LinkBox(t: t, url: url, copied: _copied, onCopy: () => _copy(v.inviteText(url))),
            ],
            if (_inviteError.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_inviteError)],
          ],
        ],
      );
    },
  );
}

/// Anna kodu üle (minu.js:512–528; plan osa 7h1): the sentence, the new owner's name and address, „Anna üle“, and a
/// question before it, as the app's other irreversible presses (the web sends at once). Handed over, the app is on the
/// sign-in screen with „Link on saadetud…“, the web's own line its page never shows.
class HomeHandoverScreen extends StatefulWidget {
  const HomeHandoverScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<HomeHandoverScreen> createState() => _HomeHandoverScreenState();
}

class _HomeHandoverScreenState extends State<HomeHandoverScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  String _error = '';

  @override
  void dispose() {
    widget.home.endNote = '';
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  /// The server wants two letters of a name (haldus-core.js saleCustomer, 400 `name`), the web's form an address
  bool get _ready => _name.text.trim().length >= 2 && _email.text.trim().isNotEmpty;

  Future<void> _go() async {
    final t = widget.state.t;
    final to = _email.text.trim();
    FocusManager.instance.primaryFocus?.unfocus();
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('app.handoverAsk', {'email': to})),
        actions: [
          adaptiveAction(context, label: t('home.docCancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.handoverGo'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _error = '');
    final r = await widget.home.handOver(_name.text, to);
    if (r == null) return;
    // Before `mounted`: a 401 heard meanwhile may have closed the screen already
    if (r.end.isNotEmpty) return widget.state.homeEnded(widget.home, r.end);
    if (mounted) setState(() => _error = r.error);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final free = home.kontoBusy.isEmpty;
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: home.view.minePaneTitle('handover'),
        children: [
          const SizedBox(height: 12),
          Text(t('home.handoverBody'), style: _muted14),
          const SizedBox(height: 20),
          Labelled(
            label: t('home.nameLabel'),
            child: PField(
              controller: _name,
              label: t('home.nameLabel'),
              maxLength: 120,
              textCapitalization: TextCapitalization.words,
              // The address field and „Anna üle“ under it
              scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 20 + 28 + 56 + 24 + 56 + 20),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(height: 20),
          Labelled(
            label: t('home.emailLabel'),
            // No autofill: the phone would offer the person's own address, and a handover to oneself still deletes the
            // contacts and the wishes and stops the card (haldus.js:6368 does not compare)
            child: PField(
              controller: _email,
              label: t('home.emailLabel'),
              maxLength: 320,
              keyboardType: TextInputType.emailAddress,
              // „Anna üle“ and the gap above it; the button grows as its 16 px label (Android scales large sizes less) and
              // a long label wraps
              scrollPadding: EdgeInsets.fromLTRB(20, 20, 20, 24 + MediaQuery.textScalerOf(context).scale(16) / 16 * 56 + 20),
              onChanged: (_) => setState(() {}),
            ),
          ),
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
          const SizedBox(height: 24),
          PGo(label: home.kontoBusy == 'handover' ? t('home.handingOver') : t('home.handoverGo'), onPressed: free && _ready ? _go : null),
        ],
      );
    },
  );
}

/// Kustuta konto (minu.js:530–544; plan osa 7h1): a code to the account's address, the code, and the account is gone,
/// as the desk's (DeleteScreen, osa 5d), with its „Saada uus kood“, which the server's own sentences ask for. The steps
/// are this screen's own: leaving it starts again at the first button, and the code sent stays valid.
class HomeDeleteScreen extends StatefulWidget {
  const HomeDeleteScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<HomeDeleteScreen> createState() => _HomeDeleteScreenState();
}

class _HomeDeleteScreenState extends State<HomeDeleteScreen> {
  final _code = TextEditingController();

  /// The address the code went to; null before the first code
  String? _sentTo;
  String _error = '';

  /// The minute after a code, when the server sends no new one
  Timer? _wait;

  @override
  void dispose() {
    _wait?.cancel();
    widget.home.endNote = '';
    _code.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    setState(() => _error = '');
    final r = await widget.home.askDeleteCode();
    if (r == null || !mounted) return;
    if (r.error.isNotEmpty) return setState(() => _error = r.error);
    // A new code replaces the old one
    _code.clear();
    _wait?.cancel();
    _wait = Timer(const Duration(minutes: 1), () {
      if (mounted) setState(() => _wait = null);
    });
    setState(() => _sentTo = r.sentTo);
  }

  Future<void> _delete() async {
    setState(() => _error = '');
    final r = await widget.home.deleteAccount(_code.text);
    if (r == null) return;
    // Before `mounted`: a 401 heard meanwhile may have closed the screen already
    if (r.end.isNotEmpty) return widget.state.homeEnded(widget.home, r.end);
    if (mounted) setState(() => _error = r.error);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final free = home.kontoBusy.isEmpty;
      final sending = home.kontoBusy == 'delete code';
      final to = _sentTo;
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: home.view.minePaneTitle('delete'),
        children: [
          const SizedBox(height: 12),
          Text(home.view.deleteBody, style: _muted14),
          if (to == null) ...[
            const SizedBox(height: 24),
            PGo(label: sending ? t('home.telliSending') : t('home.deleteSendCode'), onPressed: free ? _ask : null),
          ] else ...[
            const SizedBox(height: 20),
            // The button the reader pressed is gone: this line says what happened
            Semantics(liveRegion: true, child: Text(t('home.deleteCodeSent', {'email': to}), style: sans(16))),
            const SizedBox(height: 20),
            // The sixth digit sends nothing, even when the phone fills the code in from the e-mail: a deletion that
            // cannot be undone waits for „Kustuta lõplikult“
            Labelled(
              label: t('home.deleteCodeLabel'),
              child: PField(
                controller: _code,
                label: t('home.deleteCodeLabel'),
                maxLength: 6,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                spacing: 16 * 0.3,
                // „Kustuta lõplikult“ and the gap above it; the button grows as its 16 px label (Android scales large
                // sizes less) and „Удалить окончательно“ wraps at ×2
                scrollPadding: EdgeInsets.fromLTRB(20, 20, 20, 24 + MediaQuery.textScalerOf(context).scale(16) / 16 * 56 + 20),
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(height: 24),
            PGo(
              label: home.kontoBusy == 'delete' ? t('home.deleting') : t('home.deleteGo'),
              onPressed: free && _code.text.length == 6 ? _delete : null,
            ),
            const SizedBox(height: 8),
            PLink(label: sending ? t('home.telliSending') : t('desk.resendCode'), onPressed: free && _wait == null ? _ask : null),
          ],
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
        ],
      );
    },
  );
}
