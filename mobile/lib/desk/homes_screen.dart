import 'package:cupertino_ui/cupertino_ui.dart' show CupertinoDialogAction;
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'add_client_screen.dart';
import 'calendar_screen.dart';
import 'desk_state.dart';
import 'home_parts_screen.dart';
import 'homes.dart';
import 'today.dart';
import 'today_screen.dart';
import 'visit_form_screen.dart';

/// Kodud (haldus.html:404–425): the search, the homes with their next visit, „Lisa klient“ and the invite link under
/// them.
class HomesView extends StatefulWidget {
  const HomesView({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<HomesView> createState() => _HomesViewState();
}

class _HomesViewState extends State<HomesView> {
  late final _search = TextEditingController(text: widget.desk.homesSearch);

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final list = v.filteredCustomers(_search.text);
    final err = desk.error.isNotEmpty ? desk.error : desk.loadError;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (err.isNotEmpty) ...[ErrLine(err), const SizedBox(height: 12)],
      if (v.hasCustomers)
        PField(controller: _search, hint: t('desk.searchHomes'), label: t('desk.searchHomes'), onChanged: (text) => setState(() => widget.desk.homesSearch = text)),
      if (list.isEmpty) ...[
        if (v.hasCustomers) const SizedBox(height: 20),
        Text(v.homesEmptyLine(_search.text), style: sans(16, color: C.muted)),
      ] else ...[
        const SizedBox(height: 14),
        PRows(children: [
          for (final c in list)
            _HomeRow(view: v, c: c, onTap: () => openHome(context, widget.state, desk, '${c['id']}')),
        ]),
      ],
      const SizedBox(height: 14),
      PGo(label: t('desk.addClient'), onPressed: () => openAddClient(context, widget.state, desk, 'homes')),
      if (v.inviteUrl != null) ...[
        const SizedBox(height: 4),
        Center(child: PLink(label: t('desk.inviteRow'), onPressed: () => openInvite(context, widget.state, desk, 'desk.tabHomes'))),
      ],
    ]);
  }
}

/// A home in the list: the name, the address and when the next visit is, cut to one line each as the web's truncate
class _HomeRow extends StatelessWidget {
  const _HomeRow({required this.view, required this.c, required this.onTap});
  final DeskView view;
  final Map<String, dynamic> c;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final when = view.homeWhen(c);
    final address = '${c['address'] ?? ''}';
    return Semantics(
      button: true,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 72),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${c['name'] ?? ''}', style: Txt.rowName, maxLines: 2, overflow: TextOverflow.ellipsis),
                  if (address.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(address, style: Txt.rowMeta, maxLines: 2, overflow: TextOverflow.ellipsis),
                  ],
                  if (when.isNotEmpty) ...[const SizedBox(height: 2), Text(when, style: Txt.rowMeta)],
                ]),
              ),
              const SizedBox(width: 12),
              const Icon24(Icons24.chevRight, size: 18, color: C.muted),
            ]),
          ),
        ),
      ),
    );
  }
}

void openHome(BuildContext context, AppState state, DeskState desk, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => HomeScreen(state: state, desk: desk, id: id)));

/// The invite link opens from Kodud and from the first day's card on Tööd; its back link names where it came from
void openInvite(BuildContext context, AppState state, DeskState desk, String backKey) => Navigator.of(context)
    .push(MaterialPageRoute<void>(builder: (_) => InviteScreen(state: state, desk: desk, backKey: backKey)));

/// A home's card (haldus.html:1073–1172): who and where, the facts, the home's profile without the door code, the rows
/// osa 4d opens, the month's invoice, the visits to come with their links, the app link again and the end of the work.
/// It reads the home from every reload. A home a reload no longer has closes the card when it is on top; under a form
/// or a sheet the card keeps its last copy without its buttons.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.state, required this.desk, required this.id});
  final AppState state;
  final DeskState desk;
  final String id;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  /// The link „Saada rakenduse link uuesti“ made, shown until the card closes (the web's detail.inviteUrl)
  String _link = '';
  Map<String, dynamic>? _c;
  bool _leaving = false;

  void _close() {
    if (_leaving) return;
    _leaving = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ModalRoute.of(context)?.isCurrent == true) {
        Navigator.of(context).pop();
      } else {
        // Under a form, a sheet or a dialog: the next build closes it once it is on top again
        _leaving = false;
      }
    });
  }

  Future<void> _resend(Map<String, dynamic> c) async {
    final link = await widget.desk.resendPortal(c);
    if (mounted && link != null) setState(() => _link = link);
  }

  Future<void> _end(Map<String, dynamic> c) async {
    final t = widget.state.t;
    final yes = await showAdaptiveDialog<bool>(
      context: context,
      builder: (context) => AlertDialog.adaptive(
        // Material's dialog would take the theme's lilac surface; Cupertino's keeps its own
        backgroundColor: C.paper,
        content: Text(t('desk.endClientAsk', {'name': '${c['name'] ?? ''}'})),
        actions: [
          adaptiveAction(context, label: t('desk.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          adaptiveAction(context, label: t('desk.endClient'), destructive: true, onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    if (await widget.desk.archiveCustomer(c)) _close();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.desk,
        builder: (context, _) {
          final desk = widget.desk;
          final found = desk.view.customer(widget.id);
          if (found != null) {
            _c = found;
          } else if (desk.busyId != 'end ${widget.id}') {
            _close();
          }
          final c = _c;
          if (c == null) return const Scaffold(body: SizedBox.shrink());
          return PopScope(canPop: desk.busyId != 'end ${widget.id}', child: _body(context, c, live: found != null));
        },
      );

  Widget _body(BuildContext context, Map<String, dynamic> c, {required bool live}) {
    final s = widget.state;
    final t = s.t;
    final desk = widget.desk;
    final v = desk.view;
    final free = desk.busyId.isEmpty;
    final name = '${c['name'] ?? ''}';
    final ending = desk.busyId == 'end ${widget.id}';
    final email = '${c['email'] ?? ''}';
    final phone = '${c['phone'] ?? ''}';
    final profile = v.profileRows(c);
    final invoice = v.homeInvoice(c['id']);
    final upcoming = v.customerUpcoming(c['id']);
    final notes = '${c['providerNotes'] ?? ''}';
    // A form opens from the home as it is now; while an action runs the rows rest, and a card left without its home has
    // no arrows
    VoidCallback? open(HomePart part) => live && free ? () => openHomePart(context, s, desk, c, part) : null;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      body: Stack(fit: StackFit.expand, children: [
        SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              PBack(label: t('desk.tabHomes'), onPressed: ending ? () {} : null),
              const SizedBox(height: 8),
              Semantics(header: true, child: PTitle('${c['name'] ?? ''}')),
              const SizedBox(height: 6),
              Text('${c['address'] ?? ''}', style: sans(16, color: C.muted)),
              const SizedBox(height: 8),
              Eyebrow(t('desk.ownClient')),
              const SizedBox(height: 20),
              PRows(children: [
                _Fact(label: t('desk.emailLabel'), value: email, href: email.isEmpty ? null : 'mailto:$email'),
                phone.isEmpty
                    ? _Fact(label: t('desk.phoneLabel'), value: t('desk.noPhone'), muted: true)
                    : _Fact(label: t('desk.phoneLabel'), value: phone, href: v.telHref(phone)),
                _Fact(label: t('desk.sizeLabel'), value: v.sizeLabel(c['size'])),
                _Fact(label: t('desk.statusLabel'), value: v.statusText(c)),
              ]),
              // The web shows the heading over an empty list when the profile holds only the door code; the app does not
              if (v.hasHomeProfile(c) && profile.isNotEmpty) ...[
                const SizedBox(height: 24),
                Eyebrow(t('desk.homeProfile')),
                const SizedBox(height: 10),
                PRows(children: [for (final r in profile) _Fact(label: r.$1, value: r.$2, top: true)]),
              ],
              if (v.homeRows(c)) ...[
                const SizedBox(height: 14),
                PRows(children: [
                  if (v.scheduleRows(c)) ...[
                    _Part(name: t('desk.scheduleTitle'), meta: factsLine(v.scheduleLabel(c['schedule'])), arrow: live, onTap: open(HomePart.schedule)),
                    _Part(name: t('desk.rhythmTitle'), meta: v.rhythmLine(c), arrow: live, onTap: open(HomePart.rhythm)),
                    _Part(name: t('desk.clientAwayTitle'), meta: v.awayLine(c), arrow: live, onTap: open(HomePart.away)),
                  ],
                  _Part(name: t('desk.contactsTitle'), meta: v.contactsLine(c), arrow: live, onTap: open(HomePart.contacts)),
                ]),
              ],
              const SizedBox(height: 14),
              PRows(children: [_Part(name: t('desk.notesTitle'), meta: notes, arrow: live, onTap: open(HomePart.notes))]),
              if (invoice.isNotEmpty) ...[
                const SizedBox(height: 24),
                Eyebrow(t('desk.invoiceForClient')),
                const SizedBox(height: 6),
                Text(t('desk.invoiceOwn'), style: sans(14, color: C.muted)),
                const SizedBox(height: 12),
                for (final b in invoice)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
                        Expanded(child: Text(capFirst(v.invoiceMonthLabel(b.month)), style: Txt.rowName)),
                        const SizedBox(width: 16),
                        Text(v.invoiceSum(b), style: sans(16)),
                      ]),
                      for (final l in b.lines) ...[const SizedBox(height: 4), Text(v.invoiceLine(l), style: sans(14, color: C.muted))],
                    ]),
                  ),
              ],
              const SizedBox(height: 24),
              // At the right edge as the web's justify-between; the link keeps at most half the line and wraps there
              LayoutBuilder(
                builder: (context, box) => Row(children: [
                  Expanded(child: Eyebrow(t('desk.upcomingTitle'))),
                  if (live && v.canAddVisit(c))
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: box.maxWidth * 0.5),
                      child: PLink(
                        label: t('desk.addVisit'),
                        onPressed: free
                            ? () => openVisitForm(context, s, desk,
                                orderId: '${c['id']}', backKey: 'desk.tabHomes', backLabel: name.isEmpty ? null : name)
                            : null,
                      ),
                    ),
                ]),
              ),
              if (upcoming.isEmpty)
                Text(t('desk.noUpcoming'), style: sans(14, color: C.muted))
              else ...[
                const SizedBox(height: 10),
                PRows(children: [
                  for (final b in upcoming) DayRow(state: s, desk: desk, b: b, onCard: true, live: live, backLabel: name.isEmpty ? null : name),
                ]),
              ],
              if (live && v.canResend(c)) ...[
                const SizedBox(height: 24),
                SizedBox(
                  width: double.infinity,
                  child: PGo2(
                    label: desk.busyId == 'resend ${widget.id}' ? t('desk.sending') : t('desk.sendAppLink'),
                    onPressed: free ? () => _resend(c) : null,
                  ),
                ),
                if (_link.isNotEmpty) ...[const SizedBox(height: 10), LinkSheet(state: s, desk: desk, url: _link)],
              ],
              if (live && v.canEnd(c)) ...[
                const SizedBox(height: 12),
                Center(child: PLink(label: t('desk.endClient'), onPressed: free ? () => _end(c) : null)),
              ],
            ]),
          ),
        ),
        // The toast lets taps through to what is under it, as the web's pointer-events-none
        if (desk.toast.isNotEmpty)
          Positioned(left: 24, right: 24, bottom: 24 + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
      ]),
    );
  }
}

/// The dialog's button: Cupertino's on iOS, Material's elsewhere, as AlertDialog.adaptive chooses
Widget adaptiveAction(BuildContext context, {required String label, required VoidCallback onPressed, bool destructive = false}) {
  final ios = Theme.of(context).platform == TargetPlatform.iOS || Theme.of(context).platform == TargetPlatform.macOS;
  if (ios) return CupertinoDialogAction(isDestructiveAction: destructive, onPressed: onPressed, child: Text(label));
  return TextButton(onPressed: onPressed, child: Text(label, style: sans(16, weight: FontWeight.w500, color: destructive ? C.err : C.black)));
}

/// A fact of the card: the label in grey, the value on the right; an e-mail or a phone opens the mail or the phone
class _Fact extends StatelessWidget {
  const _Fact({required this.label, required this.value, this.href, this.muted = false, this.top = false});
  final String label, value;
  final String? href;
  final bool muted;

  /// A profile row is `p-line is-top`; the facts above it are centred, as the web's `p-line is-static`
  final bool top;

  @override
  Widget build(BuildContext context) {
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        // A label keeps at most half the line, as PLine: „Correo electrónico“ wraps and the value keeps its room. Where a
        // word of the label does not fit its half, or an address or a number would break, the value goes under the label
        child: LayoutBuilder(builder: (context, box) {
          final name = Text(label, style: sans(16, color: C.muted));
          final style = href == null ? sans(16, color: muted ? C.muted : C.black) : Txt.link.copyWith(fontSize: 16);
          final half = box.maxWidth * 0.5;
          final labelWidth = drawnWord(context, label, sans(16, color: C.muted), whole: true).clamp(0.0, half);
          if (drawnWord(context, label, sans(16)) > half || drawnWord(context, value, style, whole: href != null) > box.maxWidth - 12 - labelWidth) {
            return SizedBox(
              width: box.maxWidth,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [name, const SizedBox(height: 4), Text(value, style: style)]),
            );
          }
          return Row(crossAxisAlignment: top ? CrossAxisAlignment.start : CrossAxisAlignment.center, children: [
            ConstrainedBox(constraints: BoxConstraints(maxWidth: half), child: name),
            const SizedBox(width: 12),
            Expanded(child: Text(value, style: style, textAlign: TextAlign.right)),
          ]);
        }),
      ),
    );
    if (href == null) return row;
    // The whole row is the target, so a gloved thumb finds the phone number
    return Semantics(link: true, child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => openLink(href!), child: row));
  }
}

/// A part of the home that opens as its own screen (osad 4d and 4e): its name and what it holds now
class _Part extends StatelessWidget {
  const _Part({required this.name, required this.meta, this.arrow = false, this.onTap});
  final String name, meta;

  /// A row with a screen behind it. While an action runs it keeps its arrow and only `onTap` rests, so a screen reader
  /// hears a button that is off for now
  final bool arrow;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: arrow,
        enabled: arrow ? onTap != null : null,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 72),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(name, style: Txt.rowName),
                    if (meta.isNotEmpty) ...[const SizedBox(height: 2), Text(meta, style: Txt.rowMeta)],
                  ]),
                ),
                if (arrow) ...[const SizedBox(width: 12), const Icon24(Icons24.chevRight, size: 18, color: C.muted)],
              ]),
            ),
          ),
        ),
      );
}

/// A link in a white sheet with „Kopeeri“ beside it (haldus.html:438 and 1165): the address without its scheme
class LinkSheet extends StatelessWidget {
  const LinkSheet({super.key, required this.state, required this.desk, required this.url, this.copiedKey = 'desk.copied'});
  final AppState state;
  final DeskState desk;
  final String url;

  /// The toast's text key once copied
  final String copiedKey;

  @override
  Widget build(BuildContext context) => PSheet(
        padding: const EdgeInsets.fromLTRB(20, 6, 6, 6),
        // The button keeps its whole word, as the web's `shrink-0`; the link takes what is left
        child: Row(children: [
          Expanded(child: Text(desk.view.linkText(url), style: sans(16), maxLines: 1, overflow: TextOverflow.ellipsis)),
          const SizedBox(width: 12),
          PGo2(label: state.t('desk.copyWord'), onPressed: url.isEmpty ? null : () => copyLink(desk, url, key: copiedKey)),
        ]),
      );
}

/// copyInvite: the link on the clipboard, and a toast that says so (`key`) or that it failed
Future<void> copyLink(DeskState desk, String url, {String key = 'desk.copied'}) async {
  if (url.isEmpty) return;
  try {
    await Clipboard.setData(ClipboardData(text: url));
    desk.say(desk.t(key));
  } catch (_) {
    desk.say(desk.t('desk.copyFailed'));
  }
}

/// What the share sheet gets: a bare link as a link (iOS shows its preview), words with a link as text (Inimesed' invite,
/// osa 7d), since ShareParams takes one or the other
ShareParams shareParams(String text, Rect? origin) {
  final bare = !text.contains(RegExp(r'\s'));
  return ShareParams(uri: bare ? Uri.parse(text) : null, text: bare ? null : text, title: 'SUKODA', sharePositionOrigin: origin);
}

/// The phone's share sheet; false when it could not open. Shared, dismissed or not known, the sheet did its part, as
/// the web's navigator.share and its AbortError. Tests replace it.
Future<bool> Function(String text, Rect? origin) shareSheet = (text, origin) async {
  try {
    await SharePlus.instance.share(shareParams(text, origin));
    return true;
  } catch (_) {
    return false;
  }
};

/// The invite link (haldus.html:427–444): its QR code to scan, the link to copy, the code, and „Jaga linki“ through
/// the phone's share sheet. A share sheet that does not open copies the link, as the web's shareInvite.
class InviteScreen extends StatelessWidget {
  const InviteScreen({super.key, required this.state, required this.desk, required this.backKey});
  final AppState state;
  final DeskState desk;
  final String backKey;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: desk,
        builder: (context, _) {
          final t = state.t;
          final v = desk.view;
          final url = v.inviteUrl ?? '';
          final bottom = MediaQuery.paddingOf(context).bottom;
          return Scaffold(
            body: Stack(fit: StackFit.expand, children: [
              SafeArea(
                bottom: false,
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, 40 + bottom),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    PBack(label: t(backKey)),
                    const SizedBox(height: 8),
                    Semantics(header: true, child: PTitle(t('desk.inviteTitle'))),
                    const SizedBox(height: 8),
                    Text(t('desk.inviteLead'), style: sans(16, color: C.muted)),
                    const SizedBox(height: 20),
                    PSheet(
                      child: Column(children: [
                        if (url.isNotEmpty)
                          // Level M, as functions/lib/qr.js draws the web's code
                          QrImageView(
                            data: url,
                            size: 224,
                            padding: EdgeInsets.zero,
                            backgroundColor: C.white,
                            errorCorrectionLevel: QrErrorCorrectLevel.M,
                            semanticsLabel: t('desk.inviteTitle'),
                          ),
                        const SizedBox(height: 14),
                        Text(t('desk.scanQrHint'), style: sans(16, color: C.muted), textAlign: TextAlign.center),
                      ]),
                    ),
                    const SizedBox(height: 14),
                    LinkSheet(state: state, desk: desk, url: url),
                    if (v.inviteCode.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Center(child: Text(v.inviteCode, style: sans(14, color: C.muted))),
                    ],
                    const SizedBox(height: 24),
                    Builder(
                      builder: (context) => PGo(
                        label: t('desk.shareLink'),
                        onPressed: url.isEmpty ? null : () => _share(context, url),
                      ),
                    ),
                  ]),
                ),
              ),
              if (desk.toast.isNotEmpty)
                Positioned(left: 24, right: 24, bottom: 24 + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
            ]),
          );
        },
      );

  Future<void> _share(BuildContext context, String url) async {
    final box = context.findRenderObject() as RenderBox?;
    final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
    if (!await shareSheet(url, origin)) await copyLink(desk, url);
  }
}
