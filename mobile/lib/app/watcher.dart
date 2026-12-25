import 'dart:async';
import 'dart:io';

import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../data/nsd_discovery.dart';
import '../data/paired_pc.dart';
import '../data/pc_locator.dart';
import '../protocol/katadacho_client.dart';
import 'controller.dart';
import 'news.dart';

/// How often the PC is asked while the app is closed.
const _every = Duration(seconds: 15);
const _serviceId = 4711;

/// Starts watching the PC in the background, with a lasting notification as Android requires. Returns a problem
/// for the user, or null when it runs.
Future<String?> startWatching() async {
  if (await FlutterForegroundTask.checkNotificationPermission() != NotificationPermission.granted &&
      await FlutterForegroundTask.requestNotificationPermission() != NotificationPermission.granted) {
    return 'Allow notifications for Katadacho in the phone settings first.';
  }
  FlutterForegroundTask.init(
    androidNotificationOptions: AndroidNotificationOptions(
      channelId: 'watching',
      channelName: 'Watching your PC',
      channelDescription: 'Shown while Katadacho keeps an eye on your PC in the background.',
      onlyAlertOnce: true,
    ),
    iosNotificationOptions: const IOSNotificationOptions(showNotification: false),
    foregroundTaskOptions: ForegroundTaskOptions(eventAction: ForegroundTaskEventAction.repeat(_every.inMilliseconds), allowWifiLock: true),
  );
  final result = await FlutterForegroundTask.startService(
    serviceId: _serviceId,
    serviceTypes: const [ForegroundServiceTypes.specialUse],
    notificationTitle: 'Katadacho',
    notificationText: 'Looking for your PC...',
    callback: _startWatcher,
  );
  return result is ServiceRequestFailure ? 'The background watch could not start: ${result.error}' : null;
}

Future<void> stopWatching() async {
  await FlutterForegroundTask.stopService();
}

Future<bool> isWatching() => FlutterForegroundTask.isRunningService;

@pragma('vm:entry-point')
void _startWatcher() => FlutterForegroundTask.setTaskHandler(_PcWatcher());

/// Runs in the service: asks the PC every few seconds and turns what changed into notifications.
class _PcWatcher extends TaskHandler {
  final _notifications = FlutterLocalNotificationsPlugin();
  late final AppController _controller;
  PcStatus? _status;
  List<SharedFile>? _files;
  var _nextId = 1;

  static const _details = NotificationDetails(
    android: AndroidNotificationDetails(
      'pc_news',
      'News from your PC',
      channelDescription: 'Agents of T3 Code that need you or finished, and files your PC shares.',
      importance: Importance.high,
      priority: Priority.high,
    ),
  );

  @override
  Future<void> onStart(DateTime timestamp, TaskStarter starter) async {
    await _notifications.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')));
    _controller = AppController(
      store: SecureStore(),
      locator: PcLocator(discover: discoverOnWifi),
      // The watcher never downloads: files are taken from the app.
      saveDownload: (_, _) async {},
      tempDir: Directory.systemTemp,
    );
    await _controller.init();
    await _check();
  }

  @override
  void onRepeatEvent(DateTime timestamp) => unawaited(_check());

  Future<void> _check() async {
    if (_controller.pc == null) {
      // Unpaired in the meantime: nothing left to watch.
      await FlutterForegroundTask.stopService();
      return;
    }
    await _controller.refresh();
    final status = _controller.status;
    if (_controller.state == LinkState.online && status != null) {
      for (final news in newsBetween(before: _status, now: status, filesBefore: _files, filesNow: _controller.inbox)) {
        await _notifications.show(id: _nextId++, title: news.title, body: news.body, notificationDetails: _details);
      }
      _status = status;
      _files = _controller.inbox;
    }
    await FlutterForegroundTask.updateService(notificationTitle: _controller.pc?.pcName ?? 'Katadacho', notificationText: _summary());
  }

  String _summary() {
    final status = _controller.status;
    if (_controller.state != LinkState.online || status == null) return 'Looking for your PC...';
    final working = status.threads.where((thread) => thread.status == 'working').length;
    return [
      if (status.system case final system?) 'CPU ${system.cpu.round()} %, memory ${system.ramPercent.round()} %',
      if (working > 0) '$working ${working == 1 ? 'agent' : 'agents'} working',
      if (status.activities.isNotEmpty) '${status.activities.length} in progress',
    ].join(', ').ifEmpty('Connected');
  }

  @override
  Future<void> onDestroy(DateTime timestamp, bool isTimeout) async => _controller.dispose();
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}
