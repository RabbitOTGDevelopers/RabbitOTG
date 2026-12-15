import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';

/// Banks in Hong Kong a worker can pick quickly; "Other" lets them type any bank.
const _banks = [
  'HSBC',
  'Hang Seng Bank',
  'Bank of China (Hong Kong)',
  'Standard Chartered',
  'BEA',
  'DBS',
  'Citibank',
  'ZA Bank',
  'Mox Bank',
];

/// Where RabbitOTG sends a worker's earnings: bank name, account holder and account number (instead of FPS).
/// The number is encrypted on the server and only the last 4 digits are shown here.
class BankCard extends StatelessWidget {
  const BankCard({super.key});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final bank = context.watch<AppState>().me?.worker?.bank;
    return RCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.account_balance_outlined, color: p.royal),
              const SizedBox(width: 10),
              Expanded(child: Text(tr('Bank details'), style: headStyle(p.ink, 16, weight: FontWeight.w700))),
              TextButton(
                onPressed: () => showBankSheet(context),
                child: Text(bank == null ? tr('Add') : tr('Change')),
              ),
            ],
          ),
          const SizedBox(height: 6),
          if (bank == null)
            Text(tr('Add your bank details so we can pay your earnings into your account.'), style: bodyStyle(p.mute, 14))
          else ...[
            KeyValue(tr('Bank'), bank.bank),
            KeyValue(tr('Account holder'), bank.holder),
            KeyValue(tr('Account number'), '•••• ${bank.last4}'),
          ],
        ],
      ),
    );
  }
}

/// The sheet where bank details are typed in.
Future<void> showBankSheet(BuildContext context) => showAppSheet<void>(context, (_) => const _BankForm());

class _BankForm extends StatefulWidget {
  const _BankForm();
  @override
  State<_BankForm> createState() => _BankFormState();
}

class _BankFormState extends State<_BankForm> {
  final bank = TextEditingController(), holder = TextEditingController(), account = TextEditingController();
  bool busy = false, tried = false;

  @override
  void initState() {
    super.initState();
    final s = context.read<AppState>();
    final b = s.me?.worker?.bank;
    bank.text = b?.bank ?? '';
    holder.text = b?.holder ?? s.user?.name ?? '';
  }

  @override
  void dispose() {
    bank.dispose();
    holder.dispose();
    account.dispose();
    super.dispose();
  }

  bool get valid =>
      bank.text.trim().length >= 2 && holder.text.trim().length >= 2 && normAccount(account.text) != null;

  Future<void> save() async {
    setState(() => tried = true);
    if (!valid) return;
    final s = context.read<AppState>();
    setState(() => busy = true);
    final nav = Navigator.of(context);
    final ok = await guarded(context, () async {
      await s.api.setBank(bank: bank.text.trim(), holder: holder.text.trim(), account: normAccount(account.text)!);
      await s.refresh();
    });
    if (ok) {
      nav.pop();
    } else if (mounted) {
      setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(tr('Bank details'), style: headStyle(p.ink, 22)),
          const SizedBox(height: 6),
          Text(
            tr('We pay your earnings by bank transfer. We keep the account number encrypted.'),
            style: bodyStyle(p.mute, 14),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final b in _banks)
                ChoiceChip(
                  label: Text(b),
                  selected: bank.text == b,
                  onSelected: (_) => setState(() => bank.text = b),
                ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: bank,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: tr('Bank name'),
              errorText: tried && bank.text.trim().length < 2 ? tr('Enter the bank name.') : null,
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: holder,
            textCapitalization: TextCapitalization.words,
            decoration: InputDecoration(
              labelText: tr('Account holder name'),
              helperText: tr('Exactly as on your bank account.'),
              errorText: tried && holder.text.trim().length < 2 ? tr('Enter the account holder name.') : null,
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: account,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9 -]')), LengthLimitingTextInputFormatter(30)],
            decoration: InputDecoration(
              labelText: tr('Account number'),
              errorText: tried && normAccount(account.text) == null ? tr('Enter 6 to 20 digits.') : null,
            ),
          ),
          const SizedBox(height: 18),
          FilledButton(
            onPressed: busy ? null : save,
            child: busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                  )
                : Text(tr('Save')),
          ),
        ],
      ),
    );
  }
}
