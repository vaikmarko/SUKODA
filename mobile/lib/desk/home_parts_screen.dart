import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'calendar.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'home_parts.dart';
import 'requests.dart';
import 'visit_form_screen.dart';

/// The forms behind a home's card that 4d opens (haldus.html:1175–1198 and 1263–1290). Each is built from what is saved
/// when it opens, as the web's openDetailView: a draft left behind is gone. Plan osa 4d.
enum HomePart { schedule, contacts, notes }

void openHomePart(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> home, HomePart part) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (part) {
        HomePart.schedule => ScheduleScreen(state: state, desk: desk, home: home),
        HomePart.contacts => ContactsScreen(state: state, desk: desk, home: home),
        HomePart.notes => NotesScreen(state: state, desk: desk, home: home),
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
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(17, 16, 17, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: name.isEmpty ? t('desk.tabHomes') : name),
              const SizedBox(height: 8),
              Semantics(header: true, child: Text(title, style: Txt.subTitle)),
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
              value: formatRecord(_f.anchorDate, widget.state.lang, year: 'auto', now: v.now, zone: v.zone),
              onTap: lock
                  ? null
                  : () async {
                      final picked = await pickVisitDate(context, v, _f.anchorDate);
                      if (picked != null && mounted) setState(() => _f.anchorDate = picked);
                    },
            ),
          ),
          const SizedBox(height: 20),
          Labelled(
            label: t('desk.timeLabel'),
            child: PSelect(
              label: t('desk.timeLabel'),
              value: _f.time,
              onTap: lock ? null : () => pick(t('desk.timeLabel'), v.visitTimes(_time0), _f.time, (s) => s, (s) => _f.time = s),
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
              child: PField(controller: _price, hint: t('desk.cleanPricePh'), label: t('desk.cleanPriceOpt'), maxLength: 40),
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
              const SizedBox(height: 12),
              // The server keeps 1000 characters of the notes
              PArea(controller: _notes, hint: t('desk.notesPh'), label: t('desk.notesTitle'), lines: 5, maxLength: 1000),
            ],
          );
        },
      );
}
