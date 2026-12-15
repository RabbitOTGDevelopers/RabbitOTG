import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:worker/main.dart';
import 'package:worker/screens/job.dart';

// Widget tests for the Partner app (version 19 design). They use a fake server inside the test. NOTE: written without
// being run (no Flutter in the build environment): run `flutter test` in apps/worker and fix any small mismatch.

Map<String, dynamic> job(String status, {String role = 'viewer', String payMode = 'digital'}) => {
  'id': 'T-AAAA0001',
  'category': 'cleaning',
  'title': 'Clean my flat',
  'description': 'Two rooms',
  'district': 'Sha Tin',
  'starts_at': DateTime.now().add(const Duration(hours: 5)).toUtc().toIso8601String(),
  'end_at': DateTime.now().add(const Duration(hours: 8)).toUtc().toIso8601String(),
  'hours': 3,
  'price_cents': 30000,
  'earning_cents': 27000,
  'status': status,
  'pay_status': 'authorized',
  'role': role,
  'pay_mode': payMode,
  'helper_no': 1,
  'helpers_total': 1,
  'photos': [],
};

Future<AppState> signedIn(Map<String, dynamic>? worker, MockClient Function(Map<String, dynamic> me) build) async {
  final me = {
    'ok': true,
    'user': {'id': 'U-2', 'email': 'mei@example.com', 'phone': '+85262220001', 'name': 'WONG Mei Ling'},
    'rating': {'count': 0, 'avg': null},
    'worker': worker,
  };
  final s = AppState(api: ApiClient(base: 'https://x.test', client: build(me)));
  await s.signedIn('rb_${'b' * 64}');
  return s;
}

Map<String, dynamic> worker(String status) => {
  'ref': 'A-12345678',
  'status': status,
  'name': 'WONG Mei Ling',
  'from_app': true,
  'skills': ['cleaning'],
  'areas': ['Sha Tin'],
  'anywhere': false,
  'bank': null,
};

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('no worker record: the application is shown, with the form step', (tester) async {
    final s = await signedIn(null, (me) => MockClient((r) async => http.Response(jsonEncode(me), 200)));
    await tester.pumpWidget(ChangeNotifierProvider.value(value: s, child: const WorkerApp()));
    await tester.pumpAndSettle();
    expect(find.text('Become a Partner'), findsOneWidget);
    expect(find.text('1. About you'), findsOneWidget);
    await tester.dragUntilVisible(find.text('I have sent the form'), find.byType(ListView), const Offset(0, -300));
    expect(find.text('I have sent the form'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a new application waits for approval', (tester) async {
    final s = await signedIn(worker('new'), (me) => MockClient((r) async => http.Response(jsonEncode(me), 200)));
    await tester.pumpWidget(ChangeNotifierProvider.value(value: s, child: const WorkerApp()));
    await tester.pumpAndSettle();
    expect(find.text('We are checking your application'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an approved worker sees the feed, with the cash label, and the wallet asks for bank details', (
    tester,
  ) async {
    final s = await signedIn(
      worker('verified'),
      (me) => MockClient((r) async {
        final p = r.url.path;
        if (p.endsWith('/me')) return http.Response(jsonEncode(me), 200);
        if (p.endsWith('/worker/feed')) {
          return http.Response(
            jsonEncode({
              'ok': true,
              'tasks': [job('open', payMode: 'cash')],
            }),
            200,
          );
        }
        if (p.endsWith('/worker/jobs')) return http.Response(jsonEncode({'ok': true, 'tasks': []}), 200);
        if (p.endsWith('/worker/earnings')) {
          return http.Response(
            jsonEncode({
              'ok': true,
              'owed_cents': 27000,
              'paid_cents': 0,
              'jobs': 1,
              'rating': {'count': 0, 'avg': null},
            }),
            200,
          );
        }
        return http.Response(jsonEncode({'ok': false, 'error': 'not_found'}), 404);
      }),
    );
    await tester.pumpWidget(ChangeNotifierProvider.value(value: s, child: const WorkerApp()));
    await tester.pumpAndSettle();
    expect(find.text('Clean my flat'), findsOneWidget);
    expect(find.text('Cash'), findsWidgets);
    await tester.tap(find.text('Wallet'));
    await tester.pumpAndSettle();
    expect(find.text('Add your bank details so we can pay you.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an open job has the slide to accept control', (tester) async {
    final s = await signedIn(
      worker('verified'),
      (me) => MockClient((r) async {
        final p = r.url.path;
        if (p.endsWith('/me')) return http.Response(jsonEncode(me), 200);
        if (p.contains('/tasks/')) return http.Response(jsonEncode({'ok': true, 'task': job('open')}), 200);
        return http.Response(jsonEncode({'ok': true, 'tasks': []}), 200);
      }),
    );
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: s,
        child: MaterialApp(theme: brandTheme(), home: const JobScreen(taskId: 'T-AAAA0001')),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Slide to accept'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
