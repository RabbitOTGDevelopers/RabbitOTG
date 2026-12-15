import 'i18n.dart';

/// HK$ 300 (whole dollars show without decimals).
String hkd(int cents) {
  final d = cents / 100;
  final s = cents % 100 == 0 ? d.toStringAsFixed(0) : d.toStringAsFixed(2);
  return 'HK\$ $s';
}

String _two(int n) => n.toString().padLeft(2, '0');
const _wdEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _wdZh = ['一', '二', '三', '四', '五', '六', '日'];
const _moEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "Fri 31 Oct, 14:00" in English, "10月31日 (五) 14:00" in Chinese.
String whenText(DateTime d) {
  final time = '${_two(d.hour)}:${_two(d.minute)}';
  if (Lang.current == 'en') return '${_wdEn[d.weekday - 1]} ${d.day} ${_moEn[d.month - 1]}, $time';
  return '${d.month}月${d.day}日 (${_wdZh[d.weekday - 1]}) $time';
}

String timeOnly(DateTime d) => '${_two(d.hour)}:${_two(d.minute)}';

/// Keeps digits only and shows an 8 digit Hong Kong number as "9123 4567".
String groupPhone(String v) {
  final d = v.replaceAll(RegExp(r'\D'), '');
  final x = d.length > 8 ? d.substring(0, 8) : d;
  return x.length > 4 ? '${x.substring(0, 4)} ${x.substring(4)}' : x;
}

/// Bank details as the server stores them (lib/app/core.js normBank): the account number keeps its digits only.
/// Returns null when it is not 6 to 20 digits.
String? normAccount(String raw) {
  final d = raw.replaceAll(RegExp(r'[\s-]'), '');
  return RegExp(r'^\d{6,20}$').hasMatch(d) ? d : null;
}
