import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'desk_state.dart';
import 'visit_screen.dart';

/// Right after „Tehtud“ (haldus.html:315–341): whether the client was told, the next time, what goes into the month,
/// and the next home. The Kuu kokkuvõte screen comes with Konto in slice 5.
class DoneScreen extends StatelessWidget {
  const DoneScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: desk,
        builder: (context, _) {
          final t = state.t;
          final d = desk.done;
          final v = desk.view;
          final next = v.nextHomeVisit;
          final bottom = MediaQuery.paddingOf(context).bottom;
          return Scaffold(
            body: SafeArea(
              bottom: false,
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(pageSide, 24, pageSide, 32),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const SizedBox(height: 24),
                  const DoneMark(),
                  const SizedBox(height: 24),
                  Semantics(header: true, child: PTitle(t('desk.done'), Txt.homeTitle)),
                  if (d != null) ...[
                    const SizedBox(height: 8),
                    Text(v.doneSubtitle(d), style: sans(16, color: C.muted)),
                    // No empty box: a repeat hides the notice, a SUKODA home has no money row
                    if (!desk.doneAlready || d.next.isNotEmpty || d.cents > 0) ...[
                      const SizedBox(height: 24),
                      PRows(children: [
                        if (!desk.doneAlready)
                          PLine(
                            label: v.doneNotice(d),
                            trailing: d.notified ? const Icon24(Icons24.tick) : null,
                          ),
                        if (d.next.isNotEmpty) PLine(label: t('desk.nextTime'), value: d.next),
                        if (d.cents > 0) PLine(label: t('desk.toMonthSummary'), value: v.doneCents(d)),
                      ]),
                    ],
                  ],
                ]),
              ),
            ),
            // .p-order-bar.is-stack: the next home under the thumb, the way back under it
            bottomNavigationBar: Container(
              padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 20 + bottom),
              decoration: const BoxDecoration(color: C.white, border: Border(top: BorderSide(color: C.line))),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                if (next != null)
                  PGo(
                    label: v.nextHomeLabel(next),
                    onPressed: () => Navigator.of(context).pushReplacement(
                      MaterialPageRoute<void>(builder: (_) => VisitScreen(state: state, desk: desk, id: '${next['id']}')),
                    ),
                  ),
                if (next != null) const SizedBox(height: 4),
                // Tööd itself, also when another visit was opened while Tehtud saved
                PLink(label: t('desk.backToDay'), onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst)),
              ]),
            ),
          );
        },
      );
}
