import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../desk/confirm_screen.dart' show Labelled;
import '../desk/homes_screen.dart' show adaptiveAction;
import '../desk/requests.dart' show timeOptions;
import '../theme.dart';
import '../widgets.dart';
import 'home_state.dart';

/// „Muuda aega“ (minu.html openPropose; plan osa 6c): a new time asked of the specialist for a visit. `back` is the key
/// of the screen it was opened from, for the back link. The line of a failed „Sobib“ goes, as the web's runNext clears it.
void openNewTime(BuildContext context, AppState state, HomeState home, Map<String, dynamic> b, {required String back}) {
  home.clearProposalError();
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => NewTimeScreen(state: state, home: home, booking: b, back: back),
    ),
  );
}

/// The web's propose dialog (minu.html:2572–2610) as a screen of its own (portal-html.mdc rule 5: more than one field):
/// the visit's line, a new day, a time and a note, „Saada“ and „Loobu“; then the web's check, which closes by itself.
class NewTimeScreen extends StatefulWidget {
  const NewTimeScreen({super.key, required this.state, required this.home, required this.booking, required this.back});
  final AppState state;
  final HomeState home;
  final Map<String, dynamic> booking;
  final String back;

  @override
  State<NewTimeScreen> createState() => _NewTimeScreenState();
}

class _NewTimeScreenState extends State<NewTimeScreen> {
  HomeState get home => widget.home;

  /// The visit as last seen: a load that moved it shows its new time in the line
  late Map<String, dynamic> _last = widget.booking;
  late String _date = home.view.newTimeStart(widget.booking).date;
  late final String _own = home.view.newTimeStart(widget.booking).time;
  late String _time = _own;
  final _note = TextEditingController();
  bool _busy = false;
  bool _done = false;

  /// „Tühista visiit“ runs, and then went through: the link says its own verb, the check its own words
  bool _cancelling = false;
  bool _cancelled = false;
  String _error = '';
  Timer? _close;

  @override
  void dispose() {
    _close?.cancel();
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final min = home.view.minRequestDate;
    final first = DateTime.parse(min), at = DateTime.parse(_date);
    final t = widget.state.t;
    final picked = await showDatePicker(
      context: context,
      // Its own words, not Material's: „Tühista“ would read as dropping the visit (the words rule 2) and „Valige“ is not
      // the sina-form; the week is the country's
      helpText: t('home.newDay'),
      cancelText: t('home.docCancel'),
      confirmText: t('desk.doneClose'),
      locale: pickerLocale(widget.state.lang, home.view.country),
      initialDate: at.isBefore(first) ? first : at,
      firstDate: first,
      // The app's calendar ends here, as the desk's (visit_form_screen.dart); the server has no last day
      lastDate: DateTime.parse(shiftDateString(min, 730)),
      // The calendar only: the pencil's typing mode speaks Material's own Estonian in the teie-form („Sisestage kuupäev“)
      initialEntryMode: DatePickerEntryMode.calendarOnly,
    );
    if (picked == null || !mounted) return;
    setState(() => _date = '${picked.year}-${_two(picked.month)}-${_two(picked.day)}');
  }

  /// The desk's own list of times: Android's round clock is hard to read, and both sides choose a time the same way. The
  /// visit's own, 10:15 say, stays in it after another was chosen
  Future<void> _pickTime() async {
    final times = timeOptions.contains(_own) ? timeOptions : ([...timeOptions, _own]..sort());
    final picked = await pickFromList(context, title: widget.state.t('home.orderTime'), options: times, selected: _time, label: home.view.clock);
    if (picked == null || !mounted) return;
    setState(() => _time = picked);
  }

  Future<void> _send() async {
    if (_busy) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _busy = true;
      _error = '';
    });
    final res = await home.askNewTime(
      _last,
      date: _date,
      time: _time,
      note: _note.text,
      sent: () {
        if (mounted) setState(() => _done = true);
      },
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res != null && res.isNotEmpty) _error = res;
    });
    if (res == '') {
      // As the web, 2.5 s after the load; only if this screen is still the one in front
      _close = Timer(const Duration(milliseconds: 2500), () {
        if (mounted && (ModalRoute.of(context)?.isCurrent ?? false)) Navigator.of(context).pop();
      });
    }
  }

  /// „Tühista visiit“ (minu.html cancelVisit): asked first, as the thread's „Võta tagasi“. The dialog is left with
  /// „Loobu“ / „Keep the visit“, so it has no second „Cancel“ (the words rule 2). The note goes along.
  Future<void> _cancelVisit() async {
    if (_busy) return;
    final t = widget.state.t;
    FocusManager.instance.primaryFocus?.unfocus();
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('home.cancelVisitAsk', {'when': home.view.whenLine(_last['scheduledAt'])})),
        actions: [
          adaptiveAction(context, label: t('home.keepVisit'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.cancelVisitTitle'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    ) == true;
    if (!yes || !mounted || _busy) return;
    setState(() {
      _busy = _cancelling = true;
      _error = '';
    });
    final res = await home.cancelVisit(
      _last,
      note: _note.text,
      done: () {
        if (mounted) setState(() => _done = _cancelled = true);
      },
    );
    if (!mounted) return;
    setState(() {
      _busy = _cancelling = false;
      if (res != null && res.isNotEmpty) _error = res;
    });
    if (res == '') {
      _close = Timer(const Duration(milliseconds: 2500), () {
        if (mounted && (ModalRoute.of(context)?.isCurrent ?? false)) Navigator.of(context).pop();
      });
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = widget.state.t;
      final v = home.view;
      final b = _last = v.bookings.where((x) => x['id'] == _last['id']).firstOrNull ?? _last;
      final bottom = MediaQuery.paddingOf(context).bottom;
      return PopScope(
        // The way out waits for the answer, as the thread's; once the check shows, the loads after it do not hold it
        canPop: !_busy || _done,
        child: Scaffold(
          body: SafeArea(
            bottom: false,
            child: LayoutBuilder(
              builder: (context, box) {
                final ts = MediaQuery.textScalerOf(context);
                final button = math.max(48.0, ts.scale(15) * 1.2 + 16);
                final stacked = _NewTimeButtons.stacks(context, box.maxWidth - 2 * pageSide, t);
                // The error line stands between the note and the buttons: its gap (24) and its lines count in the room
                final err = _error.isEmpty ? 0.0 : 24 + _height(context, _error, Txt.small, box.maxWidth - 2 * pageSide);
                return SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + bottom),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      PBack(label: t(widget.back)),
                      const SizedBox(height: 8),
                      if (_done) ...[
                        // minu.html:2574–2580: the check, „Soov on saadetud“ and what happens now
                        const SizedBox(height: 24),
                        const Center(child: DoneMark.home()),
                        const SizedBox(height: 24),
                        Semantics(
                          header: true,
                          liveRegion: true,
                          // text-center: the title takes the row, so its words stand in the middle
                          child: SizedBox(
                            width: double.infinity,
                            child: Text(t(_cancelled ? 'home.cancelVisitDone' : 'home.doneRequest'), style: Txt.cardTitle, textAlign: TextAlign.center),
                          ),
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: Text(t(_cancelled ? 'home.cancelVisitTold' : 'home.proposeQuiet'), style: Txt.quiet, textAlign: TextAlign.center),
                        ),
                      ] else ...[
                        Semantics(header: true, child: PTitle(t('home.proposeTitle'))),
                        const SizedBox(height: 12),
                        Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: v.whenLine(b['scheduledAt']),
                                style: const TextStyle(color: C.black),
                              ),
                              TextSpan(text: t('home.dropsAway')),
                            ],
                          ),
                          style: Txt.quiet,
                        ),
                        const SizedBox(height: 24),
                        Labelled(
                          label: t('home.newDay'),
                          child: PSelect(label: t('home.newDay'), value: v.pickedDay(_date), onTap: _busy ? null : _pickDate),
                        ),
                        const SizedBox(height: 24),
                        Labelled(
                          label: t('home.orderTime'),
                          child: PSelect(label: t('home.orderTime'), value: v.clock(_time), onTap: _busy ? null : _pickTime),
                        ),
                        const SizedBox(height: 24),
                        Labelled(
                          label: t('home.noteLabel'),
                          child: PField(
                            controller: _note,
                            label: t('home.noteLabel'),
                            hint: t('home.proposeNotePh'),
                            maxLength: 300,
                            // „Saada“ stays above the keyboard: the field's padding under the caret (14), an error line,
                            // the gap (32), a button, the second where they stand one under the other, the edge (20)
                            scrollPadding: EdgeInsets.fromLTRB(20, 20, 20, 14 + err + 32 + button + (stacked ? 12 + button : 0) + 20),
                          ),
                        ),
                        if (_error.isNotEmpty) ...[const SizedBox(height: 24), ErrLine(_error)],
                        const SizedBox(height: 32),
                        _NewTimeButtons(
                          t: t,
                          busy: _busy && !_cancelling,
                          onSend: _busy || _date.isEmpty || _time.isEmpty || v.isOwnTime(b, _date, _time) ? null : _send,
                          onCancel: _busy ? null : () => Navigator.of(context).maybePop(),
                        ),
                        const SizedBox(height: 12),
                        Center(
                          child: PLink(
                            label: t(_cancelling ? 'home.cancellingVisit' : 'home.cancelVisitTitle'),
                            onPressed: _busy ? null : _cancelVisit,
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      );
    },
  );
}

/// The web's `flex gap-3`: „Saada“ takes the row (`p-go is-sm flex-1`), „Loobu“ its own width (`p-go-2 is-sm`).
/// „Saada“ is at least as wide as „Saadan…“, so the pressed button keeps its width (the words rule 3). Where the two do
/// not fit one row, they stand one under the other, full width.
class _NewTimeButtons extends StatelessWidget {
  const _NewTimeButtons({required this.t, required this.busy, required this.onSend, required this.onCancel});
  final String Function(String key, [Map<String, String> vars]) t;
  final bool busy;
  final VoidCallback? onSend, onCancel;

  /// A label on one line, the small button's padding (2 × 12) and PGo2's border (2 × 1)
  static double _width(BuildContext context, List<String> labels, TextStyle style) =>
      labels.map((l) => drawnWord(context, l, style, whole: true)).reduce(math.max).ceilToDouble() + 26;
  static final _sendStyle = Txt.go.copyWith(fontSize: 15, height: 1.2), _cancelStyle = Txt.go2.copyWith(height: 1.2);

  /// Whether they stand one under the other in a row this wide (the note's room over the keyboard asks it too)
  static bool stacks(BuildContext context, double width, String Function(String key, [Map<String, String> vars]) t) =>
      _width(context, [t('home.sendWord'), t('home.telliSending')], _sendStyle) +
          12 +
          _width(context, [t('home.docCancel')], _cancelStyle) >
      width;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final send = PGo(label: busy ? t('home.telliSending') : t('home.sendWord'), small: true, onPressed: onSend);
      final cancel = PGo2(label: t('home.docCancel'), small: true, onPressed: onCancel);
      if (stacks(context, box.maxWidth, t)) {
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [send, const SizedBox(height: 12), cancel]);
      }
      return Row(
        children: [
          Expanded(child: send),
          const SizedBox(width: 12),
          SizedBox(width: _width(context, [t('home.docCancel')], _cancelStyle), child: cancel),
        ],
      );
    },
  );
}

String _two(int n) => n < 10 ? '0$n' : '$n';

/// How tall `text` is drawn here in `width`: bold text and the phone's text size
double _height(BuildContext context, String text, TextStyle style, double width) {
  final p = TextPainter(
    text: TextSpan(text: text, style: drawnStyle(context, style)),
    textDirection: TextDirection.ltr,
    textScaler: MediaQuery.textScalerOf(context),
  )..layout(maxWidth: width);
  final h = p.height;
  p.dispose();
  return h;
}
