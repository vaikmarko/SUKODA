import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'add_client_screen.dart';
import 'calendar_screen.dart';
import 'desk_state.dart';
import 'done_screen.dart';
import 'homes.dart';
import 'homes_screen.dart';
import 'msg_sheet.dart';
import 'today.dart';
import 'visit_form_screen.dart';
import 'visit_screen.dart';

/// Tööd (haldus.html:199–276): the day, the unmarked visits, the first visit as a card with „Tehtud“, then the rest of
/// today and tomorrow as rows, and the ways to Kalender and „Lisa visiit“. Lisa klient and Jaga kutselinki open in
/// slice 4b, with the client form.
class TodayView extends StatelessWidget {
  const TodayView({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final today = v.todayVisits;
    final unmarked = v.unmarkedPast;
    final tomorrow = v.tomorrowVisits;
    final err = desk.error.isNotEmpty ? desk.error : desk.loadError;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(capFirst(v.todayHeading), style: Txt.sectionTitle),
      const SizedBox(height: 16),
      if (err.isNotEmpty) ...[ErrLine(err), const SizedBox(height: 12)],
      if (!v.hasCustomers)
        PSheet(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t('desk.firstClientTitle'), style: Txt.cardTitle),
            const SizedBox(height: 12),
            Text(t('desk.firstClientLead'), style: sans(16, color: C.muted, height: 1.625)),
            const SizedBox(height: 24),
            PGo(label: t('desk.addClient'), onPressed: () => openAddClient(context, state, desk, 'today')),
            if (v.inviteUrl != null) ...[
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: PGo2(label: t('desk.shareInviteBtn'), onPressed: () => openInvite(context, state, desk, 'desk.tabToday')),
              ),
            ],
          ]),
        )
      else if (today.isEmpty) ...[
        PSheet(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t(v.todayAllDone ? 'desk.todayAllDone' : 'desk.todayEmpty'), style: sans(16, color: C.muted)),
            const SizedBox(height: 16),
            PGo2(label: t('desk.openCalendar'), onPressed: () => openCalendar(context, state, desk)),
          ]),
        ),
        const SizedBox(height: 16),
      ],
      if (unmarked.isNotEmpty) ...[_Unmarked(state: state, desk: desk, list: unmarked.take(unmarkedShown).toList()), const SizedBox(height: 16)],
      if (today.isNotEmpty) _FirstCard(state: state, desk: desk, b: today.first),
      if (today.length > 1) ...[
        const SizedBox(height: 32),
        Eyebrow(t('desk.laterToday')),
        const SizedBox(height: 10),
        PRows(children: [
          for (final b in today.skip(1))
            TimeRow(time: v.fmtTime('${b['scheduledAt']}'), name: v.streetTitle(b), meta: v.laterMeta(b), onTap: () => openVisit(context, state, desk, b)),
        ]),
      ],
      if (tomorrow.isNotEmpty) ...[
        const SizedBox(height: 32),
        Eyebrow(t('desk.tomorrowEyebrow')),
        const SizedBox(height: 10),
        PRows(children: [
          for (final b in tomorrow)
            TimeRow(
              time: v.fmtTime('${b['scheduledAt']}'),
              name: v.streetTitle(b),
              meta: '${b['customerName'] ?? ''}',
              onTap: () => openCalendar(context, state, desk, day: v.dateOf(b['scheduledAt'])),
            ),
        ]),
      ],
      const SizedBox(height: 16),
      Wrap(spacing: 20, children: [
        PLink(label: t('desk.addVisit'), onPressed: () => openVisitForm(context, state, desk, date: v.todayStr, backKey: 'desk.tabToday')),
        PLink(label: t('desk.tabCalendar'), onPressed: () => openCalendar(context, state, desk)),
      ]),
    ]);
  }
}

/// „Märkimata visiidid“: a past visit that is neither done nor cancelled, with Tehtud and Jäi ära
class _Unmarked extends StatelessWidget {
  const _Unmarked({required this.state, required this.desk, required this.list});
  final AppState state;
  final DeskState desk;
  final List<Map<String, dynamic>> list;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    return PSheet(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Eyebrow(t('desk.unmarkedTitle')),
        const SizedBox(height: 4),
        Text(t('desk.unmarkedLead'), style: sans(16, color: C.muted)),
        const SizedBox(height: 4),
        for (final b in list) ...[
          const SizedBox(height: 8),
          Text(v.unmarkedLine(b), style: Txt.rowName),
          Wrap(spacing: 20, children: [
            PLink(
              label: desk.busyId == '${b['id']}' ? t('desk.saving') : t('desk.done'),
              onPressed: desk.busyId.isEmpty ? () => desk.markDone(b, screen: false) : null,
            ),
            PLink(label: t('desk.didNotHappen'), onPressed: desk.busyId.isEmpty ? () => askCancel(context, state, desk, b) : null),
          ]),
        ],
      ]),
    );
  }
}

/// The first visit of today (haldus.html:229): the card opens the visit, „Tehtud“ opens the Tehtud screen. Inside its
/// window the door code is on the card too (Marko 10.12.2026, PLATVORMIPLAAN_2026.md §2.2); the web shows it on the
/// visit card only.
class _FirstCard extends StatelessWidget {
  const _FirstCard({required this.state, required this.desk, required this.b});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> b;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final job = v.visitJobLine(b);
    final code = v.entranceCode(b);
    final busy = desk.busyId == '${b['id']}';
    return PSheet(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          button: true,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => openVisit(context, state, desk, b),
            child: SizedBox(
              width: double.infinity,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Eyebrow(v.visitEyebrow(b)),
                const SizedBox(height: 4),
                PTitle(v.streetTitle(b)),
                const SizedBox(height: 12),
                Text('${b['customerName'] ?? ''}', style: Txt.rowName),
                if (job.isNotEmpty) ...[const SizedBox(height: 2), Text(job, style: sans(14, color: C.muted))],
              ]),
            ),
          ),
        ),
        if (code.isNotEmpty) ...[
          const SizedBox(height: 12),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t('desk.access'), style: sans(16, color: C.muted)),
            const SizedBox(width: 12),
            Expanded(child: Text(code, style: sans(16), textAlign: TextAlign.right)),
          ]),
        ],
        const SizedBox(height: 20),
        PGo(label: busy ? t('desk.saving') : t('desk.done'), onPressed: desk.busyId.isEmpty ? () => markAndShow(context, state, desk, b) : null),
        CallAndGuide(state: state, view: v, b: b),
      ]),
    );
  }
}

/// „Helista“ and „Juhata kohale“ side by side, as many as the visit has
class CallAndGuide extends StatelessWidget {
  const CallAndGuide({super.key, required this.state, required this.view, required this.b});
  final AppState state;
  final DeskView view;
  final Map<String, dynamic> b;

  @override
  Widget build(BuildContext context) {
    final phone = view.residentPhone(b);
    final address = view.addressFor(b);
    final buttons = <Widget>[
      if (phone != null) PGo2(label: state.t('desk.call'), small: true, onPressed: () => openLink(view.telHref(phone))),
      if (address != null)
        PGo2(
          label: state.t('desk.guideThere'),
          small: true,
          // Apple Maps on an iPhone, Google Maps elsewhere, as the web's mapsHref
          onPressed: () => openLink(view.mapsHref(address, ios: defaultTargetPlatform == TargetPlatform.iOS)),
        ),
    ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    // The web's grid of two: one button keeps half the width
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: buttons[0]),
          const SizedBox(width: 8),
          Expanded(child: buttons.length > 1 ? buttons[1] : const SizedBox.shrink()),
        ]),
      ),
    );
  }
}

/// The clock's column in the day's rows (haldus.html clockCol): „10:30 PM“ needs more than „22:30“
double clockColumn(String time) => time.length > 5 ? 96 : 64;

/// Whether the words fit beside the clock as it is drawn. The phone's larger text leaves them too little room beside
/// „10:30 PM“: then the clock stands over the row, so no word is cut
bool besideClock(BuildContext context, double width, String time, Iterable<(String, TextStyle)> words) {
  final room = width - math.max(clockColumn(time), drawnWord(context, time, Txt.cardTitle, whole: true)) - 12;
  return words.every((w) => drawnWord(context, w.$1, w.$2) <= room);
}

/// A row with the time in front (haldus.html:249): „Hiljem täna“ and „Homme“
class TimeRow extends StatelessWidget {
  const TimeRow({super.key, required this.time, required this.name, required this.meta, this.onTap});
  final String time;
  final String name;
  final String meta;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: onTap != null,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 72),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: LayoutBuilder(builder: (context, box) {
                final clock = Text(time, style: Txt.cardTitle, softWrap: false);
                final body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(name, style: Txt.rowName),
                  if (meta.isNotEmpty) ...[const SizedBox(height: 2), Text(meta, style: Txt.rowMeta)],
                ]);
                if (!besideClock(context, box.maxWidth, time, [(name, Txt.rowName), (meta, Txt.rowMeta)])) {
                  return SizedBox(width: box.maxWidth, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [clock, body]));
                }
                return Row(children: [
                  ConstrainedBox(constraints: BoxConstraints(minWidth: clockColumn(time)), child: clock),
                  const SizedBox(width: 12),
                  Expanded(child: body),
                ]);
              }),
            ),
          ),
        ),
      );
}

void openVisit(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> b) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => VisitScreen(state: state, desk: desk, id: '${b['id']}')));

/// „Tehtud“ on a card: the Tehtud screen when the server took it
Future<void> markAndShow(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> b, {bool replace = false}) async {
  final nav = Navigator.of(context);
  final from = ModalRoute.of(context);
  if (!await desk.markDone(b)) return;
  // Signed out while it saved: the Tehtud screen would show a closed desk's client and money over the sign-in
  if (state.desk != desk || state.phase != Phase.desk) return;
  final route = MaterialPageRoute<void>(builder: (_) => DoneScreen(state: state, desk: desk));
  // Left the visit card while it saved: the Tehtud screen goes on top of Tööd, never in its place
  replace && from != null && from.isCurrent ? nav.pushReplacement(route) : nav.push(route);
}

/// „Jäi ära“: the reason goes to the client in the cancel mail
Future<void> askCancel(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> b) {
  final t = state.t;
  final id = '${b['id']}';
  return showMsgSheet(
    context,
    title: t('desk.cancelVisitTitle'),
    subtitle: desk.view.cancelSubtitle(b),
    hint: t('desk.cancelVisitHint'),
    placeholder: t('desk.cancelVisitPh'),
    button: t('desk.cancelVisitTitle'),
    busy: t('desk.cancellingVisit'),
    dismiss: t('desk.keepVisit'),
    required: false,
    // The server keeps 300 characters of the reason (functions/haldus.js visits/cancel)
    maxLength: 300,
    initial: desk.sheetTexts[id] ?? '',
    onText: (text) => desk.sheetTexts[id] = text,
    submit: (text) => desk.cancelVisit(b, text),
  );
}

/// tel: goes to the phone; a map, a photo or a plan opens outside the app
Future<void> openLink(String href) async {
  final uri = Uri.tryParse(href);
  if (uri == null) return;
  await launchUrl(uri, mode: uri.scheme == 'tel' ? LaunchMode.platformDefault : LaunchMode.externalApplication);
}
