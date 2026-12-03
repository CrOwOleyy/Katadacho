import 'dart:async';
import 'dart:io';

import 'package:material_ui/material_ui.dart';

import '../app/controller.dart';
import '../platform/android_bridge.dart';
import 'home_view.dart';
import 'pair_view.dart';

/// The whole app: picks the screen from the state of the link, and keeps the PC in sight while in front.
class KatadachoApp extends StatefulWidget {
  const KatadachoApp({super.key, required this.controller, required this.intake});

  final AppController controller;
  final SharedIntake intake;

  @override
  State<KatadachoApp> createState() => _KatadachoAppState();
}

class _KatadachoAppState extends State<KatadachoApp> with WidgetsBindingObserver {
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  StreamSubscription<List<File>>? _shared;

  AppController get _controller => widget.controller;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _shared = widget.intake.stream.listen(_send);
    unawaited(_start());
  }

  Future<void> _start() async {
    if (!await requestLocalNetwork()) {
      _messenger.currentState?.showSnackBar(const SnackBar(
        duration: Duration(seconds: 10),
        content: Text('Katadacho cannot reach your PC without the local network permission. Allow it in the phone settings.'),
      ));
    }
    await _controller.init();
    _controller.startPolling();
    final first = await widget.intake.initial();
    if (first.isNotEmpty) await _send(first);
  }

  /// Sends what another app shared, once the phone is paired.
  Future<void> _send(List<File> files) async {
    if (_controller.pc == null) {
      _messenger.currentState?.showSnackBar(const SnackBar(content: Text('Pair this phone with your PC first, then share again.')));
      return;
    }
    await _controller.send(files);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _controller.startPolling();
      unawaited(_controller.refresh());
    } else if (state == AppLifecycleState.paused) {
      _controller.stopPolling();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _shared?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Katadacho',
      scaffoldMessengerKey: _messenger,
      theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF7C5CFF), brightness: Brightness.dark), useMaterial3: true),
      home: ListenableBuilder(
        listenable: _controller,
        builder: (context, _) => switch (_controller.state) {
          LinkState.loading => const Scaffold(body: Center(child: CircularProgressIndicator())),
          LinkState.unpaired => PairView(controller: _controller),
          LinkState.connecting when _controller.pc == null => PairView(controller: _controller),
          _ => HomeView(controller: _controller),
        },
      ),
    );
  }
}
