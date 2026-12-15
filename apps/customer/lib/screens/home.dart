import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'assistant.dart';
import 'post_task.dart';
import 'task_detail.dart';

/// Customer home. Guests can look around (Popular ideas, the form); logging in is asked for when they send a message to
/// the assistant or post a job. Tabs: Home (assistant bar, Popular, post again), My tasks (refreshed every 20 s), Profile.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  int tab = 0;
  final listKey = GlobalKey<AsyncViewState<List<Task>>>();
  final ask = TextEditingController();

  /// The "Popular" ideas. There is no usage data yet, so the server picks a fresh random set: it changes a little every
  /// time the app is opened (and on pull-to-refresh).
  late Future<List<JobIdea>> popular = _loadPopular();
  Future<List<Task>>? again; // the customer's tasks for "Post again"; loaded once per visit

  Future<List<JobIdea>> _loadPopular() => context.read<AppState>().api.popular(Lang.current);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    ask.dispose();
    super.dispose();
  }

  // Coming back to the app counts as entering it again: new Popular ideas.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      setState(() {
        popular = _loadPopular();
        again = null;
      });
    }
  }

  bool get signedIn => context.read<AppState>().status == AuthStatus.signedIn;

  Future<void> goPost(Widget screen) async {
    final id = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => screen));
    if (id != null && mounted) {
      setState(() {
        tab = 1;
        again = null;
      });
      listKey.currentState?.reload(quiet: true);
      await open(id);
    }
  }

  Future<void> open(String id) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => TaskDetailScreen(taskId: id)));
    listKey.currentState?.reload(quiet: true);
  }

  Future<void> login() => askToSignIn(
    context,
    title: tr('Log in or create an account'),
    subtitle: tr('Create a free account or log in to post tasks and book helpers.'),
  );

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final p = Pal.of(context);
    final titles = [tr('Home'), tr('My tasks'), tr('Profile')];
    return Scaffold(
      appBar: AppBar(
        title: tab == 0 ? const RabbitLogo(h: 34) : Text(titles[tab]),
        actions: const [ThemeButton(), LanguageButton()],
      ),
      body: switch (tab) {
        0 => _homeTab(s, p),
        1 => _tasksTab(s),
        _ => s.status == AuthStatus.signedIn ? const ProfileBody() : _guestPrompt(tr('Log in to see your profile.')),
      },
      floatingActionButton: tab == 1 && s.status == AuthStatus.signedIn
          ? FloatingActionButton.extended(
              onPressed: () => goPost(const AssistantScreen()),
              icon: const Icon(Icons.add),
              label: Text(tr('Post a task')),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (i) => setState(() => tab = i),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home),
            label: tr('Home'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.list_alt_outlined),
            selectedIcon: const Icon(Icons.list_alt),
            label: tr('My tasks'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline),
            selectedIcon: const Icon(Icons.person),
            label: tr('Profile'),
          ),
        ],
      ),
    );
  }

  Widget _guestPrompt(String text) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const RabbitMark(h: 72),
          const SizedBox(height: 16),
          Text(text, textAlign: TextAlign.center, style: bodyStyle(Pal.of(context).mute, 16)),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: login,
            style: FilledButton.styleFrom(minimumSize: const Size(200, 52)),
            child: Text(tr('Log in or sign up')),
          ),
        ],
      ),
    ),
  );

  Widget _tasksTab(AppState s) {
    if (s.status != AuthStatus.signedIn) return _guestPrompt(tr('Log in to see the tasks you posted.'));
    return AsyncView<List<Task>>(
      key: listKey,
      load: s.api.myTasks,
      every: const Duration(seconds: 20),
      builder: (_, tasks) => tasks.isEmpty
          ? emptyScroll(tr('No tasks yet. Tap "Post a task" and a helper can take it.'), icon: '🐰')
          : ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
              itemCount: tasks.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (_, i) => TaskCard(task: tasks[i], onTap: () => open(tasks[i].id)),
            ),
    );
  }

  Widget _homeTab(AppState s, Pal p) {
    final name = (s.user?.name ?? '').split(' ').first;
    return RefreshIndicator(
      onRefresh: () async {
        setState(() => popular = _loadPopular());
        await popular.catchError((_) => <JobIdea>[]);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Text(
            name.isEmpty ? tr('What do you need help with?') : tr('Hi {name}, what do you need?', {'name': name}),
            style: headStyle(p.ink, 24, height: 1.2),
          ),
          const SizedBox(height: 14),
          // the assistant bar: sending asks guests to log in first (assistant.dart)
          Container(
            padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
            decoration: BoxDecoration(
              gradient: LinearGradient(colors: [p.hdbg, p.dark ? p.hdbg : Brand.sky]),
              borderRadius: BorderRadius.circular(22),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.auto_awesome, color: Colors.white, size: 18),
                    const SizedBox(width: 8),
                    Text(tr('Ask the assistant'), style: headStyle(Colors.white, 15, weight: FontWeight.w700)),
                  ],
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.only(left: 14, right: 4),
                  decoration: BoxDecoration(color: p.card, borderRadius: BorderRadius.circular(16)),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: ask,
                          textInputAction: TextInputAction.send,
                          onSubmitted: (_) => _sendAsk(),
                          decoration: InputDecoration(
                            hintText: tr('e.g. I need a tutor on Friday evening'),
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: _sendAsk,
                        icon: Icon(Icons.arrow_circle_right_rounded, color: p.btn, size: 34),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
              ],
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => goPost(const PostTaskScreen()),
            icon: const Icon(Icons.edit_note),
            label: Text(tr('Fill in the form myself')),
          ),
          SectionTitle(tr('Popular')),
          FutureBuilder<List<JobIdea>>(
            future: popular,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
              }
              final ideas = snap.data;
              if (ideas == null) {
                return Padding(
                  padding: const EdgeInsets.all(8),
                  child: Text(tr('No connection. Check your internet and try again.'), style: bodyStyle(p.mute, 14)),
                );
              }
              return Column(
                children: [
                  for (final i in ideas)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _IdeaCard(idea: i, onTap: () => goPost(PostTaskScreen(idea: i))),
                    ),
                ],
              );
            },
          ),
          if (s.status == AuthStatus.signedIn) ..._again(s),
        ],
      ),
    );
  }

  Future<void> _sendAsk() async {
    final text = ask.text.trim();
    ask.clear();
    FocusScope.of(context).unfocus();
    await goPost(AssistantScreen(seed: text.isEmpty ? null : text));
  }

  /// "Post again": the customer's finished or cancelled jobs, one tap to copy them into the form.
  List<Widget> _again(AppState s) => [
    SectionTitle(tr('Post again')),
    FutureBuilder<List<Task>>(
      future: again ??= s.api.myTasks(),
      builder: (context, snap) {
        final old = (snap.data ?? const <Task>[]).where((t) => !t.isActive).take(3).toList();
        if (old.isEmpty) {
          return Text(
            tr('Jobs you finished will show here, so you can post them again in one tap.'),
            style: bodyStyle(Pal.of(context).mute, 14),
          );
        }
        return Column(
          children: [
            for (final t in old)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: RCard(
                  onTap: () => goPost(PostTaskScreen(repost: t)),
                  child: Row(
                    children: [
                      Icon(Icons.replay_rounded, color: Pal.of(context).royal),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(t.title, style: headStyle(Pal.of(context).ink, 15, weight: FontWeight.w700)),
                      ),
                      Text(hkd(t.priceCents), style: bodyStyle(Pal.of(context).mute, 14)),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    ),
  ];
}

/// One "Popular" idea: tap to open the form with it filled in.
class _IdeaCard extends StatelessWidget {
  final JobIdea idea;
  final VoidCallback onTap;
  const _IdeaCard({required this.idea, required this.onTap});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final cat = categories.firstWhere((c) => c.id == idea.category, orElse: () => categories.last);
    return RCard(
      onTap: onTap,
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: p.ice, borderRadius: BorderRadius.circular(14)),
            child: Text(cat.icon, style: const TextStyle(fontSize: 24)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(idea.title, style: headStyle(p.ink, 16, weight: FontWeight.w700)),
                const SizedBox(height: 3),
                Text(
                  tr('{n} h  ·  about HK\$ {price}', {'n': '${idea.hours}', 'price': '${idea.priceHkd}'}),
                  style: bodyStyle(p.mute, 13),
                ),
              ],
            ),
          ),
          Icon(Icons.chevron_right_rounded, color: p.mute),
        ],
      ),
    );
  }
}
