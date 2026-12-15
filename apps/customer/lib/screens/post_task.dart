import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';

/// One page to describe the task, then pay. Pops with the new task id.
/// [draft] pre-fills what the AI assistant understood; the customer checks every field and adds the address.
class PostTaskScreen extends StatefulWidget {
  final TaskDraft? draft;

  /// Posting a job again: everything is copied from the old job except the time.
  final Task? repost;

  /// A "Popular" idea from the home screen.
  final JobIdea? idea;
  const PostTaskScreen({super.key, this.draft, this.repost, this.idea});
  @override
  State<PostTaskScreen> createState() => _PostTaskScreenState();
}

class _PostTaskScreenState extends State<PostTaskScreen> {
  String? category, district;
  final title = TextEditingController(),
      description = TextEditingController(),
      address = TextEditingController(),
      price = TextEditingController();
  DateTime? when;
  int hours = 2, helpers = 1;
  bool busy = false, tried = false;

  /// 'digital' (card) or 'cash'. It is chosen here and cannot be changed after the job is posted.
  String payMode = 'digital';
  final photos = <String>[]; // base64 pictures, uploaded after the job is created (optional)

  @override
  void initState() {
    super.initState();
    final r = widget.repost, i = widget.idea;
    if (r != null) {
      category = r.category;
      district = r.district;
      title.text = r.title;
      description.text = r.description;
      address.text = r.address ?? '';
      hours = r.hours;
      price.text = '${(r.priceCents / 100).round()}';
      payMode = r.payMode;
      helpers = r.helpersTotal;
    }
    if (i != null) {
      category = i.category;
      title.text = i.title;
      description.text = i.details;
      hours = i.hours;
      price.text = '${i.priceHkd}';
    }
    final d = widget.draft;
    if (d == null) return;
    helpers = d.helpers.clamp(1, 5);
    category = d.category;
    district = d.district;
    title.text = d.title ?? '';
    description.text = d.description ?? '';
    when = d.startsAt;
    hours = d.hours ?? hours;
    if (d.priceHkd != null) price.text = '${d.priceHkd}';
  }

  @override
  void dispose() {
    title.dispose();
    description.dispose();
    address.dispose();
    price.dispose();
    super.dispose();
  }

  int? get priceValue => int.tryParse(price.text.trim());
  bool get timeOk =>
      when != null &&
      when!.isAfter(DateTime.now().add(const Duration(minutes: 30))) &&
      when!.isBefore(DateTime.now().add(const Duration(days: maxDaysAhead)));
  bool get priceOk => priceValue != null && priceValue! >= minPriceHkd && priceValue! <= maxPriceHkd;
  bool get valid =>
      category != null &&
      title.text.trim().length >= 3 &&
      district != null &&
      address.text.trim().length >= 3 &&
      timeOk &&
      priceOk;

  Future<void> pickTime() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: when ?? now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: now.add(const Duration(days: maxDaysAhead)),
    );
    if (d == null || !mounted) return;
    final t = await showTimePicker(
      context: context,
      initialTime: when == null ? const TimeOfDay(hour: 10, minute: 0) : TimeOfDay.fromDateTime(when!),
    );
    if (t == null) return;
    setState(() => when = DateTime(d.year, d.month, d.day, t.hour, t.minute));
  }

  Future<void> submit() async {
    setState(() => tried = true);
    if (!valid) {
      showSnack(context, tr('Please fill in the highlighted fields.'));
      return;
    }
    // Guests can fill in the form, but posting needs an account.
    if (!await askToSignIn(
      context,
      title: tr('Log in to post your task'),
      subtitle: tr('Create a free account or log in. What you filled in stays here.'),
    )) {
      return;
    }
    if (!mounted) return;
    final api = context.read<AppState>().api;
    setState(() => busy = true);
    final nav = Navigator.of(context);
    try {
      final r = await api.createTask(
        payMode: payMode,
        helpers: helpers,
        repostOf: widget.repost?.id,
        category: category!,
        title: title.text.trim(),
        description: description.text.trim(),
        district: district!,
        address: address.text.trim(),
        startsAt: when!,
        hours: hours,
        priceHkd: priceValue!,
      );
      for (final t in r.tasks) {
        for (final p in photos) {
          try {
            await api.uploadPhoto(p, taskId: t.id);
          } catch (_) {} // pictures are optional: the job is posted either way
        }
      }
      if (r.payUrl != null) await launchUrl(Uri.parse(r.payUrl!), mode: LaunchMode.externalApplication);
      nav.pop(r.task.id);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        showSnack(context, errorText(e));
      }
    }
  }

  String? _err(bool bad, String msg) => tried && bad ? msg : null;

  @override
  Widget build(BuildContext context) {
    context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(title: Text(tr('Post a task'))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (widget.draft != null) ...[
            _Note(tr('The assistant filled in what it understood. Please check every field, then add the address.')),
            const SizedBox(height: 8),
          ],
          if (widget.repost != null) _Note(tr('Posting this job again. Choose a new start time.')),
          Text(tr('What do you need?'), style: headStyle(Pal.of(context).ink, 18)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final c in categories)
                ChoiceChip(
                  label: Text('${c.icon}  ${tr(c.label)}'),
                  selected: category == c.id,
                  onSelected: (_) => setState(() => category = c.id),
                ),
            ],
          ),
          if (tried && category == null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(tr('Choose one'), style: const TextStyle(color: Color(0xFFB3261E))),
            ),
          const SizedBox(height: 20),
          TextField(
            controller: title,
            maxLength: 80,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: tr('Task title'),
              hintText: tr('e.g. Help me move to a new flat'),
              errorText: _err(title.text.trim().length < 3, tr('Please enter a short title.')),
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: description,
            maxLength: 500,
            minLines: 3,
            maxLines: 6,
            decoration: InputDecoration(
              labelText: tr('Details (optional)'),
              hintText: tr('Tell the helper what to bring or do'),
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: district,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: tr('District'),
              errorText: _err(district == null, tr('Choose a district.')),
            ),
            items: [for (final d in districts) DropdownMenuItem(value: d, child: Text(tr(d)))],
            onChanged: (v) => setState(() => district = v),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: address,
            maxLength: 200,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: tr('Address'),
              helperText: tr('Only the helper who accepts your task can see this.'),
              errorText: _err(address.text.trim().length < 3, tr('Please enter the address.')),
            ),
          ),
          const SizedBox(height: 12),
          InkWell(
            onTap: pickTime,
            borderRadius: BorderRadius.circular(12),
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: tr('Start time'),
                suffixIcon: const Icon(Icons.event),
                errorText: _err(
                  !timeOk,
                  tr('Choose a start time at least 30 minutes from now and within {n} days.', {'n': '$maxDaysAhead'}),
                ),
              ),
              child: Text(when == null ? tr('Tap to choose') : whenText(when!), style: const TextStyle(fontSize: 16)),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: Text(tr('How many hours?'), style: const TextStyle(fontSize: 16))),
              IconButton.outlined(
                onPressed: hours > 1 ? () => setState(() => hours--) : null,
                icon: const Icon(Icons.remove),
              ),
              SizedBox(
                width: 48,
                child: Text(
                  '$hours',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                ),
              ),
              IconButton.outlined(
                onPressed: hours < 12 ? () => setState(() => hours++) : null,
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Text(tr('How many helpers?'), style: const TextStyle(fontSize: 16)),
              ),
              IconButton.outlined(
                onPressed: helpers > 1 ? () => setState(() => helpers--) : null,
                icon: const Icon(Icons.remove),
              ),
              SizedBox(
                width: 48,
                child: Text(
                  '$helpers',
                  textAlign: TextAlign.center,
                  style: headStyle(Pal.of(context).ink, 20),
                ),
              ),
              IconButton.outlined(
                onPressed: helpers < 5 ? () => setState(() => helpers++) : null,
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          if (helpers > 1)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                tr('We post the job once for each helper. Each helper does the same job and gets the price below.'),
                style: bodyStyle(Pal.of(context).mute, 13),
              ),
            ),
          const SizedBox(height: 12),
          TextField(
            controller: price,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(5)],
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: helpers > 1 ? tr('Price for each helper') : tr('Total price for the whole task'),
              prefixText: 'HK\$ ',
              helperText: tr('Between HK\$ {min} and HK\$ {max}. You choose what the job is worth.', {
                'min': '$minPriceHkd',
                'max': '$maxPriceHkd',
              }),
              errorText: _err(
                !priceOk,
                tr('The price must be between HK\$ {min} and HK\$ {max}.', {
                  'min': '$minPriceHkd',
                  'max': '$maxPriceHkd',
                }),
              ),
            ),
          ),
          const SizedBox(height: 20),
          Text(tr('How will you pay?'), style: headStyle(Pal.of(context).ink, 18)),
          const SizedBox(height: 4),
          Text(
            tr('You choose once. It cannot be changed after the job is posted.'),
            style: bodyStyle(Pal.of(context).mute, 13),
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _PayChoice(
                  icon: Icons.credit_card,
                  title: tr('Card'),
                  text: tr('Pay now on a secure page. Held until you confirm the job.'),
                  selected: payMode == 'digital',
                  onTap: () => setState(() => payMode = 'digital'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _PayChoice(
                  icon: Icons.payments_outlined,
                  title: tr('Cash'),
                  text: tr('Pay your helper in cash after the job. Nothing to pay now.'),
                  selected: payMode == 'cash',
                  onTap: () => setState(() => payMode = 'cash'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: Pal.of(context).ice, borderRadius: BorderRadius.circular(14)),
            child: Text(
              payMode == 'cash'
                  ? tr(
                      'Your job goes live at once. After the job, pay your helper in cash and confirm in the app. If no helper takes it, nothing is charged.',
                    )
                  : tr(
                      'Next you pay by card on a secure page. The amount is held on your card and only taken when you confirm the job is done. If no helper takes the task, or you cancel before it starts, the hold is released.',
                    ),
              style: bodyStyle(Pal.of(context).ink, 14, height: 1.4),
            ),
          ),
          if (payMode == 'digital' && helpers > 1 && priceOk)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                tr('Total to hold on your card: HK\$ {n}', {'n': '${priceValue! * helpers}'}),
                style: headStyle(Pal.of(context).ink, 15, weight: FontWeight.w700),
              ),
            ),
          const SizedBox(height: 20),
          Text(tr('Pictures (optional)'), style: headStyle(Pal.of(context).ink, 18)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (var i = 0; i < photos.length; i++)
                Stack(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: Image.memory(base64Decode(photos[i]), width: 84, height: 84, fit: BoxFit.cover),
                    ),
                    Positioned(
                      right: 2,
                      top: 2,
                      child: GestureDetector(
                        onTap: () => setState(() => photos.removeAt(i)),
                        child: const CircleAvatar(
                          radius: 11,
                          backgroundColor: Colors.black54,
                          child: Icon(Icons.close, size: 14, color: Colors.white),
                        ),
                      ),
                    ),
                  ],
                ),
              if (photos.length < 3)
                InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () async {
                    await guarded(context, () async {
                      final d = await pickPhotoBase64(context);
                      if (d != null) setState(() => photos.add(d));
                    });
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
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy ? null : submit,
            child: busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                  )
                : Text(payMode == 'cash' ? tr('Post the job') : tr('Continue to payment')),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}

class _Note extends StatelessWidget {
  final String text;
  const _Note(this.text);
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 8),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(color: Pal.of(context).ice, borderRadius: BorderRadius.circular(12)),
    child: Text(text, style: bodyStyle(Pal.of(context).ink, 14, height: 1.4)),
  );
}

/// One of the two ways to pay: a selectable card.
class _PayChoice extends StatelessWidget {
  final IconData icon;
  final String title, text;
  final bool selected;
  final VoidCallback onTap;
  const _PayChoice({
    required this.icon,
    required this.title,
    required this.text,
    required this.selected,
    required this.onTap,
  });
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? p.ice : p.card,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: selected ? p.royal : p.line, width: selected ? 2 : 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: selected ? p.royal : p.mute),
            const SizedBox(height: 6),
            Text(title, style: headStyle(p.ink, 16)),
            const SizedBox(height: 4),
            Text(text, style: bodyStyle(p.mute, 12.5, height: 1.3)),
          ],
        ),
      ),
    );
  }
}
