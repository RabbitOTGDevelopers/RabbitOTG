import 'dart:async';
import 'dart:io' show Platform;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'api.dart';

/// Push notifications through Firebase Cloud Messaging. ANDROID ONLY for now: iPhones need a paid Apple developer
/// account first (owner reminder in CLAUDE.md). The server decides what to send (lib/app/push.js).
///
/// Firebase is set up when the app's Android resources contain the project's values
/// (android/app/src/main/res/values/firebase.xml, written by tools/firebase-android.mjs). Without that file the app
/// works exactly as before, just without notifications.
///
/// Notifications that arrive while the app is closed or in the background are shown by Android itself; tapping one
/// opens the app on that task ([init]'s onOpen). While the app is open, onForeground shows a short banner instead.
class Push {
  Push._();
  static bool _ready = false;
  static String? _token, _sentFor; // the phone's token, and the "app|lang|token" last sent to the server
  static StreamSubscription<String>? _refresh;

  /// Starts Firebase once, at app start. onOpen(taskId) when a notification is tapped; onForeground(title, taskId)
  /// when one arrives while the app is open. Never throws.
  static Future<void> init({
    required void Function(String taskId) onOpen,
    required void Function(String title, String taskId) onForeground,
  }) async {
    if (kIsWeb || !Platform.isAndroid) return;
    try {
      await Firebase.initializeApp();
    } catch (e) {
      debugPrint('push: Firebase is not set up for this app ($e)');
      return;
    }
    _ready = true;
    String idOf(RemoteMessage m) => (m.data['task_id'] ?? '').toString();
    FirebaseMessaging.onMessageOpenedApp.listen((m) {
      if (idOf(m).isNotEmpty) onOpen(idOf(m));
    });
    FirebaseMessaging.onMessage.listen((m) => onForeground(m.notification?.title ?? '', idOf(m)));
    try {
      final first = await FirebaseMessaging.instance.getInitialMessage(); // the app was started by tapping one
      if (first != null && idOf(first).isNotEmpty) onOpen(idOf(first));
    } catch (_) {}
  }

  /// After sign-in (and when the language changes): asks Android for permission to show notifications (once; Android
  /// 13 and newer show a question) and tells the server this phone's token, the app ('customer' or 'worker') and the
  /// language for the texts. Does nothing when Firebase is not set up. Never throws.
  ///
  /// Uses the classic FCM registration token (getToken / onTokenRefresh / deleteToken), which the server sends to
  /// with FCM HTTP v1 "message.token". firebase_messaging 17 marks these as deprecated in favour of register() /
  /// onRegistered, which give a Firebase Installation ID instead; switching needs the server's send target to change
  /// too, so both should be moved together once that is tested on a real phone.
  static Future<void> register(ApiClient api, String app, String lang) async {
    if (!_ready) return;
    try {
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission();
      // ignore: deprecated_member_use
      _token = await fm.getToken();
      final t = _token;
      if (t == null || _sentFor == '$app|$lang|$t') return;
      await api.registerPush(t, app, lang);
      _sentFor = '$app|$lang|$t';
      // ignore: deprecated_member_use
      _refresh ??= fm.onTokenRefresh.listen((nt) async {
        _token = nt;
        try {
          await api.registerPush(nt, app, lang);
          _sentFor = '$app|$lang|$nt';
        } catch (_) {}
      });
    } catch (e) {
      debugPrint('push: could not register ($e)');
    }
  }

  /// Signing out: the server forgets this phone for that account, and the phone gets a new token next time.
  static Future<void> unregister(ApiClient api) async {
    if (!_ready || _token == null) return;
    try {
      await api.unregisterPush(_token!);
      // ignore: deprecated_member_use
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {}
    _token = null;
    _sentFor = null;
  }
}
