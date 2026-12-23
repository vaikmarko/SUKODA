import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'desk_state.dart';
import 'homes_screen.dart';
import 'today_screen.dart';

/// One home today (haldus.html:279–312): who, where, the code in its window, the job and what stands, then
/// „Märkus kliendile“, „Tehtud“ and „Ei saanud sisse“ from the visit's day on.
class VisitScreen extends StatefulWidget {
  const VisitScreen({super.key, required this.state, required this.desk, required this.id});
  final AppState state;
  final DeskState desk;
  final String id;

  @override
  State<VisitScreen> createState() => _VisitScreenState();
}

class _VisitScreenState extends State<VisitScreen> {
  late final _note = TextEditingController(text: widget.desk.notes[widget.id] ?? '');

  /// The last copy of the visit: Tehtud and Ei saanud sisse take it out of today while the screen leaves
  Map<String, dynamic>? _b;
  bool _leaving = false;

  /// This card's own Tehtud or Ei saanud sisse runs: its buttons stay while the screen leaves
  bool _acting = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Map<String, dynamic>? _find() {
    for (final b in widget.desk.view.liveBookings) {
      if ('${b['id']}' == widget.id) return b;
    }
    return null;
  }

  /// A visit that a reload no longer has (done or moved elsewhere) returns to Tööd
  void _gone() {
    if (_leaving) return;
    _leaving = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && ModalRoute.of(context)?.isCurrent == true) Navigator.of(context).pop();
    });
  }

  Future<void> _done(Map<String, dynamic> b) async {
    _leaving = _acting = true;
    await markAndShow(context, widget.state, widget.desk, b, replace: true);
    if (mounted) _acting = false;
    if (mounted && ModalRoute.of(context)?.isCurrent == true) _leaving = false;
  }

  Future<void> _noEntry(Map<String, dynamic> b) async {
    final t = widget.state.t;
    FocusManager.instance.primaryFocus?.unfocus();
    // One press moved the visit and mailed the client: the new time is asked first
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        backgroundColor: C.paper,
        content: Text(t('desk.noEntryAsk', {'when': widget.desk.view.noEntryWhen(b)})),
        actions: [
          adaptiveAction(context, label: t('desk.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('app.noEntryMove'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    _leaving = _acting = true;
    final nav = Navigator.of(context);
    final moved = await widget.desk.markNoEntry(b);
    if (mounted) _acting = false;
    if (moved) {
      nav.popUntil((r) => r.isFirst);
    } else if (mounted) {
      _leaving = false;
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.desk,
        builder: (context, _) {
          final found = _find();
          if (found != null) {
            _b = found;
          } else if (widget.desk.busyId != widget.id) {
            _gone();
          }
          final b = _b;
          if (b == null) return const Scaffold(body: SizedBox.shrink());
          // A visit done or moved elsewhere (Tehtud on the first card while this card was open) is read only
          return _body(context, b, live: found != null || widget.desk.busyId == widget.id || _acting);
        },
      );

  Widget _body(BuildContext context, Map<String, dynamic> b, {required bool live}) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final busy = desk.busyId == widget.id;
    final photo = v.jobPhoto(b);
    final plan = v.floorPlanFor(b);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 32 + MediaQuery.paddingOf(context).bottom),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            PBack(label: t('desk.tabToday')),
            const SizedBox(height: 8),
            Eyebrow(v.visitEyebrow(b)),
            const SizedBox(height: 4),
            Semantics(header: true, child: PTitle(v.streetTitle(b))),
            const SizedBox(height: 12),
            Text('${b['customerName'] ?? ''}', style: Txt.rowName),
            const SizedBox(height: 12),
            CallAndGuide(state: widget.state, view: v, b: b),
            const SizedBox(height: 20),
            PRows(children: [for (final row in v.visitRows(b)) PLine(label: row.label, value: row.value)]),
            if (photo != null || plan != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Wrap(spacing: 20, children: [
                  if (photo != null) PLink(label: t('desk.jobPhoto'), onPressed: () => openLink(photo)),
                  if (plan != null) PLink(label: t('desk.floorPlan'), onPressed: () => openLink(plan)),
                ]),
              ),
            if (live && v.canMark(b)) ...[
              const SizedBox(height: 24),
              Eyebrow(t('desk.noteForClient')),
              // .p-area's margin-top
              const SizedBox(height: 8),
              PArea(
                controller: _note,
                hint: t('desk.notePh'),
                label: t('desk.noteForClient'),
                onChanged: (text) => desk.notes[widget.id] = text,
              ),
              if (desk.error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(desk.error)],
              const SizedBox(height: 24),
              PGo(label: busy ? t('desk.saving') : t('desk.done'), onPressed: desk.busyId.isEmpty ? () => _done(b) : null),
              const SizedBox(height: 8),
              Center(child: PLink(label: t('desk.noEntry'), onPressed: desk.busyId.isEmpty ? () => _noEntry(b) : null)),
            ],
          ]),
        ),
      ),
    );
  }
}
