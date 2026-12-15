import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';

/// Applying to be a partner (worker), inside the app. Three small steps:
///  1. name, mobile, the kinds of work and the areas (kept in our database, used to match jobs);
///  2. the ID documents (HKID, or visa + NOL + passport if not local, and a selfie) go to the owner's private Google Form,
///     never into our database: the button opens that form with the email filled in;
///  3. "I have sent the form": the owner checks the answers and approves the application.
class ApplyScreen extends StatefulWidget {
  const ApplyScreen({super.key});
  @override
  State<ApplyScreen> createState() => _ApplyScreenState();
}

class _ApplyScreenState extends State<ApplyScreen> {
  final name = TextEditingController(), phone = TextEditingController();
  final skills = <String>{}, areas = <String>{};
  bool anywhere = false, nonLocal = false, consent = false, opened = false, busy = false, tried = false;
  String? error;

  @override
  void initState() {
    super.initState();
    final u = context.read<AppState>().user;
    name.text = u?.name ?? '';
    phone.text = groupPhone((u?.phone ?? '').replaceFirst('+852', ''));
  }

  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    super.dispose();
  }

  bool get phoneOk => RegExp(r'^[5679]\d{7}$').hasMatch(phone.text.replaceAll(RegExp(r'\D'), ''));
  bool get detailsOk =>
      name.text.trim().length >= 2 && phoneOk && skills.isNotEmpty && (anywhere || areas.isNotEmpty) && consent;

  /// Saves step 1. [formSent] is true only when the person says they sent the Google Form.
  Future<void> save({required bool formSent}) async {
    final s = context.read<AppState>();
    final me = await s.api.applyAsWorker(
      name: name.text.trim(),
      phone: '+852${phone.text.replaceAll(RegExp(r'\D'), '')}',
      skills: skills.toList(),
      areas: anywhere ? const [] : areas.toList(),
      anywhere: anywhere,
      nonLocal: nonLocal,
      formSent: formSent,
      consent: consent,
    );
    s.setMe(me);
  }

  Future<void> openForm() async {
    setState(() => tried = true);
    if (!detailsOk) {
      setState(() => error = tr('Please fill in every step above, and tick the box.'));
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    final s = context.read<AppState>();
    try {
      await save(formSent: false);
      final url = await s.api.workerForm();
      if (url == null) {
        error = tr('The application form is not ready yet. Your details are saved. Please try again soon.');
      } else {
        opened = true;
        await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      error = errorText(e);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> sent() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await save(formSent: true);
    } catch (e) {
      error = errorText(e);
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final s = context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(actions: const [ThemeButton(), LanguageButton()]),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
        children: [
          Text(tr('Become a Partner'), style: headStyle(p.ink, 26)),
          const SizedBox(height: 6),
          Text(
            tr('Tell us about you, then send your documents. We check everything before you see jobs. Registering does not guarantee work.'),
            style: bodyStyle(p.mute, 14.5, height: 1.4),
          ),
          SectionTitle(tr('1. About you')),
          RCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: name,
                  textCapitalization: TextCapitalization.words,
                  maxLength: 60,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: tr('Your name'),
                    helperText: tr('As on your ID.'),
                    errorText: tried && name.text.trim().length < 2 ? tr('Please enter your name.') : null,
                  ),
                ),
                const SizedBox(height: 8),
                PhoneField(controller: phone, onChanged: () => setState(() {})),
                if (tried && !phoneOk)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(tr('Enter a Hong Kong mobile number with 8 digits.'), style: TextStyle(color: p.urgent)),
                  ),
                const SizedBox(height: 16),
                Text(tr('What work can you do?'), style: headStyle(p.ink, 15, weight: FontWeight.w700)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final c in categories)
                      FilterChip(
                        label: Text('${c.icon}  ${tr(c.label)}'),
                        selected: skills.contains(c.id),
                        onSelected: (v) => setState(() => v ? skills.add(c.id) : skills.remove(c.id)),
                      ),
                  ],
                ),
                if (tried && skills.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(tr('Choose at least one.'), style: TextStyle(color: p.urgent)),
                  ),
                const SizedBox(height: 16),
                Text(tr('Where can you work?'), style: headStyle(p.ink, 15, weight: FontWeight.w700)),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: anywhere,
                  onChanged: (v) => setState(() => anywhere = v),
                  title: Text(tr('Anywhere in Hong Kong')),
                ),
                if (!anywhere)
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final d in districts)
                        FilterChip(
                          label: Text(tr(d)),
                          selected: areas.contains(d),
                          onSelected: (v) => setState(() => v ? areas.add(d) : areas.remove(d)),
                        ),
                    ],
                  ),
                if (tried && !anywhere && areas.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(tr('Choose at least one area.'), style: TextStyle(color: p.urgent)),
                  ),
              ],
            ),
          ),
          SectionTitle(tr('2. Your documents')),
          RCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: nonLocal,
                  onChanged: (v) => setState(() => nonLocal = v),
                  title: Text(tr('I am not a Hong Kong resident')),
                  subtitle: Text(tr('Non-local applicants also send their visa, NOL and passport.')),
                ),
                const Divider(),
                const SizedBox(height: 8),
                Text(tr('The form asks for:'), style: headStyle(p.ink, 14, weight: FontWeight.w700)),
                const SizedBox(height: 6),
                for (final line in [
                  tr('Your name, mobile number and email'),
                  nonLocal ? tr('Visa, NOL and passport (photos)') : tr('Your HKID (photo)'),
                  tr('A selfie'),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(Icons.check_circle_outline, size: 18, color: p.good),
                        const SizedBox(width: 8),
                        Expanded(child: Text(line, style: bodyStyle(p.ink, 14))),
                      ],
                    ),
                  ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: p.ice, borderRadius: BorderRadius.circular(12)),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.lock_outline, size: 18, color: p.royal),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          tr('For your privacy, your documents go to our private form. They are not saved in the app or its database. Use the same email as here: {email}', {
                            'email': s.user?.email ?? '',
                          }),
                          style: bodyStyle(p.ink, 13, height: 1.35),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                CheckboxListTile(
                  value: consent,
                  onChanged: (v) => setState(() => consent = v == true),
                  controlAffinity: ListTileControlAffinity.leading,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    tr('I have read the Personal Information Collection Statement. I agree that RabbitOTG may use my details to check my application and run my account.'),
                    style: const TextStyle(fontSize: 13.5),
                  ),
                ),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: () => launchUrl(Uri.parse('$siteUrl/#privacy'), mode: LaunchMode.externalApplication),
                    child: Text(tr('Read the statement')),
                  ),
                ),
                const SizedBox(height: 4),
                FilledButton.icon(
                  onPressed: busy ? null : openForm,
                  icon: const Icon(Icons.open_in_new),
                  label: Text(opened ? tr('Open the form again') : tr('Open the application form')),
                ),
              ],
            ),
          ),
          SectionTitle(tr('3. Done?')),
          RCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr('After you send the form, come back and tap the button. We then check your application.'),
                  style: bodyStyle(p.mute, 14, height: 1.4),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: busy || !opened ? null : sent,
                  child: busy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                        )
                      : Text(tr('I have sent the form')),
                ),
              ],
            ),
          ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: Text(
                error!,
                textAlign: TextAlign.center,
                style: TextStyle(color: p.urgent, fontWeight: FontWeight.w600),
              ),
            ),
          const SizedBox(height: 12),
          TextButton(onPressed: s.logout, child: Text(tr('Sign out'))),
        ],
      ),
    );
  }
}
