import 'package:flutter_test/flutter_test.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:rabbit_core/src/zh_hans.dart';
import 'package:rabbit_core/src/zh_hant.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'dart:convert';

void main() {
  test('money and phone formatting', () {
    expect(hkd(30000), 'HK\$ 300');
    expect(hkd(27050), 'HK\$ 270.50');
    expect(groupPhone('91234567'), '9123 4567');
    expect(groupPhone('9123 45678999'), '9123 4567');
  });

  test('tr falls back to English and fills in {values}', () {
    Lang.current = 'en';
    expect(tr('{n} h', {'n': '3'}), '3 h');
    Lang.current = 'zh';
    expect(tr('{n} h', {'n': '3'}), '3 小時');
    Lang.current = 'cn';
    expect(tr('Sign out'), '退出登录');
    expect(tr('Something that has no translation'), 'Something that has no translation');
    Lang.current = 'en';
  });

  test('both Chinese dictionaries cover the same English text', () {
    expect(zhHans.keys.toSet(), zhHant.keys.toSet());
    expect(zhHant.values.every((v) => v.isNotEmpty), true);
  });

  test('device language picks a first language', () {
    expect(Lang.fromDevice('en', null, 'US'), 'en');
    expect(Lang.fromDevice('zh', 'Hant', 'HK'), 'zh');
    expect(Lang.fromDevice('zh', null, 'CN'), 'cn');
    expect(Lang.fromDevice('zh', 'Hans', null), 'cn');
  });

  test('ApiClient turns server answers into models and errors', () async {
    final seen = <String>[];
    final api = ApiClient(
      base: 'https://x.test',
      client: MockClient((req) async {
        seen.add('${req.method} ${req.url.path} ${req.headers['authorization']}');
        if (req.url.path.endsWith('/tasks') && req.method == 'GET') {
          return http.Response(
            jsonEncode({
              'ok': true,
              'tasks': [
                {
                  'id': 'T-1',
                  'category': 'cleaning',
                  'title': 'Clean',
                  'description': '',
                  'district': 'Sha Tin',
                  'starts_at': '2026-11-01T02:00:00.000Z',
                  'hours': 2,
                  'price_cents': 20000,
                  'earning_cents': 18000,
                  'status': 'open',
                  'pay_status': 'authorized',
                  'role': 'customer',
                },
              ],
            }),
            200,
          );
        }
        if (req.url.path.endsWith('/me')) return http.Response(jsonEncode({'ok': false, 'error': 'unauthorized'}), 401);
        return http.Response('<html>oops</html>', 502);
      }),
    );
    api.token = 'rb_abc';
    final tasks = await api.myTasks();
    expect(tasks.single.title, 'Clean');
    expect(tasks.single.isActive, true);
    expect(seen.single, 'GET /api/v1/tasks Bearer rb_abc');
    var called = false;
    api.onUnauthorized = () => called = true;
    await expectLater(api.me(), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'unauthorized')));
    expect(called, true);
    await expectLater(api.feed(), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'server')));
  });

  test('every error word has a message', () {
    for (final c in [
      'network',
      'invalid_phone',
      'invalid_email',
      'bad_code',
      'code_expired',
      'email_failed',
      'profile_required',
      'rate',
      'taken',
      'payment_failed',
      'worker_not_active',
      'zzz',
    ]) {
      expect(errorText(ApiException(c)).isNotEmpty, true);
    }
  });
}
