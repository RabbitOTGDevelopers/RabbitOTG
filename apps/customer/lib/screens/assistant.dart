import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'post_task.dart';

/// The customer describes the task to the AI assistant, which asks short questions and fills in a draft.
/// "Review and post" (or "Use the form" at any time) opens the normal form pre-filled; nothing is posted from here.
/// Pops with the new task id, like PostTaskScreen.
class AssistantScreen extends StatefulWidget {
  /// A first message typed on the home screen.
  final String? seed;
  const AssistantScreen({super.key, this.seed});
  @override
  State<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends State<AssistantScreen> {
  static const maxTurns = 29; // the server accepts up to 29 messages
  final turns = <({String role, String content})>[];
  final input = TextEditingController(), scroll = ScrollController();
  TaskDraft draft = const TaskDraft();
  AssistantTurn? last;
  bool sending = false;

  @override
  void initState() {
    super.initState();
    if (widget.seed != null) input.text = widget.seed!;
  }

  @override
  void dispose() {
    input.dispose();
    scroll.dispose();
    super.dispose();
  }

  void toBottom() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (scroll.hasClients)
      scroll.animateTo(
        scroll.position.maxScrollExtent,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
  });

  Future<void> send([String? preset]) async {
    final text = (preset ?? input.text).trim();
    if (text.isEmpty || sending || turns.length >= maxTurns) return;
    // Guests can look around, but the assistant needs an account: ask them to log in first (the text stays here).
    if (context.read<AppState>().status != AuthStatus.signedIn) {
      final ok = await askToSignIn(
        context,
        title: tr('Log in to ask the assistant'),
        subtitle: tr('Create a free account or log in. Your message will still be here when you are back.'),
      );
      if (!ok || !mounted) return;
    }
    final api = context.read<AppState>().api;
    setState(() {
      sending = true;
      turns.add((role: 'user', content: text));
      input.clear();
    });
    toBottom();
    try {
      final r = await api.assistant(turns, Lang.current);
      if (!mounted) return;
      setState(() {
        turns.add((role: 'assistant', content: r.reply));
        last = r;
        if (r.refused) {
          draft = const TaskDraft();
        } else if (!r.draft.isEmpty) {
          draft = r.draft;
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => turns.removeLast()); // keep the conversation valid: it must end with the customer's next message
      input.text = text;
      showSnack(context, errorText(e));
    }
    if (mounted) setState(() => sending = false);
    toBottom();
  }

  Future<void> review() async {
    final nav = Navigator.of(context);
    final id = await nav.push<String>(
      MaterialPageRoute(builder: (_) => PostTaskScreen(draft: draft.isEmpty ? null : draft)),
    );
    if (id != null) nav.pop(id);
  }

  @override
  Widget build(BuildContext context) {
    context.watch<AppState>();
    final full = turns.length >= maxTurns;
    return Scaffold(
      appBar: AppBar(
        title: Text(tr('Post a task')),
        actions: [TextButton(onPressed: review, child: Text(tr('Use the form')))],
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              controller: scroll,
              padding: const EdgeInsets.all(12),
              children: [
                _Bubble(
                  tr(
                    'Hi! Tell me what you need help with, and when and where. I will ask a few questions and fill in the task for you.',
                  ),
                  mine: false,
                ),
                if (turns.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final ex in [
                          tr('I need two helpers for a birthday party this Saturday.'),
                          tr('Find a cleaner for my flat tomorrow morning.'),
                          tr('I need help moving boxes on Sunday.'),
                        ])
                          ActionChip(label: Text(ex), onPressed: () => send(ex)),
                      ],
                    ),
                  ),
                for (final t in turns) _Bubble(t.content, mine: t.role == 'user'),
                if (sending) const _Typing(),
                if (!draft.isEmpty) _DraftCard(draft: draft, ready: last?.ready == true, onReview: review),
                if (full)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(
                      tr('This conversation is long. Tap "Review and post" to finish in the form.'),
                      textAlign: TextAlign.center,
                    ),
                  ),
              ],
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 8, 6),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: input,
                          enabled: !full,
                          minLines: 1,
                          maxLines: 4,
                          maxLength: 500,
                          textCapitalization: TextCapitalization.sentences,
                          onSubmitted: (_) => send(),
                          decoration: InputDecoration(
                            hintText: tr('Describe your task'),
                            counterText: '',
                            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      IconButton.filled(
                        onPressed: sending || full ? null : send,
                        icon: const Icon(Icons.send),
                        tooltip: tr('Send'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    tr(
                      'AI can make mistakes. You check every detail before you pay. Do not type your address or phone number here.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 12, color: Colors.black54),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  final String text;
  final bool mine;
  const _Bubble(this.text, {required this.mine});
  @override
  Widget build(BuildContext context) => Align(
    alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
    child: Container(
      margin: const EdgeInsets.symmetric(vertical: 4),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .8),
      decoration: BoxDecoration(
        color: mine ? Brand.primary : Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: mine ? null : Border.all(color: const Color(0xFFE3EAF3)),
      ),
      child: Text(text, style: TextStyle(color: mine ? Colors.white : Brand.navy, fontSize: 16, height: 1.35)),
    ),
  );
}

class _Typing extends StatelessWidget {
  const _Typing();
  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.centerLeft,
    child: Container(
      margin: const EdgeInsets.symmetric(vertical: 4),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE3EAF3)),
      ),
      child: Semantics(
        label: tr('The assistant is typing'),
        child: const SizedBox(width: 36, height: 12, child: LinearProgressIndicator()),
      ),
    ),
  );
}

/// What the assistant has understood so far; missing items show as "still needed".
class _DraftCard extends StatelessWidget {
  final TaskDraft draft;
  final bool ready;
  final VoidCallback onReview;
  const _DraftCard({required this.draft, required this.ready, required this.onReview});
  @override
  Widget build(BuildContext context) {
    final needed = tr('Still needed');
    Widget row(String k, String? v) => KeyValue(k, v ?? needed);
    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              tr('Your task so far'),
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Brand.navy),
            ),
            const SizedBox(height: 8),
            row(tr('Type of help'), draft.category == null ? null : tr(categoryLabel(draft.category!))),
            row(tr('Task title'), draft.title),
            row(tr('District'), draft.district == null ? null : tr(draft.district!)),
            row(tr('Start time'), draft.startsAt == null ? null : whenText(draft.startsAt!)),
            row(tr('Hours'), draft.hours?.toString()),
            row(tr('Price'), draft.priceHkd == null ? null : hkd(draft.priceHkd! * 100)),
            if (draft.helpers > 1) row(tr('Helpers'), '${draft.helpers}'),
            const SizedBox(height: 10),
            ready
                ? FilledButton(onPressed: onReview, child: Text(tr('Review and post')))
                : OutlinedButton(onPressed: onReview, child: Text(tr('Review and post'))),
          ],
        ),
      ),
    );
  }
}
