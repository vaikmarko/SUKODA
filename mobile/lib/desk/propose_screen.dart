import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'requests.dart';

/// „Paku teist aega“ (haldus.html:566–595, docs/disain/ekraanid/PakuAega.html): one of the next ten days, one hour,
/// a word to the client; the client confirms the offer in the app. A changed day or hour clears the overlap, as on
/// the web.
class ProposeScreen extends StatefulWidget {
  const ProposeScreen({super.key, required this.state, required this.desk, required this.r});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> r;

  @override
  State<ProposeScreen> createState() => _ProposeScreenState();
}

class _ProposeScreenState extends State<ProposeScreen> {
  /// The desk as the screen opened: the ten days stay in the grid past midnight, the price rule holds
  late final _opened = widget.desk.view;
  late final _kept = _opened.openPropose(widget.r);
  late final _days = _opened.proposeDays;
  late String _date = _kept.date;
  late String _time = _kept.time;
  final _message = TextEditingController();
  bool _force = false;
  List<Map<String, dynamic>> _conflicts = const [];
  String _error = '';
  bool _saving = false;

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  void _choose({String? date, String? time}) => setState(() {
        if (date != null) _date = date;
        if (time != null) _time = time;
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
    final r = widget.r;
    final res = await widget.desk.proposeRequest(
      r,
      date: _date,
      time: _time,
      price: _opened.requestPriceSent(r, _opened.requestPriceShown(r)),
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
    final v = widget.desk.view;
    final r = widget.r;
    final days = _days;
    final ready = !_saving && _date.isNotEmpty && _time.isNotEmpty && (_conflicts.isEmpty || _force);
    final first = '${r['customerName'] ?? ''}'.split(' ').first;
    return PopScope(
      canPop: !_saving,
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: t('desk.tabWishes')),
              const SizedBox(height: 8),
              Semantics(header: true, child: PTitle(t('desk.proposeTitle'))),
              const SizedBox(height: 8),
              Text(v.proposeWished(r), style: Txt.lead),
              const SizedBox(height: 24),
              Eyebrow(t('desk.proposeDay')),
              const SizedBox(height: 10),
              _Grid(columns: _columns(context, 5, days.map((d) => math.max(drawnWord(context, '${d.day}', sans(20), whole: true), drawnWord(context, d.wd.toUpperCase(), sans(11, spacing: 11 * 0.08), whole: true)))), children: [
                for (final d in days)
                  PChoice(
                    on: _date == d.date,
                    height: 68,
                    radius: 16,
                    label: v.fmtDateLong(d.date),
                    onTap: _saving ? null : () => _choose(date: d.date),
                    builder: (fg) => Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(d.wd.toUpperCase(), style: sans(11, color: fg, height: 1.2, spacing: 11 * 0.08), maxLines: 1),
                      const SizedBox(height: 2),
                      Text('${d.day}', style: sans(20, color: fg, height: 1.2)),
                    ]),
                  ),
              ]),
              const SizedBox(height: 24),
              Eyebrow(t('desk.proposeClock')),
              const SizedBox(height: 10),
              // Measured where the clocks are drawn: the page's own letter spacing is what „10:00 AM“ has no room for
              Builder(builder: (context) => _Grid(columns: _columns(context, 4, [for (final c in ['00:00', ...proposeClocks]) drawnWord(context, v.clock(c), sans(15), whole: true)]), children: [
                for (final c in proposeClocks)
                  PChoice(
                    on: _time == c,
                    onTap: _saving ? null : () => _choose(time: c),
                    builder: (fg) => Text(v.clock(c), style: sans(15, color: fg, height: 1.2)),
                  ),
              ])),
              const SizedBox(height: 24),
              ExcludeSemantics(child: Eyebrow(t('desk.proposeMsg'))),
              const SizedBox(height: 8),
              // The web's textarea keeps 300 characters, as the server's message
              PArea(controller: _message, label: t('desk.proposeMsg'), lines: 3, maxLength: 300),
              if (_conflicts.isNotEmpty) ...[
                const SizedBox(height: 16),
                Conflicts(
                  lead: t('desk.overlap'),
                  lines: [for (final c in _conflicts) v.conflictLine(c)],
                  anyway: t('desk.proposeAnyway'),
                  force: _force,
                  onForce: (on) => setState(() => _force = on),
                ),
              ],
              if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
              const SizedBox(height: 24),
              PGo(
                label: _saving
                    ? t('desk.proposing')
                    // „Paku:“ with nothing after it says nothing: the time comes in once both are chosen
                    : _date.isEmpty || _time.isEmpty
                        ? t('desk.proposeTime')
                        : t('desk.proposeSend', {'when': v.whenMid(_date, _time)}),
                onPressed: ready ? _send : null,
              ),
              const SizedBox(height: 10),
              Center(child: Text(t('desk.proposeNote', {'name': first}), style: sans(14, color: C.muted), textAlign: TextAlign.center)),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The web's grid-cols-N gap-2: equal cells, rows as many as needed
/// How many cells a row takes so that none of `widths` breaks in two: fewer in the phone's larger text
int _columns(BuildContext context, int most, Iterable<double> widths) {
  final need = widths.fold(0.0, math.max), room = MediaQuery.sizeOf(context).width - 2 * pageSide;
  var n = most;
  while (n > 1 && need > (room - 8 * (n - 1)) / n - 10) {
    n--;
  }
  return n;
}

class _Grid extends StatelessWidget {
  const _Grid({required this.columns, required this.children});
  final int columns;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i += columns) {
      if (i > 0) rows.add(const SizedBox(height: 8));
      rows.add(Row(children: [
        for (var j = 0; j < columns; j++) ...[
          if (j > 0) const SizedBox(width: 8),
          Expanded(child: i + j < children.length ? children[i + j] : const SizedBox.shrink()),
        ],
      ]));
    }
    return Column(children: rows);
  }
}
