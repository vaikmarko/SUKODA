import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'calendar.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'requests.dart';
import 'today.dart';

/// „Lisa visiit“ and „Muuda visiidi aega“ (haldus.html:884–939): the client, the day and hour, how long, the type and
/// the price of a new visit, a note to herself, a word to the client, the overlap or the away day with „Salvesta
/// siiski“, and whether the client gets a confirmation. Plan lõik 4a.
class VisitFormScreen extends StatefulWidget {
  const VisitFormScreen({super.key, required this.state, required this.desk, required this.draft, required this.backKey, this.backLabel});
  final AppState state;
  final DeskState desk;
  final VisitDraft draft;

  /// Where „‹“ returns: Tööd or Kalender, as the web's formBack
  final String backKey;

  /// The back link's own words, as the web's formBack on a home's card: the home's name
  final String? backLabel;

  @override
  State<VisitFormScreen> createState() => _VisitFormScreenState();
}

/// Opens the form on a day, a home, or a visit to move. The first values are counted once, as the web's openVisitModal.
void openVisitForm(
  BuildContext context,
  AppState state,
  DeskState desk, {
  String? date,
  String? orderId,
  Map<String, dynamic>? booking,
  required String backKey,
  String? backLabel,
}) {
  final draft = desk.view.visitFormDraft(date: date, orderId: orderId, booking: booking);
  Navigator.of(context).push(
    MaterialPageRoute<void>(builder: (_) => VisitFormScreen(state: state, desk: desk, draft: draft, backKey: backKey, backLabel: backLabel)),
  );
}

class _VisitFormScreenState extends State<VisitFormScreen> {
  late final VisitDraft _d = widget.draft;
  late String _orderId = _d.orderId;
  late String _date = _d.date;
  late String _time = _d.time;
  late int _duration = _d.durationMin;
  late String _serviceId = _d.serviceId;
  // Empty, as the web's openVisitModal: the list price comes with a new client or type (syncVisitPrice)
  final _price = TextEditingController();
  late final _note = TextEditingController(text: _d.note);
  final _message = TextEditingController();
  bool _notify = true;
  bool _force = false;
  bool _away = false;
  List<Map<String, dynamic>> _conflicts = const [];
  String _error = '';
  bool _saving = false;

  bool get _moves => _d.bookingId != null;

  @override
  void dispose() {
    _price.dispose();
    _note.dispose();
    _message.dispose();
    super.dispose();
  }

  /// A new client, day, hour or length clears the overlap, the away day and „Salvesta siiski“, as 3b's „Kinnita“: force
  /// goes only with what she saw. The web keeps them.
  void _change(VoidCallback set) => setState(() {
        set();
        _conflicts = const [];
        _away = false;
        _force = false;
      });

  /// syncVisitPrice on a new client or type
  void _syncPrice() => _price.text = widget.desk.view.syncVisitPrice(_orderId, _serviceId, _price.text);

  Future<void> _pickDate(DeskView v) async {
    final picked = await pickVisitDate(context, v, _date, v.t('desk.dateLabel'), future: _moves);
    if (picked == null || !mounted) return;
    _change(() => _date = picked);
  }

  Future<void> _save(bool past, bool priced) async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = '';
    });
    final nav = Navigator.of(context);
    final res = await widget.desk.saveVisit(
      bookingId: _d.bookingId,
      orderId: _orderId,
      date: _date,
      time: _time,
      durationMin: _duration,
      serviceId: _serviceId,
      // A hidden field sends nothing: the web sends what it held for another client
      price: priced ? _price.text : '',
      note: _note.text,
      customerNote: _moves || past ? '' : _message.text,
      force: _force,
      notify: _notify,
    );
    if (!mounted) return;
    if (res.ok || res.gone) {
      nav.pop();
      return;
    }
    setState(() {
      _saving = false;
      _error = res.error;
      if (res.conflicts.isNotEmpty) _conflicts = res.conflicts;
      if (res.away) _away = true;
    });
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.desk,
        builder: (context, _) => _build(context),
      );

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final lang = widget.state.lang;
    final v = widget.desk.view;
    // Counted on every tick: a time that passes while the form is open is added as done
    final past = !_moves && v.isPastStart(_date, _time);
    final holiday = v.holidayName(_date);
    final home = {'orderId': _orderId};
    final priced = !_moves && v.priceApplies(home, _serviceId);
    final client = v.activeCustomers.where((c) => c['id'] == _orderId).firstOrNull;
    final title = v.visitTitle(_d, past: past);
    final types = [if (v.isCleaningProvider) '', for (final s in v.catalogue) '${s['id']}'];
    // Another trade starts on the first type; with none there is nothing to pick, as the web's disabled first option
    String typeName(String id) => id.isEmpty
        ? (v.isCleaningProvider ? t('desk.regularClean') : t('desk.pickVisitType'))
        : v.svcName(v.catalogue.firstWhere((s) => s['id'] == id, orElse: () => const {}));
    final ready = _moves || _orderId.isNotEmpty;
    return PopScope(
      // The way back waits for the answer, as the web's back button is disabled while it saves
      canPop: !_saving,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: widget.backLabel ?? t(widget.backKey)),
              const SizedBox(height: 8),
              Semantics(header: true, child: PTitle(title)),
              if (_moves) ...[const SizedBox(height: 8), Text(v.visitSubtitle(_d), style: Txt.lead)],
              if (!_moves) ...[
                const SizedBox(height: 24),
                Labelled(
                  label: t('desk.clientLabel'),
                  child: PSelect(
                    label: t('desk.clientLabel'),
                    value: client == null ? t('desk.pickClient') : '${client['name'] ?? ''} · ${client['address'] ?? ''}',
                    onTap: _saving
                        ? null
                        : () async {
                            final ids = [for (final c in v.activeCustomers) '${c['id']}'];
                            if (ids.isEmpty) return;
                            final picked = await pickFromList(
                              context,
                              title: t('desk.clientLabel'),
                              options: ids,
                              selected: _orderId,
                              label: (id) {
                                final c = v.activeCustomers.firstWhere((x) => x['id'] == id);
                                return '${c['name'] ?? ''} · ${c['address'] ?? ''}';
                              },
                            );
                            if (picked != null && mounted) {
                              _change(() {
                                _orderId = picked;
                                _syncPrice();
                              });
                            }
                          },
                  ),
                ),
              ],
              const SizedBox(height: 24),
              FieldPair(
                texts: (formatRecord(_date, lang, year: 'auto', now: v.now, zone: v.zone, country: v.country), v.clock(_time)),
                left: Labelled(
                  label: t('desk.dateLabel'),
                  child: PSelect(
                    label: t('desk.dateLabel'),
                    value: formatRecord(_date, lang, year: 'auto', now: v.now, zone: v.zone, country: v.country),
                    onTap: _saving ? null : () => _pickDate(v),
                  ),
                ),
                right: Labelled(
                  label: t('desk.timeLabel'),
                  child: PSelect(
                    label: t('desk.timeLabel'),
                    value: v.clock(_time),
                    onTap: _saving
                        ? null
                        : () async {
                            final picked = await pickFromList(context, title: t('desk.timeLabel'), options: v.visitTimes(_d.time), selected: _time, label: v.clock);
                            if (picked != null && mounted) _change(() => _time = picked);
                          },
                  ),
                ),
              ),
              if (holiday != null) ...[
                const SizedBox(height: 8),
                Text('${t('desk.isHoliday')} $holiday', style: sans(14, color: C.err)),
              ],
              const SizedBox(height: 24),
              FieldPair(
                texts: ('$_duration ${t('desk.minutes')}', _moves ? '' : typeName(_serviceId)),
                left: Labelled(
                  label: t('desk.durationLabel'),
                  child: PSelect(
                    label: t('desk.durationLabel'),
                    value: '$_duration ${t('desk.minutes')}',
                    onTap: _saving
                        ? null
                        : () async {
                            final picked = await pickFromList(
                              context,
                              title: t('desk.durationLabel'),
                              options: v.visitLengths(_d.durationMin),
                              selected: _duration,
                              label: (d) => '$d ${t('desk.minutes')}',
                            );
                            if (picked != null && mounted) _change(() => _duration = picked);
                          },
                  ),
                ),
                right: _moves
                    ? const SizedBox.shrink()
                    : Labelled(
                        label: t('desk.visitType'),
                        child: PSelect(
                          label: t('desk.visitType'),
                          value: typeName(_serviceId),
                          onTap: _saving || types.isEmpty
                              ? null
                              : () async {
                                  final picked = await pickFromList(context, title: t('desk.visitType'), options: types, selected: _serviceId, label: typeName);
                                  if (picked != null && mounted) {
                                    setState(() {
                                      _serviceId = picked;
                                      _syncPrice();
                                    });
                                  }
                                },
                        ),
                      ),
              ),
              if (priced) ...[
                const SizedBox(height: 24),
                Labelled(
                  label: t('desk.priceClientOpt'),
                  // The server keeps 60 characters of the price (functions/haldus.js visits)
                  child: PField(controller: _price, hint: widget.desk.view.pricePh, label: t('desk.priceClientOpt'), maxLength: 60),
                ),
                if (v.ownClientOrder(_orderId)) ...[
                  const SizedBox(height: 8),
                  Text(t('desk.priceToInvoice'), style: sans(14, color: C.muted)),
                ],
              ],
              const SizedBox(height: 24),
              Labelled(
                label: t('desk.noteSelf'),
                // The server keeps 500 characters of the note
                child: PField(controller: _note, hint: t('desk.noteSelfPh'), label: t('desk.noteSelf'), maxLength: 500),
              ),
              // A move does not send it (haldus.html:2560), and a done visit mails nobody (functions/haldus.js:5064)
              if (!_moves && !past) ...[
                const SizedBox(height: 24),
                Labelled(
                  label: t('desk.messageClient'),
                  // The server keeps 300 characters of the message
                  child: PField(controller: _message, hint: t('desk.visitMsgPh'), label: t('desk.messageClient'), maxLength: 300),
                ),
              ],
              if (_away) ...[
                const SizedBox(height: 16),
                Semantics(
                  liveRegion: true,
                  child: PSheet(
                    padding: const EdgeInsets.all(16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(t('desk.clientAwayDay'), style: sans(14)),
                      const SizedBox(height: 8),
                      PCheck(label: t('desk.saveAnyway'), value: _force, onChanged: (on) => setState(() => _force = on)),
                    ]),
                  ),
                ),
              ],
              if (_conflicts.isNotEmpty) ...[
                const SizedBox(height: 16),
                Conflicts(
                  lead: t('desk.overlap'),
                  lines: [for (final c in _conflicts) v.conflictLine(c)],
                  anyway: t('desk.saveAnyway'),
                  force: _force,
                  onForce: (on) => setState(() => _force = on),
                ),
              ],
              if (!past) ...[
                const SizedBox(height: 16),
                PCheck(label: t('desk.notifyClient'), value: _notify, onChanged: (on) => setState(() => _notify = on)),
              ],
              if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
              const SizedBox(height: 24),
              PGo(
                label: _saving ? t('desk.savingProfile') : t('desk.save'),
                // Another action running („Tehtud“ on Tööd) would make the save answer nothing: it waits for its end
                onPressed: _saving || !ready || widget.desk.busyId.isNotEmpty ? null : () => _save(past, priced),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

String _two(int n) => n < 10 ? '0$n' : '$n';

/// The date of a visit, as YYYY-MM-DD, or null when closed. Days are counted as dates: a local DateTime minus 70 days
/// crosses a clock change and lands on the day before. A move goes to the future (`future`); a new visit, and Lisa
/// klient's one-off visit, can be one already done, from 70 days back or the form's own day. `label` is the field's.
Future<String?> pickVisitDate(BuildContext context, DeskView v, String date, String label, {bool future = false, String? from}) async {
  final today = DateTime.parse(v.todayStr);
  final at = DateTime.parse(date);
  // `from`: Eemalolek's end starts at its start, as the web's :min
  var first = from != null ? DateTime.parse(from) : future ? today : DateTime.parse(shiftDateString(v.todayStr, -70));
  if (from == null && !future && at.isBefore(first)) first = at;
  var last = DateTime.parse(shiftDateString(v.todayStr, 730));
  if (at.isAfter(last)) last = at;
  final picked = await showDatePicker(
    context: context,
    // The app's own words and the calendar only, as the home's (home/new_time_screen.dart): typed in English, 05/02 was
    // the 2nd of May
    helpText: label,
    cancelText: v.t('home.docCancel'),
    confirmText: v.t('desk.doneClose'),
    locale: pickerLocale(v.lang, v.country),
    initialEntryMode: DatePickerEntryMode.calendarOnly,
    initialDate: at.isBefore(first) ? first : at,
    firstDate: first,
    lastDate: last,
  );
  if (picked == null) return null;
  return '${picked.year}-${_two(picked.month)}-${_two(picked.day)}';
}
