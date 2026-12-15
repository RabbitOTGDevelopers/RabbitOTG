import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'api.dart';
import 'app_state.dart';
import 'constants.dart';
import 'format.dart';
import 'i18n.dart';
import 'models.dart';
import 'theme.dart';
import 'ui.dart';

/// Plain-language text for each error word the server can send.
String errorText(Object e) {
  final code = e is ApiException ? e.code : 'server';
  return switch (code) {
    'network' => tr('No connection. Check your internet and try again.'),
    'invalid_phone' => tr('Enter a Hong Kong mobile number with 8 digits.'),
    'bad_code' => tr('That code is not right. Try again.'),
    'rate' => tr('Too many attempts. Please try again later.'),
    'too_soon' => tr('Please wait a moment before asking for a new code.'),
    'captcha_required' || 'captcha_failed' => tr('We could not check that you are not a robot. Please try again.'),
    'code_expired' => tr('This code no longer works. Tap "Send again" for a new one.'),
    'email_unavailable' || 'email_failed' => tr('We could not send the code. Please try again soon.'),
    'ai_busy' => tr('The assistant is busy right now. Please fill in the form instead.'),
    'ai_unavailable' || 'ai_failed' => tr('The assistant could not answer. Try again, or fill in the form instead.'),
    'invalid_bank' => tr('Enter the bank name, the account holder and the account number (6 to 20 digits).'),
    'invalid_photo' => tr('That picture could not be used. Try a smaller one.'),
    'too_many_photos' => tr('You can add up to 3 pictures to a task.'),
    'already_registered' => tr('You already registered as a worker on our website. Log in with that email.'),
    'already_in_group' => tr('You already took one place in this job.'),
    'need_balance' => tr('You need more unwithdrawn earnings to take a cash job.'),
    'consent_required' => tr('Please tick the box to accept the privacy statement.'),
    'invalid_name' => tr('Please enter your name.'),
    'invalid_email' => tr('That email address does not look right.'),
    'profile_required' => tr('Please add your name and mobile number in your profile first.'),
    'invalid_price' => tr('The price must be between HK\$ {min} and HK\$ {max}.', {
      'min': '$minPriceHkd',
      'max': '$maxPriceHkd',
    }),
    'invalid_time' => tr('Choose a start time at least 30 minutes from now and within {n} days.', {
      'n': '$maxDaysAhead',
    }),
    'too_many_tasks' => tr('You have too many open tasks. Finish or cancel one first.'),
    'taken' => tr('Sorry, this task is no longer available.'),
    'bad_state' => tr('This task has changed. Pull down to refresh.'),
    'too_late' => tr('It is less than 10 hours to the start, so this job can no longer be cancelled.'),
    'dropped' => tr('You cancelled this job before, so you cannot take it again.'),
    'not_paid' => tr('This task has not been paid yet.'),
    'payment_failed' || 'payments_unavailable' => tr('The payment could not be processed. Please try again.'),
    'payment_expired' => tr('The payment page expired. Post the task again.'),
    'already_rated' => tr('You already rated this task.'),
    'worker_not_active' => tr('Your registration is not approved yet.'),
    'not_a_worker' => tr('Please apply as a worker first.'),
    'forbidden' => tr('You cannot do that.'),
    'unauthorized' => tr('Please sign in again.'),
    'not_found' => tr('We could not find that.'),
    _ => tr('Something went wrong. Please try again.'),
  };
}

void showSnack(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), behavior: SnackBarBehavior.floating));
}

/// Runs [action], shows any error as a message, and returns whether it worked.
Future<bool> guarded(BuildContext context, Future<void> Function() action) async {
  try {
    await action();
    return true;
  } catch (e) {
    if (context.mounted) showSnack(context, errorText(e));
    return false;
  }
}

/// Loads data, shows a spinner, an error with Retry, or the content. Pull down to refresh; optional automatic refresh.
class AsyncView<T> extends StatefulWidget {
  final Future<T> Function() load;
  final Widget Function(BuildContext, T) builder;
  final Duration? every;
  const AsyncView({super.key, required this.load, required this.builder, this.every});
  @override
  State<AsyncView<T>> createState() => AsyncViewState<T>();
}

/// Its state is public so a screen can call reload() through a GlobalKey (e.g. after posting a task).
class AsyncViewState<T> extends State<AsyncView<T>> {
  T? _data;
  Object? _error;
  bool _busy = true;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    reload();
    if (widget.every != null) _timer = Timer.periodic(widget.every!, (_) => reload(quiet: true));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> reload({bool quiet = false}) async {
    if (!quiet && mounted) setState(() => _busy = true);
    try {
      final d = await widget.load();
      if (!mounted) return;
      setState(() {
        _data = d;
        _error = null;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        if (!quiet || _data == null) _error = e;
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_data != null) {
      return RefreshIndicator(onRefresh: () => reload(quiet: true), child: widget.builder(context, _data as T));
    }
    if (_busy) return const Center(child: CircularProgressIndicator());
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(errorText(_error ?? 'server'), textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: reload,
              style: FilledButton.styleFrom(minimumSize: const Size(160, 48)),
              child: Text(tr('Try again')),
            ),
          ],
        ),
      ),
    );
  }
}

/// A scrollable list that still works with pull-to-refresh when it is empty.
Widget emptyScroll(String message, {String? icon}) => ListView(
  physics: const AlwaysScrollableScrollPhysics(),
  padding: const EdgeInsets.all(32),
  children: [
    const SizedBox(height: 80),
    if (icon != null) Text(icon, textAlign: TextAlign.center, style: const TextStyle(fontSize: 48)),
    const SizedBox(height: 12),
    Text(
      message,
      textAlign: TextAlign.center,
      style: const TextStyle(color: Colors.black54, fontSize: 16),
    ),
  ],
);

/// A task's status in plain words, from the viewer's side (customer or worker).
String statusText(Task t) {
  final cust = t.role != 'worker';
  if (t.issue && t.isActive) return tr('Problem reported');
  return switch (t.status) {
    'awaiting_payment' => tr('Waiting for payment'),
    'open' => cust ? tr('Finding a worker') : tr('Available'),
    'accepted' => cust ? tr('Worker accepted') : tr('Accepted'),
    'in_progress' => tr('In progress'),
    'awaiting_confirm' => cust ? tr('Job time over, please confirm') : tr('Waiting for the customer to confirm'),
    'completed' => tr('Completed'),
    'cancelled' => tr('Cancelled'),
    'expired' => tr('Expired, no worker took it'),
    _ => t.status,
  };
}

Color statusColor(BuildContext context, String s) {
  final p = Pal.of(context);
  return switch (s) {
    'completed' => p.good,
    'cancelled' || 'expired' => p.mute,
    'awaiting_confirm' || 'awaiting_payment' => p.warn,
    _ => p.royal,
  };
}

/// The coloured status label on task cards.
class StatusChip extends StatelessWidget {
  final Task task;
  const StatusChip(this.task, {super.key});
  @override
  Widget build(BuildContext context) {
    final c = task.issue && task.isActive ? Pal.of(context).urgent : statusColor(context, task.status);
    return Pill(statusText(task), color: c);
  }
}

/// One task in a list: title, category, time, district, price (or the worker's earning), pay type and status.
class TaskCard extends StatelessWidget {
  final Task task;
  final VoidCallback onTap;
  final bool showEarning;
  const TaskCard({super.key, required this.task, required this.onTap, this.showEarning = false});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final cat = categories.firstWhere((c) => c.id == task.category, orElse: () => categories.last);
    return RCard(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 46,
                height: 46,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: p.ice, borderRadius: BorderRadius.circular(14)),
                child: Text(cat.icon, style: const TextStyle(fontSize: 24)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      task.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: headStyle(p.ink, 16, weight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(tr(cat.label), style: bodyStyle(p.mute, 13)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(hkd(showEarning ? task.earningCents : task.priceCents), style: headStyle(p.ink, 18)),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Icon(Icons.schedule, size: 15, color: p.mute),
              const SizedBox(width: 5),
              Expanded(
                child: Text(
                  '${whenText(task.start)}  ·  ${tr('{n} h', {'n': '${task.hours}'})}',
                  style: bodyStyle(p.mute, 13),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Icon(Icons.place_outlined, size: 15, color: p.mute),
              const SizedBox(width: 5),
              Expanded(child: Text(tr(task.district), style: bodyStyle(p.mute, 13))),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              StatusChip(task),
              Pill(
                task.isCash ? tr('Cash') : tr('Card'),
                color: task.isCash ? p.good : p.royal,
                icon: task.isCash ? Icons.payments_outlined : Icons.credit_card,
              ),
              if (task.helpersTotal > 1)
                Pill(
                  tr('Helper {a} of {b}', {'a': '${task.helperNo}', 'b': '${task.helpersTotal}'}),
                  color: p.warn,
                  icon: Icons.groups_outlined,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// A label and its value on one row (profile, task details, summaries).
class KeyValue extends StatelessWidget {
  final String label, value;
  const KeyValue(this.label, this.value, {super.key});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 110, child: Text(label, style: bodyStyle(p.mute, 14))),
          Expanded(child: Text(value, style: bodyStyle(p.ink, 14.5, weight: FontWeight.w600))),
        ],
      ),
    );
  }
}

/// The globe button in the top bar: English, 繁體中文, 简体中文. The choice is saved on the phone.
class LanguageButton extends StatelessWidget {
  const LanguageButton({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    return PopupMenuButton<String>(
      tooltip: tr('Language'),
      icon: const Icon(Icons.language),
      onSelected: s.setLang,
      itemBuilder: (_) => [
        for (final l in Lang.supported)
          CheckedPopupMenuItem(value: l, checked: s.lang == l, child: Text(Lang.names[l]!)),
      ],
    );
  }
}

/// Shown while the app starts, and when the server cannot be reached.
class StartupScreen extends StatelessWidget {
  final bool offline;
  final VoidCallback? onRetry;
  final Widget? logo;
  const StartupScreen({super.key, this.offline = false, this.onRetry, this.logo});
  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          logo ?? const RabbitLogo(h: 56),
          const SizedBox(height: 24),
          if (!offline) const CircularProgressIndicator(),
          if (offline) ...[
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Text(tr('No connection. Check your internet and try again.'), textAlign: TextAlign.center),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: onRetry,
              style: FilledButton.styleFrom(minimumSize: const Size(160, 48)),
              child: Text(tr('Try again')),
            ),
          ],
        ],
      ),
    ),
  );
}

/// Profile page body shared by both apps: picture, details, appearance and language, sign out.
class ProfileBody extends StatelessWidget {
  final List<Widget> extra;
  const ProfileBody({super.key, this.extra = const []});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final p = Pal.of(context);
    final me = s.me;
    final name = me?.user.name ?? '';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        RCard(
          child: Column(
            children: [
              GestureDetector(
                onTap: () => _changePhoto(context),
                child: Stack(
                  children: [
                    PhotoView(photoId: me?.photoId, name: name, size: 84),
                    Positioned(
                      right: 0,
                      bottom: 0,
                      child: CircleAvatar(
                        radius: 14,
                        backgroundColor: p.btn,
                        child: const Icon(Icons.photo_camera, size: 15, color: Colors.white),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 4),
              Text(tr('Profile picture (optional)'), style: bodyStyle(p.mute, 12.5)),
              const SizedBox(height: 10),
              KeyValue(tr('Name'), name.isEmpty ? '-' : name),
              KeyValue(tr('Email'), me?.user.email ?? ''),
              KeyValue(tr('Mobile'), (me?.user.phone ?? '').isEmpty ? '-' : me!.user.phone),
              if (me != null && me.rating.count > 0) KeyValue(tr('Rating'), '★ ${me.rating.avg} (${me.rating.count})'),
            ],
          ),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          icon: const Icon(Icons.edit_outlined),
          label: Text(tr('Edit my details')),
          onPressed: () => showDialog(context: context, builder: (_) => const _EditProfile()),
        ),
        const SizedBox(height: 12),
        ...extra,
        const SizedBox(height: 12),
        RCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              ListTile(
                leading: Icon(Icons.brightness_6_outlined, color: p.royal),
                title: Text(tr('Appearance'), style: headStyle(p.ink, 15, weight: FontWeight.w700)),
                trailing: const ThemeButton(),
              ),
              Divider(color: p.line),
              ListTile(
                leading: Icon(Icons.language, color: p.royal),
                title: Text(tr('Language'), style: headStyle(p.ink, 15, weight: FontWeight.w700)),
                trailing: const LanguageButton(),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          icon: const Icon(Icons.logout),
          label: Text(tr('Sign out')),
          onPressed: () async {
            final yes = await showDialog<bool>(
              context: context,
              builder: (c) => AlertDialog(
                title: Text(tr('Sign out?')),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Cancel'))),
                  TextButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Sign out'))),
                ],
              ),
            );
            if (yes == true) await s.logout();
          },
        ),
      ],
    );
  }

  /// Picks and uploads a new profile picture (optional feature).
  Future<void> _changePhoto(BuildContext context) async {
    final s = context.read<AppState>();
    await guarded(context, () async {
      final data = await pickPhotoBase64(context);
      if (data == null) return;
      s.setPhoto(await s.api.uploadPhoto(data));
    });
  }
}

/// Dialog to change name and mobile (the email is the sign-in and cannot change).
class _EditProfile extends StatefulWidget {
  const _EditProfile();
  @override
  State<_EditProfile> createState() => _EditProfileState();
}

class _EditProfileState extends State<_EditProfile> {
  late final TextEditingController name, phone;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    final u = context.read<AppState>().user;
    name = TextEditingController(text: u?.name ?? '');
    phone = TextEditingController(text: groupPhone((u?.phone ?? '').replaceFirst('+852', '')));
  }

  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = context.read<AppState>();
    return AlertDialog(
      title: Text(tr('Edit my details')),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: name,
            decoration: InputDecoration(labelText: tr('Name')),
            maxLength: 60,
          ),
          const SizedBox(height: 8),
          PhoneField(controller: phone),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Cancel'))),
        TextButton(
          onPressed: busy
              ? null
              : () async {
                  setState(() => busy = true);
                  final nav = Navigator.of(context);
                  final ok = await guarded(
                    context,
                    () async => s.setUser(
                      await s.api.updateMe(name: name.text, phone: '+852${phone.text.replaceAll(RegExp(r'\D'), '')}'),
                    ),
                  );
                  if (ok) {
                    nav.pop();
                  } else if (mounted) {
                    setState(() => busy = false);
                  }
                },
          child: Text(tr('Save')),
        ),
      ],
    );
  }
}

/// Hong Kong mobile number (+852, shown as "9123 4567"). Required: OTP codes will be sent to it in the future. Not verified yet.
class PhoneField extends StatelessWidget {
  final TextEditingController controller;
  final VoidCallback? onChanged;
  const PhoneField({super.key, required this.controller, this.onChanged});
  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    keyboardType: TextInputType.phone,
    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9 ]')), LengthLimitingTextInputFormatter(9)],
    onChanged: (v) {
      final g = groupPhone(v);
      if (g != v) {
        controller.value = TextEditingValue(
          text: g,
          selection: TextSelection.collapsed(offset: g.length),
        );
      }
      onChanged?.call();
    },
    decoration: InputDecoration(
      labelText: tr('Mobile number'),
      prefixText: '+852  ',
      hintText: '9123 4567',
      helperText: tr('So we can reach you, and later send you sign-in codes.'),
    ),
  );
}
