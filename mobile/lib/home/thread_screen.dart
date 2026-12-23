import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../desk/homes_screen.dart' show adaptiveAction;
import 'home_state.dart';
import 'kodu.dart';

/// Opens a wish's thread over Kodu (minu.html openThread): the line of a failed „Sobib“ goes, and the extras load,
/// because the specialist may have written since. `declines`: „Paku teist aega“, whose next message turns the offer down.
/// `back` names the screen the thread goes back to; `replace`: the thread takes the place of the screen in front (a
/// note's „Ava“, osa 6d).
void openThread(
  BuildContext context,
  AppState state,
  HomeState home,
  Map<String, dynamic> r, {
  bool declines = false,
  String back = 'home.tabKodu',
  bool replace = false,
}) {
  home.clearProposalError();
  unawaited(home.loadExtras());
  final route = MaterialPageRoute<void>(
    // A tapped notice about this wish finds its thread open (shells.dart _closeOver)
    settings: RouteSettings(arguments: r['id']),
    builder: (_) => ThreadScreen(state: state, home: home, request: r, declines: declines, back: back),
  );
  if (replace) {
    Navigator.of(context).pushReplacement(route);
  } else {
    Navigator.of(context).push(route);
  }
}

/// A wish's thread (minu.html 2516–2570; plan osa 6b): its state and who answers, when it was sent, the confirmed time,
/// the price and the access, the messages, then a message to add and „Võta tagasi“ while it waits. The web's dialog is
/// a screen over Kodu here, and closing it leaves the family on Kodu.
class ThreadScreen extends StatefulWidget {
  const ThreadScreen({
    super.key,
    required this.state,
    required this.home,
    required this.request,
    this.declines = false,
    this.back = 'home.tabKodu',
  });
  final AppState state;
  final HomeState home;
  final Map<String, dynamic> request;
  final bool declines;
  final String back;

  @override
  State<ThreadScreen> createState() => _ThreadScreenState();
}

class _ThreadScreenState extends State<ThreadScreen> {
  final _text = TextEditingController();
  late bool _declines = widget.declines;
  String _error = '';

  /// The wish as last seen: one the extras no longer carry stays on the screen as it was
  late Map<String, dynamic> _last = widget.request;

  HomeState get home => widget.home;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  /// „Paku teist aega“ turns the offer down only while the wish still carries it: one taken or lapsed meanwhile (the
  /// open's load shows it) leaves an ordinary message
  bool _declinesNow(Map<String, dynamic> r) => _declines && r['proposal'] != null;

  /// The buttons under the field: a line that appears above them keeps them in sight over the keyboard
  final _buttons = GlobalKey();

  Future<void> _send(Map<String, dynamic> r) async {
    setState(() => _error = '');
    final sent = _text.text;
    final res = await home.sendMessage(r, sent, declines: _declinesNow(r));
    if (!mounted || res == null) return;
    setState(() {
      _error = res;
      if (res.isEmpty) {
        // What was typed while it went is kept
        if (_text.text == sent) _text.clear();
        _declines = false;
      }
    });
    if (res.isNotEmpty) _keepButtonsInSight();
  }

  void _keepButtonsInSight() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final c = _buttons.currentContext;
    if (c != null && c.mounted) Scrollable.ensureVisible(c, alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
  });

  Future<void> _withdraw(Map<String, dynamic> r) async {
    final t = widget.state.t;
    FocusManager.instance.primaryFocus?.unfocus();
    // A declined wish only moves under „Varasemad“. The visit a new time was asked for does not come back
    final yes = r['status'] == 'declined' || await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('home.withdrawAsk') + (r['type'] == 'reschedule' ? ' ${t('home.pendingDroppedShort')}' : '')),
        actions: [
          adaptiveAction(context, label: t('home.docCancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('home.withdraw'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    ) == true;
    if (!yes || !mounted) return;
    setState(() => _error = '');
    final res = await home.cancelRequest(r);
    if (!mounted || res == null) return;
    if (res.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    setState(() => _error = res);
    _keepButtonsInSight();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = widget.state.t;
      final v = home.view;
      final fresh = home.lastMerged;
      final r = _last = home.request(_last['id']) ?? (fresh != null && fresh['id'] == _last['id'] ? {..._last, ...fresh} : _last);
      final busy = home.threadBusy;
      final bottom = MediaQuery.paddingOf(context).bottom;
      final facts = [
        (t('home.sentLabel'), v.formatMsgTime(r['createdAt'])),
        if (v.threadWhen(r) case final at?) (t('home.confirmedTime'), at),
        if (v.threadPrice(r) case final price?) (t('home.priceLabel'), price),
      ];
      final access = v.threadAccess(r);
      final sendWords = [t('home.sendWord'), t('home.telliSending')], withdrawWords = [t('home.withdraw'), t('app.withdrawing'), t('home.hideIt'), t('app.hiding')];
      return PopScope(
        // The way out waits for a send or a withdrawal, as the desk's locks
        canPop: busy == null,
        child: Scaffold(
          body: SafeArea(
            bottom: false,
            // Measured under the Scaffold, in the text style and the width the buttons are drawn with
            child: LayoutBuilder(
              builder: (context, box) {
                final stacked = _ThreadButtons.stacks(context, box.maxWidth - 2 * pageSide, sendWords, v.canWithdraw(r) ? withdrawWords : null);
                final ts = MediaQuery.textScalerOf(context);
                final button = math.max(48.0, ts.scale(15) * 1.2 + 16);
                return SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + bottom),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      PBack(label: t(widget.back)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          ExcludeSemantics(
                            child: Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(color: _dot(HomeView.partnerDot(r['category'])), shape: BoxShape.circle),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Flexible(child: _OneLineEyebrow(v.threadEyebrow(r))),
                        ],
                      ),
                      const SizedBox(height: 8),
                      // A sub-screen's title, as Ajad: the web's dialog has text-2xl
                      Semantics(header: true, child: PTitle(v.threadTitle(r))),
                      const SizedBox(height: 24),
                      _Facts(facts: facts),
                      if (access != null) ...[
                        const SizedBox(height: 12),
                        _Fact(label: t('home.accessThisTime'), value: access, relaxed: true),
                      ],
                      const SizedBox(height: 20),
                      const Divider(height: 1, thickness: 1, color: C.line),
                      const SizedBox(height: 20),
                      for (final (i, m) in v.threadMessages(r).indexed) ...[
                        if (i > 0) const SizedBox(height: 16),
                        _Message(name: v.messageName(m, r) + v.messageTime(m), text: '${m['text']}', boxed: HomeView.messageBoxed(m)),
                      ],
                      if (v.canReplyTo(r)) ...[
                        const SizedBox(height: 24),
                        const Divider(height: 1, thickness: 1, color: C.line),
                        const SizedBox(height: 20),
                        // The field says its name to a screen reader: the eyebrow is drawn only
                        ExcludeSemantics(child: Eyebrow(t('home.addMessage'))),
                        const SizedBox(height: 8),
                        PArea(
                          controller: _text,
                          hint: _declinesNow(r) ? t('home.proposalOtherPh') : t('home.threadPh'),
                          label: t('home.addMessage'),
                          lines: 3,
                          maxLength: 1500,
                          // „Saada“ and „Võta tagasi“ stay above the keyboard. The field scrolls its caret into sight, so the room
                          // under it holds the field's two lines below the caret (16 px at 1.5, by the phone's text size) and
                          // its padding (14), the gap (12), a button, the second one where they stand one under the other, and
                          // the screen's edge (20)
                          scrollPadding: EdgeInsets.fromLTRB(
                            20,
                            20,
                            20,
                            2 * ts.scale(16) * 1.5 + 14 + 12 + button + (stacked ? 12 + button : 0) + 20,
                          ),
                          onChanged: (_) => setState(() {}),
                        ),
                        if (_error.isNotEmpty) ...[const SizedBox(height: 8), ErrLine(_error)],
                        const SizedBox(height: 12),
                        _ThreadButtons(
                          key: _buttons,
                          send: busy == 'send' ? t('home.telliSending') : t('home.sendWord'),
                          sendWords: sendWords,
                          onSend: busy == null && _text.text.trim().isNotEmpty ? () => _send(r) : null,
                          withdraw: !v.canWithdraw(r) ? null : r['status'] == 'declined' ? t(busy == 'cancel' ? 'app.hiding' : 'home.hideIt') : t(busy == 'cancel' ? 'app.withdrawing' : 'home.withdraw'),
                          withdrawWords: withdrawWords,
                          onWithdraw: busy == null ? () => _withdraw(r) : null,
                        ),
                      ] else if (_error.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        ErrLine(_error),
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

  static Color _dot(String cls) => switch (cls) {
    'bg-black' => C.black,
    'bg-accent' => C.accent,
    'bg-muted' => C.muted,
    _ => C.mutedLight,
  };
}

/// „Saada“ on the left and „Võta tagasi“ on the right, as the web's `flex justify-between gap-4` of two inline-flex
/// buttons. Each is as wide as the wider of its two labels, so „Saadan…“ and „Võtan tagasi…“ keep its width (the
/// words rule 3). Where the two do not fit one row (a large text size), they stand one under the other, full width.
class _ThreadButtons extends StatelessWidget {
  const _ThreadButtons({
    super.key,
    required this.send,
    required this.sendWords,
    required this.onSend,
    required this.withdraw,
    required this.withdrawWords,
    required this.onWithdraw,
  });
  final String send;
  final List<String> sendWords, withdrawWords;
  final String? withdraw;
  final VoidCallback? onSend, onWithdraw;

  /// A label on one line, the small button's padding (2 × 12) and PGo2's border (2 × 1)
  static double _widest(BuildContext context, List<String> labels, TextStyle style) =>
      labels.map((l) => drawnWord(context, l, style, whole: true)).reduce(math.max).ceilToDouble() + 26;
  static final _sendStyle = Txt.go.copyWith(fontSize: 15, height: 1.2), _withdrawStyle = Txt.go2.copyWith(height: 1.2);

  /// Whether the two stand one under the other in a row this wide (the field's room over the keyboard asks it too)
  static bool stacks(BuildContext context, double width, List<String> sendWords, List<String>? withdrawWords) =>
      withdrawWords != null && _widest(context, sendWords, _sendStyle) + 16 + _widest(context, withdrawWords, _withdrawStyle) > width;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final sendWidth = _widest(context, sendWords, _sendStyle);
      final a = PGo(label: send, small: true, onPressed: onSend);
      final label = withdraw;
      if (label == null) {
        return Align(
          alignment: Alignment.centerLeft,
          child: SizedBox(width: math.min(sendWidth, box.maxWidth), child: a),
        );
      }
      final b = PGo2(label: label, small: true, onPressed: onWithdraw);
      final withdrawWidth = _widest(context, withdrawWords, _withdrawStyle);
      if (stacks(context, box.maxWidth, sendWords, withdrawWords)) {
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [a, const SizedBox(height: 12), b]);
      }
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          SizedBox(width: sendWidth, child: a),
          SizedBox(width: withdrawWidth, child: b),
        ],
      );
    },
  );
}

/// The web's `eyebrow truncate`: one line, cut at its end
class _OneLineEyebrow extends StatelessWidget {
  const _OneLineEyebrow(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text.toUpperCase(),
    style: Txt.eyebrow,
    semanticsLabel: text,
    textScaler: pxScaler(context),
    maxLines: 1,
    overflow: TextOverflow.ellipsis,
  );
}

/// The thread's facts two a row, as the web's `dl grid-cols-2 gap-x-6`, where every label and value keeps its longest
/// word in its column; one a row where one would break (Russian „ПОДТВЕРЖДЁННОЕ ВРЕМЯ“ at 320 px)
class _Facts extends StatelessWidget {
  const _Facts({required this.facts});
  final List<(String, String)> facts;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final column = (box.maxWidth - 24) / 2;
      final eyebrow = DefaultTextStyle.of(context).style.merge(Txt.eyebrow);
      final fits = facts.every(
        (f) =>
            longestWord(f.$1.toUpperCase(), eyebrow, pxScaler(context)) <= column && drawnWord(context, f.$2, _Fact.valueStyle) <= column,
      );
      final rows = <Widget>[];
      for (var i = 0; i < facts.length; i += fits ? 2 : 1) {
        if (i > 0) rows.add(const SizedBox(height: 12));
        final a = _Fact(label: facts[i].$1, value: facts[i].$2);
        rows.add(
          !fits
              ? a
              : Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: a),
                    const SizedBox(width: 24),
                    Expanded(
                      child: i + 1 < facts.length ? _Fact(label: facts[i + 1].$1, value: facts[i + 1].$2) : const SizedBox(),
                    ),
                  ],
                ),
        );
      }
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: rows);
    },
  );
}

/// One of the thread's facts (`dt.eyebrow` over `dd.font-light`)
class _Fact extends StatelessWidget {
  const _Fact({required this.label, required this.value, this.relaxed = false});
  final String label, value;

  /// The access note is `leading-relaxed`, the other facts text-sm's own line
  final bool relaxed;

  static final valueStyle = sans(14, height: 1.43);

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Eyebrow(label),
        const SizedBox(height: 4),
        Text(value, style: relaxed ? valueStyle.copyWith(height: 1.625) : valueStyle),
      ],
    ),
  );
}

/// A message: who and when, then the text; the specialist's in a cream box (`bg-cream/50 border border-line p-3`)
class _Message extends StatelessWidget {
  const _Message({required this.name, required this.text, required this.boxed});
  final String name, text;
  final bool boxed;

  @override
  Widget build(BuildContext context) {
    final body = Text(text, style: sans(14, height: 1.625));
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Eyebrow(name),
          const SizedBox(height: 4),
          if (boxed)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: C.cream.withValues(alpha: 0.5),
                border: Border.all(color: C.line),
                borderRadius: BorderRadius.circular(14),
              ),
              child: body,
            )
          else
            body,
        ],
      ),
    );
  }
}
