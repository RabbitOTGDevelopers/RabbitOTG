import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'i18n.dart';

/// The CAPTCHA before a sign-in code is emailed, shown only when the server asks for it (error captcha_required;
/// server side lib/captcha.js). It opens the site's /captcha.html (Cloudflare Turnstile) in a small web view; the page
/// hands the one-time token back through the "RabbitCaptcha" channel. Returns the token, or null when it could not be
/// done or the person closed it. Tests replace [askCaptcha] with a function that answers at once.
Future<String?> Function(BuildContext context, String base) askCaptcha = _webViewCaptcha;

Future<String?> _webViewCaptcha(BuildContext context, String base) => showDialog<String>(
  context: context,
  builder: (_) => _CaptchaDialog(url: '$base/captcha.html?lang=${Lang.current}'),
);

class _CaptchaDialog extends StatefulWidget {
  final String url;
  const _CaptchaDialog({required this.url});
  @override
  State<_CaptchaDialog> createState() => _CaptchaDialogState();
}

class _CaptchaDialogState extends State<_CaptchaDialog> {
  late final WebViewController web = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted) // Turnstile is JavaScript
    ..setBackgroundColor(Colors.white)
    ..addJavaScriptChannel(
      'RabbitCaptcha',
      onMessageReceived: (m) {
        if (!mounted) return;
        // 'error': the check could not run; 'off': the server has no CAPTCHA set up (should not happen here)
        Navigator.pop(context, m.message == 'error' || m.message == 'off' ? null : m.message);
      },
    )
    ..loadRequest(Uri.parse(widget.url));

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('One quick check')),
    contentPadding: const EdgeInsets.fromLTRB(8, 12, 8, 0),
    content: SizedBox(width: 320, height: 200, child: WebViewWidget(controller: web)),
    actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Back')))],
  );
}
