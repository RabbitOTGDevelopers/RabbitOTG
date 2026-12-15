import 'zh_hans.dart';
import 'zh_hant.dart';

/// Three languages, like the website: English, Traditional Chinese (Hong Kong) and Simplified Chinese.
/// The English text in the code is the key. Add the Chinese for new text to zh_hant.dart, then run tools/make_app_cn.py.
class Lang {
  static const supported = ['en', 'zh', 'cn'];
  static String current = 'en';
  static const names = {'en': 'English', 'zh': '繁體中文', 'cn': '简体中文'};

  /// English strings that had no translation (debug aid).
  static final missing = <String>{};

  /// Picks a first language from the phone's own language setting.
  static String fromDevice(String languageCode, String? scriptCode, String? countryCode) {
    if (languageCode != 'zh') return 'en';
    if (scriptCode == 'Hans' || countryCode == 'CN' || countryCode == 'SG') return 'cn';
    return 'zh';
  }
}

String tr(String en, [Map<String, String>? vars]) {
  String out = en;
  if (Lang.current != 'en') {
    final dict = Lang.current == 'cn' ? zhHans : zhHant;
    final hit = dict[en];
    if (hit == null) {
      Lang.missing.add(en);
    } else {
      out = hit;
    }
  }
  if (vars != null) vars.forEach((k, v) => out = out.replaceAll('{$k}', v));
  return out;
}
