import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';
import 'post_task.dart';

/// One task for its customer: status, pay (Stripe page in the browser), cancel, chat, confirm the job is done, rate.
/// When the customer comes back from the payment page, the app asks the server whether the payment went through.
class TaskDetailScreen extends StatefulWidget {
  final String taskId;
  const TaskDetailScreen({super.key, required this.taskId});
  @override
  State<TaskDetailScreen> createState() => _TaskDetailScreenState();
}

/// What the page loads: the task, plus a payment link while payment is still due.
typedef _Loaded = ({Task task, String? payUrl});

class _TaskDetailScreenState extends State<TaskDetailScreen> with WidgetsBindingObserver {
  final key = GlobalKey<AsyncViewState<_Loaded>>();
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Coming back from the payment page in the browser: check straight away.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) key.currentState?.reload(quiet: true);
  }

  Future<_Loaded> load() async {
    final api = context.read<AppState>().api;
    // checkPayment returns the task too, and also asks the payment provider whether the customer has paid.
    final r = await api.checkPayment(widget.taskId);
    return r;
  }

  Future<void> act(Future<Object?> Function() f) async {
    setState(() => busy = true);
    await guarded(context, () async => await f());
    if (!mounted) return;
    setState(() => busy = false);
    key.currentState?.reload(quiet: true);
  }

  Future<bool> sure(String title, String body, String yes) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Back'))),
            TextButton(onPressed: () => Navigator.pop(c, true), child: Text(yes)),
          ],
        ),
      ) ==
      true;

  /// Asks what went wrong (3 to 500 characters) and sends it to the server.
  Future<void> reportProblem(ApiClient api, Task t) async {
    final reason = await showReportDialog(
      context,
      explain: tr('Tell us what went wrong. Your payment stays on hold until we have looked at it.'),
      hint: tr('For example: the helper did not come'),
    );
    if (reason != null) await act(() => api.report(t.id, reason));
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(title: Text(tr('Task'))),
      body: AsyncView<_Loaded>(
        key: key,
        load: load,
        every: const Duration(seconds: 6),
        builder: (_, r) {
          final t = r.task;
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  StatusChip(t),
                  Pill(
                    t.isCash ? tr('Cash') : tr('Card'),
                    color: t.isCash ? Pal.of(context).good : Pal.of(context).royal,
                    icon: t.isCash ? Icons.payments_outlined : Icons.credit_card,
                  ),
                  if (t.helpersTotal > 1)
                    Pill(
                      tr('Helper {a} of {b}', {'a': '${t.helperNo}', 'b': '${t.helpersTotal}'}),
                      color: Pal.of(context).warn,
                      icon: Icons.groups_outlined,
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Text(t.title, style: headStyle(Pal.of(context).ink, 24)),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      KeyValue(tr('Type'), tr(categoryLabel(t.category))),
                      KeyValue(tr('When'), whenText(t.start)),
                      KeyValue(tr('How long'), tr('{n} h', {'n': '${t.hours}'})),
                      KeyValue(tr('Where'), '${tr(t.district)}${t.address == null ? '' : '\n${t.address}'}'),
                      KeyValue(tr(t.helpersTotal > 1 ? 'Price per helper' : 'Price'), hkd(t.priceCents)),
                      KeyValue(tr('Payment'), t.isCash ? tr('Cash to the helper after the job') : tr('Card, held until you confirm')),
                      if (t.description.isNotEmpty) KeyValue(tr('Details'), t.description),
                    ],
                  ),
                ),
              ),
              if (t.photos.isNotEmpty || t.isActive) ...[
                const SizedBox(height: 12),
                _Photos(task: t, onChanged: () => key.currentState?.reload(quiet: true)),
              ],
              if (t.workerName != null) ...[
                const SizedBox(height: 12),
                Card(
                  child: ListTile(
                    leading: PhotoView(photoId: t.workerPhotoId, name: t.workerName!, size: 44),
                    title: Text(t.workerName!, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                      t.workerRating != null && t.workerRating!.count > 0
                          ? '★ ${t.workerRating!.avg} (${t.workerRating!.count})'
                          : tr('New on RabbitOTG'),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              ..._actions(api, t, r.payUrl),
              const SizedBox(height: 24),
            ],
          );
        },
      ),
    );
  }

  List<Widget> _actions(ApiClient api, Task t, String? payUrl) {
    final gap = const SizedBox(height: 10);
    final out = <Widget>[];
    if (t.status == 'awaiting_payment') {
      out.add(
        Text(
          tr(
            'Your task is not visible to helpers until you pay. This is the only payment: the amount is held on your card and only taken when you confirm the job is done.',
          ),
          style: TextStyle(color: Pal.of(context).mute),
        ),
      );
      out.add(gap);
      out.add(
        FilledButton.icon(
          icon: const Icon(Icons.lock_outline),
          onPressed: payUrl == null ? null : () => launchUrl(Uri.parse(payUrl), mode: LaunchMode.externalApplication),
          label: Text(tr('Pay securely')),
        ),
      );
      out.add(gap);
    }
    if (t.status == 'open' && t.helperCancelled) {
      out.add(
        Text(
          tr('The helper who accepted your task had to cancel. Your task is live again for other helpers.'),
          style: TextStyle(color: Pal.of(context).warn, fontWeight: FontWeight.w600),
        ),
      );
      out.add(gap);
    }
    if (t.status == 'open') {
      out.add(
        Text(
          tr('Your task is live. We will show it to helpers who match. You will see their name here when one accepts.'),
          style: TextStyle(color: Pal.of(context).mute),
        ),
      );
      out.add(gap);
    }
    if (const ['accepted', 'in_progress', 'awaiting_confirm', 'completed'].contains(t.status)) {
      out.add(
        OutlinedButton.icon(
          icon: const Icon(Icons.chat_bubble_outline),
          label: Text(tr('Chat with your helper')),
          onPressed: () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ChatScreen(api: api, taskId: t.id, title: t.title),
            ),
          ),
        ),
      );
      out.add(gap);
    }
    // A reported problem (by the customer, the helper or both): the money stays held until RabbitOTG decides.
    if (t.issue && t.isActive) {
      out.add(
        Text(
          t.issueMine
              ? tr('You reported a problem. We will contact you. Your payment stays on hold until this is sorted out.')
              : tr(
                  'Your helper reported a problem with this job. We will contact you. Your payment stays on hold until this is sorted out.',
                ),
          style: TextStyle(color: Pal.of(context).urgent),
        ),
      );
      out.add(gap);
    }
    // The job time is over (the server moves the task here at start + hours, or the helper pressed Finish).
    if (t.status == 'awaiting_confirm' && !t.issue) {
      out.add(
        Text(
          t.autoConfirmAt == null
              ? (t.isCash
                    ? tr('The job time is over. Confirm the job is done and pay your helper in cash.')
                    : tr('The job time is over. Confirm the job is done to release your payment to your helper.'))
              : tr(
                  'The job time is over. Confirm the job is done to release your payment to your helper. If you do nothing, it is released automatically on {time}.',
                  {'time': whenText(t.autoConfirmAt!)},
                ),
          style: TextStyle(color: Pal.of(context).mute),
        ),
      );
      out.add(gap);
    }
    if (t.status == 'in_progress' || t.status == 'awaiting_confirm') {
      out.add(
        FilledButton(
          onPressed: busy
              ? null
              : () async {
                  if (await sure(
                    tr('Confirm the job is done?'),
                    t.isCash
                        ? tr(
                            'Confirming tells us the job was done. Pay your helper HK\$ {amount} in cash.',
                            {'amount': hkd(t.priceCents).replaceFirst('HK\$ ', '')},
                          )
                        : tr(
                            'The HK\$ {amount} held on your card since you posted the task now goes to your helper. This is not a new payment.',
                            {'amount': hkd(t.priceCents).replaceFirst('HK\$ ', '')},
                          ),
                    tr('Confirm'),
                  )) {
                    await act(() => api.confirm(t.id));
                  }
                },
          child: Text(tr('Confirm job is done')),
        ),
      );
      out.add(gap);
    }
    if (t.status == 'completed') {
      if (t.myRating == null) {
        out.add(
          FilledButton.icon(
            icon: const Icon(Icons.star_rounded),
            label: Text(tr('Rate your helper')),
            onPressed: () async {
              if (await showRateDialog(
                context,
                title: tr('How was {name}?', {'name': t.workerName ?? tr('your helper')}),
                onSubmit: (s, c) => api.rate(t.id, s, c),
              )) {
                key.currentState?.reload(quiet: true);
              }
            },
          ),
        );
      } else {
        out.add(
          Center(
            child: Text(
              tr('You rated this job ★ {n}', {'n': '${t.myRating}'}),
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        );
      }
      out.add(gap);
    }
    // Something went wrong (no-show, job not done): stops the automatic confirmation.
    if (const ['accepted', 'in_progress', 'awaiting_confirm'].contains(t.status) && !t.issueMine) {
      out.add(
        TextButton.icon(
          icon: const Icon(Icons.report_outlined),
          label: Text(tr('Report a problem')),
          onPressed: busy ? null : () => reportProblem(api, t),
        ),
      );
      out.add(gap);
    }
    if (const ['awaiting_payment', 'open', 'accepted'].contains(t.status)) {
      out.add(
        OutlinedButton(
          onPressed: busy
              ? null
              : () async {
                  if (await sure(
                    tr('Cancel this task?'),
                    t.payStatus == 'authorized'
                        ? tr('The amount held on your card will be released.')
                        : tr('You can post it again any time.'),
                    tr('Cancel task'),
                  )) {
                    await act(() => api.cancel(t.id));
                  }
                },
          style: OutlinedButton.styleFrom(foregroundColor: Pal.of(context).urgent),
          child: Text(tr('Cancel task')),
        ),
      );
    }
    // Post the same job again (new time; the payment type can be chosen again because it is a new job).
    if (!t.isActive || t.status == 'completed') {
      out.add(const SizedBox(height: 10));
      out.add(
        FilledButton.icon(
          icon: const Icon(Icons.replay_rounded),
          label: Text(tr('Post this job again')),
          onPressed: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => PostTaskScreen(repost: t)),
          ),
        ),
      );
    }
    return out;
  }
}

/// The task's pictures (up to 3). The customer can add or remove them while the task is still live.
class _Photos extends StatelessWidget {
  final Task task;
  final VoidCallback onChanged;
  const _Photos({required this.task, required this.onChanged});
  @override
  Widget build(BuildContext context) {
    final s = context.read<AppState>();
    final mine = task.role == 'customer' && task.isActive;
    return RCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(tr('Pictures (optional)'), style: headStyle(Pal.of(context).ink, 15, weight: FontWeight.w700)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final id in task.photos)
                TaskPhoto(
                  id: id,
                  onDelete: mine
                      ? () async {
                          if (await guarded(context, () => s.api.deletePhoto(id))) onChanged();
                        }
                      : null,
                ),
              if (mine && task.photos.length < 3)
                InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () async {
                    await guarded(context, () async {
                      final data = await pickPhotoBase64(context);
                      if (data == null) return;
                      await s.api.uploadPhoto(data, taskId: task.id);
                    });
                    onChanged();
                  },
                  child: Container(
                    width: 84,
                    height: 84,
                    decoration: BoxDecoration(
                      color: Pal.of(context).ice,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: Pal.of(context).line),
                    ),
                    child: Icon(Icons.add_a_photo_outlined, color: Pal.of(context).royal),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
