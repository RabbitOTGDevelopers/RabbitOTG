// Runs the whole customer + worker story through the real ApiClient against a local server.
// Needs: wrangler pages dev on :8788 (with .dev.vars for tests, see tests/app.test.mjs), node tests/mock-stripe.mjs, node tests/mock-ai.mjs, and
//   flutter test test/live_api_test.dart --dart-define=LIVE=true --dart-define=ADMIN=<ADMIN_TOKEN> --dart-define=DBDIR=<folder>
// DBDIR is the folder the local server runs in (its .wrangler holds the local database): the test moves the job's
// start time into the past there, because jobs now start and end by the clock.
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:rabbit_core/rabbit_core.dart';

const live = bool.fromEnvironment('LIVE');
const admin = String.fromEnvironment('ADMIN');
const base = 'http://127.0.0.1:8788';
const dbDir = String.fromEnvironment('DBDIR');

/// Runs SQL on the local database (npx wrangler d1 execute rabbitotg --local), in [dbDir].
Future<void> sql(String q) async {
  final r = await Process.run('npx', [
    '--yes',
    'wrangler@4.156.0',
    'd1',
    'execute',
    'rabbitotg',
    '--local',
    '--command',
    q,
  ], workingDirectory: dbDir);
  if (r.exitCode != 0) throw Exception('sql failed: ${r.stderr}');
}

Future<Map<String, dynamic>> raw(String method, String url, {Object? body, String? bearer}) async {
  final c = HttpClient();
  final r = await c.openUrl(method, Uri.parse(url));
  r.headers.contentType = ContentType.json;
  if (bearer != null) r.headers.set('authorization', 'Bearer $bearer');
  if (body != null) r.write(jsonEncode(body));
  final res = await r.close();
  final text = await res.transform(utf8.decoder).join();
  c.close();
  return text.isEmpty ? {} : jsonDecode(text);
}

void main() {
  test('customer and worker story through ApiClient', () async {
    final cust = ApiClient(base: base), work = ApiClient(base: base);

    await cust.requestCode('amy@example.com', 'en');
    await expectLater(
      cust.verify('amy@example.com', '000000'),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'bad_code')),
    );
    final v = await cust.verify('amy@example.com', '123456');
    expect(v.token, startsWith('rb_'));
    expect(v.workerStatus, isNull);
    expect(v.user.email, 'amy@example.com');
    expect(v.newAccount, isTrue); // a new email: sign-up, so the privacy consent is needed to finish the account
    expect(v.needsConsent, isTrue);
    await cust.updateMe(name: 'Amy Chan', phone: '+85271110001', consent: true);
    // notifications: the phone's token is accepted and can be removed again (sign-out)
    await cust.registerPush('fcm-test-token-0123456789abcdef', 'customer', 'en');
    await expectLater(
      cust.registerPush('short', 'customer', 'en'),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'invalid')),
    );
    await cust.unregisterPush('fcm-test-token-0123456789abcdef');
    final me = (await cust.me()).user;
    expect(me.name, 'Amy Chan');
    expect(me.phone, '+85271110001');

    // the AI assistant (tests/mock-ai.mjs plays the AI): a complete draft can be posted as it is
    final turn = await cust.assistant([(role: 'user', content: 'FULL cleaning in Sha Tin tomorrow')], 'en');
    expect(turn.ready, isTrue);
    expect(turn.draft.district, 'Sha Tin');
    expect(turn.draft.startsAt!.isAfter(DateTime.now()), isTrue);

    final made = await cust.createTask(
      category: 'cleaning',
      title: 'Clean my flat',
      description: 'Two rooms',
      district: 'Sha Tin',
      address: 'Flat 1, Block A',
      startsAt: DateTime.now().add(const Duration(hours: 5)),
      hours: 3,
      priceHkd: 300,
    );
    expect(made.task.status, 'awaiting_payment');
    expect(made.payUrl, isNotNull);
    expect(made.task.priceCents, 30000);
    await raw('POST', 'http://127.0.0.1:8799/__pay/${made.payUrl!.split('/').last}');
    final paid = await cust.checkPayment(made.task.id);
    expect(paid.task.status, 'open');
    expect(paid.payUrl, isNull);

    // worker confirms their email and registers on the website, owner approves
    await raw('POST', '$base/api/email/send', body: {'email': 'mei@example.com'});
    expect(
      (await raw('POST', '$base/api/email/check', body: {'email': 'mei@example.com', 'code': '123456'}))['ok'],
      true,
    );
    final reg = await raw(
      'POST',
      '$base/api/register',
      body: {
        'name_en': 'WONG Mei Ling',
        'hkid': '',
        'dob': '1994-07-12',
        'phone': '+85272220001',
        'email': 'mei@example.com',
        'district': 'Sha Tin',
        'skills': ['cleaning'],
        'experience': '1to3',
        'languages': ['yue'],
        'days': ['sat'],
        'slots': ['am'],
        'hours_per_week': '20to30',
        'available_from': 'now',
        'anywhere': true,
        'areas': [],
        'em_name': 'Lee Siu Ming',
        'em_phone': '+85291230001',
        'c_work': true,
        'c_true': true,
        'c_pics': true,
        'elapsed_ms': 60000,
        'website': '',
      },
    );
    expect(reg['ok'], true);
    await work.requestCode('mei@example.com', 'zh');
    final wv = await work.verify('mei@example.com', '123456');
    expect(wv.workerStatus, 'new');
    expect(wv.user.phone, '+85272220001'); // taken from the registration
    await expectLater(work.feed(), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'worker_not_active')));
    await raw('POST', '$base/api/admin/status', body: {'ref': reg['ref'], 'status': 'verified'}, bearer: admin);
    expect((await work.me()).worker?.status, 'verified');

    final feed = await work.feed();
    expect(feed.map((t) => t.id), contains(made.task.id));
    final item = feed.firstWhere((t) => t.id == made.task.id);
    expect(item.address, isNull);
    expect(item.earningCents, 27000);
    final acc = await work.accept(made.task.id);
    expect(acc.status, 'accepted');
    expect(acc.address, 'Flat 1, Block A');
    expect(acc.customerName, 'Amy');

    await cust.send(made.task.id, 'Please bring a mop');
    await work.send(made.task.id, 'Sure');
    final msgs = await work.messages(made.task.id);
    expect(msgs.map((m) => m.mine), [false, true]);
    expect((await cust.messages(made.task.id, after: msgs.first.id)).length, 1);

    expect(acc.cancelUntil, isNotNull); // a worker may cancel until 10 h before the start
    // the job starts and ends by the clock: move it to "started 4 hours ago" (it lasts 3 hours, so it is over)
    final past = DateTime.now().toUtc().subtract(const Duration(hours: 4)).toIso8601String();
    await sql("update tasks set starts_at = '$past' where id = '${made.task.id}'");
    final over = await cust.task(made.task.id);
    expect(over.status, 'awaiting_confirm');
    expect(over.autoConfirmAt, isNotNull);
    final done = await cust.confirm(made.task.id);
    expect(done.status, 'completed');
    expect(done.workerName, 'WONG Mei Ling');

    await cust.rate(made.task.id, 5, 'Great');
    await expectLater(
      cust.rate(made.task.id, 4, ''),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'already_rated')),
    );
    expect((await cust.task(made.task.id)).myRating, 5);
    final e = await work.earnings();
    expect([e.owedCents, e.jobs, e.rating.avg], [27000, 1, 5.0]);
    expect((await work.jobs()).single.status, 'completed');
    expect((await cust.myTasks()).first.status, 'completed');

    await cust.logout();
    await expectLater(cust.me(), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'unauthorized')));
  }, skip: live ? false : 'set --dart-define=LIVE=true with a local server running');
}
