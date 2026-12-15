import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:customer/main.dart';
import 'package:customer/screens/post_task.dart';

// Widget tests for the customer app (version 19 design). They use a fake server inside the test. NOTE: written without
// being run (no Flutter in the build environment): run `flutter test` in apps/customer and fix any small mismatch.

http.Response ok(Object body) => http.Response(jsonEncode(body), 200);

MockClient fake({List<Map<String, dynamic>> tasks = const []}) => MockClient((r) async {
  final p = r.url.path;
  if (p.endsWith('/templates')) {
    return ok({
      'ok': true,
      'templates': [
        {'key': 'tutor-math', 'category': 'tutor', 'hours': 2, 'price_hkd': 300, 'title': 'I need a maths tutor', 'details': 'Help with school maths.'},
      ],
    });
  }
  if (p.endsWith('/config')) return ok({'ok': true, 'worker_form': true, 'cash_fee_pct': 0, 'max_helpers': 5});
  if (p.endsWith('/tasks')) return ok({'ok': true, 'tasks': tasks});
  if (p.endsWith('/me')) {
    return ok({
      'ok': true,
      'user': {'id': 'U-1', 'email': 'amy@example.com', 'phone': '+85261110001', 'name': 'Amy Chan'},
      'rating': {'count': 0, 'avg': null},
      'worker': null,
    });
  }
  return http.Response(jsonEncode({'ok': false, 'error': 'unauthorized'}), 401);
});

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('a guest sees the home screen with Popular ideas, no login wall', (tester) async {
    final s = AppState(api: ApiClient(base: 'https://x.test', client: fake()))..status = AuthStatus.signedOut;
    await tester.pumpWidget(ChangeNotifierProvider.value(value: s, child: const CustomerApp()));
    await tester.pumpAndSettle();
    expect(find.text('Popular'), findsOneWidget);
    expect(find.text('I need a maths tutor'), findsOneWidget);
    expect(find.text('Ask the assistant'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a guest who sends a message to the assistant is asked to log in', (tester) async {
    final s = AppState(api: ApiClient(base: 'https://x.test', client: fake()))..status = AuthStatus.signedOut;
    await tester.pumpWidget(ChangeNotifierProvider.value(value: s, child: const CustomerApp()));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'I need a tutor');
    await tester.tap(find.byIcon(Icons.arrow_circle_right_rounded));
    await tester.pumpAndSettle();
    // the assistant opens with the text, sending it asks for a login
    await tester.tap(find.byIcon(Icons.send));
    await tester.pumpAndSettle();
    expect(find.text('Log in to ask the assistant'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('the post form offers card or cash and several helpers', (tester) async {
    final s = AppState(api: ApiClient(base: 'https://x.test', client: fake()))..status = AuthStatus.signedOut;
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: s,
        child: MaterialApp(theme: brandTheme(), home: const PostTaskScreen()),
      ),
    );
    await tester.pumpAndSettle();
    await tester.dragUntilVisible(find.text('How will you pay?'), find.byType(ListView), const Offset(0, -300));
    expect(find.text('How will you pay?'), findsOneWidget);
    expect(find.text('Card'), findsOneWidget);
    expect(find.text('Cash'), findsOneWidget);
    expect(find.text('How many helpers?'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
