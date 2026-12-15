import 'package:flutter/material.dart';
import 'i18n.dart';

/// Asks for 1 to 5 stars and an optional comment. Returns true when a rating was sent.
Future<bool> showRateDialog(
  BuildContext context, {
  required String title,
  required Future<void> Function(int stars, String comment) onSubmit,
}) async {
  final res = await showDialog<bool>(
    context: context,
    builder: (_) => _RateDialog(title: title, onSubmit: onSubmit),
  );
  return res == true;
}

class _RateDialog extends StatefulWidget {
  final String title;
  final Future<void> Function(int, String) onSubmit;
  const _RateDialog({required this.title, required this.onSubmit});
  @override
  State<_RateDialog> createState() => _RateDialogState();
}

class _RateDialogState extends State<_RateDialog> {
  int stars = 0;
  final comment = TextEditingController();
  bool busy = false;
  String? error;

  @override
  void dispose() {
    comment.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.title),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 1; i <= 5; i++)
              IconButton(
                onPressed: () => setState(() => stars = i),
                icon: Icon(
                  i <= stars ? Icons.star_rounded : Icons.star_outline_rounded,
                  size: 36,
                  color: const Color(0xFFF5B301),
                ),
                tooltip: '$i',
              ),
          ],
        ),
        TextField(
          controller: comment,
          maxLength: 200,
          maxLines: 3,
          minLines: 2,
          decoration: InputDecoration(hintText: tr('Add a comment (optional)')),
        ),
        if (error != null) Text(error!, style: const TextStyle(color: Color(0xFFB3261E))),
      ],
    ),
    actions: [
      TextButton(onPressed: busy ? null : () => Navigator.pop(context, false), child: Text(tr('Not now'))),
      FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size(110, 44)),
        onPressed: stars == 0 || busy
            ? null
            : () async {
                setState(() {
                  busy = true;
                  error = null;
                });
                final nav = Navigator.of(context);
                try {
                  await widget.onSubmit(stars, comment.text.trim());
                  nav.pop(true);
                } catch (e) {
                  if (mounted) {
                    setState(() {
                      busy = false;
                      error = e.toString().contains('already_rated')
                          ? tr('You already rated this task.')
                          : tr('Something went wrong. Please try again.');
                    });
                  }
                }
              },
        child: Text(tr('Send rating')),
      ),
    ],
  );
}
