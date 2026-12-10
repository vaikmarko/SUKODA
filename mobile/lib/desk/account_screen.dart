import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../dates.dart';
import '../theme.dart';
import '../widgets.dart';
import 'account.dart';
import 'confirm_screen.dart' show FieldPair, Labelled;
import 'desk_state.dart';
import 'home_parts.dart' show AwayForm;
import 'visit_form_screen.dart' show pickVisitDate;

/// Konto's screens (haldus.html 709–790): Tööaeg, Puhkus või eemalolek and Minu andmed. Each form is filled from what
/// is saved when it opens, and a load does not touch it; leaving it drops the draft, as the web's decision 8 (3443).
enum AccountPart { work, away, profile }

void openAccountPart(BuildContext context, AppState state, DeskState desk, AccountPart part) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => switch (part) {
        AccountPart.work => WorkScreen(state: state, desk: desk),
        AccountPart.away => MyAwayScreen(state: state, desk: desk),
        AccountPart.profile => ProfileScreen(state: state, desk: desk),
      },
    ),
  );
}

/// The page they stand on: back to Konto, the title, the fields, and the toast over it. The way back waits while an
/// action runs, as the web's buttons do.
class _AccountPage extends StatelessWidget {
  const _AccountPage({required this.state, required this.desk, required this.title, required this.children});
  final AppState state;
  final DeskState desk;
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return PopScope(
      canPop: desk.busyId.isEmpty,
      child: Scaffold(
        body: Stack(fit: StackFit.expand, children: [
          SafeArea(
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(17, 16, 17, 40 + bottom),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                PBack(label: state.t('desk.tabAccount')),
                const SizedBox(height: 8),
                Semantics(header: true, child: Text(title, style: Txt.subTitle)),
                ...children,
              ]),
            ),
          ),
          if (desk.toast.isNotEmpty)
            Positioned(left: 24, right: 24, bottom: 24 + bottom, child: IgnorePointer(child: Center(child: Toast(desk.toast)))),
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

  Future<void> _pick<T>(String title, List<T> options, T selected, void Function(T) set) async {
    final picked = await pickFromList<T>(context, title: title, options: options, selected: selected, label: (x) => '$x');
    if (picked != null && mounted) setState(() => set(picked));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: widget.desk, builder: (context, _) => _build(context));

  Widget _build(BuildContext context) {
    final t = widget.state.t;
    final desk = widget.desk;
    final free = desk.busyId.isEmpty;
    return _AccountPage(state: widget.state, desk: desk, title: t('desk.workTitle'), children: [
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
              builder: (fg) => Text(d.label, style: sans(15, weight: FontWeight.w500, color: fg)),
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
          value: _f.start,
          onTap: free ? () => _pick(t('desk.hoursFrom'), workTimes(_f.start), _f.start, (x) => _f.start = x) : null,
        ),
        right: PSelect(
          label: t('desk.hoursTo'),
          value: _f.end,
          onTap: free ? () => _pick(t('desk.hoursTo'), workTimes(_f.end), _f.end, (x) => _f.end = x) : null,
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
          hint: t('desk.priceNotePh'),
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
    String day(String d) => d.isEmpty ? '' : formatRecord(d, widget.state.lang, year: 'auto', now: v.now, zone: v.zone);
    Future<void> pick(String date, void Function(String) set, {bool future = false, String? from}) async {
      final picked = await pickVisitDate(context, v, date, future: future, from: from);
      if (picked != null && mounted) setState(() => set(picked));
    }

    // The end's calendar starts at the start, or today
    final start = _f.from.isEmpty ? v.todayStr : _f.from;
    return _AccountPage(state: widget.state, desk: desk, title: t('desk.awayTitle'), children: [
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
        left: Labelled(
          label: t('desk.awayFrom'),
          // An end before the new start empties: the phone's calendar cannot clear it as the web's field can
          child: PSelect(
            label: t('desk.awayFrom'),
            value: day(_f.from),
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
    return _AccountPage(state: widget.state, desk: desk, title: t('desk.myDetails'), children: [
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
