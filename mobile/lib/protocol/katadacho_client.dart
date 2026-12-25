import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';

/// SHA-256 of a certificate in DER form, as lowercase hex. This is what the PC puts in its QR code.
String fingerprintOf(List<int> der) => sha256.convert(der).toString();

/// The PC refused or could not do what was asked. [message] is meant to be shown to the user.
class ApiException implements Exception {
  const ApiException(this.status, this.message);

  /// HTTP status, or 0 when the request never got an answer.
  final int status;
  final String message;

  @override
  String toString() => message;
}

/// A file the PC shared with this phone.
class SharedFile {
  const SharedFile({required this.id, required this.name, required this.size, required this.createdMs});

  factory SharedFile.fromJson(Map<String, dynamic> json) => SharedFile(
        id: json['id'] as String,
        name: json['name'] as String,
        size: json['size'] as int,
        createdMs: json['createdMs'] as int,
      );

  final String id;
  final String name;
  final int size;
  final int createdMs;
}

/// One agent of T3 Code on the PC. [status] is one of the statuses in `docs/phone-protocol.md`.
class AgentThread {
  const AgentThread({this.id = '', this.event = '', required this.title, required this.project, required this.status});

  factory AgentThread.fromJson(Map<String, dynamic> json) => AgentThread(
        id: json['id'] as String? ?? '',
        event: json['event'] as String? ?? '',
        title: json['title'] as String? ?? '',
        project: json['project'] as String? ?? '',
        status: json['status'] as String? ?? 'idle',
      );

  final String id;

  /// Changes with each request or run of the agent.
  final String event;
  final String title;
  final String project;
  final String status;
}

/// Something the PC is busy with: a transfer, an update, a build.
class PcActivity {
  const PcActivity({required this.kind, this.tool, this.bytes, this.total, required this.elapsedSeconds});

  factory PcActivity.fromJson(Map<String, dynamic> json) => PcActivity(
        kind: json['kind'] as String? ?? '',
        tool: json['tool'] as String?,
        bytes: json['bytes'] as int?,
        total: json['total'] as int?,
        elapsedSeconds: json['elapsedSeconds'] as int? ?? 0,
      );

  final String kind;
  final String? tool;
  final int? bytes;
  final int? total;
  final int elapsedSeconds;

  /// Null when the size is unknown.
  double? get fraction {
    final (done, all) = (bytes, total);
    return done == null || all == null || all <= 0 ? null : (done / all).clamp(0.0, 1.0);
  }
}

double _number(Object? value) => (value as num?)?.toDouble() ?? 0;

/// One app or group of processes on the PC, among the busiest.
typedef PcProcess = ({String name, double cpu, double memoryMb, int count});

/// What the Dashboard tab of the island shows. Rates are in MB/s, sizes in GB unless named otherwise.
class SystemStats {
  const SystemStats({
    required this.cpu,
    required this.cpuGhz,
    this.cpuTemperature,
    required this.ramUsedGb,
    required this.ramTotalGb,
    required this.ramPercent,
    required this.diskUsedGb,
    required this.diskTotalGb,
    required this.diskRead,
    required this.diskWrite,
    required this.download,
    required this.upload,
    this.gpuName,
    this.gpuUsage,
    this.vramUsedMb,
    this.vramTotalMb,
    this.processes = const [],
  });

  factory SystemStats.fromJson(Map<String, dynamic> json) {
    Map<String, dynamic> part(String name) => json[name] as Map<String, dynamic>? ?? const {};
    final (cpu, memory, disk, network) = (part('cpu'), part('memory'), part('disk'), part('network'));
    final gpu = json['gpu'] as Map<String, dynamic>?;
    return SystemStats(
      cpu: _number(cpu['usage']),
      cpuGhz: _number(cpu['frequencyGhz']),
      cpuTemperature: (cpu['temperatureC'] as num?)?.toDouble(),
      ramUsedGb: _number(memory['usedGb']),
      ramTotalGb: _number(memory['totalGb']),
      ramPercent: _number(memory['percent']),
      diskUsedGb: _number(disk['usedGb']),
      diskTotalGb: _number(disk['totalGb']),
      diskRead: _number(disk['readMbS']),
      diskWrite: _number(disk['writeMbS']),
      download: _number(network['downloadMbS']),
      upload: _number(network['uploadMbS']),
      gpuName: gpu?['name'] as String?,
      gpuUsage: gpu == null ? null : _number(gpu['usage']),
      vramUsedMb: gpu == null ? null : _number(gpu['vramUsedMb']),
      vramTotalMb: gpu == null ? null : _number(gpu['vramTotalMb']),
      processes: [
        for (final item in json['processes'] as List<dynamic>? ?? const [])
          if (item case final Map<String, dynamic> p)
            (name: p['name'] as String? ?? '', cpu: _number(p['cpu']), memoryMb: _number(p['memoryMb']), count: p['count'] as int? ?? 1)
      ],
    );
  }

  final double cpu;
  final double cpuGhz;
  final double? cpuTemperature;
  final double ramUsedGb;
  final double ramTotalGb;
  final double ramPercent;
  final double diskUsedGb;
  final double diskTotalGb;
  final double diskRead;
  final double diskWrite;
  final double download;
  final double upload;
  final String? gpuName;
  final double? gpuUsage;
  final double? vramUsedMb;
  final double? vramTotalMb;
  final List<PcProcess> processes;
}

/// What the PC is busy with, from `GET /v1/status`.
class PcStatus {
  const PcStatus({required this.t3State, this.t3Error, this.threads = const [], this.activities = const [], this.system});

  factory PcStatus.fromJson(Map<String, dynamic> json) {
    final t3 = json['t3code'] as Map<String, dynamic>? ?? const {};
    return PcStatus(
      t3State: t3['state'] as String? ?? 'absent',
      t3Error: t3['error'] as String?,
      threads: [for (final item in t3['threads'] as List<dynamic>? ?? const []) AgentThread.fromJson(item as Map<String, dynamic>)],
      activities: [
        for (final item in json['activities'] as List<dynamic>? ?? const []) PcActivity.fromJson(item as Map<String, dynamic>)
      ],
      system: switch (json['system']) { final Map<String, dynamic> system => SystemStats.fromJson(system), _ => null },
    );
  }

  /// `absent`, `unpaired`, `closed`, `connected` or `error`.
  final String t3State;
  final String? t3Error;
  final List<AgentThread> threads;
  final List<PcActivity> activities;

  /// Null when the PC cannot read it, or is too old to send it.
  final SystemStats? system;
}

/// A button of the deck. [kind] is `action` for a built-in button, `app` for an app picked on the PC.
class DeckButton {
  const DeckButton({required this.id, required this.label, required this.kind, this.icon});

  factory DeckButton.fromJson(Map<String, dynamic> json) {
    Uint8List? icon;
    try {
      icon = switch (json['icon']) { final String data => base64Decode(data), _ => null };
    } on FormatException {
      icon = null;
    }
    return DeckButton(id: json['id'] as String, label: json['label'] as String? ?? '', kind: json['kind'] as String? ?? 'action', icon: icon);
  }

  final String id;
  final String label;
  final String kind;

  /// PNG, for apps whose icon the PC could read.
  final Uint8List? icon;
}

class PairResult {
  const PairResult({required this.deviceKey, required this.pcId, required this.pcName});

  final String deviceKey;
  final String pcId;
  final String pcName;
}

/// Reports how many bytes of [total] are done.
typedef Progress = void Function(int done, int total);

/// Talks to one PC over HTTPS. See `docs/phone-protocol.md`.
///
/// The connection trusts no certificate authority: it only accepts the certificate whose fingerprint was in
/// the pairing QR code, so nobody else on the network can pose as the PC.
class KatadachoClient {
  KatadachoClient({
    required this.host,
    required this.port,
    required this.fingerprint,
    this.deviceKey,
    Duration connectTimeout = const Duration(seconds: 5),
  }) : _http = HttpClient(context: SecurityContext(withTrustedRoots: false)) {
    _http
      ..connectionTimeout = connectTimeout
      ..badCertificateCallback = (certificate, _, _) => fingerprintOf(certificate.der) == fingerprint;
  }

  final String host;
  final int port;
  final String fingerprint;

  /// Proves this phone is paired. Null until pairing succeeds.
  final String? deviceKey;
  final HttpClient _http;

  /// How long the PC may take to answer once the request is sent.
  static const _answerTimeout = Duration(seconds: 15);

  /// The user has to tap "Allow" on the PC, which can take up to a minute.
  static const _pairTimeout = Duration(seconds: 75);

  Uri _uri(String path) => Uri(scheme: 'https', host: host, port: port, path: path);

  Future<HttpClientResponse> _send(
    String method,
    String path, {
    Map<String, String>? headers,
    Future<void> Function(HttpClientRequest request)? body,
    bool authenticated = true,
    Duration timeout = _answerTimeout,
  }) async {
    try {
      final request = await _http.openUrl(method, _uri(path));
      if (authenticated) {
        final key = deviceKey;
        if (key == null) throw const ApiException(0, 'This phone is not paired yet.');
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $key');
      }
      headers?.forEach(request.headers.set);
      if (body != null) await body(request);
      return await request.close().timeout(timeout);
    } on ApiException {
      rethrow;
    } on HandshakeException {
      throw const ApiException(0, 'This is not the paired PC: its certificate does not match.');
    } on TimeoutException {
      throw const ApiException(0, 'The PC did not answer in time.');
    } on SocketException catch (error) {
      final reason = error.osError?.message ?? error.message;
      throw ApiException(0, 'Cannot reach the PC ($reason). Is it on the same Wi-Fi, with the phone link on?');
    } on HttpException {
      throw const ApiException(0, 'The connection to the PC was interrupted.');
    }
  }

  /// Reads a JSON answer, or turns an error answer into an [ApiException].
  Future<Object?> _json(HttpClientResponse response) async {
    final text = await utf8.decodeStream(response);
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return text.isEmpty ? null : jsonDecode(text);
    }
    throw _error(response.statusCode, text);
  }

  ApiException _error(int status, String body) {
    try {
      final message = (jsonDecode(body) as Map<String, dynamic>)['error'];
      if (message is String && message.isNotEmpty) return ApiException(status, message);
    } on FormatException {
      // Not JSON: fall through to the generic message.
    }
    return ApiException(status, 'The PC answered with an error ($status).');
  }

  /// Checks that a Katadacho PC answers here. Returns its id.
  Future<String> ping() async {
    final answer = await _json(await _send('GET', '/v1/ping', authenticated: false));
    if (answer is! Map<String, dynamic> || answer['app'] != 'katadacho' || answer['protocol'] != 1) {
      throw const ApiException(0, 'This is not a compatible Katadacho PC.');
    }
    return answer['id'] as String;
  }

  /// Asks the PC to pair. Waits for the user to allow it on the PC.
  Future<PairResult> pair({required String token, required String deviceId, required String deviceName}) async {
    final response = await _send(
      'POST',
      '/v1/pair',
      authenticated: false,
      timeout: _pairTimeout,
      headers: {HttpHeaders.contentTypeHeader: ContentType.json.toString()},
      body: (request) async =>
          request.write(jsonEncode({'token': token, 'deviceId': deviceId, 'name': deviceName})),
    );
    final answer = await _json(response) as Map<String, dynamic>;
    return PairResult(
      deviceKey: answer['deviceKey'] as String,
      pcId: answer['pcId'] as String,
      pcName: answer['pcName'] as String,
    );
  }

  /// Sends a file to the PC, as a stream so a large file never sits in memory. Returns the name the PC saved
  /// it under, which differs from [name] when that name was taken.
  Future<String> upload(File file, {String? name, Progress? onProgress}) async {
    final length = await file.length();
    final fileName = name ?? file.uri.pathSegments.last;
    final response = await _send(
      'POST',
      '/v1/files',
      headers: {'X-File-Name': Uri.encodeComponent(fileName)},
      timeout: const Duration(minutes: 10),
      body: (request) async {
        request.contentLength = length;
        var sent = 0;
        await request.addStream(file.openRead().map((chunk) {
          sent += chunk.length;
          onProgress?.call(sent, length);
          return chunk;
        }));
      },
    );
    final answer = await _json(response) as Map<String, dynamic>;
    return answer['name'] as String;
  }

  /// Files the PC shared with this phone and that are still waiting.
  Future<List<SharedFile>> outbox() async {
    final answer = await _json(await _send('GET', '/v1/outbox')) as List<dynamic>;
    return [for (final item in answer) SharedFile.fromJson(item as Map<String, dynamic>)];
  }

  /// What the PC is busy with. Null when the PC is too old to tell.
  Future<PcStatus?> status() async {
    try {
      return PcStatus.fromJson(await _json(await _send('GET', '/v1/status')) as Map<String, dynamic>);
    } on ApiException catch (error) {
      if (error.status == 404) return null;
      rethrow;
    }
  }

  /// Buttons of the deck. Fails with status 403 while the deck is turned off on the PC.
  Future<List<DeckButton>> deck() async {
    final answer = await _json(await _send('GET', '/v1/deck')) as Map<String, dynamic>;
    return [for (final item in answer['buttons'] as List<dynamic>? ?? const []) DeckButton.fromJson(item as Map<String, dynamic>)];
  }

  /// Presses a button of the deck.
  Future<void> press(String id) async {
    await _json(await _send('POST', '/v1/deck/${Uri.encodeComponent(id)}'));
  }

  /// Text on the clipboard of the PC, null when it holds none it may share. Fails with 403 while sharing is off.
  Future<String?> pcClipboard() async {
    final answer = await _json(await _send('GET', '/v1/clipboard')) as Map<String, dynamic>;
    return answer['text'] as String?;
  }

  /// Puts [text] on the clipboard of the PC.
  Future<void> setPcClipboard(String text) async {
    final response = await _send(
      'POST',
      '/v1/clipboard',
      headers: {HttpHeaders.contentTypeHeader: ContentType.json.toString()},
      body: (request) async => request.add(utf8.encode(jsonEncode({'text': text}))),
    );
    await _json(response);
  }

  /// Downloads a shared file into [target]. The data goes to `<target>.part` first, so an interrupted
  /// download resumes where it stopped and a half file never looks finished.
  Future<void> download(SharedFile shared, File target, {Progress? onProgress}) async {
    await target.parent.create(recursive: true);
    if (shared.size == 0) {
      await target.writeAsBytes(const []);
      return;
    }
    final part = File('${target.path}.part');
    var have = await part.exists() ? await part.length() : 0;
    if (have > shared.size) {
      await part.delete();
      have = 0;
    }

    if (have < shared.size) {
      final response = await _send(
        'GET',
        '/v1/outbox/${Uri.encodeComponent(shared.id)}',
        headers: have > 0 ? {HttpHeaders.rangeHeader: 'bytes=$have-'} : null,
        timeout: const Duration(minutes: 10),
      );
      if (response.statusCode != 200 && response.statusCode != 206) {
        throw _error(response.statusCode, await utf8.decodeStream(response));
      }
      // 206: the PC continues where we stopped. 200: it sends everything again, so start over.
      final resuming = response.statusCode == 206;
      var done = resuming ? have : 0;
      final sink = part.openWrite(mode: resuming ? FileMode.append : FileMode.write);
      try {
        await for (final chunk in response) {
          sink.add(chunk);
          done += chunk.length;
          onProgress?.call(done, shared.size);
        }
      } on HttpException {
        throw const ApiException(0, 'The download was interrupted. Try again to resume it.');
      } on SocketException {
        throw const ApiException(0, 'The download was interrupted. Try again to resume it.');
      } finally {
        await sink.close();
      }
    }

    if (await part.length() != shared.size) {
      throw const ApiException(0, 'The download was interrupted. Try again to resume it.');
    }
    if (await target.exists()) await target.delete();
    await part.rename(target.path);
  }

  /// Tells the PC this phone has the file, so it leaves the list.
  Future<void> finish(SharedFile shared) async {
    final response = await _send('DELETE', '/v1/outbox/${Uri.encodeComponent(shared.id)}');
    await _json(response);
  }

  void close() => _http.close(force: true);
}
