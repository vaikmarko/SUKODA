import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'msg_sheet.dart';
import 'propose_screen.dart';
import 'requests.dart';
import 'today.dart';

/// Soovid (haldus.html:446–527): the wishes that wait for her, the times she offered, and the answered ones that open
/// one at a time. The app differs from the web twice: an issue offers no „Paku teist aega“, which the server refuses
/// for anything but a visit (functions/haldus.js:5255), and a time change shows the time the family gave up (the
/// server released that visit when the family asked, haldus.js:2033).
class WishesView extends StatefulWidget {
  const WishesView({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<WishesView> createState() => _WishesViewState();
}

class _WishesViewState extends State<WishesView> {
  /// The web's handledOpen: one answered wish open at a time
  String? _open;

  @override
  Widget build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final pending = v.pendingRequests;
    final proposed = v.proposedRequests;
    final handled = v.handledRequests;
    final err = desk.error.isNotEmpty ? desk.error : desk.loadError;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (err.isNotEmpty) ...[ErrLine(err), const SizedBox(height: 12)],
      Eyebrow(t('desk.wishesWaiting')),
      const SizedBox(height: 16),
      if (pending.isEmpty) PSheet(padding: const EdgeInsets.all(24), child: Text(t('desk.wishesNone'), style: sans(16, color: C.muted))),
      for (final r in pending) ...[_Pending(state: widget.state, desk: desk, r: r), const SizedBox(height: 12)],
      // space-y-10 between the groups: 40 px with the card's own gap
      if (proposed.isNotEmpty) ...[
        const SizedBox(height: 30),
        Eyebrow(t('desk.proposedWaiting')),
        const SizedBox(height: 16),
        for (final r in proposed) ...[
          PSheet(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(v.nameOf(r), style: Txt.rowName),
              Text(v.customerAddress(r), style: sans(14, color: C.muted, weight: FontWeight.w300), maxLines: 1, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 12),
              Text(t('desk.proposedLine', {'when': v.whenMid('${(r['proposal'] as Map)['date']}', (r['proposal'] as Map)['time'])}), style: sans(14)),
              PLink(label: t('desk.proposeEdit'), onPressed: () => openPropose(context, widget.state, desk, r)),
            ]),
          ),
          const SizedBox(height: 12),
        ],
      ],
      if (handled.isNotEmpty) ...[
        const SizedBox(height: 30),
        Eyebrow(t('desk.handled')),
        const SizedBox(height: 16),
        for (final r in handled) ...[
          _Handled(
            state: widget.state,
            desk: desk,
            r: r,
            open: _open == '${r['id']}',
            onToggle: () => setState(() => _open = _open == '${r['id']}' ? null : '${r['id']}'),
          ),
          const SizedBox(height: 8),
        ],
      ],
    ]);
  }
}

/// A wish that waits (haldus.html:454): what, who, when it came, the last word, the wish line, then the answers
class _Pending extends StatelessWidget {
  const _Pending({required this.state, required this.desk, required this.r});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> r;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final kind = r['kind'];
    final question = kind == 'question';
    final issue = kind == 'issue';
    final meta = v.wishMeta(r);
    final thread = v.threadMessages(r);
    final moves = r['type'] == 'reschedule' && _str(r['targetScheduledAt']).isNotEmpty;
    final free = desk.busyId.isEmpty;
    return PSheet(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(v.nameOf(r), style: Txt.rowName),
              Text(v.customerAddress(r), style: sans(14, color: C.muted, weight: FontWeight.w300), maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
          const SizedBox(width: 12),
          Text(v.whenLine(_str(r['createdAt']), false), style: sans(12, color: C.muted)),
        ]),
        const SizedBox(height: 12),
        Text(v.lastThreadText(r), style: sans(14, weight: FontWeight.w300, height: 1.625)),
        if (moves) ...[const SizedBox(height: 8), Text(t('app.wishWas', {'when': v.whenMid(_str(r['targetScheduledAt']))}), style: sans(12, color: C.muted))],
        if (meta.isNotEmpty) ...[const SizedBox(height: 8), Text(meta, style: sans(12, color: C.muted, weight: FontWeight.w300))],
        if (_str(r['access']).isNotEmpty) ...[
          const SizedBox(height: 4),
          Text('${t('desk.access')}: ${r['access']}', style: sans(12, color: C.muted, weight: FontWeight.w300)),
        ],
        if (thread.length > 1) ...[
          const SizedBox(height: 12),
          for (final m in thread.take(thread.length - 1)) _Message(v: v, m: m, r: r),
        ],
        const SizedBox(height: 16),
        if (question)
          PGo(label: t('desk.reply'), small: true, onPressed: free ? () => askReply(context, state, desk, r) : null)
        else
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: PGo(label: t('desk.confirmShort'), small: true, onPressed: free ? () => openConfirm(context, state, desk, r) : null)),
              if (!issue) ...[
                const SizedBox(width: 10),
                Expanded(child: PGo2(label: t('desk.proposeTime'), small: true, onPressed: free ? () => openPropose(context, state, desk, r) : null)),
              ],
            ]),
          ),
        if (!question) ...[
          const SizedBox(height: 4),
          Wrap(spacing: 20, children: [
            PLink(label: t('desk.reply'), onPressed: free ? () => askReply(context, state, desk, r) : null),
            PLink(label: issue ? t('desk.notWarranty') : t('desk.decline'), onPressed: free ? () => askDecline(context, state, desk, r) : null),
          ]),
        ],
      ]),
    );
  }
}

/// An answered wish (haldus.html:504): one line with its chip; open, the whole conversation and „Kirjuta kliendile“
class _Handled extends StatelessWidget {
  const _Handled({required this.state, required this.desk, required this.r, required this.open, required this.onToggle});
  final AppState state;
  final DeskState desk;
  final Map<String, dynamic> r;
  final bool open;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final status = r['status'];
    final canWrite = const ['confirmed', 'completed', 'answered', 'declined'].contains(status);
    return Container(
      decoration: BoxDecoration(border: Border.all(color: C.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          button: true,
          expanded: open,
          child: InkWell(
            onTap: onToggle,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, children: [
                      Text('${v.nameOf(r)} · ${r['customerName'] ?? ''}', style: sans(14, weight: FontWeight.w300)),
                      if (v.hasNewClientMessage(r)) PChip(t('desk.newMessage'), tone: 'accent'),
                    ]),
                    Text(v.lastThreadText(r), style: sans(12, color: C.muted, weight: FontWeight.w300), maxLines: 1, overflow: TextOverflow.ellipsis),
                    Text(v.handledWhen(r), style: sans(12, color: C.muted, weight: FontWeight.w300)),
                  ]),
                ),
                const SizedBox(width: 12),
                // A long chip („НУЖНО НОВОЕ ВРЕМЯ“) wraps inside its share and leaves the row its name
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.4),
                  child: PChip(v.requestStatusLabel(status, r), tone: v.requestChip(status)),
                ),
              ]),
            ),
          ),
        ),
        if (open)
          Container(
            width: double.infinity,
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (_str(r['access']).isNotEmpty) ...[
                Text.rich(TextSpan(children: [
                  TextSpan(text: '${t('desk.access')}: ', style: sans(12, color: C.muted)),
                  TextSpan(text: '${r['access']}', style: sans(12)),
                ])),
                const SizedBox(height: 8),
              ],
              for (final m in v.threadMessages(r)) _Message(v: v, m: m, r: r, withTime: true),
              if (canWrite) ...[
                const SizedBox(height: 8),
                PGo2(label: t('desk.writeClient'), onPressed: desk.busyId.isEmpty ? () => askMessage(context, state, desk, r) : null),
              ],
            ]),
          ),
      ]),
    );
  }
}

/// One message of the conversation on cream: who, what, and on an answered wish when
class _Message extends StatelessWidget {
  const _Message({required this.v, required this.m, required this.r, this.withTime = false});
  final DeskView v;
  final Map<String, dynamic> m;
  final Map<String, dynamic> r;
  final bool withTime;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        // bg-cream/60
        color: C.cream.withValues(alpha: 0.6),
        child: Text.rich(TextSpan(children: [
          TextSpan(text: '${v.speakerOf(m, r)}: ', style: sans(12, color: C.muted, height: 1.625)),
          TextSpan(text: _str(m['text']), style: sans(12, height: 1.625)),
          if (withTime && _str(m['at']).isNotEmpty) TextSpan(text: '  ${v.whenMid(_str(m['at']))}', style: sans(12, color: C.muted.withValues(alpha: 0.7))),
        ])),
      );
}

String _str(Object? v) => v == null ? '' : '$v';

void openConfirm(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> r) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ConfirmScreen(state: state, desk: desk, r: r)));

void openPropose(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> r) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ProposeScreen(state: state, desk: desk, r: r)));

/// The sheets keep what was typed by wish and kind, so a failed send or a closed sheet loses nothing
Future<String?> _keep(DeskState desk, String key, Future<String?> sent) async {
  final e = await sent;
  if (e == null) desk.sheetTexts.remove(key);
  return e;
}

/// „Vasta“ (haldus.html:3657): on a visit the wish keeps waiting for „Kinnita“, a question is answered with it
Future<void> askReply(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> r) {
  final t = state.t;
  final key = DeskState.sheetKey('reply', r['id']);
  return showMsgSheet(
    context,
    title: t('desk.replyTitle'),
    subtitle: '${desk.view.nameOf(r)} · ${r['customerName'] ?? ''}',
    hint: t('desk.msgHint'),
    placeholder: t('desk.replyPh'),
    button: t('desk.replySend'),
    busy: t('desk.sending'),
    dismiss: t('desk.cancel'),
    // The server keeps 1500 characters of a message (functions/haldus.js appendRequestMessage)
    maxLength: 1500,
    initial: desk.sheetTexts[key] ?? '',
    onText: (text) => desk.keepText(key, text),
    submit: (text) => _keep(desk, key, desk.replyRequest(r, text)),
  );
}

/// „Kirjuta kliendile“ on an answered wish (haldus.html:3672): the conversation stays open both ways
Future<void> askMessage(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> r) {
  final t = state.t;
  final key = DeskState.sheetKey('message', r['id']);
  return showMsgSheet(
    context,
    title: t('desk.writeClient'),
    subtitle: '${desk.view.nameOf(r)} · ${r['customerName'] ?? ''}',
    hint: t('desk.writeHint'),
    placeholder: t('desk.writePh'),
    button: t('desk.send'),
    busy: t('desk.sending'),
    dismiss: t('desk.cancel'),
    maxLength: 1500,
    initial: desk.sheetTexts[key] ?? '',
    onText: (text) => desk.keepText(key, text),
    submit: (text) => _keep(desk, key, desk.messageRequest(r, text)),
  );
}

/// „Ütle ära“, on an issue „Pole garantii“ (haldus.html:3686): an issue needs the reason, a visit may go without
Future<void> askDecline(BuildContext context, AppState state, DeskState desk, Map<String, dynamic> r) {
  final t = state.t;
  final issue = r['kind'] == 'issue';
  final key = DeskState.sheetKey('decline', r['id']);
  return showMsgSheet(
    context,
    title: issue ? t('desk.notWarranty') : t('desk.decline'),
    subtitle: '${desk.view.nameOf(r)} · ${r['customerName'] ?? ''}',
    hint: issue ? t('desk.declineIssueHint') : t('desk.declineHint'),
    placeholder: issue ? t('desk.declinePhIssue') : t('desk.declinePhTime'),
    button: t('desk.sendToClient'),
    busy: t('desk.sending'),
    dismiss: t('desk.cancel'),
    required: issue,
    // The server keeps 600 characters of the reason (functions/haldus.js requests/decline)
    maxLength: 600,
    initial: desk.sheetTexts[key] ?? '',
    onText: (text) => desk.keepText(key, text),
    submit: (text) => _keep(desk, key, desk.declineRequest(r, text)),
  );
}
