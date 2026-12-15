import 'dart:ui' as ui;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'api.dart';
import 'i18n.dart';
import 'models.dart';
import 'push.dart';

enum AuthStatus { loading, signedOut, signedIn, offline }

/// What the whole app knows about who is signed in. The sign-in token lives in the phone's secure storage.
class AppState extends ChangeNotifier {
  final ApiClient api;
  final FlutterSecureStorage _store;
  AuthStatus status = AuthStatus.loading;
  Me? me;
  String lang = 'en';

  /// Light, dark or follow the phone (saved on the phone).
  ThemeMode themeMode = ThemeMode.system;

  /// Settings from the server that are known before sign-in (null until loaded or when offline).
  AppConfig? config;

  /// Which app this is for notifications: 'customer' or 'worker' (null: no notifications, e.g. in tests).
  final String? pushApp;

  /// Something to do once signed in (opening the task of a tapped notification while the app was still starting).
  VoidCallback? _pending;

  AppState({ApiClient? api, FlutterSecureStorage? storage, this.pushApp})
    : api = api ?? ApiClient(),
      _store = storage ?? const FlutterSecureStorage() {
    this.api.onUnauthorized = _expired;
  }

  UserInfo? get user => me?.user;

  Future<String?> _read(String k) async {
    try {
      return await _store.read(key: k).timeout(const Duration(seconds: 5));
    } catch (_) {
      return null; // storage can be unavailable or slow (for example after a restore); treat as empty, never hang the start screen
    }
  }

  Future<void> _write(String k, String? v) async {
    try {
      if (v == null) {
        await _store.delete(key: k).timeout(const Duration(seconds: 5));
      } else {
        await _store.write(key: k, value: v).timeout(const Duration(seconds: 5));
      }
    } catch (_) {}
  }

  Future<void> init() async {
    final saved = await _read('lang');
    if (saved != null && Lang.supported.contains(saved)) {
      lang = saved;
    } else {
      final l = ui.PlatformDispatcher.instance.locale;
      lang = Lang.fromDevice(l.languageCode, l.scriptCode, l.countryCode);
    }
    Lang.current = lang;
    themeMode = switch (await _read('theme')) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
    api.config().then((c) {
      config = c;
      notifyListeners();
    }).catchError((_) {}); // not awaited, and a failure only means the defaults are used
    final token = await _read('token');
    if (token == null) {
      status = AuthStatus.signedOut;
      notifyListeners();
      return;
    }
    api.token = token;
    await refresh();
  }

  /// Loads the profile. Signs out if the server no longer accepts the saved sign-in.
  Future<void> refresh() async {
    try {
      me = await api.me();
      status = AuthStatus.signedIn;
      _afterSignIn();
    } on ApiException catch (e) {
      if (e.status == 401) {
        await _clear();
      } else {
        status = me == null ? AuthStatus.offline : AuthStatus.signedIn;
      }
    }
    notifyListeners();
  }

  Future<void> signedIn(String token) async {
    api.token = token;
    await _write('token', token);
    await refresh();
  }

  void setUser(UserInfo u) {
    final m = me;
    me = Me(u, m?.rating ?? const Rating(0, null), m?.worker, photoId: m?.photoId);
    notifyListeners();
  }

  /// Runs [f] now if signed in, otherwise right after the next sign-in (used when a notification is tapped).
  void whenSignedIn(VoidCallback f) {
    if (status == AuthStatus.signedIn) {
      f();
    } else {
      _pending = f;
    }
  }

  void _afterSignIn() {
    final p = pushApp;
    if (p != null) Push.register(api, p, lang); // not awaited: never holds up the screens
    final f = _pending;
    _pending = null;
    if (f != null) Future.microtask(f);
  }

  Future<void> logout() async {
    await Push.unregister(api);
    await api.logout();
    await _clear();
    notifyListeners();
  }

  void _expired() {
    if (status == AuthStatus.signedIn) {
      _clear().then((_) => notifyListeners());
    }
  }

  Future<void> _clear() async {
    api.token = null;
    me = null;
    status = AuthStatus.signedOut;
    await _write('token', null);
  }

  Future<void> setThemeMode(ThemeMode m) async {
    themeMode = m;
    await _write('theme', switch (m) {
      ThemeMode.light => 'light',
      ThemeMode.dark => 'dark',
      ThemeMode.system => 'auto',
    });
    notifyListeners();
  }

  /// Replaces the profile picture id after an upload or removal (null: none).
  void setPhoto(String? id) {
    final m = me;
    if (m != null) me = Me(m.user, m.rating, m.worker, photoId: id);
    notifyListeners();
  }

  /// Replaces the worker record (after applying or saving bank details).
  void setMe(Me m) {
    me = m;
    notifyListeners();
  }

  Future<void> setLang(String l) async {
    if (!Lang.supported.contains(l)) return;
    lang = l;
    Lang.current = l;
    await _write('lang', l);
    notifyListeners();
    final p = pushApp;
    if (p != null && status == AuthStatus.signedIn) Push.register(api, p, l); // notification texts in the new language
  }
}
