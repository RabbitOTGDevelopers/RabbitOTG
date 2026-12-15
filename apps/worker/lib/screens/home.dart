import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';
import 'bank.dart';
import 'job.dart';

/// Partner app for an approved worker: Jobs (the matching feed, every 15 s, with filters and sorting), My jobs,
/// Wallet (what RabbitOTG owes you, bank details) and Menu (profile, appearance, language, help).
class WorkerHome extends StatefulWidget {
  const WorkerHome({super.key});
  @override
  State<WorkerHome> createState() => _WorkerHomeState();
}

class _WorkerHomeState extends State<WorkerHome> {
  int tab = 0;
  final feedKey = GlobalKey<AsyncViewState<List<Task>>>(), jobsKey = GlobalKey<AsyncViewState<List<Task>>>();
  String? category; // null: every kind of work
  String pay = 'all'; // all, cash, digital
  bool byPay = false; // false: soonest first, true: highest pay first

  Future<void> open(String id) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => JobScreen(taskId: id)));
    feedKey.currentState?.reload(quiet: true);
    jobsKey.currentState?.reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final titles = [tr('Jobs'), tr('My jobs'), tr('Wallet'), tr('Menu')];
    return Scaffold(
      appBar: AppBar(
        title: tab == 0 ? const RabbitLogo(h: 32) : Text(titles[tab]),
        actions: const [ThemeButton(), LanguageButton()],
      ),
      body: IndexedStack(
        index: tab,
        children: [
          AsyncView<List<Task>>(
            key: feedKey,
            load: s.api.feed,
            every: const Duration(seconds: 15),
            builder: (_, tasks) => _feed(tasks),
          ),
          AsyncView<List<Task>>(
            key: jobsKey,
            load: s.api.jobs,
            every: const Duration(seconds: 20),
            builder: (_, tasks) =>
                tasks.isEmpty ? emptyScroll(tr('You have not taken any jobs yet.'), icon: '🐰') : _list(tasks),
          ),
          AsyncView<Earnings>(load: s.api.earnings, builder: (_, e) => _wallet(e)),
          ProfileBody(
            extra: [
              const BankCard(),
              const SizedBox(height: 12),
              RCard(
                padding: EdgeInsets.zero,
                child: Column(
                  children: [
                    MenuTile(
                      icon: Icons.help_outline,
                      title: tr('Help and contact'),
                      subtitle: tr('Questions, problems, or how payouts work'),
                      onTap: () => launchUrl(Uri.parse(siteUrl), mode: LaunchMode.externalApplication),
                    ),
                    MenuTile(
                      icon: Icons.privacy_tip_outlined,
                      title: tr('Privacy statement'),
                      onTap: () => launchUrl(Uri.parse('$siteUrl/#privacy'), mode: LaunchMode.externalApplication),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (i) => setState(() => tab = i),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.search),
            label: tr('Jobs'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.work_outline),
            selectedIcon: const Icon(Icons.work),
            label: tr('My jobs'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: const Icon(Icons.account_balance_wallet),
            label: tr('Wallet'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.menu),
            label: tr('Menu'),
          ),
        ],
      ),
    );
  }

  /// The feed with its filter bar: kind of work, cash or card, and the sort order.
  Widget _feed(List<Task> all) {
    final p = Pal.of(context);
    var tasks = all
        .where((t) => (category == null || t.category == category) && (pay == 'all' || t.payMode == pay))
        .toList();
    tasks.sort(
      (a, b) => byPay ? b.earningCents.compareTo(a.earningCents) : a.start.compareTo(b.start),
    );
    final kinds = {for (final t in all) t.category};
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              ChoiceChip(
                label: Text(tr('All work')),
                selected: category == null,
                onSelected: (_) => setState(() => category = null),
              ),
              for (final c in categories.where((c) => kinds.contains(c.id)))
                Padding(
                  padding: const EdgeInsets.only(left: 8),
                  child: ChoiceChip(
                    label: Text('${c.icon} ${tr(c.label)}'),
                    selected: category == c.id,
                    onSelected: (_) => setState(() => category = category == c.id ? null : c.id),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            for (final (id, label) in [('all', tr('Any payment')), ('cash', tr('Cash')), ('digital', tr('Card'))])
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(label: Text(label), selected: pay == id, onSelected: (_) => setState(() => pay = id)),
              ),
            const Spacer(),
            TextButton.icon(
              onPressed: () => setState(() => byPay = !byPay),
              icon: Icon(Icons.swap_vert, size: 18, color: p.royal),
              label: Text(byPay ? tr('Highest pay') : tr('Soonest')),
            ),
          ],
        ),
        const SizedBox(height: 6),
        if (tasks.isEmpty)
          Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              children: [
                const Text('🔎', style: TextStyle(fontSize: 48)),
                const SizedBox(height: 12),
                Text(
                  all.isEmpty
                      ? tr('No jobs match you right now. New jobs appear here by themselves. Pull down to refresh.')
                      : tr('No jobs match these filters.'),
                  textAlign: TextAlign.center,
                  style: bodyStyle(p.mute, 16),
                ),
              ],
            ),
          ),
        for (final t in tasks)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: TaskCard(task: t, showEarning: true, onTap: () => open(t.id)),
          ),
      ],
    );
  }

  Widget _list(List<Task> tasks) => ListView.separated(
    physics: const AlwaysScrollableScrollPhysics(),
    padding: const EdgeInsets.all(16),
    itemCount: tasks.length,
    separatorBuilder: (_, _) => const SizedBox(height: 12),
    itemBuilder: (_, i) => TaskCard(task: tasks[i], showEarning: true, onTap: () => open(tasks[i].id)),
  );

  Widget _wallet(Earnings e) {
    final p = Pal.of(context);
    final hasBank = context.read<AppState>().me?.worker?.bank != null;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      children: [
        if (!hasBank)
          RCard(
            color: p.dark ? p.ice : const Color(0xFFFFF4D6),
            child: Row(
              children: [
                Icon(Icons.info_outline, color: p.warn),
                const SizedBox(width: 12),
                Expanded(child: Text(tr('Add your bank details so we can pay you.'), style: bodyStyle(p.ink, 14.5))),
                TextButton(onPressed: () => showBankSheet(context), child: Text(tr('Add'))),
              ],
            ),
          ),
        if (!hasBank) const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [p.hdbg, p.dark ? p.hdbg : Brand.sky],
            ),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(tr('RabbitOTG owes you'), style: bodyStyle(Colors.white70, 14)),
              const SizedBox(height: 4),
              Text(hkd(e.owedCents), style: headStyle(Colors.white, 38)),
              const SizedBox(height: 4),
              Text(tr('Paid by bank transfer.'), style: bodyStyle(Colors.white70, 13)),
            ],
          ),
        ),
        const SizedBox(height: 12),
        RCard(
          child: Row(
            children: [
              Expanded(child: Figure(hkd(e.paidCents), tr('Paid out'))),
              Expanded(child: Figure('${e.jobs}', tr('Card jobs done'))),
              Expanded(
                child: Figure(e.rating.count == 0 ? '-' : '★ ${e.rating.avg}', tr('Rating')),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        const BankCard(),
        const SizedBox(height: 12),
        Text(
          tr(
            'Card jobs: amounts are what is left after RabbitOTG\'s share, and RabbitOTG pays you. Cash jobs: the customer pays you directly, so they do not show here.',
          ),
          style: bodyStyle(p.mute, 13.5, height: 1.4),
        ),
      ],
    );
  }
}
