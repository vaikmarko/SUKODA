import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'app_state.dart';
import 'desk/account.dart';
import 'desk/account_screen.dart';
import 'desk/desk_state.dart';
import 'desk/homes_screen.dart';
import 'desk/money.dart';
import 'desk/requests.dart';
import 'desk/requests_screen.dart';
import 'desk/today_screen.dart';
import 'home/kodu_screen.dart';
import 'home/konto_screen.dart';
import 'home/thread_screen.dart';
import 'languages.dart';
import 'push.dart';
import 'theme.dart';
import 'widgets.dart';

/// The desk on a phone: the dock Tööd / Soovid / Kodud as haldus.html (166–182), Konto from the header icon.
/// Tööd is slice 3; Soovid and Kodud show their title until slices 3b and 4.
class DeskShell extends StatefulWidget {
  const DeskShell({super.key, required this.state});
  final AppState state;

  @override
  State<DeskShell> createState() => _DeskShellState();
}

class _DeskShellState extends State<DeskShell> {
  int _tab = 0;
  static const _tabs = ['desk.tabToday', 'desk.tabWishes', 'desk.tabHomes'];

  /// Kept from the start: after a sign-out the state has no desk, and the clock still has to stop
  late final DeskState _desk = widget.state.desk!;

  @override
  void initState() {
    super.initState();
    _desk.start();
    widget.state.link.addListener(_follow);
    if (widget.state.link.value != null) WidgetsBinding.instance.addPostFrameCallback((_) => _follow());
    // A cleaner's first sign-in after the signup: Pane hinnad paika over Tööd, once (haldus.html afterEntry, plan osa 5e)
    if (_desk.pricingStep) {
      _desk.pricingStep = false;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.of(context).push(_page((_) => ServicesScreen(state: widget.state, desk: _desk, pricing: true)));
      });
    }
  }

  @override
  void dispose() {
    widget.state.link.removeListener(_follow);
    _desk.pause();
    super.dispose();
  }

  /// A tapped notice: its tab, with the data as it is now
  void _follow() {
    final to = widget.state.link.value;
    if (to == null || !mounted) return;
    widget.state.link.value = null;
    if (!to.desk) return;
    _closeOver(context);
    setState(() => _tab = to.tab);
    unawaited(_desk.reload());
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: _desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final s = widget.state;
    final waiting = _desk.view.pendingRequests.length;
    return _DockScaffold(
      dockLabel: s.t('desk.deskWord'),
      side: 17,
      // Pulling a tab down is the web's „Uuenda“ button (haldus.html:137)
      onRefresh: _desk.reload,
      toast: _desk.toast,
      items: [
        DockItem(Icons24.calendar, s.t('desk.tabToday')),
        DockItem(Icons24.wishes, s.t('desk.tabWishes'), dot: waiting == 0 ? '' : s.t('app.wishesDot', {'n': '$waiting'})),
        DockItem(Icons24.home, s.t('desk.tabHomes')),
      ],
      active: _tab,
      onTap: (i) => setState(() => _tab = i),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Semantics(header: true, child: Text(s.t(_tabs[_tab]), style: Txt.homeTitle))),
          const SizedBox(width: 12),
          PIconBtn(
            svg: Icons24.person,
            label: s.t('desk.tabAccount'),
            onPressed: () {
              // Teenitud and Pakett's invoices are read as Konto opens, as the web's openView('account')
              unawaited(_desk.loadMoney());
              Navigator.of(context).push(_page((_) => DeskAccount(state: s, backKey: _tabs[_tab])));
            },
          ),
        ]),
        PushCard(state: s, desk: true),
        if (_tab == 0) ...[const SizedBox(height: 20), TodayView(state: s, desk: _desk)],
        if (_tab == 1) ...[const SizedBox(height: 20), WishesView(state: s, desk: _desk)],
        if (_tab == 2) ...[const SizedBox(height: 20), HomesView(state: s, desk: _desk)],
      ]),
    );
  }
}

/// The home: the dock Kodu / Telli / Konto as minu.html (2163–2179)
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.state});
  final AppState state;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    widget.state.link.addListener(_follow);
    if (widget.state.link.value != null) WidgetsBinding.instance.addPostFrameCallback((_) => _follow());
  }

  @override
  void dispose() {
    widget.state.link.removeListener(_follow);
    super.dispose();
  }

  /// A tapped notice: the wish's thread. A wish the phone has not loaded yet is looked for on Telli, and one the home
  /// no longer has leaves the person there
  Future<void> _follow() async {
    final s = widget.state;
    final to = s.link.value, home = s.home;
    if (to == null || home == null || !mounted) return;
    s.link.value = null;
    if (to.desk) return;
    final kept = _closeOver(context, thread: to.request);
    setState(() => _tab = to.tab);
    // Not over a screen that stayed: its own pop would close the thread instead
    bool open() {
      if (!mounted || _tab != to.tab || !(ModalRoute.of(context)?.isCurrent ?? false)) return false;
      final r = home.request(to.request);
      if (r != null) openThread(context, s, home, r, back: 'home.tabServices');
      return r != null;
    }

    final done = kept || open();
    // The return to the app may have started a newer load of the home, which leaves the extras to this one
    if (home.extras == null || !await home.reload()) await home.loadExtras();
    if (!done) open();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    // Kept from the start: after a sign-out the state has no home, and the shell is still drawn once
    final home = s.home;
    return _DockScaffold(
      dockLabel: s.t('home.navMain'),
      items: [
        DockItem(Icons24.home, s.t('home.tabKodu')),
        DockItem(Icons24.order, s.t('home.tabServices')),
        DockItem(Icons24.person, s.t('home.tabMine')),
      ],
      active: _tab,
      onTap: (i) {
        setState(() => _tab = i);
        // Konto's Kodud (osa 7h2): the list as it is now, each time Konto opens
        if (i == 2) home?.kontoOpened();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Once a visit is coming (minu.html:400)
        if (home != null) ListenableBuilder(listenable: home, builder: (context, _) => home.extras != null && home.view.upcomingBookings.isNotEmpty ? PushCard(state: s, desk: false) : const SizedBox.shrink()),
        _tab == 0 && home != null
          // runNext's calm card: activeTab = 'extras'
          ? KoduTab(state: s, home: home, onOrder: () => setState(() => _tab = 1))
          : _tab == 1 && home != null
          ? TelliTab(state: s, home: home)
          : _tab == 2 && home != null
          ? KontoTab(state: s, home: home, langRow: _langRow(context, s, 'home', 'home.tabMine'))
          : _tab < 2
          ? Semantics(header: true, child: Text(s.t(_tab == 0 ? 'home.tabKodu' : 'home.tabServices'), style: Txt.homeTitle))
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Semantics(header: true, child: Text(s.t('home.tabMine'), style: Txt.homeTitle)),
              const SizedBox(height: 20),
              PRows(children: [_langRow(context, s, 'home', 'home.tabMine')]),
              const SizedBox(height: 12),
              PLink(label: s.t('home.logOut'), onPressed: s.signOut),
            ]),
      ]),
    );
  }
}

/// Back to the dock for a tapped notice. A screen that holds its back button while it saves stays, and the tab waits
/// under it; so does the notice's own thread, with the reply being written in it. True: that thread is in front.
bool _closeOver(BuildContext context, {String thread = ''}) {
  var kept = false;
  Navigator.of(context).popUntil((r) {
    kept = thread.isNotEmpty && r.settings.arguments == thread;
    return kept || r.isFirst || r.popDisposition == RoutePopDisposition.doNotPop;
  });
  return kept;
}

/// „Luba teavitused“ (public/push.js, #push-offer in both portals): until the person answers it once in this view
class PushCard extends StatefulWidget {
  const PushCard({super.key, required this.state, required this.desk});
  final AppState state;
  final bool desk;

  @override
  State<PushCard> createState() => _PushCardState();
}

class _PushCardState extends State<PushCard> {
  bool _busy = false;

  Future<void> _answer(Future<void> Function({required bool desk}) act) async {
    setState(() => _busy = true);
    await act(desk: widget.desk);
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.state.t;
    final push = widget.state.push;
    if (push == null) return const SizedBox.shrink();
    return ListenableBuilder(listenable: push, builder: (context, _) => push.unanswered(desk: widget.desk) ? _card(context, t, push) : const SizedBox.shrink());
  }

  Widget _card(BuildContext context, String Function(String, [Map<String, String>]) t, Push push) {
    final allow = PGo(label: t('push.allow'), small: true, onPressed: _busy ? null : () => _answer(push.allow));
    final later = PGo2(label: t('push.later'), small: true, onPressed: _busy ? null : () => _answer(push.later));
    return Padding(
      padding: EdgeInsets.only(top: widget.desk ? 20 : 0, bottom: widget.desk ? 0 : 24),
      child: PSheet(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Eyebrow(t('push.label')),
          const SizedBox(height: 8),
          Text(t(widget.desk ? 'push.deskLead' : 'push.homeLead'), style: sans(14, color: C.muted, height: 1.45)),
          const SizedBox(height: 16),
          LayoutBuilder(builder: (context, box) {
            // Beside each other as on the web while the longest word fits its half; 26: the button's padding and border
            final room = (box.maxWidth - 10) / 2 - 26;
            if (drawnWord(context, t('push.allow'), Txt.go.copyWith(fontSize: 15)) > room || drawnWord(context, t('push.later'), Txt.go2) > room) {
              return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [allow, const SizedBox(height: 10), later]);
            }
            return Row(children: [Expanded(child: allow), const SizedBox(width: 10), Expanded(child: later)]);
          }),
        ]),
      ),
    );
  }
}

/// Konto of the desk (haldus.html 651–706): the provider's card, the rows in the web's order and Logi välja. The rows of
/// later parts (the month, services, plan, colleague, deleting) come in their own place with them.
class DeskAccount extends StatelessWidget {
  const DeskAccount({super.key, required this.state, required this.backKey});
  final AppState state;

  /// The text key of the view it returns to: a key, so the word follows a language chosen on the way
  final String backKey;

  @override
  Widget build(BuildContext context) {
    // Kept from the start: after a sign-out the state has no desk, and the screen is still drawn once
    final desk = state.desk;
    return ListenableBuilder(
      listenable: Listenable.merge([state, ?desk]),
      builder: (context, _) {
        final s = state;
        final v = desk?.view;
        final name = '${v?.provider?['name'] ?? ''}';
        final meta = v?.accountMeta ?? '';
        const chev = Icon24(Icons24.chevRight, size: 18, color: C.muted);
        void open(AccountPart part) => openAccountPart(context, s, desk!, part);
        return _SubScreen(back: s.t(backKey), title: s.t('desk.tabAccount'), side: 17, children: [
          if (name.isNotEmpty) ...[
            PSheet(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name, style: Txt.rowName),
                if (meta.isNotEmpty) Text(meta, style: Txt.rowMeta),
              ]),
            ),
            const SizedBox(height: 12),
          ],
          if (v != null) ...[
            PRows(children: [
              // Kuu kokkuvõte and Teenitud (haldus.html 661–668, osa 5c)
              if (v.hasOwnClients) PRow(name: v.monthRowLabel, side: v.euroShort(v.currentMonthCents), trailing: chev, onTap: () => open(AccountPart.month)),
              if ((desk?.earnedCents ?? 0) > 0) PSideLine(name: s.t('desk.earned'), side: v.earnedLabel(desk!.earnedCents!)),
              // Teenused ja hinnad: a cleaner's own prices (haldus.html:672, osa 5b)
              if (v.isCleaningProvider) PRow(name: s.t('desk.servicesTitle'), trailing: chev, onTap: () => open(AccountPart.services)),
              PRow(name: s.t('desk.workTitle'), side: v.workSide, trailing: chev, onTap: () => open(AccountPart.work)),
            ]),
            const SizedBox(height: 12),
          ],
          PRows(children: [
            // Pakett and Kutsu kolleeg (haldus.html 678–687, osa 5c)
            if (v != null) ...[
              PRow(name: s.t('desk.planLabel'), side: v.planRowText, trailing: chev, onTap: () => open(AccountPart.plan)),
              if (v.colleagueUrl != null) PRow(name: s.t('desk.colleagueTitle'), side: s.t('desk.colleagueSub'), trailing: chev, onTap: () => open(AccountPart.colleague)),
            ],
            _langRow(context, s, 'desk', 'desk.tabAccount'),
            if (v != null) ...[
              PRow(name: s.t('desk.awayTitle'), side: v.awaySide.isEmpty ? null : v.awaySide, trailing: chev, onTap: () => open(AccountPart.away)),
              PRow(name: s.t('desk.myDetails'), trailing: chev, onTap: () => open(AccountPart.profile)),
              // Last, as on the web (haldus.html:700, osa 5d)
              PRow(name: s.t('desk.deleteTitle'), trailing: chev, onTap: () => open(AccountPart.delete)),
            ],
          ]),
          const SizedBox(height: 12),
          PLink(label: s.t('desk.logOut'), onPressed: s.signOut),
        ]);
      },
    );
  }
}

/// Konto → Keel: the three languages as rows, the chosen one ticked (haldus.html 694–706)
class LanguageScreen extends StatelessWidget {
  const LanguageScreen({super.key, required this.state, required this.ns, required this.backKey});
  final AppState state;

  /// desk or home: whose texts the screen reads
  final String ns;
  final String backKey;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: state,
        builder: (context, _) => _SubScreen(back: state.t(backKey), title: state.t('$ns.langLabel'), side: ns == 'desk' ? 17 : 24, children: [
          PRows(children: [
            for (final l in languages)
              PRow(
                name: l.name,
                selected: state.lang == l.code,
                trailing: state.lang == l.code ? const Icon24(Icons24.tick) : null,
                onTap: () => state.setLang(l.code),
              ),
          ]),
        ]),
      );
}

PRow _langRow(BuildContext context, AppState s, String ns, String backKey) => PRow(
      name: s.t('$ns.langLabel'),
      side: languageName(s.lang),
      trailing: const Icon24(Icons24.chevRight, size: 18, color: C.muted),
      onTap: () => Navigator.of(context).push(_page((_) => LanguageScreen(state: s, ns: ns, backKey: backKey))),
    );

MaterialPageRoute<void> _page(WidgetBuilder builder) => MaterialPageRoute<void>(builder: builder);

/// A main screen with the floating dock; the content keeps clear of it (.p-has-dock)
class _DockScaffold extends StatelessWidget {
  const _DockScaffold({
    required this.dockLabel,
    required this.items,
    required this.active,
    required this.onTap,
    required this.child,
    this.onRefresh,
    this.toast = '',
    this.side = 24,
  });
  final String dockLabel;

  /// The page's side: the desk's main is px-4 (haldus.html:185), 17 px at the portal's 17 px root
  final double side;
  final List<DockItem> items;
  final int active;
  final ValueChanged<int> onTap;
  final Widget child;
  final Future<void> Function()? onRefresh;
  final String toast;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final scroll = SingleChildScrollView(
      // Each tab opens from its top, as the web's dock buttons scroll there (haldus.html:168)
      key: ValueKey(active),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(side, 24, side, 104 + bottom),
      child: SizedBox(width: double.infinity, child: child),
    );
    return Scaffold(
      body: Stack(fit: StackFit.expand, children: [
        SafeArea(
          bottom: false,
          child: onRefresh == null ? scroll : RefreshIndicator(onRefresh: onRefresh!, color: C.black, backgroundColor: C.white, child: scroll),
        ),
        Positioned(left: 0, right: 0, bottom: 0, child: PDock(items: items, active: active, onTap: onTap, label: dockLabel)),
        // The toast lets taps through to what is under it, as the web's pointer-events-none
        if (toast.isNotEmpty) Positioned(left: 24, right: 24, bottom: 96 + bottom, child: IgnorePointer(child: Center(child: Toast(toast)))),
      ]),
    );
  }
}

/// A sub-screen: .p-back naming where it returns, then .p-sub-title
class _SubScreen extends StatelessWidget {
  const _SubScreen({required this.back, required this.title, required this.children, this.side = 24});
  final String back;
  final String title;
  final List<Widget> children;

  /// The page's sides: the desk's main.px-4 is 17 px (haldus.html:185), as its own screens
  final double side;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(side, 16, side, 32),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: back),
              const SizedBox(height: 4),
              Semantics(header: true, child: Text(title, style: Txt.subTitle)),
              const SizedBox(height: 20),
              ...children,
            ]),
          ),
        ),
      );
}
