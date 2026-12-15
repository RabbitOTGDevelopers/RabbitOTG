import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'screens/task_detail.dart';
import 'screens/home.dart';

// For notifications: opening a task from anywhere, and the banner shown while the app is open.
final _nav = GlobalKey<NavigatorState>();
final _messenger = GlobalKey<ScaffoldMessengerState>();

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState(pushApp: 'customer');
  void open(String id) => state.whenSignedIn(
    () => _nav.currentState?.push(MaterialPageRoute(builder: (_) => TaskDetailScreen(taskId: id))),
  );
  Push.init(
    onOpen: open,
    onForeground: (title, id) => _messenger.currentState?.showSnackBar(
      SnackBar(
        content: Text(title),
        action: id.isEmpty ? null : SnackBarAction(label: tr('Open'), onPressed: () => open(id)),
      ),
    ),
  );
  runApp(ChangeNotifierProvider(create: (_) => state..init(), child: const CustomerApp()));
}

/// The RabbitOTG customer app ("RabbitOTG"). Most code lives in the shared package apps/rabbit_core.
/// The first screen depends on AppState.status: starting, offline, or HomeScreen (signed in or looking around as a guest).
///
/// The rabbit icon shown on the start and sign-in screens.
Widget logo([double h = 72]) => RabbitLogo(h: h);

Locale _locale(String l) => switch (l) {
  'zh' => const Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hant', countryCode: 'HK'),
  'cn' => const Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hans', countryCode: 'CN'),
  _ => const Locale('en'),
};

/// Rebuilds when the language or the sign-in changes (AppState notifies).
class CustomerApp extends StatelessWidget {
  const CustomerApp({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    return MaterialApp(
      title: 'RabbitOTG',
      debugShowCheckedModeBanner: false,
      navigatorKey: _nav,
      scaffoldMessengerKey: _messenger,
      theme: brandTheme(),
      darkTheme: brandTheme(dark: true),
      themeMode: s.themeMode,
      locale: _locale(s.lang),
      supportedLocales: const [
        Locale('en'),
        Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hant', countryCode: 'HK'),
        Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hans', countryCode: 'CN'),
      ],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: switch (s.status) {
        AuthStatus.loading => StartupScreen(logo: logo()),
        AuthStatus.offline => StartupScreen(logo: logo(), offline: true, onRetry: s.refresh),
        // Guests see the same home screen: logging in is asked for when they send a message to the assistant or post a job.
        AuthStatus.signedOut || AuthStatus.signedIn => const HomeScreen(),
      },
    );
  }
}
