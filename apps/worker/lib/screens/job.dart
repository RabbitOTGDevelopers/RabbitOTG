import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';

/// One job for the worker: details, Accept (first come, first served), chat, report a problem, cancel (until 10 h
/// before the start) and rating. The address appears only after accepting. There is no check-in or check-out: the
/// server moves the job on by the clock (in progress at the start time, then waiting for the customer at the end).
class JobScreen extends StatefulWidget {
  final String taskId;
  const JobScreen({super.key, required this.taskId});
  @override
  State<JobScreen> createState() => _JobScreenState();
}

class _JobScreenState extends State<JobScreen> {
  final key = GlobalKey<AsyncViewState<Task>>();
  bool busy = false;

  Future<void> act(Future<Object?> Function() f) async {
    setState(() => busy = true);
    await guarded(context, () async => await f());
    if (!mounted) return;
    setState(() => busy = false);
    key.currentState?.reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(title: Text(tr('Job'))),
      body: AsyncView<Task>(
        key: key,
        load: () => api.task(widget.taskId),
        every: const Duration(seconds: 6),
        builder: (_, t) => ListView(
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
                    tr('{n} helpers wanted', {'n': '${t.helpersTotal}'}),
                    color: Pal.of(context).warn,
                    icon: Icons.groups_outlined,
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Text(t.title, style: headStyle(Pal.of(context).ink, 24)),
            const SizedBox(height: 4),
            Text(hkd(t.earningCents), style: headStyle(Pal.of(context).royal, 32)),
            Text(
              t.isCash ? tr('The customer pays you in cash') : tr('You earn, after RabbitOTG\'s share'),
              style: TextStyle(color: Pal.of(context).mute),
            ),
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    KeyValue(tr('Type'), tr(categoryLabel(t.category))),
                    KeyValue(tr('When'), whenText(t.start)),
                    KeyValue(tr('How long'), tr('{n} h', {'n': '${t.hours}'})),
                    KeyValue(tr('Where'), t.address == null ? tr(t.district) : '${tr(t.district)}\n${t.address}'),
                    if (t.customerName != null) KeyValue(tr('Customer'), t.customerName!),
                    KeyValue(tr('Payment'), t.isCash ? tr('Cash from the customer') : tr('Card, paid to you by RabbitOTG')),
                    if (t.description.isNotEmpty) KeyValue(tr('Details'), t.description),
                  ],
                ),
              ),
            ),
            if (t.photos.isNotEmpty) ...[
              const SizedBox(height: 12),
              RCard(
                child: Wrap(spacing: 10, runSpacing: 10, children: [for (final id in t.photos) TaskPhoto(id: id)]),
              ),
            ],
            if (t.address == null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  tr('The exact address is shown after you accept.'),
                  style: TextStyle(color: Pal.of(context).mute),
                ),
              ),
            const SizedBox(height: 16),
            ..._actions(api, t),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  /// Asks what went wrong and sends it. The customer's payment then waits for RabbitOTG's decision.
  Future<void> reportProblem(ApiClient api, Task t) async {
    final reason = await showReportDialog(
      context,
      explain: tr(
        'Tell us what went wrong. RabbitOTG will look at it and contact you. The payment for this job is on hold until then.',
      ),
      hint: tr('For example: nobody was home'),
    );
    if (reason != null) await act(() => api.report(t.id, reason));
  }

  /// Cancel, allowed until [Task.cancelUntil] (10 h before the start; the server checks it too). The job goes back to
  /// other helpers and this worker cannot take it again.
  List<Widget> _cancel(ApiClient api, Task t, Widget gap) {
    final until = t.cancelUntil;
    if (until == null || DateTime.now().isAfter(until)) {
      return [
        Text(
          tr(
            'It is less than 10 hours to the start, so you can no longer cancel. If something is wrong, report a problem.',
          ),
          style: TextStyle(color: Pal.of(context).mute),
        ),
      ];
    }
    return [
      gap,
      OutlinedButton(
        style: OutlinedButton.styleFrom(foregroundColor: Pal.of(context).urgent),
        onPressed: busy
            ? null
            : () async {
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (c) => AlertDialog(
                    title: Text(tr('Cancel this job?')),
                    content: Text(
                      tr('The job goes back to other helpers and you cannot take it again. The customer is told.'),
                    ),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Back'))),
                      TextButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Cancel job'))),
                    ],
                  ),
                );
                if (yes != true || !mounted) return;
                setState(() => busy = true);
                final nav = Navigator.of(context), messenger = ScaffoldMessenger.of(context);
                final done = await guarded(context, () => api.cancel(t.id));
                if (!mounted) return;
                setState(() => busy = false);
                if (done) {
                  messenger.showSnackBar(SnackBar(content: Text(tr('You cancelled the job.'))));
                  nav.pop(); // the job is no longer theirs
                } else {
                  key.currentState?.reload(quiet: true);
                }
              },
        child: Text(tr('Cancel this job')),
      ),
      const SizedBox(height: 6),
      Text(
        tr('You can cancel until {time}.', {'time': whenText(until)}),
        style: TextStyle(color: Pal.of(context).mute),
      ),
    ];
  }

  List<Widget> _actions(ApiClient api, Task t) {
    const gap = SizedBox(height: 10);
    final out = <Widget>[];
    if (t.role == 'viewer' && t.status == 'open') {
      out.add(
        SlideToConfirm(
          label: tr('Slide to accept'),
          enabled: !busy,
          onConfirm: () async {
            await guarded(context, () => api.accept(t.id));
            if (mounted) key.currentState?.reload(quiet: true);
          },
        ),
      );
      out.add(gap);
      out.add(
        Text(
          t.isCash
              ? tr('The customer will pay you in cash after the job. Only accept if you can be there on time.')
              : tr('The customer has already paid. Only accept if you can be there on time.'),
          style: TextStyle(color: Pal.of(context).mute),
        ),
      );
      out.add(gap);
      // the same 10 h rule the server applies when the worker cancels (lib/app/api.js WORKER_CANCEL_MS)
      final late = t.start.difference(DateTime.now()) < const Duration(hours: 10);
      out.add(
        Text(
          late
              ? tr('This job starts in less than 10 hours. Once you accept, you cannot cancel it.')
              : tr('You can cancel up to 10 hours before the start. After that you cannot.'),
          style: TextStyle(color: late ? Pal.of(context).warn : Pal.of(context).mute),
        ),
      );
    }
    if (t.role == 'worker') {
      if (t.address != null) {
        out.add(
          OutlinedButton.icon(
            icon: const Icon(Icons.map_outlined),
            label: Text(tr('Open in maps')),
            onPressed: () => launchUrl(
              Uri.https('www.google.com', '/maps/search/', {
                'api': '1',
                'query': '${t.address}, ${t.district}, Hong Kong',
              }),
              mode: LaunchMode.externalApplication,
            ),
          ),
        );
        out.add(gap);
      }
      if (const ['accepted', 'in_progress', 'awaiting_confirm', 'completed'].contains(t.status)) {
        out.add(
          OutlinedButton.icon(
            icon: const Icon(Icons.chat_bubble_outline),
            label: Text(tr('Chat with the customer')),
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
      // no check-in or check-out: the job starts and ends by itself at the booked times
      if (t.status == 'accepted' && t.endAt != null) {
        out.add(
          Text(
            tr('No need to check in or out. The job starts at {start} and ends at {end} by itself.', {
              'start': whenText(t.start),
              'end': timeOnly(t.endAt!),
            }),
            style: TextStyle(color: Pal.of(context).mute),
          ),
        );
        out.add(gap);
      }
      if (t.status == 'in_progress' && t.endAt != null) {
        out.add(
          Text(
            tr('The job is in progress until {end}.', {'end': timeOnly(t.endAt!)}),
            style: TextStyle(color: Pal.of(context).mute),
          ),
        );
        out.add(gap);
      }
      if (t.issue && t.isActive) {
        out.add(
          Text(
            t.issueMine
                ? tr(
                    'You reported a problem. RabbitOTG will look at it and contact you. The payment for this job is on hold until then.',
                  )
                : tr('The customer reported a problem with this job. RabbitOTG will look at it and contact you.'),
            style: TextStyle(color: Pal.of(context).urgent),
          ),
        );
        out.add(gap);
      } else if (t.status == 'awaiting_confirm') {
        out.add(
          Text(
            t.isCash
                ? tr('Waiting for the customer to confirm. Collect the cash from them.')
                : t.autoConfirmAt == null
                ? tr('Waiting for the customer to confirm. Your earnings are added when they do.')
                : tr(
                    'Waiting for the customer to confirm. Your earnings are added when they do, or automatically on {time}.',
                    {'time': whenText(t.autoConfirmAt!)},
                  ),
            style: TextStyle(color: Pal.of(context).mute),
          ),
        );
      }
      if (const ['accepted', 'in_progress', 'awaiting_confirm'].contains(t.status) && !t.issueMine) {
        out.add(
          TextButton.icon(
            icon: const Icon(Icons.report_outlined),
            label: Text(tr('Report a problem')),
            onPressed: busy ? null : () => reportProblem(api, t),
          ),
        );
      }
      if (t.status == 'accepted') out.addAll(_cancel(api, t, gap));
      if (t.status == 'cancelled') {
        out.add(Text(tr('The customer cancelled this job.'), style: TextStyle(color: Pal.of(context).mute)));
      }
      if (t.status == 'completed') {
        if (t.myRating == null) {
          out.add(
            FilledButton.icon(
              icon: const Icon(Icons.star_rounded),
              label: Text(tr('Rate the customer')),
              onPressed: () async {
                if (await showRateDialog(
                  context,
                  title: tr('How was your customer?'),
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
      }
    }
    return out;
  }
}
