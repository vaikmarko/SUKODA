import 'package:material_ui/material_ui.dart';

import 'app_state.dart';
import 'languages.dart';
import 'theme.dart';
import 'widgets.dart';

/// The desk on a phone: the dock Tööd / Soovid / Kodud as haldus.html (166–182), Konto from the header icon.
/// Slice 1 gives each view its title; the views come in slices 3–5.
class DeskShell extends StatefulWidget {
  const DeskShell({super.key, required this.state});
  final AppState state;

  @override
  State<DeskShell> createState() => _DeskShellState();
}

class _DeskShellState extends State<DeskShell> {
  int _tab = 0;
  static const _tabs = ['desk.tabToday', 'desk.tabWishes', 'desk.tabHomes'];

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    return _DockScaffold(
      dockLabel: s.t('desk.deskWord'),
      items: [
        DockItem(Icons24.calendar, s.t('desk.tabToday')),
        DockItem(Icons24.wishes, s.t('desk.tabWishes')),
        DockItem(Icons24.home, s.t('desk.tabHomes')),
      ],
      active: _tab,
      onTap: (i) => setState(() => _tab = i),
      child: Row(children: [
        Expanded(child: Semantics(header: true, child: Text(s.t(_tabs[_tab]), style: Txt.homeTitle))),
        const SizedBox(width: 12),
        PIconBtn(
          svg: Icons24.person,
          label: s.t('desk.tabAccount'),
          onPressed: () => Navigator.of(context).push(_page((_) => DeskAccount(state: s, backKey: _tabs[_tab]))),
        ),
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
    return _DockScaffold(
      dockLabel: s.t('home.navMain'),
      items: [
        DockItem(Icons24.home, s.t('home.tabKodu')),
        DockItem(Icons24.order, s.t('home.tabServices')),
        DockItem(Icons24.person, s.t('home.tabMine')),
      ],
      active: _tab,
      onTap: (i) => setState(() => _tab = i),
      child: _tab < 2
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

/// Konto of the desk (haldus.html 651–706): the provider's name, Keel, Logi välja
class DeskAccount extends StatelessWidget {
  const DeskAccount({super.key, required this.state, required this.backKey});
  final AppState state;

  /// The text key of the view it returns to: a key, so the word follows a language chosen on the way
  final String backKey;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: state,
        builder: (context, _) {
          final s = state;
          final provider = s.deskData?['provider'];
          final name = provider is Map ? '${provider['name'] ?? ''}' : '';
          return _SubScreen(back: s.t(backKey), title: s.t('desk.tabAccount'), children: [
            if (name.isNotEmpty) ...[PSheet(child: Text(name, style: Txt.rowName)), const SizedBox(height: 12)],
            PRows(children: [_langRow(context, s, 'desk', 'desk.tabAccount')]),
            const SizedBox(height: 12),
            PLink(label: s.t('desk.logOut'), onPressed: s.signOut),
          ]);
        },
      );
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
        builder: (context, _) => _SubScreen(back: state.t(backKey), title: state.t('$ns.langLabel'), children: [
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
  const _DockScaffold({required this.dockLabel, required this.items, required this.active, required this.onTap, required this.child});
  final String dockLabel;
  final List<DockItem> items;
  final int active;
  final ValueChanged<int> onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      body: Stack(fit: StackFit.expand, children: [
        SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(24, 24, 24, 104 + bottom),
            child: SizedBox(width: double.infinity, child: child),
          ),
        ),
        Positioned(left: 0, right: 0, bottom: 0, child: PDock(items: items, active: active, onTap: onTap, label: dockLabel)),
      ]),
    );
  }
}

/// A sub-screen: .p-back naming where it returns, then .p-sub-title
class _SubScreen extends StatelessWidget {
  const _SubScreen({required this.back, required this.title, required this.children});
  final String back;
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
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
