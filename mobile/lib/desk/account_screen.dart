import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'account.dart';
import 'calendar.dart' show Calendar;
import 'confirm_screen.dart' show FieldPair, Labelled;
import 'delete_screen.dart';
import 'desk_state.dart';
import 'home_parts.dart' show AwayForm;
import 'money_screen.dart';
import 'visit_form_screen.dart' show pickVisitDate;

/// Konto's screens (haldus.html 597–648, 709–790): Teenused ja hinnad, Tööaeg, Puhkus või eemalolek and Minu andmed.
/// Each form is filled from what is saved when it opens, and a load does not touch it; leaving it drops the draft, as
/// the web's decision 8 (3443). Kuu kokkuvõte, Pakett and Kutsu kolleeg are in money_screen.dart (osa 5c), Kustuta
/// konto in delete_screen.dart (5d).
enum AccountPart { services, work, away, profile, month, plan, colleague, delete }

void openAccountPart(BuildContext context, AppState state, DeskState desk, AccountPart part) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (part) {
        AccountPart.services => ServicesScreen(state: state, desk: desk),
        AccountPart.work => WorkScreen(state: state, desk: desk),
        AccountPart.away => MyAwayScreen(state: state, desk: desk),
        AccountPart.profile => ProfileScreen(state: state, desk: desk),
        AccountPart.month => MonthScreen(state: state, desk: desk),
        AccountPart.plan => PlanScreen(state: state, desk: desk),
        AccountPart.colleague => ColleagueScreen(state: state, desk: desk),
        AccountPart.delete => DeleteScreen(state: state, desk: desk),
      },
    ),
  );
}

/// The page they stand on: back to Konto, the title, the fields, and the toast over it. The way back waits while an
/// action runs, as the web's buttons do.
class AccountPage extends StatelessWidget {
  const AccountPage(
      {super.key, required this.state, required this.desk, required this.title, required this.children, this.bar, this.head, this.back = true});
  final AppState state;
  final DeskState desk;
  final String title;

  /// „‹ Konto“: the signup's price step opens over Tööd, not from Konto, and has none (haldus.html:599)
  final bool back;

  /// In place of the title: Kuu kokkuvõte's arrows and month
  final Widget? head;
  final List<Widget> children;

  /// The web's .p-order-bar: the button stays under the thumb below a list that runs past the screen
  final Widget? bar;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return PopScope(
      canPop: desk.busyId.isEmpty,
      child: Scaffold(
        body: Stack(fit: StackFit.expand, children: [
          SafeArea(
            bottom: false,
            // Stretched: a page with no full-width row (Pakett with no invoices) stands at its edge, not in the middle
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(pageSide, 16, pageSide, bar == null ? 40 + bottom : 24),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (back) PBack(label: state.t('desk.tabAccount')),
                    const SizedBox(height: 8),
                    head ?? Semantics(header: true, child: PTitle(title)),
                    ...children,
                  ]),
                ),
              ),
              if (bar case final bar?) Padding(padding: EdgeInsets.fromLTRB(pageSide, 12, pageSide, 20 + bottom), child: bar),
            ]),
          ),
          // Above the bar, as Lisa klient's toast clears its button
          if (desk.toast.isNotEmpty)
            Positioned(left: 24, right: 24, bottom: (bar == null ? 24 : 96) + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
        ]),
      ),
    );
  }
}

/// Runs a save through DeskState and keeps its error line
mixin _Press<T extends StatefulWidget> on State<T> {
  String error = '';

  Future<String?> press(Future<String?> Function() call) async {
    setState(() => error = '');
    final r = await call();
    if (mounted) setState(() => error = r ?? '');
    return r;
  }
}

/// Tööaeg's clock: every half hour from 05:00 to 23:30, and a saved time between them too. The web's time field takes
/// any minute; a list keeps the screen to taps.
List<String> workTimes(String now) {
  final list = [for (var i = 10; i < 48; i++) '${(i ~/ 2).toString().padLeft(2, '0')}:${i.isOdd ? '30' : '00'}'];
  return list.contains(now) ? list : ([...list, now]..sort());
}

/// Tööaeg (haldus.html:710–735): the days, the hours, how many homes a day, how many days ahead and the districts and
/// price line. Saved, it stays open with „Salvestatud“, as the web.
class WorkScreen extends StatefulWidget {
  const WorkScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<WorkScreen> createState() => _WorkScreenState();
}

class _WorkScreenState extends State<WorkScreen> with _Press {
  late final AvailForm _f = widget.desk.view.savedWork;
  late final _districts = TextEditingController(text: _f.districtsText);
  late final _priceNote = TextEditingController(text: _f.priceNote);

  @override
  void dispose() {
    _districts.dispose();
    _priceNote.dispose();
    super.dispose();
  }

  Future<void> _pick<T>(String title, List<T> options, T selected, void Function(T) set, {String Function(T)? label}) async {
    final picked = await pickFromList<T>(context, title: title, options: options, selected: selected, label: label ?? (x) => '$x');
    if (picked != null && mounted) setState(() => set(picked));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final free = desk.busyId.isEmpty;
    return AccountPage(state: widget.state, desk: desk, title: t('desk.workTitle'), children: [
      const SizedBox(height: 8),
      Text(t('desk.workLead'), style: Txt.lead),
      const SizedBox(height: 24),
      Eyebrow(t('desk.workDaysLabel')),
      const SizedBox(height: 10),
      // One row of seven, as the resident's calendar: the days read as a week
      Row(children: [
        for (final d in desk.view.weekdayChoices) ...[
          if (d.n > 1) const SizedBox(width: 4),
          Expanded(
            child: PChoice(
              on: _f.days.contains(d.n),
              label: d.long,
              height: 46.75,
              radius: 12,
              onTap: free ? () => setState(() => _f.toggleDay(d.n)) : null,
              // .p-day-sm b: 0.9375rem
              builder: (fg) => Text(d.label, style: sans(15, color: fg)),
            ),
          ),
        ],
      ]),
      const SizedBox(height: 20),
      Eyebrow(t('desk.hoursLabel')),
      const SizedBox(height: 8),
      FieldPair(
        left: PSelect(
          label: t('desk.hoursFrom'),
          value: widget.desk.view.clock(_f.start),
          onTap: free ? () => _pick(t('desk.hoursFrom'), workTimes(_f.start), _f.start, (x) => _f.start = x, label: widget.desk.view.clock) : null,
        ),
        right: PSelect(
          label: t('desk.hoursTo'),
          value: widget.desk.view.clock(_f.end),
          onTap: free ? () => _pick(t('desk.hoursTo'), workTimes(_f.end), _f.end, (x) => _f.end = x, label: widget.desk.view.clock) : null,
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.maxPerDayLabel'),
        child: PSelect(
          label: t('desk.maxPerDayLabel'),
          value: '${_f.maxPerDay}',
          onTap: free ? () => _pick(t('desk.maxPerDayLabel'), [for (var n = 1; n <= 12; n++) n], _f.maxPerDay, (x) => _f.maxPerDay = x) : null,
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.leadLabel'),
        child: PSelect(
          label: t('desk.leadLabel'),
          value: '${_f.leadDays}',
          onTap: free ? () => _pick(t('desk.leadLabel'), [for (var n = 0; n <= 60; n++) n], _f.leadDays, (x) => _f.leadDays = x) : null,
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.districtsLabel'),
        child: PField(
          controller: _districts,
          label: t('desk.districtsLabel'),
          hint: t('desk.districtsPh'),
          textCapitalization: TextCapitalization.words,
          onChanged: (s) => _f.districtsText = s,
        ),
      ),
      const SizedBox(height: 20),
      Labelled(
        label: t('desk.priceNoteLabel'),
        // The server keeps 240 characters of it, as the web's maxlength
        child: PField(
          controller: _priceNote,
          label: t('desk.priceNoteLabel'),
          hint: widget.desk.view.priceNotePh,
          maxLength: 240,
          onChanged: (s) => _f.priceNote = s,
        ),
      ),
      if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
      const SizedBox(height: 24),
      PGo(
        label: desk.busyId == 'work me' ? t('desk.savingProfile') : t('desk.save'),
        onPressed: free ? () => press(() => desk.saveWork(_f)) : null,
      ),
    ]);
  }
}

/// Puhkus või eemalolek (haldus.html:739–763): her own periods, each with „Eemalda“ and no question as the web, then the
/// two days and „Märgi eemalolek“. The line under it says what saving did, as the web's role="status" line.
class MyAwayScreen extends StatefulWidget {
  const MyAwayScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<MyAwayScreen> createState() => _MyAwayScreenState();
}

class _MyAwayScreenState extends State<MyAwayScreen> with _Press {
  final _f = AwayForm();

  /// The line under the form after a save, as the web's role="status" line
  String _said = '';

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final free = desk.busyId.isEmpty;
    final periods = v.myAwayPeriods;
    String day(String d) => d.isEmpty ? '' : formatRecord(d, widget.state.lang, year: 'auto', now: v.now, zone: v.zone, country: v.country);
    Future<void> pick(String date, void Function(String) set, {bool future = false, String? from}) async {
      final picked = await pickVisitDate(context, v, date, t(from == null ? 'desk.awayFrom' : 'desk.awayTo'), future: future, from: from);
      if (picked != null && mounted) setState(() => set(picked));
    }

    // The end's calendar starts at the start, or today
    final start = _f.from.isEmpty ? v.todayStr : _f.from;
    return AccountPage(state: widget.state, desk: desk, title: t('desk.awayTitle'), children: [
      const SizedBox(height: 8),
      Text(t('desk.awayBody'), style: Txt.lead),
      if (periods.isNotEmpty) ...[
        const SizedBox(height: 20),
        PRows(children: [
          for (final p in periods)
            Padding(
              key: ValueKey(p['id']),
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
              child: Row(children: [
                Expanded(child: Text(v.awayLine(p), style: sans(16))),
                const SizedBox(width: 16),
                PLink(
                  label: desk.busyId == 'myaway:${p['id']} me' ? t('desk.removing') : t('desk.remove'),
                  onPressed: free
                      ? () async {
                          final r = await desk.removeMyAway(p);
                          if (!mounted) return;
                          if (r == null) {
                            setState(() => _said = '');
                          } else if (r.isNotEmpty) {
                            // A failed removal is a toast, as the web's removeProviderAway: the error line is the form's
                            desk.say(r);
                          }
                        }
                      : null,
                ),
              ]),
            ),
        ]),
      ],
      const SizedBox(height: 24),
      FieldPair(
        texts: (_f.from.isEmpty ? t('app.pickDate') : day(_f.from), _f.to.isEmpty ? t('app.pickDate') : day(_f.to)),
        left: Labelled(
          label: t('desk.awayFrom'),
          // An end before the new start empties: the phone's calendar cannot clear it as the web's field can
          child: PSelect(
            label: t('desk.awayFrom'),
            value: day(_f.from),
            hint: t('app.pickDate'),
            onTap: free
                ? () => pick(start, (d) {
                      _f.from = d;
                      if (_f.to.isNotEmpty && _f.to.compareTo(d) < 0) _f.to = '';
                    }, future: true)
                : null,
          ),
        ),
        right: Labelled(
          label: t('desk.awayTo'),
          child: PSelect(
            label: t('desk.awayTo'),
            value: day(_f.to),
            hint: t('app.pickDate'),
            onTap: free ? () => pick(_f.to.isEmpty ? start : _f.to, (d) => _f.to = d, from: start) : null,
          ),
        ),
      ),
      if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
      if (_said.isNotEmpty) ...[const SizedBox(height: 16), Semantics(liveRegion: true, child: Text(_said, style: Txt.small))],
      const SizedBox(height: 24),
      // Both days, as the web's two required fields
      PGo(
        label: desk.busyId == 'myaway:add me' ? t('desk.saving') : t('desk.awaySave'),
        onPressed: free && _f.from.isNotEmpty && _f.to.isNotEmpty
            ? () async {
                setState(() => _said = '');
                if (await press(() => desk.addMyAway(_f)) == null && mounted) setState(() => _said = desk.myAwaySaid);
              }
            : null,
      ),
    ]);
  }
}

/// Minu andmed (haldus.html:767–790): name, company, phone, area, the notifications' e-mail and the trades, then the
/// sign-in e-mail. Saved, it stays open with „Salvestatud“, as the web.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.state, required this.desk});
  final AppState state;
  final DeskState desk;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> with _Press {
  late final ProfileForm _f = ProfileForm.from(widget.desk.view.provider);
  late final _name = TextEditingController(text: _f.name);
  late final _company = TextEditingController(text: _f.businessName);
  late final _phone = TextEditingController(text: _f.phone);
  late final _city = TextEditingController(text: _f.city);
  late final _notify = TextEditingController(text: _f.notifyEmail);

  @override
  void dispose() {
    for (final c in [_name, _company, _phone, _city, _notify]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final free = desk.busyId.isEmpty;
    Widget field(String label, TextEditingController c, void Function(String) set,
            {String? hint, TextInputType? keyboard, Iterable<String>? autofill, TextCapitalization caps = TextCapitalization.none}) =>
        Labelled(
          label: label,
          child: PField(controller: c, label: label, hint: hint, keyboardType: keyboard, autofillHints: autofill, textCapitalization: caps, onChanged: set),
        );
    return AccountPage(state: widget.state, desk: desk, title: t('desk.myDetails'), children: [
      const SizedBox(height: 24),
      field(t('desk.nameLabel'), _name, (s) => _f.name = s, autofill: const [AutofillHints.name], caps: TextCapitalization.words),
      const SizedBox(height: 20),
      field(t('desk.companyLabel'), _company, (s) => _f.businessName = s, autofill: const [AutofillHints.organizationName], caps: TextCapitalization.sentences),
      const SizedBox(height: 20),
      field(t('desk.phoneLabel'), _phone, (s) => _f.phone = s, keyboard: TextInputType.phone, autofill: const [AutofillHints.telephoneNumber]),
      const SizedBox(height: 20),
      field(t('desk.areaLabel'), _city, (s) => _f.city = s, hint: t('desk.areaPh'), caps: TextCapitalization.words),
      const SizedBox(height: 20),
      field(t('desk.notifyEmail'), _notify, (s) => _f.notifyEmail = s, keyboard: TextInputType.emailAddress, autofill: const [AutofillHints.email]),
      const SizedBox(height: 20),
      Eyebrow(t('desk.offerLabel')),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final (id, key) in editableServices)
          PPill(label: t(key), on: _f.services.contains(id), onTap: free ? () => setState(() => _f.toggle(id)) : null),
      ]),
      const SizedBox(height: 20),
      Text(t('desk.loginEmailNote', {'email': '${desk.view.provider?['email'] ?? ''}'}), style: Txt.small.copyWith(color: C.muted)),
      if (error.isNotEmpty) ...[const SizedBox(height: 16), ErrLine(error)],
      const SizedBox(height: 24),
      PGo(
        label: desk.busyId == 'profile me' ? t('desk.savingProfile') : t('desk.save'),
        onPressed: free ? () => press(() => desk.saveProfile(_f)) : null,
      ),
    ]);
  }
}

/// Teenused ja hinnad (haldus.html:597–648, osa 5b): the catalogue rows she offers, each with its price or „Hinnas
/// sees“, her own services, and „+ Lisa teenus“ with its choice. Saved, it stays open with „Salvestatud“, as Tööaeg.
class ServicesScreen extends StatefulWidget {
  const ServicesScreen({super.key, required this.state, required this.desk, this.pricing = false});
  final AppState state;
  final DeskState desk;

  /// Pane hinnad paika, the signup's price step (haldus.html pricingStep, plan osa 5e): „Valmis“ saves and closes
  /// without „Salvestatud“, „Jäta vahele“ and the phone's back close it unsaved
  final bool pricing;

  @override
  State<ServicesScreen> createState() => _ServicesScreenState();
}

class _ServicesScreenState extends State<ServicesScreen> with _Press {
  late final AvailForm _f = widget.desk.view.savedWork;
  final _fields = <String, TextEditingController>{};
  final _focus = <String, FocusNode>{};
  bool _picker = false;

  /// A field's controller by what it holds („price:windows“, „name:own-ab12cd34“), filled once from the form
  TextEditingController _field(String key, Object? text) => _fields.putIfAbsent(key, () => TextEditingController(text: text is String ? text : ''));

  @override
  void dispose() {
    for (final c in _fields.values) {
      c.dispose();
    }
    for (final f in _focus.values) {
      f.dispose();
    }
    super.dispose();
  }

  /// addOwnService: the empty row, and the cursor in its name, as the web's $nextTick focus
  void _addOwn() {
    final row = _f.addOwn();
    final node = _focus.putIfAbsent('${row['id']}', FocusNode.new);
    setState(() => _picker = false);
    WidgetsBinding.instance.addPostFrameCallback((_) => node.requestFocus());
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final v = desk.view;
    final free = desk.busyId.isEmpty;
    final offered = v.offeredRows(_f);
    final addable = v.addableRows(_f);
    final included = sans(16, color: C.muted);
    return AccountPage(
        state: widget.state,
        desk: desk,
        title: t(widget.pricing ? 'desk.pricingTitle' : 'desk.servicesTitle'),
        back: !widget.pricing,
        bar: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (error.isNotEmpty) ...[ErrLine(error), const SizedBox(height: 12)],
          PGo(
            label: desk.busyId == 'services me' ? t('desk.savingProfile') : t(widget.pricing ? 'desk.doneClose' : 'desk.save'),
            // The fields rest while it saves: the keyboard closes now, once, as the web's button blurs the field
            onPressed: free
                ? () async {
                    FocusManager.instance.primaryFocus?.unfocus();
                    final r = await press(() => desk.saveServices(_f, say: !widget.pricing));
                    if (widget.pricing && r == null && mounted) Navigator.of(this.context).pop();
                  }
                : null,
          ),
          if (widget.pricing) ...[
            const SizedBox(height: 4),
            // .p-order-bar.is-stack.text-center: under the button, in the middle
            Center(child: PLink(label: t('desk.skipStep'), onPressed: free ? () => Navigator.of(context).pop() : null)),
          ],
        ]),
        children: [
      const SizedBox(height: 8),
      Text(t('desk.servicesLead'), style: Txt.lead),
      if (offered.isNotEmpty) ...[
        const SizedBox(height: 20),
        PRows(children: [
          for (final ex in offered)
            _ServiceLine(
              key: ValueKey('ex:${ex['id']}'),
              name: Text(v.svcName(ex), style: sans(16)),
              words: v.svcName(ex),
              included: !includable(ex['id'])
                  ? null
                  : PCheck(
                      label: t('desk.includedPrice'),
                      semanticLabel: '${v.svcName(ex)}: ${t('desk.includedPrice')}',
                      style: included,
                      value: _f.includedExtras.contains(ex['id']),
                      enabled: free,
                      onChanged: (_) => setState(() => _f.toggleIncluded('${ex['id']}')),
                    ),
              price: _f.includedExtras.contains(ex['id'])
                  ? null
                  : _PriceIn(
                      controller: _field('price:${ex['id']}', _f.extraPrices[ex['id']]),
                      hint: v.svcSumHint(ex),
                      label: '${v.svcName(ex)} ${t('desk.priceLabel')}',
                      free: free,
                      onChanged: (s) => _f.extraPrices['${ex['id']}'] = s,
                    ),
              removeLabel: t('desk.removeService', {'name': v.svcName(ex)}),
              onRemove: free ? () => setState(() => _f.toggleExtra('${ex['id']}')) : null,
            ),
        ]),
      ],
      if (_f.ownServices.isNotEmpty) ...[
        const SizedBox(height: 12),
        // Keyed: the catalogue block above comes and goes (its last row removed, a row chosen in the picker, which
        // closes it), and this block is found again, so a name being typed keeps its keyboard
        PRows(key: const ValueKey('own'), children: [
          for (final own in _f.ownServices)
            Builder(key: ValueKey('own:${own['id']}'), builder: (context) {
              final id = '${own['id']}';
              final named = '${own['name'] ?? ''}'.isEmpty ? t('desk.ownServicePh') : '${own['name']}';
              return _ServiceLine(
                // A field does not break its words: only „Hinnas sees“ beside it is measured
                words: '',
                name: Semantics(
                  label: t('desk.ownServicePh'),
                  child: TextField(
                    controller: _field('name:$id', own['name']),
                    focusNode: _focus.putIfAbsent(id, FocusNode.new),
                    readOnly: !free,
                    maxLength: 60,
                    textCapitalization: TextCapitalization.sentences,
                    style: sans(16),
                    onChanged: (s) => setState(() => own['name'] = s),
                    decoration: InputDecoration(
                      hintText: t('desk.ownServicePh'),
                      hintMaxLines: 2,
                      hintStyle: sans(16, color: C.muted),
                      counterText: '',
                      isDense: true,
                      contentPadding: EdgeInsets.zero,
                      border: InputBorder.none,
                    ),
                  ),
                ),
                included: PCheck(
                  label: t('desk.includedPrice'),
                  semanticLabel: '$named: ${t('desk.includedPrice')}',
                  style: included,
                  value: own['included'] == true,
                  enabled: free,
                  onChanged: (on) => setState(() => own['included'] = on),
                ),
                price: own['included'] == true
                    ? null
                    : _PriceIn(
                        controller: _field('price:$id', own['price']),
                        hint: v.sumShort(2000),
                        label: '$named ${t('desk.priceLabel')}',
                        free: free,
                        onChanged: (s) => own['price'] = s,
                      ),
                removeLabel: t('desk.removeService', {'name': named}),
                onRemove: free ? () => setState(() => _f.ownServices = [for (final o in _f.ownServices) if (o['id'] != id) o]) : null,
              );
            }),
        ]),
      ],
      if (offered.isEmpty && _f.ownServices.isEmpty) ...[
        const SizedBox(height: 20),
        Text(t('desk.servicesEmpty'), style: sans(14, color: C.muted)),
      ],
      const SizedBox(height: 12),
      SizedBox(
        width: double.infinity,
        child: PGo2(label: '+ ${t('desk.addService')}', onPressed: free ? () => setState(() => _picker = !_picker) : null),
      ),
      if (_picker) ...[
        const SizedBox(height: 8),
        PRows(children: [
          PRow(name: t('desk.ownServiceRow'), side: t('desk.ownServiceHint'), onTap: free ? _addOwn : null),
          for (final ex in addable)
            PRow(
              name: v.svcName(ex),
              side: v.svcHint(ex),
              onTap: free
                  ? () => setState(() {
                        _f.toggleExtra('${ex['id']}');
                        _picker = false;
                      })
                  : null,
            ),
        ]),
      ],
    ]);
  }
}

/// .p-line.h-pad of Teenused ja hinnad: the name with „Hinnas sees“ under it, the price field and the cross. Where the
/// longest word of the name or of „Hinnas sees“ does not fit beside the field (a 320–390 px phone, Russian and Spanish),
/// the field goes on its own line under them and the cross stays beside the name: words stay whole, as Konto's rows
/// (osa 5a). The web lets such a word run under its field.
class _ServiceLine extends StatelessWidget {
  const _ServiceLine({
    super.key,
    required this.name,
    required this.words,
    required this.included,
    required this.price,
    required this.removeLabel,
    required this.onRemove,
  });
  final Widget name;

  /// The name as drawn, measured for its longest word; empty for an own service's field
  final String words;
  final PCheck? included;
  final Widget? price;
  final String removeLabel;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        child: LayoutBuilder(builder: (context, box) {
          // In the style Text draws: the inherited one with the row's own and the phone's bold text on top
          final scaler = MediaQuery.textScalerOf(context);
          final bold = MediaQuery.boldTextOf(context) ? const TextStyle(fontWeight: FontWeight.bold) : null;
          TextStyle drawn(TextStyle own) => DefaultTextStyle.of(context).style.merge(own).merge(bold);
          final check = included;
          final need = math.max(
            words.isEmpty ? 0.0 : longestWord(words, drawn(sans(16)), scaler),
            check == null ? 0.0 : PCheck.labelInset + longestWord(check.label, drawn(check.style ?? sans(14)), scaler),
          );
          // Beside the field the name keeps what the field, the cross (44) and two 12 px gaps leave
          final below = price != null && need > box.maxWidth - _PriceIn.widthIn(context) - 44 - 24;
          final top = Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [name, ?included])),
            if (price != null && !below) ...[const SizedBox(width: 12), price!],
            const SizedBox(width: 12),
            _cross(),
          ]);
          // One shape either way: a box ticked on a narrow line keeps the name's field, and its keyboard, in place
          return Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            top,
            // Under the name, where the field stands beside it: left of the cross and its gap
            if (below) ...[const SizedBox(height: 4), Padding(padding: const EdgeInsets.only(right: 56), child: price!)],
          ]);
        }),
      );

  Widget _cross() => Semantics(
            button: true,
            label: removeLabel,
            enabled: onRemove != null,
            excludeSemantics: true,
            onTap: onRemove,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onRemove,
              child: const SizedBox(width: 44, height: 44, child: Center(child: Icon24(Icons24.cross, color: C.muted))),
            ),
          );
}

/// .h-price-in: 6.5 rem wide, 2.75 rem tall, the price on the right; the server keeps 40 characters of it. In the phone's
/// larger text the room for the sum grows with it, so „25 €/h“ stays whole.
class _PriceIn extends StatelessWidget {
  const _PriceIn({required this.controller, required this.hint, required this.label, required this.free, required this.onChanged});
  final TextEditingController controller;
  final String hint;
  final String label;

  /// False while the save runs: what is typed then would not be in it
  final bool free;
  final ValueChanged<String> onChanged;

  static double widthIn(BuildContext context) => 28 + 76 * math.max(1, MediaQuery.textScalerOf(context).scale(16) / (16 * PortalScale.factor));

  static final _border = OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: C.lineStrong));

  @override
  Widget build(BuildContext context) => SizedBox(
        width: widthIn(context),
        child: Semantics(
          label: label,
          child: TextField(
            controller: controller,
            onChanged: onChanged,
            readOnly: !free,
            maxLength: 40,
            textAlign: TextAlign.right,
            style: sans(16),
            decoration: InputDecoration(
              hintText: hint,
              hintStyle: sans(16, color: C.muted),
              counterText: '',
              filled: true,
              fillColor: C.paper,
              // 44 px, and taller with the phone's text size, as the web's 2.75 rem
              isDense: true,
              constraints: const BoxConstraints(minHeight: 44),
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              border: _border,
              enabledBorder: _border,
              focusedBorder: _border,
            ),
          ),
        ),
      );
}
