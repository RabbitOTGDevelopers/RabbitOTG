import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'format.dart';
import 'i18n.dart';
import 'models.dart';
import 'theme.dart';
import 'widgets.dart';

/// Chat between the customer and the worker on one task. No phone numbers are shared. New messages are fetched every few seconds.
class ChatScreen extends StatefulWidget {
  final ApiClient api;
  final String taskId, title;
  const ChatScreen({super.key, required this.api, required this.taskId, required this.title});
  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final items = <ChatMessage>[];
  final input = TextEditingController(), scroll = ScrollController();
  Timer? timer;
  bool sending = false, loaded = false;
  String? error;

  @override
  void initState() {
    super.initState();
    poll();
    timer = Timer.periodic(const Duration(seconds: 4), (_) => poll());
  }

  @override
  void dispose() {
    timer?.cancel();
    input.dispose();
    scroll.dispose();
    super.dispose();
  }

  Future<void> poll() async {
    try {
      final more = await widget.api.messages(widget.taskId, after: items.isEmpty ? 0 : items.last.id);
      if (!mounted) return;
      setState(() {
        loaded = true;
        error = null;
        items.addAll(more);
      });
      if (more.isNotEmpty) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (scroll.hasClients)
            scroll.animateTo(
              scroll.position.maxScrollExtent,
              duration: const Duration(milliseconds: 200),
              curve: Curves.easeOut,
            );
        });
      }
    } catch (e) {
      if (mounted && !loaded) setState(() => error = errorText(e));
    }
  }

  Future<void> send() async {
    final text = input.text.trim();
    if (text.isEmpty || sending) return;
    setState(() => sending = true);
    final ok = await guarded(context, () => widget.api.send(widget.taskId, text));
    if (!mounted) return;
    setState(() => sending = false);
    if (ok) {
      input.clear();
      await poll();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title, overflow: TextOverflow.ellipsis)),
    body: Column(
      children: [
        Expanded(
          child: !loaded
              ? Center(child: error != null ? Text(error!) : const CircularProgressIndicator())
              : items.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Text(
                      tr('No messages yet. Say hello and agree the details.'),
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Pal.of(context).mute),
                    ),
                  ),
                )
              : ListView.builder(
                  controller: scroll,
                  padding: const EdgeInsets.all(12),
                  itemCount: items.length,
                  itemBuilder: (_, i) => _Bubble(items[i]),
                ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 8, 10),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: input,
                    minLines: 1,
                    maxLines: 4,
                    maxLength: 500,
                    textCapitalization: TextCapitalization.sentences,
                    onSubmitted: (_) => send(),
                    decoration: InputDecoration(
                      hintText: tr('Message'),
                      counterText: '',
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
                    ),
                  ),
                ),
                const SizedBox(width: 4),
                IconButton.filled(onPressed: sending ? null : send, icon: const Icon(Icons.send), tooltip: tr('Send')),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

/// One message: own messages on the right in blue.
class _Bubble extends StatelessWidget {
  final ChatMessage m;
  const _Bubble(this.m);
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Align(
    alignment: m.mine ? Alignment.centerRight : Alignment.centerLeft,
    child: Container(
      margin: const EdgeInsets.symmetric(vertical: 3),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
      decoration: BoxDecoration(
        color: m.mine ? p.btn : p.card,
        borderRadius: BorderRadius.circular(18),
        border: m.mine ? null : Border.all(color: p.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(m.body, style: bodyStyle(m.mine ? Colors.white : p.ink, 16)),
          const SizedBox(height: 2),
          Text(timeOnly(m.at), style: bodyStyle(m.mine ? Colors.white70 : p.mute, 11)),
        ],
      ),
    ),
  );
  }
}
