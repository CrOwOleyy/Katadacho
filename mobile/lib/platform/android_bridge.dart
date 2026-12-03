import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';

const _channel = MethodChannel('katadacho/platform');

/// Copies a downloaded file into Downloads/Katadacho on the phone (see MainActivity.kt).
Future<void> saveToDownloads(File downloaded, String name) async {
  try {
    await _channel.invokeMethod<String>('saveToDownloads', {'path': downloaded.path, 'name': name});
  } on PlatformException catch (error) {
    throw FileSystemException(error.message ?? 'Cannot save the file', downloaded.path);
  }
}

/// Asks for the local network permission (Android 17). True when the app may reach the PC.
Future<bool> requestLocalNetwork() async {
  try {
    return await _channel.invokeMethod<bool>('requestLocalNetwork') ?? false;
  } on MissingPluginException {
    return true; // Not on Android: nothing to ask.
  }
}

/// Files other apps shared with Katadacho (the Android share sheet).
class SharedIntake {
  SharedIntake() {
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'sharedFiles') _emit(call.arguments);
    });
  }

  final _controller = StreamController<List<File>>.broadcast();

  /// Files shared while the app was already open.
  Stream<List<File>> get stream => _controller.stream;

  /// Files that opened the app, if it was started from the share sheet.
  Future<List<File>> initial() async {
    final paths = await _channel.invokeListMethod<String>('takeSharedFiles') ?? const [];
    return paths.map(File.new).toList();
  }

  void _emit(Object? raw) {
    final paths = (raw as List?)?.cast<String>() ?? const [];
    if (paths.isNotEmpty) _controller.add(paths.map(File.new).toList());
  }

  void dispose() {
    _channel.setMethodCallHandler(null);
    _controller.close();
  }
}
