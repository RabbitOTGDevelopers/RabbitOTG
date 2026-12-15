import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';
import 'apply.dart';
import 'bank.dart';
import 'home.dart';

/// Only approved workers (status "verified"; the older "active" is treated the same) see jobs.
/// Not applied yet: the application (apply.dart). Applied or registered on the website: a waiting screen that updates
/// by itself. Rejected: a short message. Approved: the job screens (home.dart).
bool _approved(String? status) => status == 'verified' || status == 'active';

class WorkerGate extends StatefulWidget {
  const WorkerGate({super.key});
  @override
  State<WorkerGate> createState() => _WorkerGateState();
}

class _WorkerGateState extends State<WorkerGate> with WidgetsBindingObserver {
  Timer? timer;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    timer = Timer.periodic(const Duration(seconds: 30), (_) => _check());
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _check() {
    final s = context.read<AppState>();
    if (!_approved(s.me?.worker?.status)) s.refresh();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final p = Pal.of(context);
    final w = s.me?.worker;
    if (_approved(w?.status)) return const WorkerHome();
    if (w == null) return const ApplyScreen();
    final rejected = w.status == 'rejected';
    return Scaffold(
      appBar: AppBar(actions: const [ThemeButton(), LanguageButton()]),
      body: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(32),
          children: [
            const SizedBox(height: 30),
            Center(child: Text(rejected ? '🙏' : '⏳', style: const TextStyle(fontSize: 64))),
            const SizedBox(height: 16),
            Text(
              rejected ? tr('Not approved') : tr('We are checking your application'),
              textAlign: TextAlign.center,
              style: headStyle(p.ink, 24),
            ),
            const SizedBox(height: 12),
            Text(
              rejected
                  ? tr('Sorry, we cannot offer you work right now. Please contact us if you think this is a mistake.')
                  : tr('We will approve you as soon as we have checked your documents. This screen updates by itself.'),
              textAlign: TextAlign.center,
              style: bodyStyle(p.mute, 16, height: 1.4),
            ),
            const SizedBox(height: 28),
            if (!rejected && w.fromApp) ...[
              OutlinedButton.icon(
                icon: const Icon(Icons.open_in_new),
                label: Text(tr('Open the application form again')),
                onPressed: () async {
                  final url = await guardedValue(context, s.api.workerForm);
                  if (url != null) await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
                },
              ),
              const SizedBox(height: 12),
            ],
            if (!rejected) const BankCard(),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: s.refresh, child: Text(tr('Check again'))),
            const SizedBox(height: 12),
            TextButton(onPressed: s.logout, child: Text(tr('Sign out'))),
          ],
        ),
      ),
    );
  }
}

/// Runs [f], shows an error message if it fails and returns null then.
Future<T?> guardedValue<T>(BuildContext context, Future<T> Function() f) async {
  try {
    return await f();
  } catch (e) {
    if (context.mounted) showSnack(context, errorText(e));
    return null;
  }
}
