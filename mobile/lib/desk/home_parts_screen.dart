import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'calendar.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'home_parts.dart';
import 'homes.dart';
import 'homes_screen.dart' show adaptiveAction;
import 'requests.dart';
import 'visit_form_screen.dart';

/// The screens behind a home's card (haldus.html:1175–1290). The forms of osa 4d are built from what is saved when they
/// open, as the web's openDetailView: a draft left behind is gone. Kodu rütm and Eemalolek (osa 4e) show the home as it
/// is now and stay open after each button.
enum HomePart { schedule, contacts, notes, rhythm, away }

void openHomePart(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> home, HomePart part) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (part) {
        HomePart.schedule => ScheduleScreen(state: state, desk: desk, home: home),
        HomePart.contacts => ContactsScreen(state: state, desk: desk, home: home),
        HomePart.notes => NotesScreen(state: state, desk: desk, home: home),
        HomePart.rhythm => RhythmScreen(state: state, desk: desk, home: home),
        HomePart.away => AwayScreen(state: state, desk: desk, home: home),
      },
    ),
  );
}

/// The page every form here stands on: back to the home's card (its name, as the web's .p-back), the title, the fields,
/// the error line and the one black button. The way back waits while it saves, as the web's disabled back link.
class _PartPage extends StatelessWidget {
  const _PartPage({
    required this.state,
    required this.home,
    required this.title,
    required this.saving,
    required this.error,
    required this.onSave,
    required this.children,
  });
  final AppState state;
  final Map<String, dynamic> home;
  final String title, error;
  final bool saving;
  final VoidCallback? onSave;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final name = '${home['name'] ?? ''}';
    return PopScope(
      canPop: !saving,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: name.isEmpty ? t('desk.tabHomes') : name),
              const SizedBox(height: 8),
              Semantics(header: true, child: PTitle(title)),
              ...children,
              if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
              const SizedBox(height: 24),
              PGo(label: saving ? t('desk.savingProfile') : t('desk.save'), onPressed: onSave),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Saves through DeskState and goes back to the card on null; any other answer stays on the form as its error line
mixin _Saves<T extends StatefulWidget> on State<T> {
  bool saving = false;
  String error = '';

  Future<void> save(Future<String?> Function() call) async {
    if (saving) return;
    setState(() {
      saving = true;
      error = '';
    });
    final r = await call();
    if (!mounted) return;
    setState(() {
      saving = false;
      error = r ?? '';
    });
    if (r == null) Navigator.of(context).pop();
  }
}

/// Korduv graafik (haldus.html:1175–1198): on or off, how often, from which day, at what time, how long, the price where
/// it applies, and the rule in a sentence
class ScheduleScreen extends StatefulWidget {
  const ScheduleScreen({super.key, required this.state, required this.desk, required this.home});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;

  @override
  State<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends State<ScheduleScreen> with _Saves {
  late final ScheduleForm _f = widget.desk.view.scheduleFormFor(widget.home);
  // The saved time and length stay on their lists even when the web's lists do not have them
  late final String _time0 = _f.time;
  late final int _length0 = _f.durationMin;
  late final _price = TextEditingController(text: _f.price);

  static const _freqs = ['weekly', 'biweekly', 'monthly'];
  static const _freqKeys = {'weekly': 'desk.schedWeek', 'biweekly': 'desk.schedTwo', 'monthly': 'desk.schedMonthSame'};

  @override
  void dispose() {
    _price.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final v = widget.desk.view;
    String freq(String f) => _freqKeys[f] == null ? f : t(_freqKeys[f]!);
    final priced = v.priceApplies({'orderId': widget.home['id']}, null);
    final lock = saving;
    Future<void> pick<T>(String label, List<T> options, T selected, String Function(T) name, void Function(T) set) async {
      final picked = await pickFromList(context, title: label, options: options, selected: selected, label: name);
      if (picked != null && mounted) setState(() => set(picked));
    }

    return _PartPage(
      state: widget.state,
      home: widget.home,
      title: t('desk.scheduleTitle'),
      saving: saving,
      error: error,
      // Another action running would make the save answer nothing: it waits for its end
      onSave: saving || widget.desk.busyId.isNotEmpty
          ? null
          : () => save(() {
                _f.price = _price.text;
                return widget.desk.saveSchedule(widget.home, _f);
              }),
      children: [
        const SizedBox(height: 20),
        PCheck(label: t('desk.scheduleActive'), value: _f.active, onChanged: (on) => lock ? null : setState(() => _f.active = on)),
        if (_f.active) ...[
          const SizedBox(height: 16),
          Labelled(
            label: t('desk.rhythmLabel'),
            child: PSelect(
              label: t('desk.rhythmLabel'),
              value: freq(_f.frequency),
              wrap: true,
              onTap: lock ? null : () => pick(t('desk.rhythmLabel'), _freqs, _f.frequency, freq, (f) => _f.frequency = f),
            ),
          ),
          const SizedBox(height: 20),
          Labelled(
            label: t('desk.scheduleFrom'),
            child: PSelect(
              label: t('desk.scheduleFrom'),
              value: formatRecord(_f.anchorDate, widget.state.lang, year: 'auto', now: v.now, zone: v.zone, country: v.country),
              onTap: lock
                  ? null
                  : () async {
                      final picked = await pickVisitDate(context, v, _f.anchorDate, t('desk.scheduleFrom'));
                      if (picked != null && mounted) setState(() => _f.anchorDate = picked);
                    },
            ),
          ),
          // The server leaves a public holiday out: said before the save, as in Lisa visiit
          if (v.holidayName(_f.anchorDate) case final holiday?) ...[
            const SizedBox(height: 8),
            Text('${t('desk.isHoliday')} $holiday', style: sans(14, color: C.err)),
          ],
          const SizedBox(height: 20),
          Labelled(
            label: t('desk.timeLabel'),
            child: PSelect(
              label: t('desk.timeLabel'),
              value: v.clock(_f.time),
              onTap: lock ? null : () => pick(t('desk.timeLabel'), v.visitTimes(_time0), _f.time, v.clock, (s) => _f.time = s),
            ),
          ),
          const SizedBox(height: 20),
          Labelled(
            label: t('desk.durationLabel'),
            child: PSelect(
              label: t('desk.durationLabel'),
              value: '${_f.durationMin} ${t('desk.minutes')}',
              onTap: lock
                  ? null
                  : () => pick(t('desk.durationLabel'), v.visitLengths(_length0), _f.durationMin, (d) => '$d ${t('desk.minutes')}',
                      (d) => _f.durationMin = d),
            ),
          ),
          if (priced) ...[
            const SizedBox(height: 20),
            Labelled(
              label: t('desk.cleanPriceOpt'),
              // The web's maxlength="40"
              child: PField(controller: _price, hint: v.sumShort(6500), label: t('desk.cleanPriceOpt'), maxLength: 40),
            ),
          ],
          const SizedBox(height: 20),
          Text(v.schedulePreview(_f), style: sans(14, color: C.muted)),
        ],
      ],
    );
  }
}

/// Kes saab teated (haldus.html:1263–1282): the client's own e-mail, then each contact with a name, an e-mail and
/// whether the notices go to them. Eemalda takes a row off the form only; Salvesta writes the list.
class ContactsScreen extends StatefulWidget {
  const ContactsScreen({super.key, required this.state, required this.desk, required this.home});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;

  @override
  State<ContactsScreen> createState() => _ContactsScreenState();
}

class _ContactsScreenState extends State<ContactsScreen> with _Saves {
  var _keys = 0;
  String _key() => 'r${_keys++}';
  late final List<ContactRow> _rows = widget.desk.view.contactRowsFor(widget.home, _key);
  final _fields = <String, (TextEditingController, TextEditingController)>{};

  (TextEditingController, TextEditingController) _fieldsOf(ContactRow r) =>
      _fields.putIfAbsent(r.key, () => (TextEditingController(text: r.name), TextEditingController(text: r.email)));

  @override
  void dispose() {
    for (final (a, b) in _fields.values) {
      a.dispose();
      b.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final lock = saving;
    return _PartPage(
      state: widget.state,
      home: widget.home,
      title: t('desk.contactsTitle'),
      saving: saving,
      error: error,
      onSave: saving || widget.desk.busyId.isNotEmpty ? null : () => save(() => widget.desk.saveContacts(widget.home, _rows)),
      children: [
        const SizedBox(height: 8),
        Text(t('desk.contactsLead'), style: Txt.lead),
        const SizedBox(height: 20),
        Text.rich(TextSpan(children: [
          TextSpan(text: '${widget.home['email'] ?? ''} '),
          TextSpan(text: '(${t('desk.clientWord')})', style: sans(14, color: C.muted)),
        ]), style: sans(16)),
        for (final r in _rows) ...[
          const SizedBox(height: 12),
          PSheet(
            // Its fields move with the row when one above it is taken away, as the web's :key="ct._k"
            key: ValueKey(r.key),
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PField(
                controller: _fieldsOf(r).$1,
                hint: t('desk.nameLabel'),
                label: t('desk.nameLabel'),
                maxLength: 120,
                textCapitalization: TextCapitalization.words,
                onChanged: (s) => r.name = s,
              ),
              const SizedBox(height: 8),
              PField(
                controller: _fieldsOf(r).$2,
                hint: t('desk.emailLabel'),
                label: t('desk.emailLabel'),
                maxLength: 320,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                onChanged: (s) => r.email = s,
              ),
              const SizedBox(height: 8),
              // Teavita ends at its word, as the web's label: a tap beside Eemalda changes neither
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Flexible(
                  child: IntrinsicWidth(
                    child: PCheck(label: t('desk.notifyWord'), value: r.notify, onChanged: (on) => lock ? null : setState(() => r.notify = on)),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 16),
                  child: PLink(label: t('desk.remove'), onPressed: lock ? null : () => setState(() => _rows.remove(r))),
                ),
              ]),
            ]),
          ),
        ],
        const SizedBox(height: 8),
        PLink(label: t('desk.addRow'), onPressed: lock ? null : () => setState(() => _rows.add(ContactRow.blank(_key())))),
      ],
    );
  }
}

/// Märkmed (haldus.html:1284–1290): her own notes on the home; an empty text is saved too
class NotesScreen extends StatefulWidget {
  const NotesScreen({super.key, required this.state, required this.desk, required this.home});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;

  @override
  State<NotesScreen> createState() => _NotesScreenState();
}

class _NotesScreenState extends State<NotesScreen> with _Saves {
  late final _notes = TextEditingController(text: '${widget.home['providerNotes'] ?? ''}');

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.desk,
        builder: (context, _) {
          final t = widget.state.t;
          return _PartPage(
            state: widget.state,
            home: widget.home,
            title: t('desk.notesTitle'),
            saving: saving,
            error: error,
            onSave: saving || widget.desk.busyId.isNotEmpty ? null : () => save(() => widget.desk.saveNotes(widget.home, _notes.text)),
            children: [
              const SizedBox(height: 20),
              // The server keeps 1000 characters of the notes
              PArea(controller: _notes, hint: t('desk.notesPh'), label: t('desk.notesTitle'), lines: 5, maxLength: 1000),
            ],
          );
        },
      );
}

/// The page Kodu rütm and Eemalolek stand on: back to the card, the title, the home as it is now, and the toast, as the
/// screen stays open after each button. The way back waits while a button runs, as the web's disabled back link.
class _LivePage extends StatelessWidget {
  const _LivePage({required this.state, required this.desk, required this.home, required this.title, required this.children});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final name = '${home['name'] ?? ''}';
    final bottom = MediaQuery.paddingOf(context).bottom;
    return PopScope(
      canPop: desk.busyId.isEmpty,
      child: Scaffold(
        body: Stack(fit: StackFit.expand, children: [
          SafeArea(
            bottom: false,
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + bottom),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                PBack(label: name.isEmpty ? t('desk.tabHomes') : name),
                const SizedBox(height: 8),
                Semantics(header: true, child: PTitle(title)),
                ...children,
              ]),
            ),
          ),
          if (desk.toast.isNotEmpty)
            Positioned(left: 24, right: 24, bottom: 24 + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
        ]),
      ),
    );
  }
}

/// Every button of Kodu rütm and Eemalolek: its error line, from the home as it is now (the last one seen when the home
/// left the list, so a button gets the server's answer)
mixin _Live<T extends StatefulWidget> on State<T> {
  DeskState get desk;
  Map<String, dynamic> get home0;
  late Map<String, dynamic> home = home0;
  String error = '';

  /// Reads the home again on each change
  Map<String, dynamic> current() => home = desk.view.customer(home0['id']) ?? home;

  /// Whether this button of this home is the one running, for its word (the web's detail.busy)
  bool runs(String busy) => desk.busyId == '$busy ${home0['id']}';

  Future<void> press(Future<String?> Function() call) async {
    setState(() => error = '');
    final r = await call();
    if (mounted) setState(() => error = r ?? '');
  }

  /// The web's confirm(): the question, „Loobu“ and „Eemalda“
  Future<bool> ask(AppState state, String question) async {
    final t = state.t;
    // Closed, the dialog gives the focus back: to the own job's field at the end of the list, which would scroll there
    // and open the keyboard
    FocusManager.instance.primaryFocus?.unfocus();
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(question),
        actions: [
          adaptiveAction(context, label: t('desk.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('desk.remove'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    return yes == true && mounted;
  }
}

/// Kodu rütm (haldus.html:1201–1234): the home's upkeep jobs with who does them, when they are due and the buttons, then
/// the catalogue's jobs this home does not have and an own job
class RhythmScreen extends StatefulWidget {
  const RhythmScreen({super.key, required this.state, required this.desk, required this.home});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;

  @override
  State<RhythmScreen> createState() => _RhythmScreenState();
}

class _RhythmScreenState extends State<RhythmScreen> with _Live {
  @override
  DeskState get desk => widget.desk;
  @override
  Map<String, dynamic> get home0 => widget.home;

  final _f = MaintForm();
  final _name = TextEditingController();

  static const _tones = {'err': C.err, 'accent': C.accent, 'line': C.lineStrong};

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final v = desk.view;
    final c = current();
    final free = desk.busyId.isEmpty;
    final items = [for (final x in c['maintenance'] is List ? c['maintenance'] as List : const []) if (x is Map<String, dynamic>) x];
    return _LivePage(
      state: widget.state,
      desk: desk,
      home: c,
      title: t('desk.rhythmTitle'),
      children: [
        if (items.isEmpty) ...[const SizedBox(height: 12), Text(t('desk.rhythmEmpty'), style: Txt.lead)],
        if (items.isNotEmpty) ...[
          const SizedBox(height: 20),
          PRows(children: [
            for (final it in items)
              Padding(
                key: ValueKey(it['id']),
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 8, right: 12),
                    child: Container(width: 8, height: 8, decoration: BoxDecoration(color: _tones[v.maintTone(it)], shape: BoxShape.circle)),
                  ),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text.rich(TextSpan(children: [
                        TextSpan(text: '${v.maintName(it)} '),
                        TextSpan(text: v.maintWho(it), style: sans(14, color: C.muted)),
                      ]), style: sans(16)),
                      const SizedBox(height: 2),
                      Text(v.maintMeta(it), style: Txt.rowMeta),
                      Wrap(spacing: 16, children: [
                        if (it['doneBy'] == 'provider')
                          PLink(
                            label: runs('done:${it['id']}') ? t('desk.saving') : t('desk.doneToday'),
                            onPressed: free ? () => press(() => desk.rhythmDone(c, it)) : null,
                          ),
                        PLink(
                          label: runs('update:${it['id']}') ? t('desk.savingProfile') : v.maintSwitchLabel(it),
                          onPressed: free ? () => press(() => desk.rhythmSwitch(c, it)) : null,
                        ),
                        if (it['doneBy'] == 'provider')
                          PLink(
                            label: runs('remove:${it['id']}') ? t('desk.removing') : t('desk.remove'),
                            onPressed: free
                                ? () async {
                                    if (await ask(widget.state, t('desk.removeRowAsk'))) {
                                      await press(() => desk.rhythmRemove(c, it));
                                    }
                                  }
                                : null,
                          ),
                      ]),
                    ]),
                  ),
                ]),
              ),
          ]),
        ],
        if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
        const SizedBox(height: 24),
        Text(t('desk.rhythmPickLead'), style: sans(14, color: C.muted)),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final m in v.maintSuggestionsFor(c))
            PPill(
              key: ValueKey(m['id']),
              label: runs('add:${m['id']}') ? t('desk.adding') : v.maintChipLabel(m),
              on: false,
              onTap: free ? () => press(() => desk.rhythmAdd(c, m)) : null,
            ),
        ]),
        const SizedBox(height: 16),
        // The web's maxlength="80"
        PField(controller: _name, hint: t('desk.ownRowPh'), label: t('desk.ownRowPh'), maxLength: 80, onChanged: (s) => setState(() => _f.name = s)),
        const SizedBox(height: 8),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            flex: 7,
            child: PSelect(
              label: t('desk.rhythmLabel'),
              value: v.maintIntervalLabel(_f.intervalMonths),
              wrap: true,
              onTap: free
                  ? () async {
                      final picked = await pickFromList(context,
                          title: t('desk.rhythmLabel'), options: v.maintenanceIntervals, selected: _f.intervalMonths, label: v.maintIntervalLabel);
                      if (picked != null && mounted) setState(() => _f.intervalMonths = picked);
                    }
                  : null,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 5,
            // The web's p-go-2: Kodu rütm has no black button, its main actions are the rows' links
            child: PGo2(
              small: true,
              label: runs('add:own') ? t('desk.adding') : t('desk.add'),
              onPressed: free && _f.name.isNotEmpty
                  ? () => press(() async {
                        final r = await desk.rhythmAddOwn(c, _f);
                        if (r == null) _name.clear();
                        return r;
                      })
                  : null,
            ),
          ),
        ]),
      ],
    );
  }
}

/// Eemalolek (haldus.html:1237–1260): when the client is away, who wrote it down, and a new period with its start, end
/// and note
class AwayScreen extends StatefulWidget {
  const AwayScreen({super.key, required this.state, required this.desk, required this.home});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> home;

  @override
  State<AwayScreen> createState() => _AwayScreenState();
}

class _AwayScreenState extends State<AwayScreen> with _Live {
  @override
  DeskState get desk => widget.desk;
  @override
  Map<String, dynamic> get home0 => widget.home;

  final _f = AwayForm();
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final v = desk.view;
    final c = current();
    final free = desk.busyId.isEmpty;
    final periods = [for (final x in c['awayPeriods'] is List ? c['awayPeriods'] as List : const []) if (x is Map<String, dynamic>) x];
    String day(String d) => d.isEmpty ? '' : formatRecord(d, widget.state.lang, year: 'auto', now: v.now, zone: v.zone, country: v.country);
    Future<void> pick(String date, void Function(String) set, {bool future = false, String? from}) async {
      final picked = await pickVisitDate(context, v, date, t(from == null ? 'desk.awayFrom' : 'desk.awayTo'), future: future, from: from);
      if (picked != null && mounted) setState(() => set(picked));
    }

    // The end's calendar starts at the start, or today
    final start = _f.from.isEmpty ? v.todayStr : _f.from;
    return _LivePage(
      state: widget.state,
      desk: desk,
      home: c,
      title: t('desk.clientAwayTitle'),
      children: [
        const SizedBox(height: 8),
        Text(t('desk.clientAwayLead'), style: Txt.lead),
        if (periods.isEmpty) ...[const SizedBox(height: 12), Text(t('desk.noAway'), style: Txt.lead)],
        if (periods.isNotEmpty) ...[
          const SizedBox(height: 20),
          PRows(children: [
            for (final p in periods)
              Padding(
                key: ValueKey(p['id']),
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(v.awayRange(p), style: sans(16)),
                      Text(v.awayMeta(p), style: Txt.rowMeta), // the client's note is read nowhere else
                    ]),
                  ),
                  const SizedBox(width: 16),
                  PLink(
                    label: runs('away:${p['id']}') ? t('desk.removing') : t('desk.remove'),
                    onPressed: free
                        ? () async {
                            if (await ask(widget.state, t('desk.removeAwayAsk'))) await press(() => desk.removeAway(c, p));
                          }
                        : null,
                  ),
                ]),
              ),
          ]),
        ],
        const SizedBox(height: 24),
        FieldPair(
          texts: (_f.from.isEmpty ? t('app.pickDate') : day(_f.from), _f.to.isEmpty ? t('app.pickDate') : day(_f.to)),
          left: Labelled(
            label: t('desk.awayFrom'),
            // An end before the new start empties: the phone's calendar cannot clear it as the web's field can
            child: PSelect(
              label: t('desk.awayFrom'),
              value: day(_f.from),
              hint: t('app.pickDate'),
              onTap: free
                  ? () => pick(start, (d) {
                        _f.from = d;
                        if (_f.to.isNotEmpty && _f.to.compareTo(d) < 0) _f.to = '';
                      }, future: true)
                  : null,
            ),
          ),
          right: Labelled(
            label: t('desk.awayTo'),
            child: PSelect(
              label: t('desk.awayTo'),
              value: day(_f.to),
              hint: t('app.pickDate'),
              onTap: free ? () => pick(_f.to.isEmpty ? start : _f.to, (d) => _f.to = d, from: start) : null,
            ),
          ),
        ),
        const SizedBox(height: 12),
        // The server keeps 300 characters of the note
        PField(controller: _note, hint: t('desk.noteOpt'), label: t('desk.noteOpt'), maxLength: 300, onChanged: (s) => _f.note = s),
        if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
        const SizedBox(height: 24),
        PGo(
          label: runs('away:add') ? t('desk.savingProfile') : t('desk.save'),
          onPressed: free && _f.from.isNotEmpty
              ? () => press(() async {
                    final r = await desk.addAway(c, _f);
                    if (r == null) _note.clear();
                    return r;
                  })
              : null,
        ),
      ],
    );
  }
}
