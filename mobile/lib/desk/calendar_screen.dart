import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'calendar.dart';
import 'desk_state.dart';
import 'requests.dart';
import 'today.dart';
import 'today_screen.dart';
import 'visit_form_screen.dart';

/// Kalender (haldus.html:345–402): the month as a grid with the visits' first names, a day's visits under it with
/// „Tehtud“, „Muuda aega“ and „Tühista“, and „Lisa visiit“ on that day. A screen of its own over Tööd, without the dock.
class CalendarScreen extends StatefulWidget {
  const CalendarScreen({super.key, required this.state, required this.desk, this.day});
  final AppState state;
  final DeskState desk;

  /// The day it opens on, chosen (a row of tomorrow); none opens this month with no day chosen
  final String? day;

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  late String _month = (widget.day ?? widget.desk.view.todayStr).substring(0, 7);
  late String _selected = widget.day ?? '';

  @override
  void initState() {
    super.initState();
    widget.desk.ensureMonth(_month);
  }

  @override
  void dispose() {
    widget.desk.leaveCalendar();
    super.dispose();
  }

  /// calPrev and calNext: a new month clears the chosen day and loads the month when it is not loaded
  void _step(int by) {
    final y = int.parse(_month.substring(0, 4)), m = int.parse(_month.substring(5, 7)) + by;
    final at = DateTime.utc(y, m, 1);
    setState(() {
      _month = '${at.year}-${at.month.toString().padLeft(2, '0')}';
      _selected = '';
    });
    widget.desk.ensureMonth(_month);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.desk,
        builder: (context, _) {
          final t = widget.state.t;
          final desk = widget.desk;
          final v = desk.view;
          final err = desk.error.isNotEmpty ? desk.error : desk.loadError;
          final bottom = MediaQuery.paddingOf(context).bottom;
          return Scaffold(
            body: Stack(fit: StackFit.expand, children: [
              SafeArea(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(17, 16, 17, 40 + bottom),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    PBack(label: t('desk.tabToday')),
                    const SizedBox(height: 8),
                    Row(children: [
                      _Stepper(svg: Icons24.chevLeft, label: t('desk.prevMonth'), onTap: () => _step(-1)),
                      Expanded(
                        child: Semantics(
                          header: true,
                          liveRegion: true,
                          child: Text(v.calMonthLabel(_month), textAlign: TextAlign.center, style: serif(24, weight: FontWeight.w300, height: 1.33)),
                        ),
                      ),
                      _Stepper(svg: Icons24.chevRight, label: t('desk.nextMonth'), onTap: () => _step(1)),
                    ]),
                    const SizedBox(height: 24),
                    // A failed „Tehtud“ or „Tühista“ on a row says why here, as the web's globalError above every tab
                    if (err.isNotEmpty) ...[ErrLine(err), const SizedBox(height: 12)],
                    _Grid(
                      view: v,
                      cells: v.calCells(_month),
                      selected: _selected,
                      onTap: (date) => setState(() => _selected = _selected == date ? '' : date),
                    ),
                    if (_selected.isNotEmpty) ...[
                      const SizedBox(height: 32),
                      _Day(state: widget.state, desk: desk, date: _selected),
                    ],
                  ]),
                ),
              ),
              // The toast lets taps through to what is under it, as the web's pointer-events-none
              if (desk.toast.isNotEmpty)
                Positioned(left: 24, right: 24, bottom: 24 + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
            ]),
          );
        },
      );
}

void openCalendar(BuildContext context, AppState state, DeskState desk, {String? day}) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => CalendarScreen(state: state, desk: desk, day: day)));

/// .p-stepper-btn: 48 px, white, a strong line, radius 14
class _Stepper extends StatelessWidget {
  const _Stepper({required this.svg, required this.label, required this.onTap});
  final String svg;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        child: Material(
          color: C.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: C.lineStrong)),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: onTap,
            child: SizedBox(width: 48, height: 48, child: Center(child: Icon24(svg, size: 20))),
          ),
        ),
      );
}

/// The weekday row and the month's cells, seven to a row, with a line on every side as the web's border grid
class _Grid extends StatelessWidget {
  const _Grid({required this.view, required this.cells, required this.selected, required this.onTap});
  final DeskView view;
  final List<CalCell> cells;
  final String selected;
  final ValueChanged<String> onTap;

  @override
  Widget build(BuildContext context) {
    const line = BorderSide(color: C.line);
    return Container(
      decoration: const BoxDecoration(border: Border(top: line, left: line)),
      child: Column(children: [
        Row(children: [
          for (final d in view.calDays)
            Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 8),
                decoration: const BoxDecoration(border: Border(right: line, bottom: line)),
                alignment: Alignment.center,
                child: ExcludeSemantics(child: Eyebrow(d)),
              ),
            ),
        ]),
        for (var i = 0; i < cells.length; i += 7)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final c in cells.sublist(i, i + 7)) Expanded(child: _Cell(view: view, cell: c, selected: selected, onTap: onTap)),
            ]),
          ),
      ]),
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell({required this.view, required this.cell, required this.selected, required this.onTap});
  final DeskView view;
  final CalCell cell;
  final String selected;
  final ValueChanged<String> onTap;

  @override
  Widget build(BuildContext context) {
    const line = BorderSide(color: C.line);
    final c = cell;
    final today = view.todayStr;
    final isToday = c.date.isNotEmpty && c.date == today;
    final on = c.date.isNotEmpty && c.date == selected;
    final Color? fill = on
        ? C.accent.withValues(alpha: 0.10)
        : (c.date.isNotEmpty && c.date.compareTo(today) < 0 ? C.cream.withValues(alpha: 0.4) : null);
    final box = Container(
      constraints: const BoxConstraints(minHeight: 56),
      decoration: BoxDecoration(color: fill, border: const Border(right: line, bottom: line)),
      foregroundDecoration: isToday ? BoxDecoration(border: Border.all(color: C.accent)) : null,
      padding: const EdgeInsets.all(6),
      child: c.date.isEmpty
          ? null
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                  child: Text(
                    '${c.day}',
                    style: sans(12, height: 1.33, color: isToday ? C.accent : C.muted, weight: isToday ? FontWeight.w500 : FontWeight.w400),
                  ),
                ),
                if (c.holiday != null)
                  Container(width: 6, height: 6, decoration: const BoxDecoration(color: C.err, shape: BoxShape.circle)),
              ]),
              const SizedBox(height: 4),
              for (final b in c.items.take(3)) ...[_Chip(view: view, b: b), const SizedBox(height: 2)],
              if (c.items.length > 3) Text('+${c.items.length - 3}', style: sans(12, height: 1.33, color: C.muted)),
            ]),
    );
    if (c.date.isEmpty) return ExcludeSemantics(child: box);
    // The web's aria-label and aria-pressed: the day in words with its holiday, and whether it is chosen
    return Semantics(
      button: true,
      selected: on,
      label: view.cellLabel(c),
      excludeSemantics: true,
      // The tap is the node's own: excludeSemantics drops the GestureDetector's with the chips
      onTap: () => onTap(c.date),
      child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => onTap(c.date), child: box),
    );
  }
}

/// A visit's first name on its tone: done green, an extra amber, the rest the accent tint (haldus.html chipClass)
class _Chip extends StatelessWidget {
  const _Chip({required this.view, required this.b});
  final DeskView view;
  final Map<String, dynamic> b;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (view.chipClass(b)) {
      'ok' => (C.okBg, C.ok),
      'warn' => (C.warnBg, C.warn),
      _ => (C.accent.withValues(alpha: 0.15), C.black),
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4)),
      child: Text(view.firstName(b['customerName']), maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: sans(12, height: 1.33, color: fg)),
    );
  }
}

/// The chosen day: its heading with the holiday, „Lisa visiit“, and its visits as rows
class _Day extends StatelessWidget {
  const _Day({required this.state, required this.desk, required this.date});
  final AppState state;
  final DeskState desk;
  final String date;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final holiday = v.holidayName(date);
    final visits = v.dayVisits(date);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Expanded(
          child: Semantics(
            header: true,
            child: Text.rich(TextSpan(children: [
              TextSpan(text: capFirst(v.fmtDateLong(date)), style: serif(20.8, weight: FontWeight.w400, height: 1.15)),
              if (holiday != null) TextSpan(text: '   $holiday', style: sans(14, color: C.err)),
            ])),
          ),
        ),
        const SizedBox(width: 12),
        PGo2(
          label: t('desk.addVisit'),
          small: true,
          onPressed: () => openVisitForm(context, state, desk, date: date, backKey: 'desk.tabCalendar'),
        ),
      ]),
      const SizedBox(height: 16),
      // A day the app has not loaded is not known to be empty
      if (visits.isEmpty && desk.dayLoaded(date))
        Text(t('desk.calEmpty'), style: sans(16, color: C.muted))
      else if (visits.isNotEmpty)
        PRows(children: [for (final b in visits) DayRow(state: state, desk: desk, b: b)]),
    ]);
  }
}

/// A visit of the day (haldus.html:381): the time, the street, done or unmarked and the price, the client and the job,
/// her note, the note to the client, then the links of a visit still to be marked. On a home's card (haldus.html:1143)
/// the row is named by its day and its line leaves out the home.
class DayRow extends StatelessWidget {
  const DayRow({super.key, required this.state, required this.desk, required this.b, this.onCard = false, this.live = true, this.backLabel});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> b;
  final bool onCard;

  /// False on a card whose home a reload no longer has: the row shows the visit without its links
  final bool live;

  /// The visit form's back link from a home's card: the home's name
  final String? backLabel;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final side = v.visitRowSide(b);
    final meta = v.visitRowMeta(b, onCard);
    final note = '${b['note'] ?? ''}';
    final toClient = '${b['customerNote'] ?? ''}';
    final busy = desk.busyId == '${b['id']}';
    final free = desk.busyId.isEmpty;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 64, child: Text(v.fmtTime('${b['scheduledAt']}'), style: serif(24, weight: FontWeight.w400, height: 1.33))),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
              Expanded(child: Text(onCard ? v.whenLine('${b['scheduledAt']}', false) : v.streetTitle(b), style: Txt.rowName)),
              if (side.isNotEmpty) ...[const SizedBox(width: 12), Text(side, style: Txt.rowSide)],
            ]),
            if (meta.isNotEmpty) ...[const SizedBox(height: 2), Text(meta, style: Txt.rowMeta)],
            if (note.isNotEmpty) ...[const SizedBox(height: 2), Text(note, style: Txt.rowMeta)],
            if (toClient.isNotEmpty) ...[const SizedBox(height: 2), Text('${t('desk.toClientPrefix')} $toClient', style: Txt.rowMeta)],
            if (live && v.visitIsLive(b))
              Wrap(spacing: 20, children: [
                if (v.visitIsPast(b))
                  PLink(label: busy ? t('desk.saving') : t('desk.done'), onPressed: free ? () => desk.markDone(b, screen: false) : null),
                PLink(
                  label: t('desk.changeTime'),
                  onPressed: free
                      ? () => openVisitForm(context, state, desk, booking: b, backKey: onCard ? 'desk.tabHomes' : 'desk.tabCalendar', backLabel: backLabel)
                      : null,
                ),
                PLink(label: t('desk.cancelVisitShort'), onPressed: free ? () => askCancel(context, state, desk, b) : null),
              ]),
          ]),
        ),
      ]),
    );
  }
}
