import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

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
  Widget build(BuildContext context) => Text(text.toUpperCase(), style: Txt.eyebrow, semanticsLabel: text);
}

/// .p-go: the one black button of a screen
class PGo extends StatelessWidget {
  const PGo({super.key, required this.label, this.onPressed});
  final String label;
  final VoidCallback? onPressed;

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
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: onPressed,
            child: SizedBox(
              height: 56,
              width: double.infinity,
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 28),
                  child: Text(label, style: Txt.go, textAlign: TextAlign.center),
                ),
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
  const PLink({super.key, required this.label, this.onPressed});
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onPressed,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Align(
              alignment: Alignment.centerLeft,
              widthFactor: 1,
              child: Opacity(opacity: onPressed == null ? 0.45 : 1, child: Text(label, style: Txt.link)),
            ),
          ),
        ),
      );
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
                Text(label, style: sans(15)),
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
        child: Column(children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(height: 1, thickness: 1, color: C.line),
            children[i],
          ],
        ]),
      );
}

/// .p-row: a name on the left, a value or a mark on the right, at least 72 px tall
class PRow extends StatelessWidget {
  const PRow({super.key, required this.name, this.side, this.trailing, this.onTap, this.selected});
  final String name;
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
              child: Row(children: [
                Expanded(child: Text(name, style: Txt.rowName)),
                if (side != null || trailing != null) const SizedBox(width: 12),
                if (side != null)
                  ConstrainedBox(
                    // .p-row-side keeps at most 65 % of the row, so a long Russian value wraps inside it
                    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.5),
                    child: Text(side!, style: Txt.rowSide, textAlign: TextAlign.right),
                  ),
                if (side != null && trailing != null) const SizedBox(width: 8),
                ?trailing,
              ]),
            ),
          ),
        ),
      );
}

/// .p-sheet: the white card
class PSheet extends StatelessWidget {
  const PSheet({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: C.white, border: Border.all(color: C.line), borderRadius: BorderRadius.circular(20)),
        child: child,
      );
}

class DockItem {
  const DockItem(this.svg, this.label);
  final String svg;
  final String label;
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
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          height: 56,
          decoration: BoxDecoration(color: active ? C.black : C.cream, borderRadius: BorderRadius.circular(20)),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Icon24(item.svg, color: fg),
            const SizedBox(height: 4),
            Text(item.label, style: Txt.dock.copyWith(color: fg), maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
      ),
    );
  }
}
