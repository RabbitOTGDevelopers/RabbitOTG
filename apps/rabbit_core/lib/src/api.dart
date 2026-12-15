import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'constants.dart';
import 'i18n.dart';
import 'models.dart';

/// Where the apps talk to. Override for testing: flutter run --dart-define=API_BASE=http://10.0.2.2:8788
const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://rabbitotg.com');

/// [code] is the short error word the server sends, such as "bad_code" or "taken". "network" means no answer at all.
class ApiException implements Exception {
  final String code;
  final int status;
  const ApiException(this.code, [this.status = 0]);
  @override
  String toString() => 'ApiException($code)';
}

class ApiClient {
  final http.Client _http;
  final String base;
  String? token;

  /// Called when the server says the saved sign-in no longer works.
  void Function()? onUnauthorized;

  ApiClient({http.Client? client, this.base = apiBase}) : _http = client ?? http.Client();

  Future<Map<String, dynamic>> _call(String method, String path, [Object? body]) async {
    final uri = Uri.parse('$base/api/v1$path');
    final headers = <String, String>{
      'accept': 'application/json',
      if (body != null) 'content-type': 'application/json',
      if (token != null) 'authorization': 'Bearer $token',
    };
    http.Response res;
    try {
      final enc = body == null ? null : jsonEncode(body);
      final f = switch (method) {
        'GET' => _http.get(uri, headers: headers),
        'POST' => _http.post(uri, headers: headers, body: enc ?? '{}'),
        'PATCH' => _http.patch(uri, headers: headers, body: enc),
        'DELETE' => _http.delete(uri, headers: headers),
        _ => throw ArgumentError(method),
      };
      res = await f.timeout(const Duration(seconds: 20));
    } on TimeoutException {
      throw const ApiException('network');
    } catch (_) {
      throw const ApiException('network');
    }
    Map<String, dynamic> j;
    try {
      j = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
    } catch (_) {
      throw ApiException('server', res.statusCode);
    }
    if (j['ok'] != true) {
      if (res.statusCode == 401) onUnauthorized?.call();
      throw ApiException((j['error'] ?? 'server').toString(), res.statusCode);
    }
    return j;
  }

  // ---- sign in
  /// Emails a 6-digit sign-in code. [lang] picks the language of the email (en, zh or cn). [captcha]: the Turnstile
  /// token, needed when the server answers captcha_required.
  Future<void> requestCode(String email, String lang, {String? captcha}) =>
      _call('POST', '/auth/request-otp', {'email': email, 'lang': lang, 'captcha': ?captcha});

  /// Returns the sign-in token and the user. The token is also kept in [token].
  /// [newAccount] is true when this email had no account and one was just created (sign-up rather than log-in);
  /// [needsConsent] is true when the account still has to accept the privacy statement before it is finished.
  Future<({String token, UserInfo user, String? workerStatus, bool newAccount, bool needsConsent})> verify(
    String email,
    String code,
  ) async {
    final j = await _call('POST', '/auth/verify', {'email': email, 'code': code});
    token = j['token'];
    return (
      token: j['token'] as String,
      user: UserInfo.fromJson(j['user']),
      workerStatus: j['worker_status'] as String?,
      newAccount: j['new_account'] == true,
      needsConsent: j['needs_consent'] == true,
    );
  }

  // ---- before sign-in (guests can browse the customer app)
  Future<AppConfig> config() async => AppConfig.fromJson(await _call('GET', '/config'));

  /// "Popular" job ideas for the home screen: a fresh random pick on every call. [lang]: en, zh or cn.
  Future<List<JobIdea>> popular(String lang) async =>
      ((await _call('GET', '/templates?lang=$lang'))['templates'] as List).map((e) => JobIdea.fromJson(e)).toList();

  Future<void> logout() async {
    try {
      await _call('POST', '/auth/logout');
    } catch (_) {}
    token = null;
  }

  Future<Me> me() async => Me.fromJson(await _call('GET', '/me'));

  /// The sign-in email cannot be changed here; [phone] is "+852" and 8 digits.
  /// [consent]: the customer ticked the privacy statement box (needed to finish a new account, see verify).
  Future<UserInfo> updateMe({String? name, String? phone, bool consent = false}) async {
    final j = await _call('PATCH', '/me', {
      if (name != null) 'name': name,
      if (phone != null) 'phone': phone,
      if (consent) ...{'c_pics': true, 'pics_version': picsVersion, 'lang': Lang.current},
    });
    return UserInfo.fromJson(j['user']);
  }

  // ---- tasks
  List<Task> _tasks(Map<String, dynamic> j) => (j['tasks'] as List).map((e) => Task.fromJson(e)).toList();
  Task _task(Map<String, dynamic> j) => Task.fromJson(j['task']);

  Future<List<Task>> myTasks() async => _tasks(await _call('GET', '/tasks'));
  Future<Task> task(String id) async => _task(await _call('GET', '/tasks/$id'));

  /// Creates a task, or one task per helper when [helpers] is above 1 (they are paid with one payment).
  /// [payMode]: 'digital' (the customer then pays at [payUrl] before workers can see the job) or 'cash' (no payment
  /// page, the job is open at once). It cannot be changed after posting. [repostOf]: the id of the job being posted again.
  Future<({Task task, List<Task> tasks, String? payUrl})> createTask({
    required String category,
    required String title,
    required String description,
    required String district,
    required String address,
    required DateTime startsAt,
    required int hours,
    required int priceHkd,
    String payMode = 'digital',
    int helpers = 1,
    String? repostOf,
  }) async {
    final j = await _call('POST', '/tasks', {
      'pay_mode': payMode,
      'helpers': helpers,
      'repost_of': ?repostOf,
      'category': category,
      'title': title,
      'description': description,
      'district': district,
      'address': address,
      'starts_at': startsAt.toUtc().toIso8601String(),
      'hours': hours,
      'price_hkd': priceHkd,
    });
    return (task: _task(j), tasks: _tasks(j), payUrl: j['pay_url'] as String?);
  }

  /// Checks with the payment provider and returns the task; [payUrl] is set while payment is still due.
  Future<({Task task, String? payUrl})> checkPayment(String id) async {
    final j = await _call('POST', '/tasks/$id/pay');
    return (task: _task(j), payUrl: j['pay_url'] as String?);
  }

  Future<Task> cancel(String id) async => _task(await _call('POST', '/tasks/$id/cancel'));
  Future<Task> confirm(String id) async => _task(await _call('POST', '/tasks/$id/confirm'));

  /// Notifications: this phone's Firebase token for this account ([app] 'customer' or 'worker', texts in [lang]).
  Future<void> registerPush(String token, String app, String lang) =>
      _call('POST', '/push/register', {'token': token, 'app': app, 'lang': lang});
  Future<void> unregisterPush(String token) => _call('POST', '/push/unregister', {'token': token});

  /// Tells the owner something went wrong (customer or worker). The payment is then not confirmed automatically;
  /// the owner decides in the admin page.
  Future<Task> report(String id, String reason) async =>
      _task(await _call('POST', '/tasks/$id/report', {'reason': reason}));
  Future<void> rate(String id, int stars, String comment) =>
      _call('POST', '/tasks/$id/rate', {'stars': stars, 'comment': comment});

  /// One turn with the AI task assistant. [messages] alternate customer and assistant, starting and ending with the customer.
  Future<AssistantTurn> assistant(List<({String role, String content})> messages, String lang) async =>
      AssistantTurn.fromJson(
        await _call('POST', '/assistant', {
          'lang': lang,
          'messages': [
            for (final m in messages) {'role': m.role, 'content': m.content},
          ],
        }),
      );

  // ---- worker
  Future<List<Task>> feed() async => _tasks(await _call('GET', '/worker/feed'));
  Future<List<Task>> jobs() async => _tasks(await _call('GET', '/worker/jobs'));
  Future<Earnings> earnings() async {
    final j = await _call('GET', '/worker/earnings');
    return Earnings(j['owed_cents'], j['paid_cents'], j['jobs'], Rating.fromJson(j['rating']));
  }

  /// Saves the worker's bank details for payouts. The account number is encrypted on the server; only the last 4 digits come back.
  Future<BankInfo?> setBank({required String bank, required String holder, required String account}) async {
    final j = await _call('PATCH', '/worker/bank', {'bank': bank, 'holder': holder, 'account': account});
    return j['bank'] == null ? null : BankInfo.fromJson(j['bank']);
  }

  /// Removes the saved bank details.
  Future<void> removeBank() => _call('PATCH', '/worker/bank', {'bank': '', 'holder': '', 'account': ''});

  /// The owner's Google Form for worker applications (null when the owner has not set one up). The email is filled in.
  Future<String?> workerForm() async => (await _call('GET', '/worker/form'))['url'] as String?;

  /// Applying to be a worker: name, mobile, skills and areas are saved here; the ID documents go to the Google Form.
  Future<Me> applyAsWorker({
    required String name,
    required String phone,
    required List<String> skills,
    required List<String> areas,
    required bool anywhere,
    required bool nonLocal,
    required bool formSent,
    bool consent = false,
  }) async => Me.fromJson(
    await _call('POST', '/worker/apply', {
      'name': name,
      'phone': phone,
      'skills': skills,
      'areas': areas,
      'anywhere': anywhere,
      'non_local': nonLocal,
      'form_sent': formSent,
      if (consent) ...{'c_pics': true, 'pics_version': picsVersion, 'lang': Lang.current},
    }),
  );

  // ---- optional photos (small JPEG or PNG, base64)
  /// Uploads a profile picture ([taskId] null) or a picture of a task. Returns the photo id.
  Future<String> uploadPhoto(String base64Data, {String? taskId}) async =>
      (await _call('POST', '/photos', {
            'kind': taskId == null ? 'avatar' : 'task',
            'task_id': ?taskId,
            'data': base64Data,
          }))['photo_id']
          as String;
  Future<void> deletePhoto(String id) => _call('DELETE', '/photos/$id');

  /// Where a photo can be loaded from; it needs the sign-in header too ([photoHeaders]).
  String photoUrl(String id) => '$base/api/v1/photos/$id';
  Map<String, String> get photoHeaders => {if (token != null) 'authorization': 'Bearer $token'};

  Future<Task> accept(String id) async => _task(await _call('POST', '/tasks/$id/accept'));
  // The job starts and ends by the clock (the server's time rules): the worker does not check in or out.
  // A worker cancels with cancel(id), allowed until Task.cancelUntil (10 h before the start).

  // ---- chat
  Future<List<ChatMessage>> messages(String id, {int after = 0}) async {
    final j = await _call('GET', '/tasks/$id/messages?after=$after');
    return (j['messages'] as List).map((e) => ChatMessage.fromJson(e)).toList();
  }

  Future<void> send(String id, String body) => _call('POST', '/tasks/$id/messages', {'body': body});
}
