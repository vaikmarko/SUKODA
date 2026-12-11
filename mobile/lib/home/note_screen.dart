import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../desk/confirm_screen.dart' show Labelled;
import '../theme.dart';
import '../widgets.dart';
import 'home_state.dart';
import 'kodu.dart';
import 'thread_screen.dart';

/// A note to the housekeeper (minu.html openVisitFeedback; plan osa 6d): feedback on a visit that happened, or with
/// `visit` null a plain message („Kirjuta Kristile“). `back` is the key of the screen it was opened from.
void openNote(BuildContext context, AppState state, HomeState home, Map<String, dynamic>? visit, {required String back}) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => NoteScreen(state: state, home: home, visit: visit, back: back),
    ),
  );
}

/// The web's request dialog for `cleaning-note` (minu.html:2401–2512) as a screen of its own: the eyebrow, the title,
/// what the note is for, the field, who answers and one button; then the web's check with „Ava“ and „Selge“.
class NoteScreen extends StatefulWidget {
  const NoteScreen({super.key, required this.state, required this.home, required this.visit, required this.back});
  final AppState state;
  final HomeState home;
  final Map<String, dynamic>? visit;
  final String back;

  @override
  State<NoteScreen> createState() => _NoteScreenState();
}

class _NoteScreenState extends State<NoteScreen> {
  HomeState get home => widget.home;
  final _note = TextEditingController();
  bool _busy = false;
  bool _leaving = false;
  String _error = '';

  /// Once the note is in: the wish when it is known, and who answers (the server's providerName)
  ({Map<String, dynamic>? request, Object? providerName})? _done;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_busy) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _busy = true;
      _error = '';
    });
    // The text is taken at the press: what is typed while it sends changes neither the note nor its check
    final res = await home.sendNote(
      widget.visit,
      _note.text,
      sent: (request, providerName) {
        if (mounted) setState(() => _done = (request: request, providerName: providerName));
      },
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res != null && res.isNotEmpty) _error = res;
    });
  }

  /// „Ava“: the thread takes this screen's place, so its back link names the screen the note was opened from. The
  /// wish as the extras now have it, or as the answer gave it while they load
  void _open(Map<String, dynamic> r) {
    if (_leaving) return;
    _leaving = true;
    openThread(context, widget.state, home, home.request(r['id']) ?? r, back: widget.back, replace: true);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: home,
    builder: (context, _) {
      final t = widget.state.t;
      final v = home.view;
      final visit = widget.visit;
      final done = _done;
      final bottom = MediaQuery.paddingOf(context).bottom;
      return PopScope(
        // The way out waits for the answer; once the check shows, the load after it does not hold it
        canPop: !_busy || done != null,
        child: Scaffold(
          body: SafeArea(
            bottom: false,
            child: LayoutBuilder(
              builder: (context, box) {
                final width = box.maxWidth - 48;
                final foot = _footStyle;
                // „Saada“ stays above the keyboard. The field scrolls its caret into sight, so the room under it holds the
                // field's three lines below the caret (16 px at 1.5, by the phone's text size) and its padding (14), an
                // error line and its gap, the gap (24), the foot line as drawn, the gap (16), the button (56), the edge (20).
                // Never more than the space over the keyboard leaves beside the caret's own line and a margin (24): a larger
                // room would scroll the line being typed off the top. Where it is capped the button is reached by scrolling
                final err = _error.isEmpty ? 0.0 : 24 + _height(context, _error, Txt.small, width);
                final line = MediaQuery.textScalerOf(context).scale(16) * 1.5;
                final room = math.min(
                  3 * line + 14 + err + 24 + _height(context, v.noteFoot, foot, width) + 16 + 56 + 20,
                  math.max(0.0, box.maxHeight - line - 24),
                );
                return SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(24, 16, 24, 40 + bottom),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      PBack(label: t(widget.back)),
                      const SizedBox(height: 8),
                      if (done != null)
                        ..._doneView(context, v, done, width)
                      else ...[
                        Row(
                          children: [
                            // partnerDot('cleaning'): the black dot of the web's header
                            ExcludeSemantics(
                              child: Container(
                                width: 8,
                                height: 8,
                                decoration: const BoxDecoration(color: C.black, shape: BoxShape.circle),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Flexible(child: Eyebrow(v.noteEyebrow)),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Semantics(header: true, child: Text(v.noteTitle(visit), style: Txt.subTitle)),
                        // The web's header has mb-6 (minu.html:2424)
                        const SizedBox(height: 24),
                        Text(v.noteLead(visit), style: Txt.quiet),
                        const SizedBox(height: 28),
                        if (!v.isOrderable('cleaning')) ...[
                          // bg-cream/60 border border-line p-4: the home has no housekeeper now
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: C.cream.withValues(alpha: 0.6),
                              border: Border.all(color: C.line),
                            ),
                            child: Text(t('home.notOrderable'), style: Txt.quiet),
                          ),
                          const SizedBox(height: 24),
                        ],
                        Labelled(
                          label: t('home.noteMessage'),
                          // Rests while sending: the check replaces the form, and words added meanwhile would be lost
                          child: IgnorePointer(
                            ignoring: _busy,
                            child: PArea(
                              controller: _note,
                              label: t('home.noteMessage'),
                              hint: t('home.phCleaningNote'),
                              lines: 4,
                              onChanged: (_) => setState(() {}),
                              scrollPadding: EdgeInsets.fromLTRB(20, 20, 20, room),
                            ),
                          ),
                        ),
                        if (_error.isNotEmpty) ...[const SizedBox(height: 24), ErrLine(_error)],
                        const SizedBox(height: 24),
                        Text(v.noteFoot, style: foot),
                        const SizedBox(height: 16),
                        // The web sends a note under five characters where the home has no housekeeper, and the server
                        // refuses it („Kirjuta oma küsimus“): here the button waits for five in every home
                        PGo(
                          label: _busy ? t('home.telliSending') : v.noteButton,
                          onPressed: _busy || HomeView.noteShort(_note.text) ? null : _send,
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

  /// minu.html:2405–2419: the check, „Sõnum on saadetud“, what was sent and who answers; „Ava“ and „Selge“ under each
  /// other in the middle, each its own width. The screen stays until it is closed.
  List<Widget> _doneView(BuildContext context, HomeView v, ({Map<String, dynamic>? request, Object? providerName}) done, double width) {
    final t = widget.state.t;
    final r = done.request, open = r != null && r['id'] != null;
    final got = t('home.gotIt'), openIt = t('home.openIt');
    return [
      const SizedBox(height: 20),
      const Center(child: DoneMark.home()),
      const SizedBox(height: 24),
      Semantics(
        header: true,
        liveRegion: true,
        child: SizedBox(
          width: double.infinity,
          child: Text(t('home.doneFeedback'), style: Txt.cardTitle, textAlign: TextAlign.center),
        ),
      ),
      const SizedBox(height: 12),
      SizedBox(width: double.infinity, child: Text(v.noteTitle(widget.visit), style: Txt.quiet, textAlign: TextAlign.center)),
      const SizedBox(height: 8),
      SizedBox(width: double.infinity, child: Text(v.noteDoneBody(done.providerName), style: Txt.quiet, textAlign: TextAlign.center)),
      const SizedBox(height: 32),
      if (open) ...[
        Center(
          child: SizedBox(
            width: _own(context, openIt, _goStyle, width),
            child: PGo(label: openIt, small: true, onPressed: () => _open(r)),
          ),
        ),
        const SizedBox(height: 12),
      ],
      Center(
        child: SizedBox(
          width: _own(context, got, open ? _go2Style : _goStyle, width),
          child: open
              ? PGo2(label: got, small: true, onPressed: () => Navigator.of(context).maybePop())
              : PGo(label: got, small: true, onPressed: () => Navigator.of(context).maybePop()),
        ),
      ),
    ];
  }

  static final _footStyle = Txt.small.copyWith(color: C.muted, height: 1.625);
  static final _goStyle = Txt.go.copyWith(fontSize: 15, height: 1.2), _go2Style = Txt.go2.copyWith(height: 1.2);

  /// A small button's own width: its label on one line, the padding (2 × 12) and PGo2's border (2 × 1), never wider
  /// than the row
  static double _own(BuildContext context, String label, TextStyle style, double max) =>
      math.min(max, drawnWord(context, label, style, whole: true).ceilToDouble() + 26);
}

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
