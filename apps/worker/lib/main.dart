import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'screens/job.dart';
import 'screens/gate.dart';
import 'screens/welcome.dart';

// For notifications: opening a task from anywhere, and the banner shown while the app is open.
final _nav = GlobalKey<NavigatorState>();
final _messenger = GlobalKey<ScaffoldMessengerState>();

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState(pushApp: 'worker');
  void open(String id) =>
      state.whenSignedIn(() => _nav.currentState?.push(MaterialPageRoute(builder: (_) => JobScreen(taskId: id))));
  Push.init(
    onOpen: open,
    onForeground: (title, id) => _messenger.currentState?.showSnackBar(
      SnackBar(
        content: Text(title),
        action: id.isEmpty ? null : SnackBarAction(label: tr('Open'), onPressed: () => open(id)),
      ),
    ),
  );
  runApp(ChangeNotifierProvider(create: (_) => state..init(), child: const WorkerApp()));
}

/// The RabbitOTG Partner app for workers (folder 'worker', id com.rabbitotg.worker). Most code lives in apps/rabbit_core.
/// Signed in, WorkerGate decides: no registration, waiting, rejected, or the job screens (WorkerHome) once active.
///
/// The rabbit icon shown on the start and sign-in screens.
Widget logo([double h = 72]) => RabbitLogo(h: h);

Locale _locale(String l) => switch (l) {
  'zh' => const Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hant', countryCode: 'HK'),
  'cn' => const Locale.fromSubtags(languageCode: 'zh', scriptCode: 'Hans', countryCode: 'CN'),
  _ => const Locale('en'),
};

/// Rebuilds when the language or the sign-in changes (AppState notifies).
class WorkerApp extends StatelessWidget {
  const WorkerApp({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    return MaterialApp(
      title: 'RabbitOTG Partner',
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
        // The welcome screen first; both of its buttons open the log-in (an emailed code; a new email gets an account).
        AuthStatus.signedOut => Builder(
          builder: (context) => WelcomeScreen(
            onLogin: () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => LoginScreen(
                  logo: logo(),
                  title: tr('Work when you want'),
                  subtitle: tr('Log in, or enter a new email to start your application.'),
                  popWhenDone: true,
                ),
              ),
            ),
          ),
        ),
        AuthStatus.signedIn => const WorkerGate(),
      },
    );
  }
}
