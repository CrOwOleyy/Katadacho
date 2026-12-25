import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:katadacho_mobile/protocol/katadacho_client.dart';

/// True when `openssl` can be run, which the tests need to make a certificate.
final bool opensslAvailable = () {
  try {
    return Process.runSync('openssl', ['version']).exitCode == 0;
  } on ProcessException {
    return false;
  }
}();

const deviceKey = 'key-1';

/// A small stand-in for the PC: the same HTTPS API as the Katadacho desktop app, with a self-signed
/// certificate, so the client can be tested without the real app.
class FakePc {
  FakePc._(this._server, this._directory, this.fingerprint);

  final HttpServer _server;
  final Directory _directory;

  /// Fingerprint of the certificate this server presents.
  final String fingerprint;

  int get port => _server.port;

  /// Files received from the phone, by saved name.
  final Map<String, List<int>> uploads = {};

  /// Files shared with the phone, by id.
  final Map<String, ({String name, List<int> data})> shared = {};
  final List<String> deleted = [];

  /// Buttons of `GET /v1/deck`. Null answers 403, as a PC whose deck is off.
  List<Map<String, dynamic>>? deck;
  final List<String> pressed = [];

  /// Text on the clipboard. Sharing is off (403) until [clipboardShared] is true.
  bool clipboardShared = false;
  String? clipboard;

  /// Answer of `GET /v1/status`. Null answers 404, as an older PC does.
  Map<String, dynamic>? status;

  /// `Range` headers received on downloads.
  final List<String> ranges = [];

  /// Cut the next download after this many bytes, as a dropped Wi-Fi connection would.
  int? breakNextDownloadAfter;

  static Future<FakePc> start() async {
    final directory = await Directory.systemTemp.createTemp('katadacho_fake_pc');
    final cert = '${directory.path}/cert.pem';
    final key = '${directory.path}/key.pem';
    final made = await Process.run('openssl', [
      'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', //
      '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=katadacho.local',
    ]);
    if (made.exitCode != 0) throw StateError('openssl failed: ${made.stderr}');

    final context = SecurityContext()
      ..useCertificateChain(cert)
      ..usePrivateKey(key);
    final server = await HttpServer.bindSecure(InternetAddress.loopbackIPv4, 0, context);
    final pem = await File(cert).readAsString();
    // openssl writes \r\n line endings on Windows, so trim every line.
    final body = const LineSplitter().convert(pem).map((line) => line.trim()).where((line) => line.isNotEmpty && !line.startsWith('-----')).join();
    final pc = FakePc._(server, directory, fingerprintOf(base64.decode(body)));
    server.listen(pc._handle);
    return pc;
  }

  Future<void> stop() async {
    await _server.close(force: true);
    await _directory.delete(recursive: true);
  }

  Future<void> _json(HttpResponse response, int status, Object? body) async {
    response.statusCode = status;
    response.headers.contentType = ContentType.json;
    response.write(jsonEncode(body));
    await response.close();
  }

  Future<void> _handle(HttpRequest request) async {
    final response = request.response;
    final path = request.uri.path;

    if (request.method == 'GET' && path == '/v1/ping') {
      return _json(response, 200, {'app': 'katadacho', 'protocol': 1, 'id': 'pc-1'});
    }
    if (request.method == 'POST' && path == '/v1/pair') {
      final body = jsonDecode(await utf8.decodeStream(request)) as Map<String, dynamic>;
      if (body['token'] != 'good-token') return _json(response, 403, {'error': 'Pairing was refused on the PC.'});
      return _json(response, 200, {'deviceKey': deviceKey, 'pcId': 'pc-1', 'pcName': 'Test PC'});
    }
    if (request.headers.value('Authorization') != 'Bearer $deviceKey') {
      return _json(response, 401, {'error': 'Unknown or revoked device key.'});
    }

    if (request.method == 'POST' && path == '/v1/files') {
      final name = Uri.decodeComponent(request.headers.value('X-File-Name') ?? 'file');
      final data = BytesBuilder();
      await for (final chunk in request) {
        data.add(chunk);
      }
      uploads[name] = data.takeBytes();
      return _json(response, 201, {'name': name, 'size': uploads[name]!.length});
    }
    if (path == '/v1/deck' || path.startsWith('/v1/deck/')) {
      final buttons = deck;
      if (buttons == null) return _json(response, 403, {'error': 'The deck is turned off on the PC.'});
      if (request.method == 'GET') return _json(response, 200, {'buttons': buttons});
      final id = Uri.decodeComponent(path.substring('/v1/deck/'.length));
      if (!buttons.any((button) => button['id'] == id)) return _json(response, 404, {'error': 'No such button.'});
      pressed.add(id);
      response.statusCode = 204;
      return response.close();
    }
    if (path == '/v1/clipboard') {
      if (!clipboardShared) return _json(response, 403, {'error': 'Clipboard sharing is turned off on the PC.'});
      if (request.method == 'GET') return _json(response, 200, {'text': clipboard});
      clipboard = (jsonDecode(await utf8.decodeStream(request)) as Map<String, dynamic>)['text'] as String;
      response.statusCode = 204;
      return response.close();
    }
    if (request.method == 'GET' && path == '/v1/status') {
      final answer = status;
      return answer == null ? _json(response, 404, {'error': 'Not found.'}) : _json(response, 200, answer);
    }
    if (request.method == 'GET' && path == '/v1/outbox') {
      return _json(response, 200, [
        for (final entry in shared.entries)
          {'id': entry.key, 'name': entry.value.name, 'size': entry.value.data.length, 'createdMs': 1}
      ]);
    }
    final item = RegExp(r'^/v1/outbox/(.+)$').firstMatch(path);
    if (item != null) {
      final id = Uri.decodeComponent(item.group(1)!);
      final file = shared[id];
      if (file == null) return _json(response, 404, {'error': 'No such file for this phone.'});
      if (request.method == 'DELETE') {
        deleted.add(id);
        shared.remove(id);
        response.statusCode = 204;
        return response.close();
      }
      return _download(request, file.data);
    }
    return _json(response, 404, {'error': 'Not found.'});
  }

  Future<void> _download(HttpRequest request, List<int> data) async {
    final response = request.response;
    var start = 0;
    final range = request.headers.value('Range');
    if (range != null) {
      ranges.add(range);
      start = int.parse(RegExp(r'bytes=(\d+)-').firstMatch(range)!.group(1)!);
      response.statusCode = 206;
    }
    final rest = data.sublist(start);
    response.headers.contentLength = rest.length;

    final cut = breakNextDownloadAfter;
    if (cut != null) {
      breakNextDownloadAfter = null;
      // Take the raw connection, send the headers and part of the body, then drop it.
      final socket = await response.detachSocket(writeHeaders: true);
      socket.add(rest.sublist(0, cut));
      await socket.flush();
      socket.destroy();
      return;
    }
    response.add(rest);
    await response.close();
  }
}
