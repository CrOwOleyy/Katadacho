import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import '../data/paired_pc.dart';
import '../data/pc_locator.dart';
import '../protocol/katadacho_client.dart';
import '../protocol/pairing_link.dart';

enum LinkState { loading, unpaired, connecting, online, offline }

enum TransferKind { upload, download }

/// One file going to or coming from the PC, kept in the list so the user can see what happened.
class Transfer {
  Transfer({required this.name, required this.kind});

  final String name;
  final TransferKind kind;
  int done = 0;
  int total = 0;
  String? error;
  bool finished = false;

  double? get fraction => total <= 0 ? null : (done / total).clamp(0.0, 1.0);
}

/// Puts a downloaded file where the user can find it (the Downloads folder). Provided by the platform.
typedef SaveDownload = Future<void> Function(File downloaded, String name);

/// A file name that is safe to create on this phone, whatever the PC sent.
String safeFileName(String raw) {
  final last = raw.split(RegExp(r'[/\\]')).last;
  final cleaned = last.replaceAll(RegExp(r'[\x00-\x1f<>:"|?*]'), '').trim();
  return cleaned.isEmpty || cleaned == '.' || cleaned == '..' ? 'file' : cleaned;
}

/// Everything the screens show, and everything they can ask for: pairing, finding the PC, sending and
/// receiving files.
class AppController extends ChangeNotifier {
  AppController({
    required this.store,
    required this.locator,
    required this.saveDownload,
    required this.tempDir,
    this.deviceName = 'Android phone',
  });

  final PairingStore store;
  final PcLocator locator;
  final SaveDownload saveDownload;

  /// Where downloads wait until they are saved.
  final Directory tempDir;
  final String deviceName;

  LinkState state = LinkState.loading;
  PairedPc? pc;

  /// The last problem, in words the user can act on. Null when all is well.
  String? message;
  List<SharedFile> inbox = const [];

  /// What the PC is busy with. Null until known, or when the PC is too old to tell.
  PcStatus? status;

  /// Buttons of the deck, null until loaded. [deckMessage] says why they are missing.
  List<DeckButton>? deck;
  String? deckMessage;

  /// Recent CPU and memory use in %, oldest first, for the graphs of the Monitor tab.
  final List<double> cpuHistory = [];
  final List<double> ramHistory = [];
  static const historyLength = 40;
  final List<Transfer> transfers = [];

  KatadachoClient? _client;
  Timer? _poll;
  bool _busy = false;
  bool _disposed = false;

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  /// Reads the saved pairing and connects to the PC.
  Future<void> init() async {
    pc = await store.load();
    if (pc == null) {
      state = LinkState.unpaired;
      _changed();
      return;
    }
    await connect();
  }

  /// Looks for the PC and loads what it shares.
  Future<void> connect() async {
    final paired = pc;
    if (paired == null) return;
    state = LinkState.connecting;
    message = null;
    _changed();

    final found = await locator.find(paired);
    if (found == null) {
      _client?.close();
      _client = null;
      state = LinkState.offline;
      message = 'Cannot find ${paired.pcName}. Is it on, on the same Wi-Fi, with the phone link turned on?';
      _changed();
      return;
    }
    _client?.close();
    _client = found.client;
    await _rememberAddress(paired, found.endpoint);
    state = LinkState.online;
    _changed();
    await _load();
  }

  /// Saves the address where the PC answered, so it is tried first next time.
  Future<void> _rememberAddress(PairedPc paired, Endpoint endpoint) async {
    if (paired.port == endpoint.port && paired.hosts.isNotEmpty && paired.hosts.first == endpoint.host) return;
    final hosts = [endpoint.host, ...paired.hosts.where((host) => host != endpoint.host)];
    pc = paired.copyWith(hosts: hosts, port: endpoint.port);
    await store.save(pc!);
  }

  Future<void> _load() async {
    final client = _client;
    if (client == null) return;
    try {
      inbox = await client.outbox();
      status = await client.status();
      if (status?.system case final system?) {
        _remember(cpuHistory, system.cpu);
        _remember(ramHistory, system.ramPercent);
      }
      message = null;
    } on ApiException catch (error) {
      await _handleFailure(error);
    }
    _changed();
  }

  void _remember(List<double> history, double value) {
    history.add(value);
    if (history.length > historyLength) history.removeAt(0);
  }

  Future<void> loadDeck() async {
    if (state != LinkState.online) await connect();
    final client = _client;
    if (client == null) return;
    try {
      deck = await client.deck();
      deckMessage = null;
    } on ApiException catch (error) {
      deck = null;
      deckMessage = error.status == 403 ? 'Turn the deck on in the settings of your PC, under Phone.' : error.message;
      if (error.status != 403) await _handleFailure(error);
    }
    _changed();
  }

  /// Presses a button of the deck. Returns the problem, if any, for the screen to show.
  Future<String?> press(DeckButton button) async {
    final client = _client;
    if (client == null) return 'Your PC is not reachable.';
    try {
      await client.press(button.id);
      return null;
    } on ApiException catch (error) {
      // The deck changed on the PC (button removed, deck turned off): show the new one.
      if (error.status == 403 || error.status == 404) await loadDeck();
      return error.message;
    }
  }

  /// Sends [text] to the clipboard of the PC. Returns the problem, if any.
  Future<String?> sendClipboard(String text) async {
    final client = _client;
    if (client == null) return 'Your PC is not reachable.';
    try {
      await client.setPcClipboard(text);
      return null;
    } on ApiException catch (error) {
      return error.message;
    }
  }

  /// The text on the clipboard of the PC. Throws [ApiException] with a message for the user.
  Future<String?> takeClipboard() async {
    final client = _client;
    if (client == null) throw const ApiException(0, 'Your PC is not reachable.');
    return client.pcClipboard();
  }

  /// Turns a failure into the right state: a removed phone has to pair again, an unreachable PC is offline.
  Future<void> _handleFailure(ApiException error) async {
    if (error.status == 401) {
      await unpair();
      message = 'This phone was removed on the PC. Pair it again.';
    } else if (error.status == 0) {
      state = LinkState.offline;
      message = error.message;
    } else {
      message = error.message;
    }
  }

  /// Refreshes the list, reconnecting first if the PC was lost.
  Future<void> refresh() async {
    if (_busy || pc == null) return;
    _busy = true;
    try {
      if (state == LinkState.online) {
        await _load();
      } else {
        await connect();
      }
    } finally {
      _busy = false;
    }
  }

  /// Checks the PC every few seconds while the app is in front.
  void startPolling([Duration every = const Duration(seconds: 5)]) {
    _poll?.cancel();
    _poll = Timer.periodic(every, (_) => unawaited(refresh()));
  }

  void stopPolling() {
    _poll?.cancel();
    _poll = null;
  }

  /// Pairs with the PC whose QR code was scanned. Returns true when it worked.
  Future<bool> pair(PairingLink link) async {
    message = null;
    state = LinkState.connecting;
    _changed();
    final deviceId = await store.deviceId();

    for (final host in link.hosts) {
      final client = KatadachoClient(host: host, port: link.port, fingerprint: link.fingerprint);
      try {
        final result = await client.pair(token: link.token, deviceId: deviceId, deviceName: deviceName);
        if (result.pcId != link.pcId) {
          message = 'The PC did not match its QR code. Try again.';
          break;
        }
        pc = PairedPc(
          pcId: result.pcId,
          pcName: result.pcName,
          hosts: link.hosts,
          port: link.port,
          fingerprint: link.fingerprint,
          deviceKey: result.deviceKey,
        );
        await store.save(pc!);
        client.close();
        await connect();
        return state == LinkState.online;
      } on ApiException catch (error) {
        // Not reachable at this address: try the next one. Anything else (refused, code expired) is final.
        message = error.message;
        if (error.status != 0) break;
      } finally {
        client.close();
      }
    }
    state = LinkState.unpaired;
    _changed();
    return false;
  }

  /// Sends files to the PC one after the other.
  Future<void> send(List<File> files) async {
    if (state != LinkState.online) await connect();
    final client = _client;
    if (client == null) return;

    for (final file in files) {
      final transfer = Transfer(name: safeFileName(file.uri.pathSegments.last), kind: TransferKind.upload);
      transfers.insert(0, transfer);
      _changed();
      try {
        transfer.total = await file.length();
        await client.upload(file, name: transfer.name, onProgress: (done, total) {
          transfer
            ..done = done
            ..total = total;
          _changed();
        });
        transfer.finished = true;
      } on ApiException catch (error) {
        transfer.error = error.message;
        await _handleFailure(error);
      } on FileSystemException {
        transfer.error = 'This file cannot be read.';
      }
      _changed();
    }
  }

  /// Downloads one shared file, saves it in Downloads and tells the PC it has it.
  Future<void> receive(SharedFile shared) async {
    if (state != LinkState.online) await connect();
    final client = _client;
    if (client == null) return;

    final name = safeFileName(shared.name);
    final transfer = Transfer(name: name, kind: TransferKind.download)..total = shared.size;
    transfers.insert(0, transfer);
    _changed();
    final temp = File('${tempDir.path}/${shared.id}_$name');
    try {
      await client.download(shared, temp, onProgress: (done, total) {
        transfer
          ..done = done
          ..total = total;
        _changed();
      });
      await saveDownload(temp, name);
      if (await temp.exists()) await temp.delete();
      transfer.finished = true;
      inbox = inbox.where((item) => item.id != shared.id).toList();
      await client.finish(shared);
    } on ApiException catch (error) {
      transfer.error = error.message;
      await _handleFailure(error);
    } on FileSystemException {
      transfer.error = 'Cannot save this file on the phone.';
    }
    _changed();
  }

  Future<void> receiveAll() async {
    for (final shared in List.of(inbox)) {
      await receive(shared);
    }
  }

  /// Forgets the PC on this phone. The PC keeps listing the phone until the user removes it there.
  Future<void> unpair() async {
    _client?.close();
    _client = null;
    await store.clear();
    pc = null;
    inbox = const [];
    status = null;
    deck = null;
    state = LinkState.unpaired;
    _changed();
  }

  @override
  void dispose() {
    _disposed = true;
    stopPolling();
    _client?.close();
    super.dispose();
  }
}
