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
import 'languages.dart';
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
    _desk.pause();
    super.dispose();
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
      child: _tab == 0 && home != null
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
