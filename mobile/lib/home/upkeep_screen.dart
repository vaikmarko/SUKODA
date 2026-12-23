part of 'konto_screen.dart';

/// Hooldus (minu.js:339–432; plan osa 7e): the household's rows („Sina“) with their due dates, the housekeeper's rows
/// under her name, the suggestions, an own row and the reminders. A row opens under itself, one at a time. Every press
/// is one POST /api/me/maintenance (HomeState.maintenanceAction); its line stands under the own row, where the web's
/// maintError does. The open row, the day row, the suggestions and the form are the screen's: leaving empties them.
class HomeUpkeepScreen extends StatefulWidget {
  const HomeUpkeepScreen({super.key, required this.state, required this.home});
  final AppState state;
  final HomeState home;

  @override
  State<HomeUpkeepScreen> createState() => _HomeUpkeepScreenState();
}

class _HomeUpkeepScreenState extends State<HomeUpkeepScreen> {
  String _error = '';

  /// maintOpen, maintDoneFor and maintDoneDate, maintShowSuggestions, maintAdding and maintForm
  String? _open;
  String? _doneFor;
  String _doneDate = '';
  bool _suggest = false;
  bool _adding = false;
  final _name = TextEditingController();
  int _months = 6;
  String _lastDone = '';
  final _panel = GlobalKey();
  final _line = GlobalKey();

  @override
  void initState() {
    super.initState();
    // Every opening reads the extras: Teavitused' and the home type's answers bring the upkeep without its partners
    // and in the order's language (haldus.js:6141, :6168)
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !widget.home.extrasLoading) widget.home.loadExtras();
    });
    // „Lisa“ rests while the name is empty
    _name.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  /// One press: its line, or none; true when the server holds it
  Future<bool> _send(Map<String, dynamic> body) async {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() => _error = '');
    final r = await widget.home.maintenanceAction(body);
    if (!mounted || r == null) return false;
    _say(r);
    return r.isEmpty;
  }

  /// The line stands under the own row, as the web's maintError; a press on a row higher up brings it into view, so
  /// the press is seen to have failed
  void _say(String r) {
    setState(() => _error = r);
    if (r.isNotEmpty) _reveal(_line);
  }

  /// The web's scrollIntoView({ block: 'nearest' })
  void _reveal(GlobalKey key) => WidgetsBinding.instance.addPostFrameCallback((_) {
    final at = key.currentContext;
    if (at != null && at.mounted) {
      Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 200), alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
    }
  });

  /// A row opens under itself and closes the one before; the opened one is scrolled into view
  void _toggle(String id) {
    setState(() => _open = _open == id ? null : id);
    if (_open != null) _reveal(_panel);
  }

  /// A press on the open row. The server sorts the rows by their next date, and „Teeb …“ moves one between blocks:
  /// the open row is brought back into view with its new date (the web leaves it where it went)
  Future<bool> _sendOpen(Map<String, dynamic> body) async {
    final ok = await _send(body);
    if (ok && mounted) _reveal(_panel);
    return ok;
  }

  Future<void> _done(Map<String, dynamic> item, [String date = '']) async {
    if (await _sendOpen(HomeView.maintDone('${item['id']}', date)) && mounted) {
      setState(() {
        _doneFor = null;
        _doneDate = '';
      });
    }
  }

  /// A day from the phone's calendar, up to the home's today (the web's max); ten years back, where the web has no floor
  Future<String?> _pickDay(String current, String label) async {
    final t = widget.state.t;
    final last = widget.home.view.maintToday;
    final first = shiftDateString(last, -3650);
    var at = current.isEmpty ? last : current;
    if (at.compareTo(first) < 0) at = first;
    if (at.compareTo(last) > 0) at = last;
    FocusManager.instance.primaryFocus?.unfocus();
    final picked = await showDatePicker(
      context: context,
      // Its own words, as Olen eemal's: the field's label, „Loobu“ and „Valmis“; the calendar only (osa 7c)
      helpText: label,
      cancelText: t('home.docCancel'),
      confirmText: t('desk.doneClose'),
      locale: widget.state.lang == 'en' ? const Locale('en', 'GB') : null,
      initialDate: DateTime.parse(at),
      firstDate: DateTime.parse(first),
      lastDate: DateTime.parse(last),
      initialEntryMode: DatePickerEntryMode.calendarOnly,
    );
    if (picked == null || !mounted) return null;
    return picked.toIso8601String().substring(0, 10);
  }

  Future<int?> _pickMonths(int current) {
    final v = widget.home.view;
    return pickFromList<int>(context, title: widget.state.t('home.howOften'), options: v.maintIntervals, selected: current, label: v.intervalLabel);
  }

  Future<void> _interval(Map<String, dynamic> item) async {
    final now = item['intervalMonths'] is num ? (item['intervalMonths'] as num).toInt() : 0;
    final m = await _pickMonths(now);
    // The web's @change: the same rhythm sends nothing
    if (m == null || m == now || !mounted) return;
    await _sendOpen(HomeView.maintInterval('${item['id']}', m));
  }

  /// The web's confirm(maintRemoveAsk): „Loobu“ and „Eemalda“, as Olen eemal's
  Future<void> _remove(Map<String, dynamic> item) async {
    final t = widget.state.t;
    FocusManager.instance.primaryFocus?.unfocus();
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('home.maintRemoveAsk')),
        actions: [
          adaptiveAction(context, label: t('home.docCancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.docRemove'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    await _send(HomeView.maintRemove('${item['id']}'));
  }

  /// addCustomMaintenance: the name as typed (the server trims it); the form closes and empties once it is in
  Future<void> _addOwn() async {
    if (_name.text.isEmpty) return;
    if (await _send(HomeView.maintAddOwn(_name.text, _months, _lastDone)) && mounted) {
      setState(() {
        _adding = false;
        _name.clear();
        _months = 6;
        _lastDone = '';
      });
    }
  }

  /// „Loobu“ closes and empties the form, so a picked „Viimati tehtud“ day can be taken back (the web keeps the form)
  void _cancelOwn() => setState(() {
    _adding = false;
    _name.clear();
    _months = 6;
    _lastDone = '';
  });

  Future<void> _reminders(bool on) async {
    setState(() => _error = '');
    final r = await widget.home.setReminders(on);
    if (!mounted || r == null) return;
    _say(r);
    // Its answer is the upkeep without the partners, as every press's: the extras say it whole
    if (r.isEmpty) widget.home.loadExtras();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.home,
    builder: (context, _) {
      final home = widget.home;
      final t = widget.state.t;
      final v = home.view;
      final busy = home.kontoBusy.isNotEmpty;
      final free = !busy;
      final mine = v.maintHomeItems, hers = v.maintProviderItems, suggestions = v.upkeepSuggestions;
      final want = home.kontoBusy == 'reminders' ? home.kontoWant : null;
      final offered = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (v.suggestToggle(_suggest) != null)
          Align(
            alignment: Alignment.centerLeft,
            child: Semantics(
              expanded: _suggest,
              child: PLink(label: v.suggestToggle(_suggest)!, onPressed: free ? () => setState(() => _suggest = !_suggest) : null),
            ),
          ),
        if (v.suggestionsListed(_suggest)) ...[
          const SizedBox(height: 4),
          PRows(children: [
            for (final s in suggestions)
              _UpkeepLine(
                key: ValueKey('s-${s['id']}'),
                name: _str(s['name']),
                side: v.intervalLabel(s['intervalMonths']),
                sideColor: C.muted,
                onTap: free ? () => _send(HomeView.maintAddSuggestion('${s['id']}')) : null,
              ),
          ]),
        ],
      ]);
      final blocks = <Widget>[
        if (mine.isNotEmpty)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Semantics(header: true, child: Text(t('home.youShort'), style: Txt.cardTitle)),
            const SizedBox(height: 10),
            PRows(children: [
              for (final item in mine) Column(key: ValueKey(item['id']), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _UpkeepLine(
                  name: _str(item['name']),
                  side: v.dueLabel(item),
                  sideColor: switch (v.dueTone(item)) { 'err' => C.err, 'accent' => C.accent, _ => C.muted },
                  open: _open == item['id'],
                  onTap: free ? () => _toggle('${item['id']}') : null,
                ),
                if (_open == item['id']) _homePanel(v, item, free),
              ]),
            ]),
          ]),
        if (hers.isNotEmpty)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Semantics(header: true, child: Text(v.upkeepProviderTitle, style: Txt.cardTitle)),
            const SizedBox(height: 10),
            PRows(children: [
              for (final item in hers) Column(key: ValueKey(item['id']), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _UpkeepLine(
                  name: _str(item['name']),
                  side: v.intervalLabel(item['intervalMonths']),
                  sideColor: C.muted,
                  open: _open == item['id'],
                  onTap: free ? () => _toggle('${item['id']}') : null,
                ),
                if (_open == item['id'])
                  _Panel(key: _panel, children: [
                    Text(v.providerItemLine(item), style: _muted14),
                    const SizedBox(height: 4),
                    PLink(label: t('home.iDoIt'), onPressed: free ? () => _sendOpen(HomeView.maintAssign('${item['id']}', 'home')) : null),
                  ]),
              ]),
            ]),
          ]),
        if (v.upkeepNothing) Text(t('home.nothingYet'), style: _muted14),
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (suggestions.isNotEmpty) ...[
            offered,
            // „Vali nimekirjast“ and „Lisa oma töö“ are the two ways to add a job: one pair of links while both are closed
            SizedBox(height: v.suggestionsListed(_suggest) || _adding ? 32 : 0),
          ],
          if (!_adding)
            Align(alignment: Alignment.centerLeft, child: PLink(label: t('home.addOwn'), onPressed: free ? () => setState(() => _adding = true) : null))
          else ...[
            Labelled(
              label: t('home.whatLabel'),
              // Neither a tap nor a keyboard's Tab reaches the field while a request runs, as Juhised' fields
              child: ExcludeFocus(
                excluding: busy,
                child: IgnorePointer(ignoring: busy, child: PField(controller: _name, label: t('home.whatLabel'), hint: t('home.maintPh'), maxLength: 80)),
              ),
            ),
            const SizedBox(height: 20),
            Labelled(
              label: t('home.howOften'),
              child: PSelect(
                label: t('home.howOften'),
                value: v.intervalLabel(_months),
                wrap: true,
                onTap: free
                    ? () async {
                        final m = await _pickMonths(_months);
                        if (m != null && mounted) setState(() => _months = m);
                      }
                    : null,
              ),
            ),
            const SizedBox(height: 20),
            Labelled(
              label: t('home.lastDoneField'),
              child: PSelect(
                label: t('home.lastDoneField'),
                value: _lastDone.isEmpty ? '' : v.pickedDay(_lastDone),
                hint: t('app.pickDate'),
                wrap: true,
                onTap: free
                    ? () async {
                        final d = await _pickDay(_lastDone, t('home.lastDoneField'));
                        if (d != null && mounted) setState(() => _lastDone = d);
                      }
                    : null,
              ),
            ),
            const SizedBox(height: 20),
            LayoutBuilder(builder: (context, box) {
              final add = PGo(label: t('home.addShort'), small: true, onPressed: free && _name.text.isNotEmpty ? _addOwn : null);
              final cancel = PGo2(label: t('home.docCancel'), small: true, onPressed: free ? _cancelOwn : null);
              // Side by side, half the width each; where a label's longest word would break in its half („Добавить“
              // at 320 px and the phone's larger text), one under the other at the full width
              final half = (box.maxWidth - 8) / 2 - 26;
              if (drawnWord(context, t('home.addShort'), Txt.go.copyWith(fontSize: 15)) > half || drawnWord(context, t('home.docCancel'), Txt.go2) > half) {
                return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [add, const SizedBox(height: 8), cancel]);
              }
              return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: add), const SizedBox(width: 8), Expanded(child: cancel)]);
            }),
          ],
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error, key: _line)],
        ]),
        if (mine.isNotEmpty)
          Container(
            padding: const EdgeInsets.only(top: 20),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
            child: PCheck(
              label: t('home.reminderMail'),
              style: _muted14,
              value: want is bool ? want : v.remindersOn,
              enabled: v.extrasLoaded && free,
              onChanged: _reminders,
            ),
          ),
      ];
      return _KontoFrame(
        state: widget.state,
        home: home,
        title: v.minePaneTitle('upkeep'),
        children: [
          const SizedBox(height: 12),
          Text(v.upkeepLead, style: _muted14),
          if (!v.extrasLoaded && home.extrasError.isNotEmpty && !home.extrasLoading) ...[const SizedBox(height: 12), ..._failed(widget.state, home)],
          const SizedBox(height: 24),
          for (var i = 0; i < blocks.length; i++) ...[if (i > 0) const SizedBox(height: 32), blocks[i]],
        ],
      );
    },
  );

  /// A household row opened: the hint and the note, the rhythm, when it was last done, the day row of „Muu kuupäev“,
  /// then „Tehtud“, „Muu kuupäev“, „Telli“ (osa 7f2), „Teeb …“ and „Eemalda“
  Widget _homePanel(HomeView v, Map<String, dynamic> item, bool free) {
    final t = widget.state.t;
    final id = '${item['id']}';
    final give = v.giveToProvider(item);
    final order = v.upkeepOrderLabel(item);
    return _Panel(key: _panel, children: [
      if (_truthy(item['hint'])) Text('${item['hint']}', style: _muted14.copyWith(height: 1.625)),
      if (_truthy(item['note'])) ...[if (_truthy(item['hint'])) const SizedBox(height: 4), Text('${item['note']}', style: sans(14, height: 1.625))],
      const SizedBox(height: 16),
      Labelled(
        label: t('home.howOften'),
        child: PSelect(label: t('home.howOften'), value: v.intervalLabel(item['intervalMonths']), wrap: true, onTap: free ? () => _interval(item) : null),
      ),
      if (_truthy(item['lastDoneAt'])) ...[const SizedBox(height: 8), Text(v.lastDoneLine(item), style: _muted14)],
      if (_doneFor == id) ...[
        const SizedBox(height: 8),
        LayoutBuilder(builder: (context, box) {
          final value = _doneDate.isEmpty ? '' : v.pickedDay(_doneDate);
          final day = PSelect(
            label: t('home.otherDate'),
            value: value,
            hint: t('app.pickDate'),
            wrap: true,
            onTap: free
                ? () async {
                    final d = await _pickDay(_doneDate, t('home.otherDate'));
                    if (d != null && mounted) setState(() => _doneDate = d);
                  }
                : null,
          );
          final mark = PGo2(label: t('home.markIt'), small: true, onPressed: free ? () => _done(item, _doneDate) : null);
          // The day and „Märgi“ side by side as the web's flex row. Where the day's longest word would then break
          // („декабря“ at 320 px and the phone's larger text), „Märgi“ stands under the day. 64: the field's padding,
          // border and chevron; 26: the button's
          final markWidth = drawnWord(context, t('home.markIt'), Txt.go2, whole: true) + 26;
          if (drawnWord(context, value.isEmpty ? t('app.pickDate') : value, sans(16)) + 64 > box.maxWidth - 8 - markWidth) {
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [day, const SizedBox(height: 8), mark]);
          }
          return Row(crossAxisAlignment: CrossAxisAlignment.end, children: [Expanded(child: day), const SizedBox(width: 8), mark]);
        }),
      ],
      const SizedBox(height: 8),
      Wrap(spacing: 16, children: [
        PLink(label: t('home.doneWord'), onPressed: free ? () => _done(item) : null),
        Semantics(
          expanded: _doneFor == id,
          child: PLink(
            label: t('home.otherDate'),
            onPressed: free
                ? () => setState(() {
                    _doneFor = _doneFor == id ? null : id;
                    _doneDate = v.maintToday;
                  })
                : null,
          ),
        ),
        // The form opens over Hooldus with the row's name as its note, as the web's request dialog
        if (order != null)
          PLink(
            label: order,
            onPressed: free
                ? () => openTelli(context, widget.state, widget.home, HomeView.upkeepOpen(item), back: 'home.upkeep', note: '${item['name'] ?? ''}')
                : null,
          ),
        if (give != null) PLink(label: give, onPressed: free ? () => _sendOpen(HomeView.maintAssign(id, 'provider')) : null),
        PLink(label: t('home.docRemove'), onPressed: free ? () => _remove(item) : null),
      ]),
    ]);
  }
}

String _str(Object? v) => v == null ? '' : '$v';
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0);

/// A row of .p-rows as a button: the name on the left, a short side on the right in its colour. Where the side would leave the
/// name's longest word no room (a long date in Russian at 320 px, the phone's larger text), it stands under the name.
class _UpkeepLine extends StatelessWidget {
  const _UpkeepLine({super.key, required this.name, required this.side, required this.sideColor, this.onTap, this.open});
  final String name, side;
  final Color sideColor;
  final VoidCallback? onTap;

  /// aria-expanded of a row that opens; null on a suggestion
  final bool? open;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    expanded: open,
    enabled: onTap != null,
    child: Opacity(
      opacity: onTap == null && open == null ? 0.5 : 1,
      child: InkWell(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 72),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: LayoutBuilder(builder: (context, box) {
            // A word wider than the line („Vihmaveerennid“ ×1.94 at 320 px) is drawn a size smaller until it fits
            var style = Txt.rowName;
            while (style.fontSize! > 10 && drawnWord(context, name, style) > box.maxWidth) {
              style = style.copyWith(fontSize: style.fontSize! - 1);
            }
            final left = Text(name, style: style);
            final right = Text(side, style: sans(14, color: sideColor));
            final sideWidth = drawnWord(context, side, sans(14), whole: true);
            if (drawnWord(context, name, Txt.rowName) > box.maxWidth - 12 - sideWidth) {
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [left, const SizedBox(height: 2), right]);
            }
            return Row(children: [Expanded(child: left), const SizedBox(width: 12), right]);
          }),
        ),
      ),
    ),
  );
}

/// The opened row's panel, in the same card under its row
class _Panel extends StatelessWidget {
  const _Panel({super.key, required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: children),
  );
}
