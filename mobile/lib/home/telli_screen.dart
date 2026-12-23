part of 'konto_screen.dart';

/// Telli of the home (telli.js `telliHtml`; plan osa 7f, 7f2): the wishes and visits in play, the housekeeper's offers
/// with their prices, „Rohkem lisateenuseid“ and „Varasemad“. A row opens its form over the tab; „Muu soov“ sent closes
/// its form, and the line under the list says it went. So does a card payment's wish found after the browser (osa 7g).
class TelliTab extends StatefulWidget {
  const TelliTab({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<TelliTab> createState() => _TelliTabState();
}

class _TelliTabState extends State<TelliTab> {
  bool _more = false, _past = false;

  /// The line under the list after „Muu soov“ went or a paid wish came in (the web's telliDone with the form closed).
  /// The tab's own: it goes with a form, as the web's, and also when the person leaves Telli, which the web keeps
  String _done = '';

  final _doneLine = GlobalKey();

  /// The offers need the extras, and their categories change with the home's type (osa 7b): the tab reads them as
  /// Inimesed does (osa 7d)
  @override
  void initState() {
    super.initState();
    final home = widget.home;
    // A paid wish found while Telli was away waits for it
    final paid = home.takePaidLine();
    if (paid.isNotEmpty) {
      _done = widget.state.t(paid);
      _reveal();
    }
    home.addListener(_takePaid);
    if (home.typeChanged && !home.extrasLoading) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (home.typeChanged && !home.extrasLoading) home.loadExtras();
      });
    } else {
      _loadExtras(home);
    }
  }

  @override
  void dispose() {
    widget.home.removeListener(_takePaid);
    super.dispose();
  }

  void _takePaid() {
    final paid = widget.home.takePaidLine();
    if (paid.isEmpty || !mounted) return;
    setState(() => _done = widget.state.t(paid));
    _reveal();
  }

  Future<void> _open(String id) async {
    setState(() => _done = '');
    final done = await openTelli(context, widget.state, widget.home, id);
    if (mounted && done != null && done.isNotEmpty) {
      setState(() => _done = done);
      _reveal();
    }
  }

  /// The line is the last thing on the tab and the dock floats over the scroll's last 104 px (shells.dart
  /// _DockScaffold): the scroll goes to its end, so the line stands above the dock, not behind it
  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final at = _doneLine.currentContext;
    final pos = at == null || !at.mounted ? null : Scrollable.maybeOf(at)?.position;
    if (pos != null && pos.maxScrollExtent > pos.pixels) {
      pos.animateTo(pos.maxScrollExtent, duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
    }
  });

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final v = home.view;
      final rows = v.serviceRows;
      final priceNote = v.telliPriceNote;
      Widget offer(Map<String, dynamic> s) {
        final id = '${s['id']}';
        return _TelliRow(name: '${s['name'] ?? ''}', meta: v.offerBlurb(id), side: v.addonPrice(id), chevron: true, onTap: () => _open(id));
      }

      final offers = [
        if (v.canOrderCleanRow)
          _TelliRow(name: v.telliScreenTitle('clean'), meta: v.offerBlurb('extra-clean'), side: v.cleanShelfPrice, chevron: true,
              onTap: () => _open('clean')),
        for (final s in v.telliPrimaryExtras) offer(s),
        for (final s in v.telliConnectedPartnerServices) offer(s),
        if (v.telliFixRow)
          _TelliRow(name: t('home.orderFix'), meta: v.offerBlurb('small-repairs'), side: v.addonPrice('small-repairs'), chevron: true,
              onTap: () => _open('fix')),
        if (v.hasCleaner) _TelliRow(name: t('home.otherWish'), meta: v.offerBlurb('note'), chevron: true, onTap: () => _open('note')),
      ];
      final more = v.telliMoreExtras;
      final past = v.pastRequests;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // „Servicios“ is wider than a 320 px phone at ×1.94: a size smaller, not a broken word
          Semantics(header: true, child: PTitle(t('home.tabServices'), Txt.homeTitle)),
          if ((!v.extrasLoaded || home.typeChanged) && home.extrasError.isNotEmpty && !home.extrasLoading) ...[
            const SizedBox(height: 16),
            ..._failed(widget.state, home),
          ],
          if (v.extrasLoaded && rows.isEmpty) ...[const SizedBox(height: 16), Text(t('home.yoursEmpty'), style: _muted14)],
          if (rows.isNotEmpty) ...[
            const SizedBox(height: 24),
            Eyebrow(t('home.inProgress')),
            const SizedBox(height: 10),
            PRows(children: [
              for (final r in rows)
                _TelliRow(
                  key: ValueKey(r.id),
                  name: r.name,
                  meta: r.meta,
                  pill: r.status,
                  onTap: r.request == null ? null : () => openThread(context, widget.state, home, r.request!, back: 'home.tabServices'),
                ),
            ]),
          ],
          // Before the extras the app knows neither the home's partners nor the housekeeper's lead: no offers yet
          if (v.extrasLoaded) ...[
            const SizedBox(height: 24),
            Eyebrow(v.providerFirstName.isNotEmpty ? t('home.offersBy', {'name': v.providerFirstName}) : t('home.offersPlain')),
            if (priceNote.isNotEmpty) ...[const SizedBox(height: 8), Text(priceNote, style: _muted14)],
            const SizedBox(height: 10),
            if (offers.isNotEmpty) PRows(children: offers),
            if (more.isNotEmpty) ...[
              const SizedBox(height: 8),
              Semantics(
                expanded: _more,
                child: PLink(label: t(_more ? 'home.moreExtrasHide' : 'home.moreExtrasShow'), onPressed: () => setState(() => _more = !_more)),
              ),
              if (_more) ...[const SizedBox(height: 4), PRows(children: [for (final s in more) offer(s)])],
            ],
          ],
          if (past.isNotEmpty) ...[
            const SizedBox(height: 32),
            Semantics(
              expanded: _past,
              child: PLink(label: t(_past ? 'home.hideIt' : 'home.orderPast'), onPressed: () => setState(() => _past = !_past)),
            ),
            if (_past) ...[
              const SizedBox(height: 4),
              PRows(children: [
                for (final r in past)
                  _TelliRow(
                    key: ValueKey(r['id']),
                    name: '${r['serviceName'] ?? ''}',
                    pill: v.requestStatusLabel(r),
                    onTap: () => openThread(context, widget.state, home, r, back: 'home.tabServices'),
                  ),
              ]),
            ],
          ],
          if (_done.isNotEmpty) ...[
            const SizedBox(height: 16),
            Semantics(key: _doneLine, liveRegion: true, child: Text(_done, style: Txt.small)),
          ],
        ],
      );
    },
  );
}

/// .p-row of Telli: the name with its meta under it, and on the right a price with the chevron or a status pill. A side
/// that would cut a word of the name or its own goes under the name, where the web's row would spill
class _TelliRow extends StatelessWidget {
  const _TelliRow({super.key, required this.name, this.meta = '', this.side = '', this.pill = '', this.chevron = false, this.onTap});
  final String name, meta, side, pill;
  final bool chevron;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: onTap != null,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 72),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: LayoutBuilder(builder: (context, box) {
              // A word wider than the whole row („electrodomésticos“ ×1.94) is drawn a size smaller until it fits, as
              // _Title: the catalogue's names come from the server in every language
              TextStyle fit(TextStyle own, String text) {
                var style = own;
                while (style.fontSize! > 12 && drawnWord(context, text, style) > box.maxWidth) {
                  style = style.copyWith(fontSize: style.fontSize! - 1);
                }
                return style;
              }
              final nameStyle = fit(Txt.rowName, name), metaStyle = fit(Txt.rowMeta, meta);
              final sideStyle = fit(Txt.rowSide.copyWith(color: C.black), side);
              final left = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name, style: nameStyle),
                if (meta.isNotEmpty) ...[const SizedBox(height: 2), Text(meta, style: metaStyle)],
              ]);
              final Widget? right = pill.isNotEmpty
                  ? _StatusPill(pill)
                  : side.isNotEmpty
                  ? Text(side, style: Txt.rowSide.copyWith(color: C.black), textAlign: TextAlign.right)
                  : null;
              final word = math.max(drawnWord(context, name, nameStyle), meta.isEmpty ? 0.0 : drawnWord(context, meta, metaStyle));
              // The chevron goes where it would cut the name's word („Süvapuhastus“ ×1.94 at 320 px): the row stays a button.
              // Alone it stands 12 px from the name, as the web's gap-3 (30 px); after a price or under the name, 8 (26 px)
              final chevron = this.chevron && word + (right == null ? 30 : 26) <= box.maxWidth;
              final chev = chevron ? 26.0 : 0.0;
              final sideWidth = pill.isNotEmpty
                  ? drawnWord(context, pill, _pillStyle, whole: true) + 24
                  : side.isNotEmpty
                  ? drawnWord(context, side, Txt.rowSide, whole: true)
                  : 0.0;
              const gap = 12.0;
              // The side keeps its whole width as the web's shrink-0, up to 65 % of the row; beside a name whose longest
              // word would no longer fit it goes under the name
              if (right != null && (word + gap + sideWidth + chev > box.maxWidth || sideWidth + chev > box.maxWidth * 0.65)) {
                // Under the name the side's own word counts for the chevron too („договорённости“ ×1.94 at 360 px)
                final under = chevron && (pill.isNotEmpty || drawnWord(context, side, sideStyle) + 26 <= box.maxWidth);
                return Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      left,
                      const SizedBox(height: 6),
                      if (pill.isNotEmpty) right else Text(side, style: sideStyle),
                    ]),
                  ),
                  if (under) ...[const SizedBox(width: 8), _chev],
                ]);
              }
              return Row(children: [
                Expanded(child: left),
                if (right != null) ...[const SizedBox(width: gap), right],
                if (chevron) ...[SizedBox(width: right == null ? gap : 8), _chev],
              ]);
            }),
          ),
        ),
      ),
    );
  }
}

final _pillStyle = sans(13, weight: FontWeight.w500, height: 1.2);

/// .p-pill: a status in cream
class _StatusPill extends StatelessWidget {
  const _StatusPill(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
    decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(999)),
    child: Text(text, style: _pillStyle),
  );
}

/// Opens a Telli form over the screen it is pressed on: Telli's rows, and from osa 7f2 Ajad's „Telli koristus“,
/// Kokkulepe's flowers and Hooldus' „Telli“, each with its own way back. It returns the line Telli shows when „Muu soov“
/// went
Future<String?> openTelli(BuildContext context, AppState state, HomeState home, String open, {String back = 'home.tabServices', String note = ''}) =>
    Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => TelliForm(state: state, home: home, open: open, when: home.telliWhen, back: back, note: note)),
    );

/// A Telli form (telli.js `telliOpen`): „Muu soov“, Remondimees, an extra, the clean or the flowers. A service with no
/// one for it gathers interest, or lets the owner send their own person a link. It pops with the line Telli shows when
/// „Muu soov“ went.
class TelliForm extends StatefulWidget {
  const TelliForm({
    super.key,
    required this.state,
    required this.home,
    required this.open,
    required this.when,
    this.back = 'home.tabServices',
    this.note = '',
  });
  final AppState state;
  final HomeState home;
  final String open;
  final TelliWhen when;

  /// The text key of the way back: „‹ Telli“, or the screen whose button opened the form (Ajad, Kokkulepe, Hooldus)
  final String back;

  /// The note the form starts with: Hooldus' item name (orderMaintenance, minu.html:1400)
  final String note;

  @override
  State<TelliForm> createState() => _TelliFormState();
}

class _TelliFormState extends State<TelliForm> {
  HomeState get home => widget.home;
  String get open => widget.open;
  final _note = TextEditingController();

  /// „Oma valik“ of the bouquet, kept with the home as the web's flowerTone
  final _tone = TextEditingController();
  String _error = '', _done = '', _inviteError = '';
  bool _copied = false;

  /// The browser opens for the card: the wish is made and the form rests until it goes, so a second press does not
  /// make a second wish and a second payment
  bool _paying = false;

  /// The web's inviteRole: the link box shows after „Saada kutse“ in this opening, not for a link kept from before
  /// (minu.html:942 setTelliOpen clears it, telli.js:151)
  bool _asked = false;

  /// „Saada“ stays above the keyboard, as 6d's NoteScreen: the room under the caret holds the field's three lines
  /// below it (16 px at 1.5, by the phone's text size) and its padding (14), the gap (24), the button (56) and the edge
  /// (20), never more than the space over the keyboard leaves beside the caret's line and a margin (24)
  EdgeInsets _noteRoom(BuildContext context) {
    final line = MediaQuery.textScalerOf(context).scale(16) * 1.5;
    final over = MediaQuery.sizeOf(context).height - MediaQuery.viewInsetsOf(context).bottom - MediaQuery.paddingOf(context).top;
    return EdgeInsets.fromLTRB(20, 20, 20, math.min(3 * line + 14 + 24 + 56 + 20, math.max(0.0, over - line - 24)));
  }

  /// The press's line stands at the top of the form, as the web's: pressed at the bottom of a long form, it is brought
  /// into view, so the press is seen to have gone or failed
  final _line = GlobalKey();
  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final at = _line.currentContext;
    if (at != null && at.mounted) {
      Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 200), alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtStart);
    }
  });

  /// selectTelliWithVisit / selectTelliSeparateDay: with the next clean where it can come, else a day of its own
  late String _timing = home.view.nextCleanDay.isNotEmpty ? 'next' : 'pick';
  Map<String, dynamic>? _quote;

  /// The add-ons the last quote was asked for: an answer for another set comes late and is left, so the bar never shows
  /// the sum of add-ons no longer chosen (osa 7f2)
  String _quoteFor = '';

  List<String> get _addonIds => open == 'clean' ? HomeView.telliAddonIds(widget.when.addons) : const [];

  /// flowerSum (minu.html:909): turned, or the flowers' own price
  int get _sum => widget.when.flowerAmount ?? home.view.flowerSumStart;

  @override
  void initState() {
    super.initState();
    _note.text = widget.note;
    _note.addListener(() => setState(() {}));
    // Juhised' flowers start „Oma valik“ where none is written (minu.html:949)
    final tone = widget.when;
    if (tone.flowerTone.isEmpty) tone.flowerTone = '${home.view.homeProfile['flowerPreference'] ?? ''}';
    _tone.text = tone.flowerTone;
    _tone.addListener(() => setState(() => tone.flowerTone = _tone.text));
    // The day carries from form to form as the web's telliDate, where this form takes it: tomorrow, picked for
    // Remondimees, is before a clean's lead, and the server would refuse it („Esimene vaba päev …“)
    final when = widget.when;
    if (when.date.isNotEmpty && !home.view.telliDayAllowed(open, when.date)) when.date = '';
    if (open != 'note') _loadQuote();
  }

  @override
  void dispose() {
    _note.dispose();
    _tone.dispose();
    super.dispose();
  }

  Future<void> _loadQuote() async {
    final ids = _addonIds;
    final key = ids.join(',');
    _quoteFor = key;
    final q = await home.telliQuote(HomeView.telliServiceId(open), addonIds: ids, pay: open == 'clean');
    if (mounted && q != null && key == _quoteFor) setState(() => _quote = q);
  }

  /// toggleTelliAddon (minu.html:682): the price is asked again, and until it comes the bar shows the row's price
  void _toggle(String id) {
    final on = widget.when.addons;
    setState(() {
      if (!on.remove(id)) on.add(id);
      _quote = null;
    });
    _loadQuote();
  }

  /// flowerStep (minu.html:920)
  void _step(int delta) => setState(() => widget.when.flowerAmount = HomeView.flowerStep(_sum, delta));

  Future<void> _send() async {
    final v = home.view;
    final when = widget.when;
    if (!v.telliCanSend(
      open: open,
      note: _note.text,
      date: when.date,
      timing: _timing,
      quote: _quote,
      addons: when.addons,
      flowerMode: when.flowerMode,
      flowerTone: when.flowerTone,
    )) {
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _error = '';
      _done = '';
    });
    if (open == 'note') {
      final said = await home.sendTelliNote(_note.text);
      if (!mounted || said == null) return;
      if (said.isNotEmpty) {
        setState(() => _error = said);
        _reveal();
      } else {
        Navigator.of(context).pop(widget.state.t('home.noteSentCleaner'));
      }
      return;
    }
    final body = v.telliBody(
      open: open,
      note: _note.text,
      date: when.date,
      window: when.window,
      timing: _timing,
      addons: when.addons,
      flowerMode: when.flowerMode,
      flowerTone: when.flowerTone,
      flowerAmount: _sum,
    );
    final r = await home.sendTelli(open, body);
    if (!mounted || r == null) return;
    if (r.checkoutUrl.isNotEmpty) {
      // The card payment opens in the browser as the web's location.assign, and the form goes: its „Maksa“ pressed
      // again on the way back would make a second wish and a second payment. The return looks for the wish (osa 7g)
      setState(() => _paying = true);
      var opened = false;
      try {
        opened = await launchUrl(Uri.parse(r.checkoutUrl), mode: LaunchMode.externalApplication);
      } catch (_) {}
      if (!mounted) return;
      if (opened) {
        widget.when.reset();
        Navigator.of(context).pop();
      } else {
        setState(() {
          _paying = false;
          _error = widget.state.t('home.telliFailed');
        });
        _reveal();
      }
      return;
    }
    if (r.error.isNotEmpty) {
      setState(() => _error = r.error);
      _reveal();
      return;
    }
    setState(() {
      _done = r.done;
      _note.clear();
    });
    _reveal();
  }

  /// sendHomeInvite, as Inimesed sends it (osa 7d): the link in the box, then the phone's share sheet
  Future<void> _invite(BuildContext context, String role) async {
    final box = context.findRenderObject() as RenderBox?;
    final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
    setState(() {
      _inviteError = '';
      _copied = false;
      _asked = true;
    });
    final r = await home.sendHomeInvite(role);
    if (!mounted || r == null) return;
    if (r.error.isNotEmpty) {
      setState(() => _inviteError = r.error);
      return;
    }
    await shareSheet(home.view.inviteText(r.url), origin);
  }

  Future<void> _copy(String text) async {
    try {
      await Clipboard.setData(ClipboardData(text: text));
      if (mounted) setState(() => _copied = true);
    } catch (_) {}
  }

  Future<void> _pickDay(HomeView v) async {
    final when = widget.when;
    final first = v.telliMinDay(open);
    final next = v.nextCleanDay;
    final from = next.isNotEmpty && next.compareTo(first) < 0 ? next : first;
    DateTime day(String iso) => DateTime.parse(iso);
    // The server takes a day up to 120 days ahead (haldus.js, requests); a lead past that leaves its first day alone
    final far = shiftDateString(v.todayStr, 120);
    final last = far.compareTo(first) < 0 ? first : far;
    final start = when.date.isNotEmpty && v.telliDayAllowed(open, when.date) && when.date.compareTo(last) <= 0 ? when.date : first;
    final picked = await showDatePicker(
      context: context,
      // As „Muuda aega“ (new_time_screen.dart): the app's own words, and English from Monday
      helpText: widget.state.t('home.whenWord'),
      cancelText: widget.state.t('home.docCancel'),
      confirmText: widget.state.t('desk.doneClose'),
      locale: widget.state.lang == 'en' ? const Locale('en', 'GB') : null,
      initialDate: day(start),
      firstDate: day(from),
      lastDate: day(last),
      initialEntryMode: DatePickerEntryMode.calendarOnly,
      selectableDayPredicate: (d) => v.telliDayAllowed(open, getDateString(DateTime.utc(d.year, d.month, d.day, 12), 'UTC')),
    );
    if (picked == null || !mounted) return;
    setState(() => when.date = getDateString(DateTime.utc(picked.year, picked.month, picked.day, 12), 'UTC'));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = widget.state.t;
      final v = home.view;
      // A send or an invite runs: the fields and buttons rest (kontoBusy), the button says which
      final busy = home.kontoBusy.isNotEmpty || _paying;
      final gathering = v.telliGathering(open);
      final invitable = v.telliInvitable(open);
      final noted = v.telliNoted(open, _done);
      final unpriced = _quote != null && _quote!['unpriced'] == true;
      final role = v.telliInviteRole(open);
      final url = home.inviteUrls[role] ?? '';
      final service = v.serviceById(open);
      final description = '${service?['description'] ?? ''}';
      final when = widget.when;
      final can = !busy &&
          v.telliCanSend(
            open: open,
            note: _note.text,
            date: when.date,
            timing: _timing,
            quote: _quote,
            addons: when.addons,
            flowerMode: when.flowerMode,
            flowerTone: when.flowerTone,
          );
      final label = home.telliBusy || _paying
          ? t('home.telliSending')
          : open == 'note'
          ? t('home.sendWord')
          : open == 'clean'
          ? v.cleanButtonText(_quote)
          : open == 'flowers'
          ? v.flowerButtonText(_sum)
          : gathering
          ? t('home.wantIt')
          : v.telliButtonLabel(open, _quote);
      // The clean and the flowers end in .p-order-bar.is-flow, the others in their button
      // A sent wish closes its form: left open, a second press would send a second wish
      final sent = _done.isNotEmpty && !gathering;
      final form = !noted && !sent && !(gathering && invitable);
      final barred = form && (open == 'clean' || open == 'flowers');
      return _KontoFrame(
        state: widget.state,
        home: home,
        back: widget.back,
        title: v.telliScreenTitle(open),
        flowBar: !barred ? null : open == 'clean' ? _cleanBar(v, label, can) : _flowersBar(v, label, can, gathering),
        children: [
          // Both lines under one key: the press's line, whichever it is
          Column(key: _line, crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
            if (sent) ...[
              const SizedBox(height: 40),
              const Center(child: DoneMark.home()),
              const SizedBox(height: 24),
              Semantics(liveRegion: true, child: SizedBox(width: double.infinity, child: Text(_done, style: sans(16), textAlign: TextAlign.center))),
              const SizedBox(height: 32),
              PGo(label: t('desk.doneClose'), onPressed: () => Navigator.of(context).pop()),
            ],
          ]),
          if (unpriced && !v.showProvider && !gathering && open != 'note') ...[
            const SizedBox(height: 12),
            Text(t('home.noPrice'), style: _muted14),
          ],
          if (open == 'note') ...[
            const SizedBox(height: 20),
            Labelled(
              label: t('home.noteMessage'),
              // While it goes the field rests for the keyboard's Tab too (as 7b–7e): a sent note clears it
              child: ExcludeFocus(
                excluding: busy,
                child: IgnorePointer(
                  ignoring: busy,
                  child: PArea(controller: _note, label: t('home.noteMessage'), hint: t('home.phOther'), lines: 4, scrollPadding: _noteRoom(context)),
                ),
              ),
            ),
            const SizedBox(height: 24),
            PGo(label: label, onPressed: can ? _send : null),
          ] else ...[
            if (gathering && invitable) ...[
              const SizedBox(height: 16),
              Text(t('home.inviteLead'), style: _muted14),
              const SizedBox(height: 24),
              Builder(builder: (context) => PGo(
                label: home.kontoBusy.isNotEmpty ? t('home.telliSending') : t('home.inviteSend'),
                onPressed: home.kontoBusy.isNotEmpty ? null : () => _invite(context, role),
              )),
              if (_asked && url.isNotEmpty) ...[
                const SizedBox(height: 14),
                _LinkBox(t: t, url: url, copied: _copied, onCopy: () => _copy(home.view.inviteText(url))),
              ],
              if (_inviteError.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_inviteError)],
            ],
            if (gathering && !invitable && !noted) ...[const SizedBox(height: 16), Text(t('home.gatherLead'), style: _muted14)],
            if (form && open == 'clean')
              ..._cleanFields(context, v, busy, gathering)
            else if (form && open == 'flowers')
              ..._flowersFields(context, v, busy, gathering)
            else if (form) ...[
              if (open != 'fix' && description.isNotEmpty) ...[const SizedBox(height: 16), Text(description, style: _muted14)],
              const SizedBox(height: 20),
              Labelled(
                label: t(open == 'fix' ? 'home.orderNote' : open == 'other' ? 'home.noteWhatNeed' : 'home.detailsLabel'),
                child: ExcludeFocus(
                  excluding: busy,
                  child: IgnorePointer(
                    ignoring: busy,
                    child: PArea(
                      controller: _note,
                      label: t(open == 'fix' ? 'home.orderNote' : open == 'other' ? 'home.noteWhatNeed' : 'home.detailsLabel'),
                      hint: open == 'fix' ? t('home.orderNotePhFix') : v.telliExtraPlaceholder(open),
                      lines: open == 'fix' || open == 'other' ? 4 : 3,
                    ),
                  ),
                ),
              ),
              if (!gathering) ..._whenFields(context, v, busy),
              const SizedBox(height: 24),
              PGo(label: label, onPressed: can ? _send : null),
            ],
            if (noted && !invitable) ...[const SizedBox(height: 16), Semantics(liveRegion: true, child: Text(t('home.noted'), style: Txt.small))],
          ],
        ],
      );
    },
  );

  /// .p-seg side by side as the web; under each other where a label's longest word would not fit its part
  /// („Pärastlõuna“ at 320 px, „Сезонный букет“ ×1.94), as Juhised' types (osa 7b). One height for the parts, as the
  /// web's grid
  Widget _segs(List<(String, bool, VoidCallback)> items, bool busy) => LayoutBuilder(builder: (context, box) {
    final style = sans(15);
    final part = (box.maxWidth - 8 * (items.length - 1)) / items.length;
    // PChoice keeps 4 px and its 1 px border inside on each side
    final stack = items.any((x) => drawnWord(context, x.$1, style) > part - 10);
    Widget seg((String, bool, VoidCallback) x) => PChoice(
      on: x.$2,
      label: x.$1,
      onTap: busy ? null : x.$3,
      // „Järgmise koristusega · K 6. jaanuar“ on two lines breaks at its dot, and the dot goes: it would start the second line
      builder: (fg) => Text(
        drawnWord(context, x.$1, style, whole: true) > (stack ? box.maxWidth : part) - 10 ? x.$1.replaceFirst(' · ', '\n') : x.$1,
        style: style.copyWith(color: fg),
        textAlign: TextAlign.center,
      ),
    );
    if (stack) {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final (i, x) in items.indexed) ...[if (i > 0) const SizedBox(height: 8), seg(x)],
      ]);
    }
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final (i, x) in items.indexed) ...[if (i > 0) const SizedBox(width: 8), Expanded(child: seg(x))],
      ]),
    );
  });

  /// The clean (telli.js:263–309, openPaidClean): „Kui tihti · Üks kord“, the day and the time, the add-ons and the
  /// bouquet. Gathering it keeps only gatherLead and the bar
  List<Widget> _cleanFields(BuildContext context, HomeView v, bool busy, bool gathering) {
    final t = widget.state.t;
    final on = widget.when.addons;
    if (gathering) return const [];
    return [
      if (v.includedCleanLine.isEmpty) ...[
        const SizedBox(height: 20),
        Eyebrow(t('home.rhythmLabel')),
        const SizedBox(height: 10),
        // The one rhythm the form takes, as text: the web's black <p class="p-seg is-on"> looks like a button here
        Text(t('home.rhythmOnce'), style: sans(16)),
      ],
      // Once, where the web says it twice (telli.js:279, :301)
      if (HomeView.telliGift(_quote)) ...[const SizedBox(height: 12), Text(t('home.giftCovers'), style: _muted14)],
      ..._whenFields(context, v, busy),
      if (v.telliAddonRows.isNotEmpty) ...[
        const SizedBox(height: 20),
        Eyebrow(t('home.addonsLabel')),
        const SizedBox(height: 10),
        PRows(children: [
          for (final id in v.telliAddonRows)
            _AddonLine(key: ValueKey(id), name: v.addonName(id), on: on.contains(id), onTap: busy ? null : () => _toggle(id)),
        ]),
      ],
      if (on.contains('flowers')) ...[const SizedBox(height: 16), ..._bouquetFields(busy)],
    ];
  }

  /// Lilled (telli.js:334–362): the bouquet, the sum and when. Gathering, the bouquet goes with the interest and there
  /// is no day (the web shows an empty „Millal“)
  List<Widget> _flowersFields(BuildContext context, HomeView v, bool busy, bool gathering) => [
    const SizedBox(height: 20),
    ..._bouquetFields(busy),
    if (!gathering) ...[const SizedBox(height: 20), Eyebrow(widget.state.t('home.whenWord')), ..._whenFields(context, v, busy)],
  ];

  /// Kimp and Summa (choiceButtons, .p-stepper): the seasonal bouquet or the resident's own words, and the sum
  List<Widget> _bouquetFields(bool busy) {
    final t = widget.state.t;
    final when = widget.when;
    void mode(String m) => setState(() => when.flowerMode = m);
    return [
      Eyebrow(t('home.bouquet')),
      const SizedBox(height: 10),
      _segs([
        (t('home.addonSeason'), when.flowerMode == 'season', () => mode('season')),
        (t('home.addonTone'), when.flowerMode == 'tone', () => mode('tone')),
      ], busy),
      if (when.flowerMode == 'tone') ...[
        // .p-field's mt-2
        const SizedBox(height: 8),
        ExcludeFocus(
          excluding: busy,
          child: IgnorePointer(
            ignoring: busy,
            child: PField(controller: _tone, maxLength: 200, hint: t('home.flowerTonePh'), label: t('home.addonTone')),
          ),
        ),
      ],
      const SizedBox(height: 20),
      Eyebrow(t('home.amountWord')),
      const SizedBox(height: 10),
      _Amount(t: t, sum: _sum, onStep: busy ? null : _step),
    ];
  }

  /// The clean's bar: the sum with „{nimi} kinnitab aja“ under it, the button beside it. Where the button's longest
  /// word would not fit beside the sum (×1.94 at 320 px), the button goes under it the whole width
  Widget _cleanBar(HomeView v, String label, bool can) {
    final price = v.cleanShownPrice(_quote);
    final confirms = v.telliConfirms('clean');
    final priceStyle = Txt.cardTitle;
    return LayoutBuilder(builder: (context, box) {
      final left = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (price.isNotEmpty) Text(price, style: priceStyle),
        if (confirms.isNotEmpty) ...[const SizedBox(height: 4), Text(confirms, style: _muted14)],
      ]);
      final button = PGo(label: label, onPressed: can ? _send : null);
      final leftWord = math.max(
        price.isEmpty ? 0.0 : drawnWord(context, price, priceStyle, whole: true),
        confirms.isEmpty ? 0.0 : drawnWord(context, confirms, _muted14),
      );
      // PGo's 28 px on each side
      final room = box.maxWidth - leftWord - 16;
      final drawn = goLabel(label);
      if (drawnWord(context, drawn, Txt.go) + 57 > room) {
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [left, const SizedBox(height: 16), button]);
      }
      return Row(children: [
        Expanded(child: left),
        const SizedBox(width: 16),
        SizedBox(width: math.min(drawnWord(context, drawn, Txt.go, whole: true) + 57, room), child: button),
      ]);
    });
  }

  /// The flowers' bar (.is-stack): the button the whole width, „{nimi} toob kimbu …“ under it
  Widget _flowersBar(HomeView v, String label, bool can, bool gathering) {
    // Gathering, no one brings a bouquet yet (the web says it all the same)
    final confirms = gathering ? '' : v.telliConfirms('flowers');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PGo(label: label, onPressed: can ? _send : null),
      if (confirms.isNotEmpty) ...[const SizedBox(height: 10), Text(confirms, style: _muted14, textAlign: TextAlign.center)],
    ]);
  }

  /// extraWhenFields and dayFields (telli.js): with the next clean or a day of its own, then the day and the time of day
  List<Widget> _whenFields(BuildContext context, HomeView v, bool busy) {
    final t = widget.state.t;
    final when = widget.when;
    final attach = open != 'fix' && v.canAttachToNextClean(open);
    final soon = v.telliSoonDays(open);
    void set(VoidCallback f) => busy ? null : setState(f);
    Widget segs(List<(String, bool, VoidCallback)> items) => _segs(items, busy);
    return [
      if (attach) ...[
        // Under „Millal“ as under every label, else after the field
        SizedBox(height: open == 'flowers' ? 10 : 20),
        segs([
          (t('home.withNextVisitBtn', {'date': v.nextCleanShort}), _timing == 'next', () => set(() => _timing = 'next')),
          (t('home.pickSeparateDay'), _timing == 'pick', () => set(() => _timing = 'pick')),
        ]),
      ],
      if (!attach || _timing == 'pick') ...[
        // telli.js:100–101 mt-5 and the row's -mt-3: 8 px
        const SizedBox(height: 8),
        Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          Expanded(child: Eyebrow(t('home.orderDay'))),
          PLink(label: t('home.otherDay'), onPressed: busy ? null : () => _pickDay(v), end: true),
        ]),
        const SizedBox(height: 2),
        // One height for the five, as the web's grid row: each chip's FittedBox shrinks to its own digits at ×1.94
        IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (var i = 0; i < soon.length; i++) ...[
              if (i > 0) const SizedBox(width: 8),
              Expanded(
                child: PChoice(
                  on: soon[i].iso == when.date,
                  label: v.whenLine(soon[i].iso, false),
                  // .p-day (main.css:434), as the desk's propose_screen
                  height: 68,
                  radius: 16,
                  onTap: busy ? null : () => setState(() => when.date = soon[i].iso),
                  // A day's number is one word: five across at 320 px and ×1.94 it gives up a hair of size, not its digits
                  builder: (fg) => FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(soon[i].letter.toUpperCase(), style: sans(11, color: fg, height: 1.2, spacing: 11 * 0.08)),
                      const SizedBox(height: 2),
                      Text(soon[i].label, style: sans(20, color: fg, height: 1.2)),
                    ]),
                  ),
                ),
              ),
            ],
          ]),
        ),
        if (when.date.isNotEmpty && soon.every((d) => d.iso != when.date)) ...[
          const SizedBox(height: 8),
          Text(v.whenLine(when.date, false), style: Txt.small),
        ],
        const SizedBox(height: 20),
        Eyebrow(t('home.orderTime')),
        const SizedBox(height: 10),
        segs([
          (t('home.orderMorning'), when.window == 'morning', () => set(() => when.window = 'morning')),
          (t('home.orderAfternoon'), when.window == 'afternoon', () => set(() => when.window = 'afternoon')),
          (t('home.orderAny'), when.window == 'any', () => set(() => when.window = 'any')),
        ]),
      ],
    ];
  }
}

/// A row of .p-rows with a .p-switch (telli.js:286–291): an add-on's name and its switch, the whole line one button. A long name
/// wraps and the switch keeps its place
class _AddonLine extends StatelessWidget {
  const _AddonLine({super.key, required this.name, required this.on, required this.onTap});
  final String name;
  final bool on;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    toggled: on,
    enabled: onTap != null,
    label: name,
    excludeSemantics: true,
    onTap: onTap,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 56),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        child: Row(children: [
          // A word wider than the line („electrodomésticos“ ×1.5) is drawn a size smaller until it fits, as Telli's rows;
          // down to 9, since the switch beside it leaves 184 px at 320 px ×1.94
          Expanded(
            child: LayoutBuilder(builder: (context, box) {
              var style = Txt.rowName;
              while (style.fontSize! > 9 && drawnWord(context, name, style) > box.maxWidth) {
                style = style.copyWith(fontSize: style.fontSize! - 1);
              }
              return Text(name, style: style);
            }),
          ),
          const SizedBox(width: 12),
          PSwitch(on: on),
        ]),
      ),
    ),
  );
}

/// .p-stepper (telli.js:294–298): the bouquet's sum between − and +, 5 € a step from 5 to 500. The sum is drawn smaller
/// where „500 €“ would not fit between the buttons, so no sum wraps
class _Amount extends StatelessWidget {
  const _Amount({required this.t, required this.sum, required this.onStep});
  final Tr t;
  final int sum;

  /// Null while the form sends
  final void Function(int)? onStep;

  @override
  Widget build(BuildContext context) {
    final step = onStep;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(color: C.white, border: Border.all(color: C.line), borderRadius: BorderRadius.circular(20)),
      child: LayoutBuilder(builder: (context, box) {
        var style = Txt.bigSum;
        final room = box.maxWidth - 2 * 48 - 2 * 12;
        while (style.fontSize! > 12 && drawnWord(context, '500 €', style, whole: true) > room) {
          style = style.copyWith(fontSize: style.fontSize! - 1);
        }
        return Row(children: [
          PStepper(svg: Icons24.minus, label: t('home.amountLess'), onTap: step != null && sum > 5 ? () => step(-5) : null),
          const SizedBox(width: 12),
          Expanded(child: Semantics(liveRegion: true, child: Text('$sum €', style: style, textAlign: TextAlign.center, maxLines: 1, softWrap: false))),
          const SizedBox(width: 12),
          PStepper(svg: Icons24.plus, label: t('home.amountMore'), onTap: step != null && sum < 500 ? () => step(5) : null),
        ]);
      }),
    );
  }
}
