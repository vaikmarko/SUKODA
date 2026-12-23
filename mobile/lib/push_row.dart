import 'package:material_ui/material_ui.dart';

import 'push.dart';
import 'theme.dart';
import 'widgets.dart';

/// „Teavitused telefonis“ in Konto: whether notices come to this phone. A press asks for them, or opens the phone's own
/// settings, which alone can turn them off or take back a refusal
class PushRow extends StatefulWidget {
  const PushRow({super.key, required this.push, required this.desk, required this.t});
  final Push push;
  final bool desk;
  final String Function(String key, [Map<String, String> vars]) t;

  @override
  State<PushRow> createState() => _PushRowState();
}

class _PushRowState extends State<PushRow> {
  bool? _on;
  late final AppLifecycleListener _back;

  @override
  void initState() {
    super.initState();
    _back = AppLifecycleListener(onResume: _look);
    _look();
  }

  @override
  void dispose() {
    _back.dispose();
    super.dispose();
  }

  Future<void> _look() async {
    final on = await widget.push.on(desk: widget.desk);
    if (mounted) setState(() => _on = on);
  }

  @override
  Widget build(BuildContext context) => PRow(
        name: widget.t('app.phoneNotices'),
        side: _on == null ? null : widget.t(_on! ? 'home.notifyOn' : 'home.notifyOff'),
        trailing: const Icon24(Icons24.chevRight, size: 18, color: C.muted),
        onTap: () async {
          await widget.push.change(desk: widget.desk);
          await _look();
        },
      );
}
