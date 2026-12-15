import 'package:flutter/material.dart';

/// The design of both apps (the "Partner" design made in the design chat): blue and navy from the brand kit, Plus Jakarta
/// Sans for headings and Inter for text, rounded white cards on a pale blue page, and a dark mode.
/// Fonts and pictures live in this package (fonts/, assets/), so the apps use them with package: 'rabbit_core'.
class Brand {
  static const primary = Color(0xFF0363EA); // Royal Blue (kit)
  static const blueText = Color(0xFF0363EA);
  static const navy = Color(0xFF05326B); // Navy (kit)
  static const sky = Color(0xFF0A98FA);
  static const soft = Color(0xFFF2F6FB);
  static const gold = Color(0xFFFFD60A);
  static const head = 'PlusJakartaSans';
  static const body = 'Inter';
  static const pkg = 'rabbit_core';
}

/// Colours that change with light and dark mode. Use Pal.of(context) in widgets.
class Pal {
  final Color bg, card, ink, mute, line, ice, royal, btn, hdbg, hc, good, warn, urgent, track;
  final bool dark;
  const Pal._({
    required this.bg,
    required this.card,
    required this.ink,
    required this.mute,
    required this.line,
    required this.ice,
    required this.royal,
    required this.btn,
    required this.hdbg,
    required this.hc,
    required this.good,
    required this.warn,
    required this.urgent,
    required this.track,
    required this.dark,
  });

  static const light = Pal._(
    bg: Color(0xFFF2F6FB),
    card: Color(0xFFFFFFFF),
    ink: Color(0xFF0E2342),
    mute: Color(0xFF566B88),
    line: Color(0xFFE1E9F3),
    ice: Color(0xFFEEF6FF),
    royal: Color(0xFF0363EA),
    btn: Color(0xFF0363EA),
    hdbg: Color(0xFF0363EA),
    hc: Color(0xFF05326B),
    good: Color(0xFF0E8F5E),
    warn: Color(0xFFB96A00),
    urgent: Color(0xFFD93A40),
    track: Color(0xFFDCE6F3),
    dark: false,
  );
  static const night = Pal._(
    bg: Color(0xFF0E1626),
    card: Color(0xFF162238),
    ink: Color(0xFFE8EEF8),
    mute: Color(0xFF9DB0CC),
    line: Color(0xFF26354F),
    ice: Color(0xFF1B2C4A),
    royal: Color(0xFF5BA2FF),
    btn: Color(0xFF2563D9),
    hdbg: Color(0xFF10264A),
    hc: Color(0xFFEAF1FC),
    good: Color(0xFF35C58F),
    warn: Color(0xFFF0A83A),
    urgent: Color(0xFFFF6B70),
    track: Color(0xFF2A3A58),
    dark: true,
  );

  static Pal of(BuildContext c) => Theme.of(c).brightness == Brightness.dark ? night : light;
}

/// Heading text style (Plus Jakarta Sans).
TextStyle headStyle(Color color, double size, {FontWeight weight = FontWeight.w800, double? height}) =>
    TextStyle(fontFamily: Brand.head, package: Brand.pkg, fontSize: size, fontWeight: weight, color: color, height: height);

/// Body text style (Inter).
TextStyle bodyStyle(Color color, double size, {FontWeight weight = FontWeight.w400, double? height}) =>
    TextStyle(fontFamily: Brand.body, package: Brand.pkg, fontSize: size, fontWeight: weight, color: color, height: height);

ThemeData brandTheme({bool dark = false}) {
  final p = dark ? Pal.night : Pal.light;
  final scheme = ColorScheme.fromSeed(
    seedColor: Brand.primary,
    brightness: dark ? Brightness.dark : Brightness.light,
  ).copyWith(primary: p.btn, onPrimary: Colors.white, surface: p.card, onSurface: p.ink, error: p.urgent);
  final base = ThemeData(
    useMaterial3: true,
    brightness: dark ? Brightness.dark : Brightness.light,
    colorScheme: scheme,
    fontFamily: Brand.body,
    package: Brand.pkg,
    scaffoldBackgroundColor: p.bg,
    canvasColor: p.card,
    dividerColor: p.line,
  );
  final t = base.textTheme;
  return base.copyWith(
    textTheme: t.copyWith(
      headlineLarge: headStyle(p.ink, 30),
      headlineMedium: headStyle(p.ink, 26),
      headlineSmall: headStyle(p.ink, 22),
      titleLarge: headStyle(p.ink, 20),
      titleMedium: headStyle(p.ink, 17, weight: FontWeight.w700),
      titleSmall: headStyle(p.ink, 15, weight: FontWeight.w700),
      bodyLarge: bodyStyle(p.ink, 16),
      bodyMedium: bodyStyle(p.ink, 14.5),
      bodySmall: bodyStyle(p.mute, 12.5),
      labelLarge: bodyStyle(p.ink, 14, weight: FontWeight.w600),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      foregroundColor: p.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: headStyle(p.ink, 19),
    ),
    cardTheme: CardThemeData(
      color: p.card,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: p.line)),
    ),
    dividerTheme: DividerThemeData(color: p.line, space: 1),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p.card,
      labelStyle: bodyStyle(p.mute, 15),
      helperStyle: bodyStyle(p.mute, 12.5),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.royal, width: 1.6)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: p.btn,
        foregroundColor: Colors.white,
        disabledBackgroundColor: p.track,
        minimumSize: const Size.fromHeight(54),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        textStyle: headStyle(Colors.white, 16, weight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: p.ink,
        side: BorderSide(color: p.line, width: 1.4),
        minimumSize: const Size.fromHeight(52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        textStyle: headStyle(p.ink, 15, weight: FontWeight.w700),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: p.royal)),
    chipTheme: ChipThemeData(
      backgroundColor: p.card,
      selectedColor: p.ice,
      side: BorderSide(color: p.line),
      labelStyle: bodyStyle(p.ink, 14, weight: FontWeight.w600),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.card,
      indicatorColor: p.ice,
      surfaceTintColor: Colors.transparent,
      labelTextStyle: WidgetStatePropertyAll(bodyStyle(p.ink, 12, weight: FontWeight.w600)),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: p.card,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: p.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: p.dark ? p.ice : Brand.navy,
      contentTextStyle: bodyStyle(Colors.white, 14),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}
