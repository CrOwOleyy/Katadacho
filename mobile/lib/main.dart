import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:path_provider/path_provider.dart';

import 'app/controller.dart';
import 'data/nsd_discovery.dart';
import 'data/paired_pc.dart';
import 'data/pc_locator.dart';
import 'platform/android_bridge.dart';
import 'ui/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  FlutterForegroundTask.initCommunicationPort();
  final temp = await getTemporaryDirectory();
  final controller = AppController(
    store: SecureStore(),
    locator: PcLocator(discover: discoverOnWifi),
    saveDownload: saveToDownloads,
    tempDir: Directory('${temp.path}/inbox'),
  );
  runApp(KatadachoApp(controller: controller, intake: SharedIntake()));
}
