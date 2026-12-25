import 'package:material_ui/material_ui.dart';

/// The colors of the island on the PC (`src/styles/globals.css`), so the phone looks like the same app.
const island = Color(0xFF08080A);
const islandRaised = Color(0xFF121216);
const accent = Color(0xFF7C9CFF);
const ink = Color(0xFFF4F4F5);
const bentoFill = Color(0x0DFFFFFF);
const bentoBorder = Color(0x12FFFFFF);

ThemeData katadachoTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: accent, brightness: Brightness.dark).copyWith(
    primary: accent,
    onPrimary: island,
    surface: island,
    onSurface: ink,
    surfaceContainerHigh: islandRaised,
    surfaceContainerHighest: islandRaised,
  );
  final rounded = RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: bentoBorder));
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: island,
    appBarTheme: const AppBarTheme(backgroundColor: island, surfaceTintColor: Colors.transparent, elevation: 0, centerTitle: false),
    cardTheme: CardThemeData(color: bentoFill, elevation: 0, margin: const EdgeInsets.symmetric(vertical: 6), shape: rounded),
    dialogTheme: DialogThemeData(backgroundColor: islandRaised, shape: rounded),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: islandRaised,
      indicatorColor: accent.withValues(alpha: 0.18),
      surfaceTintColor: Colors.transparent,
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(backgroundColor: accent, foregroundColor: island, shape: StadiumBorder()),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: accent, linearTrackColor: bentoBorder),
    listTileTheme: const ListTileThemeData(contentPadding: EdgeInsets.symmetric(horizontal: 8)),
    snackBarTheme: SnackBarThemeData(backgroundColor: islandRaised, contentTextStyle: const TextStyle(color: ink), shape: rounded),
  );
}
