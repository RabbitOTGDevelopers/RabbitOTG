import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'api.dart';
import 'app_state.dart';
import 'captcha_sheet.dart';
import 'constants.dart';
import 'format.dart';
import 'i18n.dart';
import 'theme.dart';
import 'ui.dart';
import 'widgets.dart';
import 'package:url_launcher/url_launcher.dart';

enum _Step { email, code, profile }

/// Log in or sign up with an email address and a 6-digit code sent by email (temporary: SMS is planned to replace it).
/// The same steps do both: an email with no account gets one. The first screen says so, and after the code the server
/// says which happened, so a new customer sees "Create your account" (name, mobile, privacy consent) and a returning one
/// goes straight in with "Welcome back". Which one it is stays unknown until the right code, so nobody can test whose email has an account.
class LoginScreen extends StatefulWidget {
  final String title, subtitle;
  final Widget logo;
  final bool askProfile;

  /// True when the screen was opened on top of the app (a guest tried to post): it closes itself after signing in.
  final bool popWhenDone;
  const LoginScreen({
    super.key,
    required this.title,
    required this.subtitle,
    required this.logo,
    this.askProfile = false,
    this.popWhenDone = false,
  });
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final email = TextEditingController(),
      code = TextEditingController(),
      name = TextEditingController(),
      phone = TextEditingController();
  _Step step = _Step.email;
  bool busy = false;
  String? error;
  String? pendingToken;
  bool newAccount = false, needsConsent = false, consent = false;
  // A new code to the same address is allowed 90 s after the last one (server: lib/otp.js). "Send again" counts down.
  static const resendWait = Duration(seconds: 90);
  DateTime? waitUntil;
  Timer? tick;
  int get waitLeft => waitUntil == null ? 0 : (waitUntil!.difference(DateTime.now()).inMilliseconds / 1000).ceil();

  String get address => email.text.trim().toLowerCase();
  bool get emailOk => RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch(address) && address.length <= 120;
  bool get phoneOk => RegExp(r'^[5679]\d{7}$').hasMatch(phone.text.replaceAll(RegExp(r'\D'), ''));

  @override
  void dispose() {
    tick?.cancel();
    email.dispose();
    code.dispose();
    name.dispose();
    phone.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() f) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await f();
    } catch (e) {
      error = errorText(e);
    }
    if (mounted) setState(() => busy = false);
  }

  // Asks for a code. If the server wants the CAPTCHA first, shows it (captcha_sheet.dart) and asks again with its token.
  Future<void> sendCode() => _run(() async {
    final api = context.read<AppState>().api;
    try {
      await api.requestCode(address, Lang.current);
    } on ApiException catch (e) {
      if (e.code != 'captcha_required' || !mounted) rethrow;
      final token = await askCaptcha(context, api.base);
      if (token == null) throw const ApiException('captcha_failed');
      await api.requestCode(address, Lang.current, captcha: token);
    }
    step = _Step.code;
    code.clear();
    waitUntil = DateTime.now().add(resendWait);
    tick?.cancel();
    tick = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted || waitLeft <= 0) t.cancel();
      if (mounted) setState(() {});
    });
  });

  Future<void> verify() => _run(() async {
    final s = context.read<AppState>();
    final r = await s.api.verify(address, code.text.trim());
    newAccount = r.newAccount;
    needsConsent = r.needsConsent;
    if (widget.askProfile && (r.newAccount || r.user.name.isEmpty || r.user.phone.isEmpty)) {
      name.text = r.user.name; // a registered worker's name and mobile are already filled in
      phone.text = groupPhone(r.user.phone.replaceFirst('+852', ''));
      pendingToken = r.token;
      step = _Step.profile;
    } else {
      final messenger = ScaffoldMessenger.of(context);
      await s.signedIn(r.token);
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            r.newAccount
                ? tr('Your account is ready.')
                : tr('Welcome back, {name}!', {'name': r.user.name.isEmpty ? r.user.email : r.user.name}),
          ),
        ),
      );
      if (widget.popWhenDone && mounted) Navigator.of(context).pop(true);
    }
  });

  Future<void> saveProfile() => _run(() async {
    final s = context.read<AppState>();
    final n = name.text.trim();
    if (n.isEmpty) throw const ApiException('invalid_name');
    if (!phoneOk) throw const ApiException('invalid_phone');
    if (needsConsent && !consent) throw const ApiException('consent_required');
    final messenger = ScaffoldMessenger.of(context);
    await s.api.updateMe(name: n, phone: '+852${phone.text.replaceAll(RegExp(r'\D'), '')}', consent: needsConsent);
    await s.signedIn(pendingToken!);
    messenger.showSnackBar(
      SnackBar(content: Text(newAccount ? tr('Your account is ready.') : tr('Your details are saved.'))),
    );
    if (widget.popWhenDone && mounted) Navigator.of(context).pop(true);
  });

  @override
  Widget build(BuildContext context) {
    context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(actions: const [ThemeButton(), LanguageButton()], backgroundColor: Colors.transparent),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(child: widget.logo),
                  const SizedBox(height: 20),
                  Text(
                    widget.title,
                    textAlign: TextAlign.center,
                    style: headStyle(Pal.of(context).ink, 26),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    widget.subtitle,
                    textAlign: TextAlign.center,
                    style: bodyStyle(Pal.of(context).mute, 15.5, height: 1.35),
                  ),
                  const SizedBox(height: 28),
                  if (step == _Step.email) ..._emailStep(),
                  if (step == _Step.code) ..._codeStep(),
                  if (step == _Step.profile) ..._profileStep(),
                  if (error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 14),
                      child: Text(
                        error!,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Pal.of(context).urgent, fontWeight: FontWeight.w600),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _emailStep() => [
    Text(
      tr(
        'Enter your email. If you already have an account, you log in. If the email is new to RabbitOTG, we create your account.',
      ),
      textAlign: TextAlign.center,
      style: bodyStyle(Pal.of(context).mute, 14.5, height: 1.35),
    ),
    const SizedBox(height: 16),
    TextField(
      controller: email,
      keyboardType: TextInputType.emailAddress,
      autofocus: true,
      autocorrect: false,
      autofillHints: const [AutofillHints.email],
      inputFormatters: [LengthLimitingTextInputFormatter(120)],
      onChanged: (_) => setState(() {}),
      onSubmitted: (_) => emailOk && !busy ? sendCode() : null,
      decoration: InputDecoration(labelText: tr('Email address'), hintText: 'you@example.com'),
      style: const TextStyle(fontSize: 18),
    ),
    const SizedBox(height: 8),
    Text(tr('We will email you a 6-digit code.'), style: bodyStyle(Pal.of(context).mute, 13)),
    const SizedBox(height: 20),
    FilledButton(onPressed: emailOk && !busy ? sendCode : null, child: busy ? const _Spin() : Text(tr('Send code'))),
  ];

  List<Widget> _codeStep() => [
    Text(tr('Enter the code we sent to {email}', {'email': address}), textAlign: TextAlign.center),
    const SizedBox(height: 4),
    Text(
      tr('If you cannot find it, check your spam folder.'),
      textAlign: TextAlign.center,
      style: bodyStyle(Pal.of(context).mute, 13),
    ),
    const SizedBox(height: 16),
    TextField(
      controller: code,
      keyboardType: TextInputType.number,
      autofocus: true,
      textAlign: TextAlign.center,
      autofillHints: const [AutofillHints.oneTimeCode],
      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
      onChanged: (_) => setState(() {}),
      onSubmitted: (_) => code.text.length == 6 && !busy ? verify() : null,
      decoration: InputDecoration(labelText: tr('Code')),
      style: const TextStyle(fontSize: 26, letterSpacing: 6),
    ),
    const SizedBox(height: 20),
    FilledButton(
      onPressed: code.text.length == 6 && !busy ? verify : null,
      child: busy ? const _Spin() : Text(tr('Continue')),
    ),
    const SizedBox(height: 8),
    // Wrap: on a narrow phone "Send again in 90 s" goes under "Change email" instead of overflowing
    Wrap(
      alignment: WrapAlignment.spaceBetween,
      children: [
        TextButton(onPressed: busy ? null : () => setState(() => step = _Step.email), child: Text(tr('Change email'))),
        TextButton(
          onPressed: busy || waitLeft > 0 ? null : sendCode,
          child: Text(waitLeft > 0 ? tr('Send again in {n} s', {'n': '$waitLeft'}) : tr('Send again')),
        ),
      ],
    ),
  ];

  List<Widget> _profileStep() => [
    Text(
      newAccount ? tr('Create your account') : tr('Finish setting up your account'),
      textAlign: TextAlign.center,
      style: headStyle(Pal.of(context).ink, 20),
    ),
    const SizedBox(height: 6),
    Text(
      newAccount
          ? tr(
              '{email} is new to RabbitOTG, so we are creating an account for you. Add your name and mobile number to finish.',
              {'email': address},
            )
          : tr('Your account is missing a few details. Add your name and mobile number to finish.'),
      textAlign: TextAlign.center,
      style: bodyStyle(Pal.of(context).mute, 14.5, height: 1.35),
    ),
    const SizedBox(height: 16),
    TextField(
      controller: name,
      autofocus: true,
      textCapitalization: TextCapitalization.words,
      maxLength: 60,
      decoration: InputDecoration(labelText: tr('Your name')),
    ),
    const SizedBox(height: 8),
    PhoneField(controller: phone, onChanged: () => setState(() {})),
    if (needsConsent) ...[
      const SizedBox(height: 12),
      CheckboxListTile(
        value: consent,
        onChanged: (v) => setState(() => consent = v == true),
        controlAffinity: ListTileControlAffinity.leading,
        contentPadding: EdgeInsets.zero,
        title: Text(
          tr(
            'I have read the Personal Information Collection Statement. I agree that RabbitOTG may use my details to run my account and my tasks.',
          ),
          style: const TextStyle(fontSize: 14),
        ),
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: TextButton(
          onPressed: () => launchUrl(Uri.parse('$siteUrl/#privacy'), mode: LaunchMode.externalApplication),
          child: Text(tr('Read the statement')),
        ),
      ),
    ],
    const SizedBox(height: 20),
    FilledButton(
      onPressed: busy ? null : saveProfile,
      child: busy ? const _Spin() : Text(newAccount ? tr('Create my account') : tr('Save and continue')),
    ),
  ];
}

class _Spin extends StatelessWidget {
  const _Spin();
  @override
  Widget build(BuildContext context) =>
      const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white));
}

/// Opens the log-in / sign-up screen on top of the app and returns true when the person signed in (false if they went back).
/// Guests of the customer app use it when they try to ask the assistant or post a job.
Future<bool> askToSignIn(BuildContext context, {required String title, required String subtitle}) async {
  if (context.read<AppState>().status == AuthStatus.signedIn) return true;
  final ok = await Navigator.of(context).push<bool>(
    MaterialPageRoute(
      builder: (_) => LoginScreen(
        logo: const RabbitLogo(h: 56),
        title: title,
        subtitle: subtitle,
        askProfile: true,
        popWhenDone: true,
      ),
    ),
  );
  return ok == true;
}
