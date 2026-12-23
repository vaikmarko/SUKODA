import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'desk_state.dart';
import 'requests.dart';
import 'today.dart';
import 'visit_form_screen.dart' show pickVisitDate;

/// „Kinnita aeg“ (haldus.html:1296–1325): the day, the hour, how long, the price where one is asked, a word to the
/// client. A time that overlaps another visit comes back with the visits and „Kinnita siiski“.
class ConfirmScreen extends StatefulWidget {
  const ConfirmScreen({super.key, required this.state, required this.desk, required this.r});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> r;

  @override
  State<ConfirmScreen> createState() => _ConfirmScreenState();
}

class _ConfirmScreenState extends State<ConfirmScreen> {
  /// The desk as the screen opened: the draft and the price rule hold while it is open, as the web's modal
  late final _opened = widget.desk.view;
  late final ConfirmDraft _draft = _opened.openConfirmRequest(widget.r);
  late String _date = _draft.date;
  late String _time = _draft.time;
  late int _duration = _draft.durationMin;
  late final _price = TextEditingController(text: _draft.price);
  final _message = TextEditingController();
  bool _force = false;
  List<Map<String, dynamic>> _conflicts = const [];
  String _error = '';
  bool _saving = false;

  @override
  void dispose() {
    _price.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _pickDate(DeskView v) async {
    final picked = await pickVisitDate(context, v, _date, v.t('desk.dateLabel'), future: true);
    if (picked == null || !mounted) return;
    _change(() => _date = picked);
  }

  /// A new day, hour or length clears the overlap and „Kinnita siiski“, as the web's „Paku“ does: force goes only with
  /// the visits she saw (the web's confirm keeps them)
  void _change(VoidCallback set) => setState(() {
        set();
        _conflicts = const [];
        _force = false;
      });

  Future<void> _send() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = '';
    });
    final nav = Navigator.of(context);
    final res = await widget.desk.confirmRequest(
      widget.r,
      date: _date,
      time: _time,
      durationMin: _duration,
      price: _opened.requestPriceSent(widget.r, _price.text),
      message: _message.text.trim(),
      force: _force,
    );
    if (!mounted) return;
    // Done, or answered meanwhile elsewhere (the toast says the server's sentence): back to Soovid
    if (res.ok || res.gone) {
      nav.pop();
      return;
    }
    setState(() {
      _saving = false;
      _error = res.error;
      if (res.conflicts.isNotEmpty) _conflicts = res.conflicts;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.state.t;
    // What the price rows show is what is sent: both by the terms as the screen opened
    final v = _opened;
    final r = widget.r;
    final terms = v.termsLine(r);
    final moves = r['type'] == 'reschedule';
    final included = !moves && v.priceIncluded(r);
    final priced = !moves && !v.priceIncluded(r) && v.priceApplies(r, r['serviceId']);
    final lang = widget.state.lang;
    return PopScope(
      // The way back waits for the answer, as the web's back button is disabled while it saves
      canPop: !_saving,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: t('desk.tabWishes')),
              const SizedBox(height: 8),
              Semantics(header: true, child: PTitle(t('desk.confirmTime'))),
              const SizedBox(height: 8),
              Text('${v.nameOf(r)} · ${r['customerName'] ?? ''}', style: Txt.lead),
              if (terms.isNotEmpty) ...[
                const SizedBox(height: 16),
                PSheet(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  child: Text.rich(TextSpan(children: [
                    TextSpan(text: '${t('desk.forClient')}: ', style: sans(14, color: C.muted)),
                    TextSpan(text: terms, style: sans(14)),
                  ])),
                ),
              ],
              const SizedBox(height: 12),
              Text(t(priced ? 'desk.confirmLead' : 'desk.confirmLeadTime'), style: sans(14, color: C.muted)),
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
                            final picked = await pickFromList(context, title: t('desk.timeLabel'), options: _draft.timeOptions, selected: _time, label: v.clock);
                            if (picked != null && mounted) _change(() => _time = picked);
                          },
                  ),
                ),
              ),
              const SizedBox(height: 24),
              FieldPair(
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
                              options: durationOptions,
                              selected: _duration,
                              label: (d) => '$d ${t('desk.minutes')}',
                            );
                            if (picked != null && mounted) _change(() => _duration = picked);
                          },
                  ),
                ),
                right: priced
                    ? Labelled(
                        label: t('desk.priceLabel'),
                        // The server keeps 60 characters of the price (functions/haldus.js requests/confirm)
                        child: PField(controller: _price, hint: widget.desk.view.pricePh, label: t('desk.priceLabel'), maxLength: 60),
                      )
                    : included
                        ? Labelled(
                            label: t('desk.priceLabel'),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(minHeight: 52),
                              child: Align(
                                alignment: Alignment.centerLeft,
                                child: Text(
                                  r['kind'] == 'issue' || r['category'] == 'warranty' ? t('desk.warrantyFree') : t('desk.includedPrice'),
                                  style: sans(16),
                                ),
                              ),
                            ),
                          )
                        : const SizedBox.shrink(),
              ),
              if (!moves && !v.priceIncluded(r) && v.ownClientRequest(r)) ...[
                const SizedBox(height: 8),
                Text(t('desk.priceToInvoice'), style: sans(14, color: C.muted)),
              ],
              const SizedBox(height: 24),
              Labelled(
                label: t('desk.messageClient'),
                // The server keeps 300 characters of the message (functions/haldus.js requests/confirm)
                child: PField(
                  controller: _message,
                  label: t('desk.messageClient'),
                  hint: v.isCleaningProvider ? t('desk.msgPhClean') : t('desk.msgPhVisit'),
                  maxLength: 300,
                ),
              ),
              if (_conflicts.isNotEmpty) ...[
                const SizedBox(height: 16),
                Conflicts(
                  lead: t('desk.overlap'),
                  lines: [for (final c in _conflicts) v.conflictLine(c)],
                  anyway: t('desk.confirmAnyway'),
                  force: _force,
                  onForce: (on) => setState(() => _force = on),
                ),
              ],
              if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
              const SizedBox(height: 24),
              PGo(label: _saving ? t('desk.confirming') : t('desk.confirmNotify'), onPressed: _saving ? null : _send),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The overlap block of „Kinnita“ and „Paku“ (haldus.html:1318, 585): the visits it falls on and „…siiski“
class Conflicts extends StatelessWidget {
  const Conflicts({super.key, required this.lead, required this.lines, required this.anyway, required this.force, required this.onForce});
  final String lead;
  final List<String> lines;
  final String anyway;
  final bool force;
  final ValueChanged<bool> onForce;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        child: PSheet(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(lead, style: sans(14)),
            const SizedBox(height: 8),
            for (final l in lines) Text(l, style: sans(14, color: C.muted)),
            const SizedBox(height: 8),
            PCheck(label: anyway, value: force, onChanged: onForce),
          ]),
        ),
      );
}

/// Two fields side by side, as the web's grid-cols-2
class FieldPair extends StatelessWidget {
  const FieldPair({super.key, required this.left, required this.right, this.texts});
  final Widget left;
  final Widget right;

  /// What the two PSelects show. A long value would be drawn smaller than its neighbour: the wider one takes more of the
  /// row, and where both do not fit they stand one under the other.
  final (String, String)? texts;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        const gap = 12.0;
        final half = (box.maxWidth - gap) / 2;
        final pair = texts;
        var a = half;
        if (pair != null) {
          final needA = PSelect.widthOf(context, pair.$1), needB = PSelect.widthOf(context, pair.$2);
          if (needA + needB + gap > box.maxWidth) {
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [left, const SizedBox(height: 20), right]);
          }
          if (needA > half) a = needA;
          if (needB > half) a = box.maxWidth - gap - needB;
        }
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: a, child: left),
          const SizedBox(width: gap),
          Expanded(child: right),
        ]);
      });
}

/// An eyebrow over its field (.eyebrow + .p-field's margin-top)
class Labelled extends StatelessWidget {
  const Labelled({super.key, required this.label, required this.child});
  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ExcludeSemantics(child: Eyebrow(label)),
        const SizedBox(height: 8),
        child,
      ]);
}
