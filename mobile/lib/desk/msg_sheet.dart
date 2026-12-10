import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import '../widgets.dart';

/// The web's one textarea dialog (haldus.html:1329 msgModal, openMsgModal): a title, the visit, a hint, the field, the
/// action and the way out. Slice 3b uses it to answer, write and decline.
Future<void> showMsgSheet(
  BuildContext context, {
  required String title,
  String subtitle = '',
  String hint = '',
  String placeholder = '',
  required String button,
  required String busy,
  required String dismiss,
  bool required = true,
  int maxLength = 500,
  required String initial,
  required ValueChanged<String> onText,
  required Future<String?> Function(String text) submit,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: C.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => _MsgSheet(
        title: title,
        subtitle: subtitle,
        hint: hint,
        placeholder: placeholder,
        button: button,
        busy: busy,
        dismiss: dismiss,
        required: required,
        maxLength: maxLength,
        initial: initial,
        onText: onText,
        submit: submit,
      ),
    );

class _MsgSheet extends StatefulWidget {
  const _MsgSheet({
    required this.title,
    required this.subtitle,
    required this.hint,
    required this.placeholder,
    required this.button,
    required this.busy,
    required this.dismiss,
    required this.required,
    required this.maxLength,
    required this.initial,
    required this.onText,
    required this.submit,
  });
  final String title, subtitle, hint, placeholder, button, busy, dismiss, initial;
  final bool required;
  final int maxLength;
  final ValueChanged<String> onText;

  /// Null closes the sheet; a text is its error line
  final Future<String?> Function(String text) submit;

  @override
  State<_MsgSheet> createState() => _MsgSheetState();
}

class _MsgSheetState extends State<_MsgSheet> {
  late final _text = TextEditingController(text: widget.initial);
  bool _saving = false;
  String _error = '';

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  bool get _ready => !_saving && (!widget.required || _text.text.trim().length >= 2);

  Future<void> _send() async {
    if (!_ready) return;
    setState(() {
      _saving = true;
      _error = '';
    });
    final error = await widget.submit(_text.text.trim());
    if (!mounted) return;
    if (error == null) {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      _saving = false;
      _error = error;
    });
  }

  @override
  Widget build(BuildContext context) => PopScope(
        // The way out waits for the answer, as the web's dialog does while it saves
        canPop: !_saving,
        child: Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Semantics(header: true, child: Text(widget.title, style: serif(20.8, weight: FontWeight.w400, height: 1.15))),
              if (widget.subtitle.isNotEmpty) ...[const SizedBox(height: 8), Text(widget.subtitle, style: sans(16, color: C.muted))],
              if (widget.hint.isNotEmpty) ...[const SizedBox(height: 4), Text(widget.hint, style: sans(14, color: C.muted))],
              const SizedBox(height: 8),
              PArea(
                controller: _text,
                hint: widget.placeholder,
                label: widget.title,
                lines: 4,
                autofocus: true,
                maxLength: widget.maxLength,
                onChanged: (v) {
                  widget.onText(v);
                  setState(() {});
                },
              ),
              if (_error.isNotEmpty) ...[const SizedBox(height: 12), ErrLine(_error)],
              const SizedBox(height: 16),
              // The action first, the way out second (docs/disain/ekraanid/Soovid.html); one height, as the web's grid
              IntrinsicHeight(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Expanded(child: PGo(label: _saving ? widget.busy : widget.button, small: true, onPressed: _ready ? _send : null)),
                  const SizedBox(width: 10),
                  Expanded(child: PGo2(label: widget.dismiss, small: true, onPressed: _saving ? null : () => Navigator.of(context).pop())),
                ]),
              ),
            ]),
          ),
        ),
      );
}
