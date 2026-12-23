import 'dart:math' as math;

import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'theme.dart';

/// The outline icons of the two web apps (stroke 1.6, 24 × 24), drawn from the same SVG
abstract final class Icons24 {
  static const _open = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" xmlns="http://www.w3.org/2000/svg">';
  static const calendar = '$_open<rect x="4" y="5" width="16" height="15" rx="2"/><path stroke-linecap="round" d="M4 10h16M8 3v4M16 3v4"/></svg>';
  static const wishes = '$_open<path stroke-linecap="round" stroke-linejoin="round" d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/></svg>';
  static const home = '$_open<path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1v-9.5z"/></svg>';
  static const order = '$_open<circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="M12 8v8M8 12h8"/></svg>';
  static const person = '$_open<circle cx="12" cy="8" r="3.5"/><path stroke-linecap="round" d="M4.5 20a7.5 7.5 0 0115 0"/></svg>';
  static const globe = '$_open<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg>';
  static const chevRight = '$_open<path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>';
  static const chevLeft = '$_open<path stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg>';
  static const chevDown = '$_open<path stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg>';
  static const cross = '$_open<path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg>';
  static const minus = '$_open<path stroke-linecap="round" d="M6 12h12"/></svg>';
  static const plus = '$_open<path stroke-linecap="round" d="M6 12h12M12 6v12"/></svg>';
  static const tick =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
}

class Icon24 extends StatelessWidget {
  const Icon24(this.svg, {super.key, this.size = 20, this.color = C.black});
  final String svg;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) =>
      SvgPicture.string(svg, width: size, height: size, theme: SvgTheme(currentColor: color), excludeFromSemantics: true);
}

/// .w-logo
class WLogo extends StatelessWidget {
  const WLogo({super.key});
  @override
  Widget build(BuildContext context) => Text('SUKODA', style: Txt.logo);
}

/// .eyebrow: the one upper-case text of the app
class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key});
  final String text;
  @override
  // Capitals are only drawn, as the web's text-transform: a screen reader gets the word, not „KOOD“ spelled out
  Widget build(BuildContext context) =>
      Text(text.toUpperCase(), style: Txt.eyebrow, semanticsLabel: text, textScaler: pxScaler(context));
}

/// The web's sizes in px (.eyebrow, .p-dock-btn: font-size 11px) do not grow with its 17 px root: PortalScale is left
/// out, the phone's own text size stays
TextScaler pxScaler(BuildContext context) {
  final s = MediaQuery.textScalerOf(context);
  return s is PortalScale ? s.inner : s;
}

/// A button's label as drawn: the sum keeps its „€“, which the web's strings put after a plain space („Maksa 229,50 €“)
String goLabel(String label) => label.replaceAll(' €', '\u00a0€');

/// A grey line of facts as drawn: a sum and a length keep their unit („120 min“), and no line begins with the dot
String factsLine(String line) =>
    goLabel(line).replaceAll(' · ', '\u00a0· ').replaceAllMapped(RegExp(r'(\d) (?=min|мин)'), (m) => '${m[1]}\u00a0');

/// .p-go: the one black button of a screen
class PGo extends StatelessWidget {
  const PGo({super.key, required this.label, this.onPressed, this.small = false, this.wide = true});
  final String label;
  final VoidCallback? onPressed;

  /// .p-go.is-wide, the screen's width; false is the plain .p-go, as wide as its label (Ajad's „Telli koristus“, the
  /// order bar's button beside the price)
  final bool wide;

  /// .p-go.is-sm: beside a .p-go-2.is-sm in a dialog, 48 px, a long Russian label wraps inside
  final bool small;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null;
    return Semantics(
      button: true,
      enabled: enabled,
      child: Opacity(
        opacity: enabled ? 1 : 0.4,
        child: Material(
          color: C.black,
          borderRadius: BorderRadius.circular(small ? 14 : 16),
          child: InkWell(
            borderRadius: BorderRadius.circular(small ? 14 : 16),
            onTap: onPressed,
            child: small
                ? ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 48, minWidth: double.infinity),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      child: Center(child: Text(goLabel(label), style: Txt.go.copyWith(fontSize: 15, height: 1.2), textAlign: TextAlign.center)),
                    ),
                  )
                // 56 px as .p-go; a label the phone's larger text wraps makes it taller rather than cut its second line
                : ConstrainedBox(
                    constraints: BoxConstraints(minHeight: 56, minWidth: wide ? double.infinity : 0),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 8),
                      // heightFactor 1: a loose parent with a height limit cannot stretch the button to fill it; widthFactor
                      // 1 for the narrow one, as wide as its label like the web's inline-flex .p-go
                      child: Center(widthFactor: wide ? null : 1, heightFactor: 1, child: Text(goLabel(label), style: Txt.go, textAlign: TextAlign.center)),
                    ),
                  ),
          ),
        ),
      ),
    );
  }
}

/// .p-link: an underlined action at least 44 px tall
class PLink extends StatelessWidget {
  const PLink({super.key, required this.label, this.onPressed, this.end = false});
  final String label;
  final VoidCallback? onPressed;

  /// .p-link.text-right: on the right, its wrapped lines too
  final bool end;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        // A link that rests while another button runs is heard as off, as PGo
        enabled: onPressed != null,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onPressed,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Align(
              alignment: end ? Alignment.centerRight : Alignment.centerLeft,
              widthFactor: 1,
              child: Opacity(
                opacity: onPressed == null ? 0.45 : 1,
                child: Text(label, style: Txt.link, textAlign: end ? TextAlign.right : null),
              ),
            ),
          ),
        ),
      );
}

/// Tingimused and Privaatsus as at the foot of minu.html, opened on the web, which picks the phone's language. The
/// stores ask for the privacy page inside the app (Apple 5.1.1), before an account is made too.
class PLegal extends StatelessWidget {
  const PLegal({super.key, required this.t});
  final String Function(String key, [Map<String, String> vars]) t;

  @override
  Widget build(BuildContext context) => Wrap(spacing: 24, children: [
        for (final (key, page) in [('home.terms', 'tingimused'), ('home.privacy', 'privaatsus')])
          // „Конфиденциальность“ is wider than a small phone at the largest text: smaller, never cut
          FittedBox(
            fit: BoxFit.scaleDown,
            child: PLink(label: t(key), onPressed: () => launchUrl(Uri.parse('https://sukoda.ee/$page'), mode: LaunchMode.externalApplication)),
          ),
      ]);
}

/// .p-back: names the screen it returns to
class PBack extends StatelessWidget {
  const PBack({super.key, required this.label, this.onPressed});
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onPressed ?? () => Navigator.of(context).maybePop(),
          child: Transform.translate(
            offset: const Offset(-4, 0),
            child: SizedBox(
              height: 44,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon24(Icons24.chevLeft, size: 18, color: C.muted),
                const SizedBox(width: 6),
                // A home's name on the visit form's back link can be long: one line, cut at its end. One word is drawn
                // smaller instead, whole („‹ Договорённость“ at 320 px ×1.94)
                Flexible(
                  child: label.trim().contains(' ')
                      ? Text(label, style: sans(15), maxLines: 1, overflow: TextOverflow.ellipsis)
                      : FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(label, style: sans(15), maxLines: 1)),
                ),
              ]),
            ),
          ),
        ),
      );
}

/// .p-icon-btn: a 44 px cream circle
class PIconBtn extends StatelessWidget {
  const PIconBtn({super.key, required this.svg, required this.label, required this.onPressed});
  final String svg;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        child: GestureDetector(
          onTap: onPressed,
          child: Container(
            width: 44,
            height: 44,
            decoration: const BoxDecoration(color: C.cream, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: Icon24(svg),
          ),
        ),
      );
}

/// .p-rows: white, a 1 px line, radius 20, a line between the rows
class PRows extends StatelessWidget {
  const PRows({super.key, required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(color: C.white, border: Border.all(color: C.line), borderRadius: BorderRadius.circular(20)),
        clipBehavior: Clip.antiAlias,
        // The whole width also where no row fills it (a name and an address alone)
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(height: 1, thickness: 1, color: C.line),
            children[i],
          ],
        ]),
      );
}

/// A group of rows under its heading (docs/disain/README.md „Rühmapealkiri“): the web's .eyebrow with mt-2.5 to its
/// .p-rows. The space above a group (24) is the caller's, as the web's mt-6 is the heading's own.
class PGroup extends StatelessWidget {
  const PGroup({super.key, required this.title, this.note, required this.children});
  final String title;

  /// A line about the whole group, 8 under the heading as the web's mt-2 (Telli: the housekeeper's price note)
  final Widget? note;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // A screen reader steps from group to group by heading; the capitals alone say nothing to it
          Semantics(header: true, child: Eyebrow(title)),
          if (note != null) ...[const SizedBox(height: 8), note!],
          const SizedBox(height: 10),
          PRows(children: children),
        ],
      );
}

/// .p-row: a name on the left, a value or a mark on the right, at least 72 px tall
class PRow extends StatelessWidget {
  const PRow({super.key, required this.name, this.meta = const [], this.side, this.trailing, this.onTap, this.selected});
  final String name;

  /// Grey lines under the name (.p-row-meta), on a row with no side
  final List<String> meta;
  final String? side;
  final Widget? trailing;
  final VoidCallback? onTap;

  /// A choice among rows (the language list): read out as selected or not
  final bool? selected;

  @override
  Widget build(BuildContext context) => Semantics(
        button: onTap != null,
        selected: selected,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 72),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: LayoutBuilder(builder: (context, box) {
                // .p-row-side, its chevron inside, keeps at most 65 % of the row, so a long value wraps inside it; the
                // name keeps its longest word, as a flex item's min-content, so „Puhkus või eemalolek“ never breaks in
                // a word. Under 30 % the side stops giving way: a word that long breaks, as on the web it spills.
                // Measured as Text draws it: the default style, the scale, and bold when the phone asks for it
                var style = DefaultTextStyle.of(context).style.merge(Txt.rowName);
                if (MediaQuery.boldTextOf(context)) style = style.merge(const TextStyle(fontWeight: FontWeight.bold));
                final scaler = MediaQuery.textScalerOf(context);
                final word = side == null ? 0.0 : longestWord(name, style, scaler);
                final cap = (box.maxWidth - 12 - word).clamp(box.maxWidth * 0.3, box.maxWidth * 0.65);
                // A side whose own longest word and the chevron do not fit beside the name („Выключены“ at the phone's
                // larger text) goes under the name, where the web's row would spill: no word is cut in two
                if (side != null) {
                  var sideStyle = DefaultTextStyle.of(context).style.merge(Txt.rowSide);
                  if (MediaQuery.boldTextOf(context)) sideStyle = sideStyle.merge(const TextStyle(fontWeight: FontWeight.bold));
                  final mark = trailing == null ? 0.0 : 8 + (trailing is Icon24 ? (trailing! as Icon24).size : 24);
                  if (longestWord(side!, sideStyle, scaler) + mark > cap) {
                    return Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(name, style: Txt.rowName),
                          const SizedBox(height: 2),
                          Text(side!, style: Txt.rowSide),
                        ]),
                      ),
                      if (trailing != null) ...[const SizedBox(width: 12), trailing!],
                    ]);
                  }
                }
                return Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                      Text(name, style: Txt.rowName),
                      for (final line in meta) ...[const SizedBox(height: 2), Text(line, style: Txt.rowMeta)],
                    ]),
                  ),
                  if (side != null || trailing != null) const SizedBox(width: 12),
                  if (side != null)
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: cap),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Flexible(child: Text(side!, style: Txt.rowSide, textAlign: TextAlign.right)),
                        if (trailing != null) ...[const SizedBox(width: 8), trailing!],
                      ]),
                    )
                  else
                    ?trailing,
                ]);
              }),
            ),
          ),
        ),
      );
}

/// The widest word of `name` as drawn: a flex item's min-content, which the web never breaks. A hyphen ends a word,
/// as both break after it („Tammekivi-“); a no-break space does not ([goLabel])
double longestWord(String name, TextStyle style, TextScaler scaler) {
  var most = 0.0;
  for (final w in name.split(RegExp(r'[ \t\n]+|(?<=-)'))) {
    final p = TextPainter(text: TextSpan(text: w, style: style), textDirection: TextDirection.ltr, textScaler: scaler)..layout();
    most = math.max(most, p.width);
    p.dispose();
  }
  return most;
}

/// [longestWord] as a Text here draws it: the default style merged, the scale, and bold when the phone asks for it.
/// `whole`: the text as one line, for a sum that should not break („123,50 €“)
double drawnWord(BuildContext context, String text, TextStyle own, {bool whole = false}) {
  final style = drawnStyle(context, own);
  if (!whole) return longestWord(text, style, MediaQuery.textScalerOf(context));
  final p = TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, textScaler: MediaQuery.textScalerOf(context))..layout();
  final width = p.width;
  p.dispose();
  return width;
}

/// The style a Text with `own` is drawn in here: the default style merged, and bold where the phone asks for bold text
TextStyle drawnStyle(BuildContext context, TextStyle own) {
  final style = DefaultTextStyle.of(context).style.merge(own);
  return MediaQuery.boldTextOf(context) ? style.merge(const TextStyle(fontWeight: FontWeight.bold)) : style;
}

/// .p-sub-title. Where its longest word is wider than the screen („Порекомендовать“ on a 320 px phone) the letters get
/// smaller until it fits, so no word is cut in two; the web lets that word spill past the edge
class PTitle extends StatelessWidget {
  const PTitle(this.text, [this.own, Key? key]) : super(key: key);
  final String text;

  /// The sub-title's by default; a tab's title is the home title
  final TextStyle? own;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        var style = own ?? Txt.subTitle;
        var size = style.fontSize!;
        // Never under the body's 16, so the title stays a title; past that a word that long breaks
        while (size > 16 && drawnWord(context, text, style) > box.maxWidth) {
          size -= 1;
          style = style.copyWith(fontSize: size);
        }
        return Text(text, style: style);
      });
}

/// A row's name with its short side (a sum, a date) at the right. Where the phone's larger text leaves a word of the name
/// no room, the side goes under it, so no name is cut inside a word
class NameSide extends StatelessWidget {
  const NameSide({super.key, required this.name, required this.side, this.sideStyle});
  final String name, side;
  final TextStyle? sideStyle;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final style = sideStyle ?? Txt.rowSide;
        final head = Text(name, style: Txt.rowName);
        if (side.isEmpty) return head;
        if (drawnWord(context, name, Txt.rowName) > box.maxWidth - 12 - drawnWord(context, side, style, whole: true)) {
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [head, Text(side, style: style)]);
        }
        return Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
          Expanded(child: head),
          const SizedBox(width: 12),
          Text(side, style: style),
        ]);
      });
}

/// Two small buttons beside each other as on the web, one height; under each other where a word of either is wider than
/// its half, so no label is cut inside a word
class PPair extends StatelessWidget {
  const PPair(this.first, this.second, {super.key});
  final PGo first;
  final PGo2 second;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        // 26: the button's padding and border
        final room = (box.maxWidth - 10) / 2 - 26;
        if (drawnWord(context, first.label, Txt.go.copyWith(fontSize: 15)) > room || drawnWord(context, second.label, Txt.go2) > room) {
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [first, const SizedBox(height: 10), second]);
        }
        return IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(child: first),
            const SizedBox(width: 10),
            Expanded(child: second),
          ]),
        );
      });
}

/// .p-stepper-btn: a month back or forward, 48 px. With no onTap it rests at 0.35, as the web's :disabled
class PStepper extends StatelessWidget {
  const PStepper({super.key, required this.svg, required this.label, required this.onTap});
  final String svg;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: onTap != null,
        label: label,
        child: Opacity(
          opacity: onTap == null ? 0.35 : 1,
          child: Material(
            color: C.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: C.lineStrong)),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: onTap,
              child: SizedBox(width: 48, height: 48, child: Center(child: Icon24(svg, size: 20))),
            ),
          ),
        ),
      );
}

/// .p-switch: 48 × 28, the ring 20; black when on. Only drawn: the line it sits in is the button (PSwitch's row)
class PSwitch extends StatelessWidget {
  const PSwitch({super.key, required this.on});
  final bool on;

  @override
  Widget build(BuildContext context) => Container(
        width: 48,
        height: 28,
        padding: const EdgeInsets.all(3),
        alignment: on ? Alignment.centerRight : Alignment.centerLeft,
        decoration: BoxDecoration(
          color: on ? C.black : C.white,
          border: Border.all(color: on ? C.black : C.lineStrong),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Container(width: 20, height: 20, decoration: BoxDecoration(color: on ? C.paper : C.mutedLight, shape: BoxShape.circle)),
      );
}

/// .p-line.h-pad with a .p-row-side: a line that does not open, the value grey on the right and wrapping inside 65 %.
/// The name keeps its longest word as a PRow's does, the side giving way down to 30 %
class PSideLine extends StatelessWidget {
  const PSideLine({super.key, required this.name, required this.side});
  final String name;
  final String side;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          child: LayoutBuilder(
            builder: (context, box) => Row(children: [
              Expanded(child: Text(name, style: Txt.rowName)),
              const SizedBox(width: 12),
              ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: (box.maxWidth - 12 - drawnWord(context, name, Txt.rowName)).clamp(box.maxWidth * 0.3, box.maxWidth * 0.65),
                ),
                child: Text(side, style: Txt.rowSide, textAlign: TextAlign.right),
              ),
            ]),
          ),
        ),
      );
}

/// Whose account this is, first on both Kontos: the name and one grey line, one line each as the web's truncate
class PWho extends StatelessWidget {
  const PWho({super.key, required this.name, required this.meta});
  final String name, meta;

  @override
  Widget build(BuildContext context) => PSheet(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (name.isNotEmpty) Text(name, style: Txt.rowName, maxLines: 2, overflow: TextOverflow.ellipsis),
          if (meta.isNotEmpty) ...[const SizedBox(height: 2), Text(meta, style: Txt.rowMeta, maxLines: 2, overflow: TextOverflow.ellipsis)],
        ]),
      );
}

/// .p-sheet: the white card
class PSheet extends StatelessWidget {
  const PSheet({super.key, required this.child, this.padding = const EdgeInsets.all(20)});
  final Widget child;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(color: C.white, border: Border.all(color: C.line), borderRadius: BorderRadius.circular(20)),
        child: child,
      );
}

class DockItem {
  const DockItem(this.svg, this.label, {this.dot = ''});
  final String svg;
  final String label;

  /// The accent dot over the icon (haldus.html:175, a wish waits), and what a screen reader hears for it
  final String dot;
}

/// .p-dock: the floating bar of three buttons, the active one black
class PDock extends StatelessWidget {
  const PDock({super.key, required this.items, required this.active, required this.onTap, required this.label});
  final List<DockItem> items;
  final int active;
  final ValueChanged<int> onTap;
  final String label;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(12, 0, 12, bottom > 14 ? bottom : 14),
      child: Semantics(
        container: true,
        label: label,
        child: Container(
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: C.white,
            border: Border.all(color: C.line),
            borderRadius: BorderRadius.circular(26),
            boxShadow: const [BoxShadow(color: Color(0x14141312), blurRadius: 28, offset: Offset(0, 10))],
          ),
          child: Row(children: [
            for (var i = 0; i < items.length; i++) ...[
              if (i > 0) const SizedBox(width: 6),
              Expanded(child: _DockButton(item: items[i], active: i == active, onTap: () => onTap(i))),
            ],
          ]),
        ),
      ),
    );
  }
}

class _DockButton extends StatelessWidget {
  const _DockButton({required this.item, required this.active, required this.onTap});
  final DockItem item;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = active ? C.paper : C.black;
    return Semantics(
      button: true,
      selected: active,
      hint: item.dot.isEmpty ? null : item.dot,
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          height: 56,
          decoration: BoxDecoration(color: active ? C.black : C.cream, borderRadius: BorderRadius.circular(20)),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Stack(clipBehavior: Clip.none, children: [
              Icon24(item.svg, color: fg),
              if (item.dot.isNotEmpty)
                const Positioned(
                  top: -4,
                  right: -6,
                  child: SizedBox(width: 8, height: 8, child: DecoratedBox(decoration: BoxDecoration(color: C.accent, shape: BoxShape.circle))),
                ),
            ]),
            const SizedBox(height: 4),
            Text(item.label, style: Txt.dock.copyWith(color: fg), maxLines: 1, overflow: TextOverflow.ellipsis, textScaler: pxScaler(context)),
          ]),
        ),
      ),
    );
  }
}

/// .p-go-2: the white second button. `small` is .is-sm: two side by side, a long Russian label wraps inside
class PGo2 extends StatelessWidget {
  const PGo2({super.key, required this.label, this.onPressed, this.small = false});
  final String label;
  final VoidCallback? onPressed;
  final bool small;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: onPressed != null,
        child: Opacity(
          opacity: onPressed == null ? 0.4 : 1,
          child: Material(
            color: C.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: C.lineStrong)),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: onPressed,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  // vertical 8: a label the phone's larger text wraps stays off the border; one line keeps the 48 px
                  padding: small ? const EdgeInsets.symmetric(horizontal: 12, vertical: 8) : const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                  child: Center(
                    widthFactor: 1,
                    child: Text(label, style: Txt.go2, textAlign: TextAlign.center),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
}

/// .p-line.h-pad inside .p-rows: a grey label on the left, its value in black on the right; a line with no value says
/// something itself and is black
class PLine extends StatelessWidget {
  const PLine({super.key, required this.label, this.value, this.trailing});
  final String label;
  final String? value;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final labelStyle = sans(16, color: value == null ? C.black : C.muted);
    final valueStyle = sans(16);
    final left = Text(label, style: labelStyle);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        child: LayoutBuilder(builder: (context, box) {
          // A label keeps at most half the line, so „В сводку за месяц“ wraps and the value keeps its room; its longest
          // word stays whole beyond that („kokkuvõttesse“ at 320 px), as the web's flex item. Where the value's longest
          // word then does not fit beside it („Frecuencia | Miércoles“ at the phone's larger text), the value goes
          // under the label across the whole line, as PRow's side does; the web's would spill
          var cap = box.maxWidth * 0.5;
          if (value != null && trailing == null) {
            cap = math.max(cap, drawnWord(context, label, labelStyle));
            final labelLine = math.min(drawnWord(context, label, labelStyle, whole: true), cap);
            if (drawnWord(context, value!, valueStyle) > box.maxWidth - 12 - labelLine) {
              return SizedBox(
                width: box.maxWidth,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [left, const SizedBox(height: 4), Text(value!, style: valueStyle)]),
              );
            }
          }
          return Row(children: [
            if (value == null) Expanded(child: left) else ConstrainedBox(constraints: BoxConstraints(maxWidth: cap), child: left),
            if (value != null) ...[
              const SizedBox(width: 12),
              Expanded(child: Text(value!, style: valueStyle, textAlign: TextAlign.right)),
            ],
            if (trailing != null) ...[const SizedBox(width: 12), trailing!],
          ]);
        }),
      ),
    );
  }
}

/// .p-area: the white text field of several lines
class PArea extends StatelessWidget {
  const PArea({
    super.key,
    required this.controller,
    this.hint,
    this.maxLength = 500,
    this.label,
    this.onChanged,
    this.lines = 2,
    this.autofocus = false,
    this.scrollPadding = const EdgeInsets.all(20),
  });
  final TextEditingController controller;

  /// Room the open keyboard leaves under the field, as PField's: the buttons under it stay in sight
  final EdgeInsets scrollPadding;

  /// A dialog's field takes the keyboard when it opens, as the web's $refs.msgText.focus()
  final bool autofocus;

  /// The web's rows: 2 under a visit, 4 in a dialog
  final int lines;
  final String? hint;
  final int maxLength;

  /// What a screen reader names the field: the eyebrow above it, as the web's <label for>
  final String? label;
  final ValueChanged<String>? onChanged;

  static final _border = OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.lineStrong));

  @override
  Widget build(BuildContext context) => Semantics(
        label: label,
        child: TextField(
          controller: controller,
          autofocus: autofocus,
          onChanged: onChanged,
          scrollPadding: scrollPadding,
          minLines: lines,
          maxLines: lines + 4,
          maxLength: maxLength,
          style: sans(16),
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: sans(16, color: C.muted),
            counterText: '',
            filled: true,
            fillColor: C.white,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            border: _border,
            enabledBorder: _border,
            focusedBorder: _border,
          ),
        ),
      );
}

/// .h-done-mark: the black circle with a tick on the Tehtud screen
class DoneMark extends StatelessWidget {
  const DoneMark({super.key, this.color = C.black, this.size = 72, this.tick = 28});

  /// The family's check is the web's accent circle of 64 px with a 32 px tick (minu.html:2575)
  const DoneMark.home({super.key}) : color = C.accent, size = 64, tick = 32;
  final Color color;
  final double size, tick;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          alignment: Alignment.center,
          child: SvgPicture.string(
            Icons24.tick.replaceFirst('stroke-width="1.8"', 'stroke-width="2"'),
            width: tick,
            height: tick,
            theme: SvgTheme(currentColor: color == C.black ? C.paper : C.white),
          ),
        ),
      );
}

/// The web's toast (haldus.html:196): a black strip over the dock that says what happened, read out by a screen reader
class Toast extends StatelessWidget {
  const Toast(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
          decoration: BoxDecoration(
            color: C.black,
            borderRadius: BorderRadius.circular(12),
            boxShadow: const [BoxShadow(color: Color(0x26141312), blurRadius: 15, offset: Offset(0, 10))],
          ),
          child: Text(text, style: sans(12, color: C.paper, spacing: 0.3), textAlign: TextAlign.center),
        ),
      );
}

/// The error line of a screen (.err)
class ErrLine extends StatelessWidget {
  const ErrLine(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Semantics(liveRegion: true, child: Text(text, style: Txt.small.copyWith(color: C.err)));
}

/// .p-field: the one-line white field
class PField extends StatelessWidget {
  const PField({
    super.key,
    required this.controller,
    this.hint,
    this.label,
    this.maxLength = 300,
    this.onChanged,
    this.keyboardType,
    this.autofillHints,
    this.textCapitalization = TextCapitalization.none,
    this.inputFormatters,
    this.spacing,
    this.scrollPadding = const EdgeInsets.all(20),
  });
  final TextEditingController controller;
  final String? hint;

  /// Digits only for a code, so a pasted „123 456“ keeps its six
  final List<TextInputFormatter>? inputFormatters;

  /// The letter spacing of a code field (.tracking-[0.3em])
  final double? spacing;

  /// Room kept above the keyboard under the field: the number pad has no key that closes it, so a field whose button
  /// is below it keeps the button in sight
  final EdgeInsets scrollPadding;

  /// The web's input type (tel, email) and autocomplete: the phone's keyboard and its saved contacts
  final TextInputType? keyboardType;
  final Iterable<String>? autofillHints;

  /// A name or an address starts with a capital, as a phone's browser starts a text field
  final TextCapitalization textCapitalization;

  /// What a screen reader names the field: the eyebrow above it, as the web's <label for>
  final String? label;
  final int maxLength;
  final ValueChanged<String>? onChanged;

  static final _border = OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.lineStrong));

  @override
  Widget build(BuildContext context) => Semantics(
        label: label,
        child: TextField(
          controller: controller,
          onChanged: onChanged,
          maxLength: maxLength,
          keyboardType: keyboardType,
          autofillHints: autofillHints,
          textCapitalization: textCapitalization,
          inputFormatters: inputFormatters,
          scrollPadding: scrollPadding,
          style: sans(16, spacing: spacing),
          decoration: InputDecoration(
            hintText: hint,
            // A long example goes on two lines on a small phone or in larger text, so it is read whole; with the first
            // letter typed the field is one line again
            hintMaxLines: 2,
            maintainHintSize: false,
            hintStyle: sans(16, color: C.muted),
            counterText: '',
            filled: true,
            fillColor: C.white,
            constraints: const BoxConstraints(minHeight: 52),
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
            border: _border,
            enabledBorder: _border,
            focusedBorder: _border,
          ),
        ),
      );
}

/// The web's <select class="p-field"> and <input type="date">: the value in a field, a tap opens the choice
class PSelect extends StatelessWidget {
  const PSelect({super.key, required this.value, required this.label, required this.onTap, this.wrap = false, this.hint = ''});
  final String value;

  /// In grey while nothing is chosen, so an empty field says what it takes
  final String hint;
  final String label;
  final VoidCallback? onTap;

  /// A choice of words on a field of its own wraps, as .p-row-side, instead of getting smaller: „Kord kuus (sama
  /// nädalapäev)“ in Spanish at 320 px would be drawn at 12 px and no longer follow the phone's text size
  final bool wrap;

  /// The width in which `value` stands at its full size: the padding, the gap and the arrow beside it
  static double widthOf(BuildContext context, String value) => drawnWord(context, value, sans(16), whole: true).ceilToDouble() + 64;

  @override
  Widget build(BuildContext context) {
    final shown = value.isEmpty ? hint : value;
    final style = sans(16, color: value.isEmpty ? C.muted : C.black);
    return Semantics(
        button: true,
        label: label,
        value: shown,
        enabled: onTap != null,
        excludeSemantics: true,
        onTap: onTap,
        child: Material(
          color: C.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: C.lineStrong)),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 52),
              child: Padding(
                // 20: where a PField's own text starts, its outline adds 4 to the 16
                padding: const EdgeInsets.fromLTRB(20, 12, 16, 12),
                child: Row(children: [
                  // One line in the field's height, as <input type="date"> and <select>: a long date gets smaller
                  Expanded(
                    child: wrap
                        ? Text(shown, style: style)
                        : FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(shown, style: style, maxLines: 1)),
                  ),
                  const SizedBox(width: 8),
                  const Icon24(Icons24.chevDown, size: 18, color: C.muted),
                ]),
              ),
            ),
          ),
        ),
      );
  }
}

/// The calendar's own locale: English as the app writes a day, „15 December“, its week from Monday; in the US both
/// languages as the country has them, the week from Sunday. Null is the app's language
Locale? pickerLocale(String lang, String? country) => switch ((lang, country)) {
      ('en' || 'es', 'US') => Locale(lang, 'US'),
      ('en', _) => const Locale('en', 'GB'),
      _ => null,
    };

/// A choice from a list in a sheet from below: the web's <select> opened. Null when closed without a choice.
Future<T?> pickFromList<T>(BuildContext context, {required String title, required List<T> options, required T selected, required String Function(T) label}) {
  return showModalBottomSheet<T>(
    context: context,
    backgroundColor: C.paper,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (context) {
      final at = options.indexOf(selected);
      return ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.6),
        child: SafeArea(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Padding(padding: const EdgeInsets.fromLTRB(24, 20, 24, 8), child: Semantics(header: true, child: Eyebrow(title))),
            Flexible(
              child: ListView.builder(
                shrinkWrap: true,
                // The chosen one in view when the list opens, as a browser's select does
                controller: ScrollController(initialScrollOffset: at > 3 ? (at - 3) * 56.0 : 0),
                itemCount: options.length,
                itemBuilder: (context, i) {
                  final on = options[i] == selected;
                  return Semantics(
                    button: true,
                    selected: on,
                    child: InkWell(
                      onTap: () => Navigator.of(context).pop(options[i]),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 56),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                          child: Row(children: [
                            Expanded(child: Text(label(options[i]), style: sans(16))),
                            if (on) const Icon24(Icons24.tick, size: 20),
                          ]),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ]),
        ),
      );
    },
  );
}

/// The web's <label><input type="checkbox" class="accent-black"> …</label>: at least 44 px tall
class PCheck extends StatelessWidget {
  const PCheck({super.key, required this.label, required this.value, required this.onChanged, this.semanticLabel, this.style, this.enabled = true});
  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;

  /// Off while a save runs: the box looks and is heard resting, as the buttons beside it
  final bool enabled;

  /// Where the words start: the compact box (40 − 8 px) and its 4 px gap
  static const labelInset = 36.0;

  /// What a screen reader hears when the words are not enough: „Aknad ja rõdu: Hinnas sees“ (haldus.html:607)
  final String? semanticLabel;

  /// The words' style: 14 px, or the web's 16 px grey under a service (text-base text-muted)
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => Semantics(
        container: true,
        checked: value,
        enabled: enabled,
        label: semanticLabel ?? label,
        excludeSemantics: true,
        onTap: enabled ? () => onChanged(!value) : null,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: enabled ? () => onChanged(!value) : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(children: [
              Checkbox(
                value: value,
                onChanged: enabled ? (v) => onChanged(v ?? false) : null,
                activeColor: C.black,
                checkColor: C.paper,
                side: const BorderSide(color: C.lineStrong, width: 1.5),
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                visualDensity: VisualDensity.compact,
              ),
              const SizedBox(width: 4),
              Expanded(child: Text(label, style: style ?? sans(14))),
            ]),
          ),
        ),
      );
}

/// .h-chip with .p-badge-ok, -neutral or -warn (haldus.html:28), and the accent chip of „Uus sõnum“
class PChip extends StatelessWidget {
  const PChip(this.text, {super.key, this.tone = 'neutral'});
  final String text;

  /// ok, neutral, warn or accent
  final String tone;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (tone) {
      'ok' => (C.okBg, C.ok),
      'warn' => (C.warnBg, C.warn),
      'accent' => (C.accent, C.white),
      _ => (C.cream, C.muted),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      // 11px as the web's .h-chip, and the word as written for a screen reader, as Eyebrow
      child: Text(text.toUpperCase(), semanticsLabel: text, style: sans(11, color: fg, height: 1.3, spacing: 11 * 0.12), textScaler: pxScaler(context)),
    );
  }
}

/// .p-chip: one of several short choices in a row that wraps, black when chosen (Lisa klient's size, day, clock, extras)
class PPill extends StatelessWidget {
  const PPill({super.key, required this.label, required this.on, required this.onTap});
  final String label;
  final bool on;

  /// Null while the screen saves
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        selected: on,
        enabled: onTap != null,
        label: label,
        excludeSemantics: true,
        onTap: onTap,
        child: GestureDetector(
          onTap: onTap,
          // .p-chip:disabled (main.css:540)
          child: Opacity(
            opacity: onTap == null ? 0.45 : 1,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: on ? C.black : C.white,
                border: Border.all(color: on ? C.black : C.lineStrong),
                borderRadius: BorderRadius.circular(22),
              ),
              // 44 px with the border, the word in the middle; a long one wraps inside the pill (.p-chip.is-wrap)
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 42),
                child: Center(widthFactor: 1, child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Text(label, style: sans(15, color: on ? C.paper : C.black)),
                )),
              ),
            ),
          ),
        ),
      );
}

/// .p-day (a day with its weekday) and .p-seg (one clock time): a choice among several, black when chosen
class PChoice extends StatelessWidget {
  const PChoice({super.key, required this.on, required this.onTap, required this.builder, this.label, this.height = 48, this.radius = 14});
  final bool on;

  /// Null while the screen saves
  final VoidCallback? onTap;

  /// The content in the colour of its state: paper on black, black on white
  final Widget Function(Color fg) builder;
  final String? label;
  final double height;
  final double radius;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        selected: on,
        enabled: onTap != null,
        label: label,
        excludeSemantics: label != null,
        onTap: onTap,
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            constraints: BoxConstraints(minHeight: height),
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            decoration: BoxDecoration(
              color: on ? C.black : C.white,
              border: Border.all(color: on ? C.black : C.lineStrong),
              borderRadius: BorderRadius.circular(radius),
            ),
            child: builder(on ? C.paper : C.black),
          ),
        ),
      );
}
