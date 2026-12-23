import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../languages.dart';
import '../theme.dart';
import '../widgets.dart';
import 'add_client.dart';
import 'confirm_screen.dart';
import 'desk_state.dart';
import 'homes_screen.dart';
import 'today.dart';
import 'visit_form_screen.dart';

/// „Lisa klient“ (haldus.html:940–1068): the client's name, phone, e-mail and address, how often, the home's size, the
/// day or date, the clock and the price, and under „Rohkem valikuid“ a family member and the extras. Once saved, the
/// same screen says the client is in and gives the link to send. Plan osa 4c.
class AddClientScreen extends StatefulWidget {
  const AddClientScreen({super.key, required this.state, required this.desk, required this.from});
  final AppState state;
  final DeskState desk;

  /// Where it was opened: 'today' (the first-day card) or 'homes', which the back link names
  final String from;

  @override
  State<AddClientScreen> createState() => _AddClientScreenState();
}

void openAddClient(BuildContext context, AppState state, DeskState desk, String from) => Navigator.of(context).push(
  MaterialPageRoute<void>(
    builder: (_) => AddClientScreen(state: state, desk: desk, from: from),
  ),
);

class _AddClientScreenState extends State<AddClientScreen> {
  // Counted once, as the web's openCustomerModal: the working days and tomorrow as they were when it opened
  late final ClientForm _f = widget.desk.view.blankCustomerForm();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _address = TextEditingController();
  final _price = TextEditingController();
  final _name2 = TextEditingController();
  final _email2 = TextEditingController();
  final _problem = GlobalKey();
  bool _more = false;
  bool _saving = false;

  /// The web keeps its warning until the form closes
  bool _existing = false;
  String _error = '';
  ClientDone? _done;

  @override
  void dispose() {
    for (final c in [_name, _phone, _email, _address, _price, _name2, _email2]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickDate(DeskView v) async {
    final picked = await pickVisitDate(context, v, _f.oneOffDate, v.t('desk.dateLabel'));
    if (picked == null || !mounted) return;
    setState(() => _f.oneOffDate = picked);
  }

  Future<void> _save() async {
    if (_saving) return;
    _f
      ..name = _name.text
      ..phone = _phone.text
      ..email = _email.text
      ..address = _address.text
      ..price = _price.text
      ..contact2Name = _name2.text
      ..contact2Email = _email2.text;
    setState(() {
      _saving = true;
      _error = '';
    });
    final r = await widget.desk.addClient(_f);
    if (!mounted) return;
    setState(() {
      _saving = false;
      _done = r.done;
      _error = r.error;
      _existing = _existing || r.existing;
    });
    // The form is longer than a phone screen: a failure is brought into view, as the web's scrollIntoView
    if (r.done == null && (r.error.isNotEmpty || r.existing)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final at = _problem.currentContext;
        if (at != null && at.mounted) {
          Scrollable.ensureVisible(at, alignment: 0.5, duration: const Duration(milliseconds: 250));
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) =>
      ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final v = widget.desk.view;
    final done = _done;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return PopScope(
      // The way back waits for the answer, as the web's back button is disabled while it saves
      canPop: !_saving,
      child: Scaffold(
        body: Stack(
          children: [
            SafeArea(
              bottom: false,
              child: Column(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, done != null ? 24 + bottom : 24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          PBack(label: v.clientBack(widget.from)),
                          const SizedBox(height: 8),
                          Semantics(
                            header: true,
                            // The web moves focus to the title once the client is in; a screen reader hears it here
                            liveRegion: done != null,
                            child: PTitle(done != null ? t('desk.addedTitle', {'name': done.name}) : t('desk.addClientTitle')),
                          ),
                          const SizedBox(height: 24),
                          if (done != null) ..._doneView(t, done) else ..._form(t, v),
                        ],
                      ),
                    ),
                  ),
                  if (done == null)
                    // Always in reach, as the web's sticky bottom button: the form runs past the screen
                    Padding(
                      padding: EdgeInsets.fromLTRB(pageSide, 12, pageSide, 20 + bottom),
                      child: PGo(
                        label: _saving ? t('desk.adding') : t('desk.addClientTitle'),
                        // Another action running would make the add answer nothing: it waits for its end
                        onPressed: _saving || widget.desk.busyId.isNotEmpty ? null : _save,
                      ),
                    ),
                ],
              ),
            ),
            // „Kopeeri“ answers here: the dock's own toast is under this screen
            if (widget.desk.toast.isNotEmpty)
              Positioned(
                left: 24,
                right: 24,
                // Above the sticky button while the form shows, as the dock's toast clears its bar
                bottom: (done == null ? 96 : 24) + bottom,
                child: IgnorePointer(child: Center(child: Toast(widget.desk.toast))),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _doneView(Tr t, ClientDone done) => [
    if (done.when.isNotEmpty) ...[
      Text(t('desk.addedWhen', {'when': done.when}), style: sans(16)),
      const SizedBox(height: 20),
    ],
    Text(
      done.unsure
          ? t('app.clientAddedUnsure')
          : (done.welcomeSent ? t('desk.addedMail', {'email': done.email}) : t('desk.addedNoMail')),
      style: sans(16, color: C.muted),
    ),
    if (done.missed) ...[const SizedBox(height: 20), Text(t('desk.addedMissed'), style: sans(16, color: C.muted))],
    if (done.inviteUrl.isNotEmpty) ...[
      const SizedBox(height: 20),
      Eyebrow(t('desk.appLink')),
      const SizedBox(height: 8),
      LinkSheet(state: widget.state, desk: widget.desk, url: done.inviteUrl),
    ],
    const SizedBox(height: 20),
    PGo(label: t('desk.doneClose'), onPressed: () => Navigator.of(context).maybePop()),
  ];

  List<Widget> _form(Tr t, DeskView v) {
    final f = _f;
    final lock = _saving;
    void pick(VoidCallback set) => setState(set);
    Widget pills(List<(Object, String)> options, Object chosen, void Function(Object) choose) => Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final o in options)
          PPill(label: o.$2, on: o.$1 == chosen, onTap: lock ? null : () => pick(() => choose(o.$1))),
      ],
    );
    final firstVisit = v.firstVisitLine(f);
    return [
      Labelled(
        label: t('desk.nameReq'),
        child: PField(
          controller: _name,
          hint: t('desk.namePh'),
          label: t('desk.nameReq'),
          maxLength: 200,
          autofillHints: const [AutofillHints.name],
          textCapitalization: TextCapitalization.words,
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.phoneLabel'),
        child: PField(
          controller: _phone,
          hint: t('desk.phonePh'),
          label: t('desk.phoneLabel'),
          maxLength: 40,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumber],
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.emailReq'),
        child: PField(
          controller: _email,
          hint: t('desk.emailPh'),
          label: t('desk.emailReq'),
          maxLength: 200,
          // The warning is about that e-mail: another one is checked anew, as 4a's „Salvesta siiski“
          onChanged: (_) {
            if (_existing) {
              setState(() {
                _existing = false;
                _f.force = false;
              });
            }
          },
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
        ),
      ),
      if (f.lang.isNotEmpty) ...[
        const SizedBox(height: 20),
        Eyebrow(t('desk.clientLangLabel')),
        const SizedBox(height: 10),
        pills([for (final l in languages) (l.code, l.name)], f.lang, (code) => f.lang = code as String),
      ],
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.addressReq'),
        child: PField(
          controller: _address,
          hint: t('desk.addressPh'),
          label: t('desk.addressReq'),
          maxLength: 500,
          keyboardType: TextInputType.streetAddress,
          autofillHints: const [AutofillHints.fullStreetAddress],
          textCapitalization: TextCapitalization.sentences,
        ),
      ),
      const SizedBox(height: 20),
      Eyebrow(t('desk.rhythmLabel')),
      const SizedBox(height: 10),
      // .p-seg in a two-column grid: the cells of a row are as tall as the taller one
      for (var i = 0; i < v.rhythmChoices.length; i += 2) ...[
        if (i > 0) const SizedBox(height: 8),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final r in v.rhythmChoices.skip(i).take(2)) ...[
                if (r != v.rhythmChoices[i]) const SizedBox(width: 8),
                Expanded(
                  child: PChoice(
                    on: f.frequency == r.$1,
                    label: t(r.$2),
                    onTap: lock ? null : () => pick(() => f.frequency = r.$1),
                    builder: (fg) => Text(
                      t(r.$2),
                      style: sans(15, color: fg, height: 1.2),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
              ],
              if (i + 1 >= v.rhythmChoices.length) ...[const SizedBox(width: 8), const Expanded(child: SizedBox())],
            ],
          ),
        ),
      ],
      const SizedBox(height: 20),
      Eyebrow(t('desk.sizeLabel')),
      const SizedBox(height: 10),
      pills([for (final s in v.sizeChoices) (s.$1, t(s.$2))], f.size, (id) => f.size = id as String),
      if (v.shownDay(f)) ...[
        const SizedBox(height: 20),
        Eyebrow(t('desk.dayLabel')),
        const SizedBox(height: 10),
        pills([for (final d in v.weekdayChoices) (d.$1, d.$2)], f.weekday, (n) => f.weekday = n as int),
      ],
      if (v.shownDate(f)) ...[
        const SizedBox(height: 20),
        Labelled(
          label: t('desk.dateLabel'),
          child: PSelect(
            label: t('desk.dateLabel'),
            value: formatRecord(f.oneOffDate, v.lang, year: 'auto', now: v.now, zone: v.zone, country: v.country),
            onTap: lock ? null : () => _pickDate(v),
          ),
        ),
      ],
      if (v.shownTime(f)) ...[
        const SizedBox(height: 20),
        Eyebrow(t('desk.timeLabel')),
        const SizedBox(height: 10),
        pills([for (final h in v.hourChoices) (h, v.clock(h))], f.time, (h) => f.time = h as String),
        const SizedBox(height: 20),
        Labelled(
          label: t('desk.visitPriceOpt'),
          // The server keeps 40 characters of the price (haldus.html maxlength)
          child: PField(
            controller: _price,
            hint: v.sumShort(6500),
            label: t('desk.visitPriceOpt'),
            maxLength: 40,
          ),
        ),
        // The web's line keeps pb-2 under it
        if (firstVisit.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text(firstVisit, style: sans(14, color: C.muted)),
          const SizedBox(height: 8),
        ],
      ],
      const SizedBox(height: 24),
      // The optional details stay folded, so adding a client takes 15 seconds
      PLink(
        label: _more ? t('desk.lessOptions') : t('desk.moreOptions'),
        onPressed: () => setState(() => _more = !_more),
      ),
      if (_more) ...[
        const SizedBox(height: 16),
        const Divider(height: 1, thickness: 1, color: C.line),
        const SizedBox(height: 16),
        if (!f.showContact2)
          PLink(label: t('desk.addFamilyMember'), onPressed: lock ? null : () => pick(() => f.showContact2 = true))
        else ...[
          Row(
            children: [
              Expanded(child: Eyebrow(t('desk.familyMemberTitle'))),
              PLink(
                label: t('desk.remove'),
                onPressed: lock
                    ? null
                    : () => pick(() {
                        f.showContact2 = false;
                        _name2.clear();
                        _email2.clear();
                      }),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Labelled(
            label: t('desk.nameLabel'),
            child: PField(
              controller: _name2,
              label: t('desk.nameLabel'),
              maxLength: 200,
              textCapitalization: TextCapitalization.words,
            ),
          ),
          const SizedBox(height: 16),
          Labelled(
            label: t('desk.emailLabel'),
            child: PField(
              controller: _email2,
              label: t('desk.emailLabel'),
              maxLength: 200,
              keyboardType: TextInputType.emailAddress,
            ),
          ),
        ],
        if (v.servicesShown) ...[
          const SizedBox(height: 20),
          Eyebrow(t('desk.whatLabel')),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final s in v.offerServices)
                PPill(
                  label: s.$2,
                  on: f.services.contains(s.$1),
                  onTap: lock ? null : () => pick(() => v.toggleService(f, s.$1)),
                ),
            ],
          ),
        ],
      ],
      if (_existing || _error.isNotEmpty)
        Column(
          key: _problem,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_existing) ...[
              const SizedBox(height: 20),
              PSheet(
                padding: const EdgeInsets.all(16),
                child: Semantics(
                  liveRegion: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(t('desk.clientExists'), style: sans(14)),
                      const SizedBox(height: 8),
                      PCheck(
                        label: t('desk.forceNew'),
                        value: f.force,
                        onChanged: (on) => setState(() => f.force = on),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            if (_error.isNotEmpty) ...[const SizedBox(height: 20), ErrLine(_error)],
          ],
        ),
    ];
  }
}
