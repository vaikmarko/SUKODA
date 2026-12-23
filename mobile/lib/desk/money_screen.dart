import 'dart:io';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'account_screen.dart' show AccountPage;
import 'desk_state.dart';
import 'homes.dart';
import 'homes_screen.dart' show LinkSheet, copyLink, shareSheet;
import 'money.dart';
import 'today.dart';
import 'today_screen.dart' show openLink;

/// The phone's share sheet for files. Tests replace it.
Future<ShareResult> Function(ShareParams params) shareFiles = (params) => SharePlus.instance.share(params);

/// The statement's own folders in the system temp: Android's code_cache, iOS's tmp
const _statementDir = 'sukoda-csv-';

/// The folders an app closed while its share sheet was open left behind: gone at the next start, before any share can
/// run (main). Only the statement's own; share_plus's copy on Android goes with its next share (plan osa 5c).
Future<void> sweepStatements([Directory? root]) async {
  try {
    await for (final e in (root ?? Directory.systemTemp).list()) {
      if (e is! Directory || !e.uri.pathSegments.where((p) => p.isNotEmpty).last.startsWith(_statementDir)) continue;
      try {
        await e.delete(recursive: true);
      } catch (_) {}
    }
  } catch (_) {
    // No temp folder to read: nothing was left
  }
}

/// The month's statement through the share sheet as `sukoda-YYYY-MM.csv`: names, days, services and sums, no address
/// or door code. The app writes it in a folder of its own and deletes it once the sheet closes, as the desk's data
/// stays in memory (decision 3); share_plus's XFile.fromData would leave it in the cache under a random name. Android's
/// share_plus keeps its own copy in the app's cache until the next share. False when it could not be written or the
/// sheet could not open; shared, dismissed or not known, the sheet did its part (plan osa 5c).
Future<bool> shareStatement(Statement s, Rect? origin) async {
  Directory? dir;
  try {
    dir = await Directory.systemTemp.createTemp(_statementDir);
    final file = File('${dir.path}/${s.name}');
    // UTF-8, the byte-order mark first as the text has it, so a spreadsheet reads „ä“ and Cyrillic
    await file.writeAsString(s.text, flush: true);
    await shareFiles(ShareParams(files: [XFile(file.path, mimeType: 'text/csv')], sharePositionOrigin: origin));
    return true;
  } catch (_) {
    return false;
  } finally {
    try {
      await dir?.delete(recursive: true);
    } catch (_) {}
  }
}

Rect? _origin(BuildContext context) {
  final box = context.findRenderObject() as RenderBox?;
  return box == null ? null : box.localToGlobal(Offset.zero) & box.size;
}

/// Kuu kokkuvõte (haldus.html 530–564): last month and this, a step at a time, what each own home brought and whether
/// its invoice went out, and the month's statement. It opens on the newest month, as Konto's row sets monthIndex -1.
class MonthScreen extends StatefulWidget {
  const MonthScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<MonthScreen> createState() => _MonthScreenState();
}

class _MonthScreenState extends State<MonthScreen> {
  /// The month shown (YYYY-MM), first the newest. A key where the web keeps monthIndex: the app counts today every
  /// 30 s, so at a month's turn the list gains the new month at its end and the open one stays; a load that drops it
  /// opens the newest (plan osa 5c, Veebist erineb)
  String? _month;

  @override
  void initState() {
    super.initState();
    _month = widget.desk.view.monthChoices.lastOrNull;
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final free = desk.busyId.isEmpty;
    final choices = v.monthChoices;
    final pos = v.monthPos(_month == null ? -1 : choices.indexOf(_month!));
    final last = choices.length - 1;
    final block = v.monthBlock(pos);
    final month = '${block['month']}';
    final homes = v.monthHomes(block);
    final title = capFirst(v.invoiceMonthLabel(month));
    return AccountPage(
      state: widget.state,
      desk: desk,
      title: title,
      head: Row(children: [
        PStepper(svg: Icons24.chevLeft, label: t('desk.prevMonth'), onTap: free && pos > 0 ? () => setState(() => _month = choices[pos - 1]) : null),
        const SizedBox(width: 12),
        // .h-month-title keeps one line; a phone too narrow for „Сентябрь 2026 г.“ draws it smaller, where the web's
        // line runs past its arrows (Veebist erineb)
        Expanded(
          child: Semantics(
            header: true,
            liveRegion: true,
            child: FittedBox(fit: BoxFit.scaleDown, child: Text(title, maxLines: 1, style: Txt.cardTitle)),
          ),
        ),
        const SizedBox(width: 12),
        PStepper(svg: Icons24.chevRight, label: t('desk.nextMonth'), onTap: free && pos < last ? () => setState(() => _month = choices[pos + 1]) : null),
      ]),
      bar: homes.isEmpty
          ? null
          : Builder(
              builder: (context) => PGo(
                label: t('desk.downloadStatement'),
                // Rests while a mark runs, as every other control here: the statement's status column waits for it
                onPressed: free
                    ? () async {
                        if (!await shareStatement(v.statement(block), _origin(context))) desk.say(t('desk.actionFailed'));
                      }
                    : null,
              ),
            ),
      children: [
        const SizedBox(height: 20),
        PSheet(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Eyebrow(t('desk.monthTotal')),
            const SizedBox(height: 8),
            // .h-big-sum: „12345,50 €“ draws smaller on a narrow phone rather than run out of the card
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(v.sumShort((block['cents'] as num? ?? 0).round()), maxLines: 1, style: Txt.bigSum),
            ),
            if (homes.isNotEmpty) ...[const SizedBox(height: 8), Text(v.monthCountLine(block), style: sans(16, color: C.muted))],
          ]),
        ),
        if (homes.isEmpty) ...[const SizedBox(height: 20), Text(t('desk.monthEmpty'), style: sans(14, color: C.muted))],
        if (homes.isNotEmpty) ...[
          const SizedBox(height: 12),
          PRows(children: [for (final h in homes) _HomeLine(state: widget.state, desk: desk, month: month, block: block, home: h)]),
        ],
      ],
    );
  }
}

/// A home's line of the month: its name and how often, then its sum and whether its invoice went out
class _HomeLine extends StatelessWidget {
  const _HomeLine({required this.state, required this.desk, required this.month, required this.block, required this.home});
  final AppState state;
  final DeskState desk;
  final String month;
  final Map<String, dynamic> block;
  final Map<String, dynamic> home;

  @override
  Widget build(BuildContext context) {
    final t = state.t;
    final v = desk.view;
    final orderId = '${home['orderId'] ?? ''}';
    final busy = desk.busyId == 'invoice:$month:$orderId';
    final meta = v.homeCountLine(home);
    final name = '${home['customerName'] ?? ''}';
    final sum = v.homeSum(block, home);
    final sent = v.homeSent(month, home);
    final toMark = v.homeToMark(month, home);
    final markLabel = busy ? t('desk.saving') : t('desk.markInvoicedLong');
    return Padding(
      // The link brings its own room below: the row looks as deep under it as over the name
      padding: EdgeInsets.fromLTRB(20, 14, 20, toMark ? 4 : 14),
      child: LayoutBuilder(builder: (context, box) {
        // .h-month-side is half the line. When the name's longest word and the side's fit together, neither breaks in
        // the middle („Отметить счёт отправленным“, „цена по договорённости“): the side grows or gives way from half
        // as far as the other needs. A sum in euros counts whole, so „€“ never goes to a line of its own. When they
        // cannot both fit, half, or more when the name leaves more (Veebist erineb)
        double most(Iterable<double> ws) => ws.fold(0.0, math.max);
        final nameWord = most([drawnWord(context, name, Txt.rowName), drawnWord(context, meta, Txt.rowMeta)]);
        final sideWord = most([
          drawnWord(context, sum, sans(16), whole: home['cents'] is num && home['cents'] != 0),
          if (sent) drawnWord(context, t('desk.invoiceSentDone'), sans(14)),
          if (toMark) drawnWord(context, markLabel, Txt.link),
        ]);
        final half = box.maxWidth * 0.5, room = box.maxWidth - 12 - nameWord;
        final cap = sideWord <= room ? half.clamp(sideWord, room) : math.max(half, room);
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, style: Txt.rowName),
              if (meta.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(meta, style: Txt.rowMeta)),
            ]),
          ),
          const SizedBox(width: 12),
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: cap),
            child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(sum, style: sans(16), textAlign: TextAlign.right),
              if (sent)
                Padding(padding: const EdgeInsets.only(top: 2), child: Text(t('desk.invoiceSentDone'), style: sans(14, color: C.muted), textAlign: TextAlign.right)),
              if (toMark)
                Padding(
                  // On two lines („Отметить счёт отправленным“) the words fill the link's own room
                  padding: EdgeInsets.only(bottom: drawnWord(context, markLabel, Txt.link, whole: true) > cap ? 10 : 0),
                  child: PLink(label: markLabel, end: true, onPressed: desk.busyId.isEmpty ? () => desk.markInvoiced(month, orderId) : null),
                ),
            ]),
          ),
        ]);
      }),
    );
  }
}

/// Pakett (haldus.html 792–823): the plan, its homes and its dates, and the paid invoices. The server gives the app no
/// plans to choose (App Store 3.1.3(f)), so there is nothing to buy here.
class PlanScreen extends StatelessWidget {
  const PlanScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: desk,
        builder: (context, _) {
          final t = state.t;
          final v = desk.view;
          return AccountPage(state: state, desk: desk, title: t('desk.planLabel'), children: [
            const SizedBox(height: 8),
            Text(v.planLine, style: sans(16, color: C.muted)),
            if (desk.invoices.isNotEmpty) ...[
              const SizedBox(height: 24),
              Eyebrow(t('desk.invoices')),
              const SizedBox(height: 10),
              PRows(children: [
                for (final inv in desk.invoices)
                  ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 56),
                    // .p-line.h-pad: 14 px around the 44 px link, 72 in all, as the web's row
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                      child: Row(children: [
                        Expanded(child: Text(v.invoiceRow(inv), style: sans(16))),
                        const SizedBox(width: 12),
                        Text(v.invoiceAmount(inv), style: sans(16)),
                        if (v.invoicePdf(inv) case final pdf?) ...[
                          const SizedBox(width: 16),
                          // „PDF“ is narrower than a finger: the link keeps 44 px, its word on the right
                          ConstrainedBox(
                            constraints: const BoxConstraints(minWidth: 44),
                            child: PLink(label: 'PDF', end: true, onPressed: () => openLink(pdf)),
                          ),
                        ],
                      ]),
                    ),
                  ),
              ]),
            ],
          ]);
        },
      );
}

/// Kutsu kolleeg (haldus.html 827–848): a free month for both, the link to copy or share, and who came
class ColleagueScreen extends StatelessWidget {
  const ColleagueScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: desk,
        builder: (context, _) {
          final t = state.t;
          final v = desk.view;
          final url = v.colleagueUrl ?? '';
          return AccountPage(state: state, desk: desk, title: t('desk.colleagueTitle'), children: [
            const SizedBox(height: 8),
            Text(t('desk.colleagueLead'), style: sans(16, color: C.muted)),
            const SizedBox(height: 20),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: C.black, borderRadius: BorderRadius.circular(20)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t('desk.colleagueSub'), style: Txt.cardTitle.copyWith(color: C.paper)),
                const SizedBox(height: 8),
                Text(t('desk.colleagueGift'), style: sans(16, color: C.lineStrong)),
              ]),
            ),
            const SizedBox(height: 12),
            LinkSheet(state: state, desk: desk, url: url, copiedKey: 'desk.colleagueCopied'),
            const SizedBox(height: 24),
            Builder(
              builder: (context) => PGo(
                label: t('desk.shareLink'),
                // As the web's shareInvite: a share sheet that does not open copies the link
                onPressed: url.isEmpty
                    ? null
                    : () async {
                        if (!await shareSheet(url, _origin(context))) await copyLink(desk, url, key: 'desk.colleagueCopied');
                      },
              ),
            ),
            if (v.colleagues.isNotEmpty) ...[
              const SizedBox(height: 24),
              PRows(children: [for (final c in v.colleagues) PSideLine(name: '${c['name'] ?? ''}', side: v.colleagueSide(c))]),
            ],
          ]);
        },
      );
}
