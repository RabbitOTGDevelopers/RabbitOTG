import 'package:flutter/material.dart';
import 'i18n.dart';
import 'theme.dart';

/// "Report a problem" (customer and worker apps): asks for a short text (3 to 500 characters).
/// Returns the text, or null for Back. [explain] says what happens next; [hint] is an example.
Future<String?> showReportDialog(BuildContext context, {required String explain, required String hint}) =>
    showDialog<String>(
      context: context,
      builder: (_) => _ReportDialog(explain: explain, hint: hint),
    );

/// Its own widget so the text box lives exactly as long as the dialog (including its closing animation).
class _ReportDialog extends StatefulWidget {
  final String explain, hint;
  const _ReportDialog({required this.explain, required this.hint});
  @override
  State<_ReportDialog> createState() => _ReportDialogState();
}

class _ReportDialogState extends State<_ReportDialog> {
  final text = TextEditingController();

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('Report a problem')),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(widget.explain, style: TextStyle(color: Pal.of(context).mute)),
        const SizedBox(height: 8),
        TextField(
          key: const Key('report-reason'),
          controller: text,
          maxLength: 500,
          maxLines: 4,
          minLines: 2,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(hintText: widget.hint),
        ),
      ],
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Back'))),
      FilledButton(
        onPressed: text.text.trim().length < 3 ? null : () => Navigator.pop(context, text.text.trim()),
        child: Text(tr('Send')),
      ),
    ],
  );
}
