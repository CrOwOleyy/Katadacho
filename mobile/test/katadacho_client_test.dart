import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/protocol/katadacho_client.dart';

import 'support/fake_pc.dart';

void main() {
  final skip = opensslAvailable ? false : 'openssl is not installed';
  late FakePc pc;
  late Directory scratch;

  setUp(() async {
    if (!opensslAvailable) return;
    pc = await FakePc.start();
    scratch = await Directory.systemTemp.createTemp('katadacho_client_test');
  });

  tearDown(() async {
    if (!opensslAvailable) return;
    await pc.stop();
    await scratch.delete(recursive: true);
  });

  KatadachoClient client({String? fingerprint, String? key = deviceKey, int? port}) => KatadachoClient(
        host: '127.0.0.1',
        port: port ?? pc.port,
        fingerprint: fingerprint ?? pc.fingerprint,
        deviceKey: key,
        connectTimeout: const Duration(seconds: 2),
      );

  Future<ApiException> failure(Future<Object?> Function() action) async {
    try {
      await action();
    } on ApiException catch (error) {
      return error;
    }
    fail('Expected an ApiException');
  }

  group('connection', () {
    test('talks to the PC whose certificate matches the fingerprint', () async {
      expect(await client(key: null).ping(), 'pc-1');
    }, skip: skip);

    test('refuses a PC whose certificate does not match', () async {
      final error = await failure(() => client(key: null, fingerprint: 'ab' * 32).ping());
      expect(error.message, contains('certificate does not match'));
    }, skip: skip);

    test('says so when the PC cannot be reached', () async {
      final free = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      final port = free.port;
      await free.close();
      final error = await failure(() => client(key: null, port: port).ping());
      expect(error.message, contains('Cannot reach the PC'));
    }, skip: skip);
  });

  group('pairing', () {
    test('returns the device key once the PC allows it', () async {
      final result = await client(key: null).pair(token: 'good-token', deviceId: 'phone-1', deviceName: 'Pixel');
      expect((result.deviceKey, result.pcId, result.pcName), ('key-1', 'pc-1', 'Test PC'));
    }, skip: skip);

    test('reports a refusal with the PC message', () async {
      final error = await failure(() => client(key: null).pair(token: 'bad', deviceId: 'phone-1', deviceName: 'Pixel'));
      expect((error.status, error.message), (403, 'Pairing was refused on the PC.'));
    }, skip: skip);

    test('a phone that is not paired cannot call protected routes', () async {
      final error = await failure(() => client(key: null).outbox());
      expect(error.message, contains('not paired'));
    }, skip: skip);

    test('a wrong key is refused by the PC', () async {
      final error = await failure(() => client(key: 'wrong').outbox());
      expect(error.status, 401);
    }, skip: skip);
  });

  group('sending to the PC', () {
    test('streams a file with its name and reports progress', () async {
      final file = File('${scratch.path}/holiday photo é.txt')..writeAsBytesSync(List.generate(5000, (i) => i % 256));
      final reports = <(int, int)>[];
      final saved = await client().upload(file, onProgress: (done, total) => reports.add((done, total)));

      expect(saved, 'holiday photo é.txt');
      expect(pc.uploads['holiday photo é.txt'], file.readAsBytesSync());
      expect(reports.last, (5000, 5000));
    }, skip: skip);

    test('can send an empty file', () async {
      final file = File('${scratch.path}/empty.txt')..writeAsBytesSync(const []);
      expect(await client().upload(file), 'empty.txt');
      expect(pc.uploads['empty.txt'], isEmpty);
    }, skip: skip);

    test('uses the given name instead of the file name', () async {
      final file = File('${scratch.path}/cache_123.tmp')..writeAsStringSync('x');
      expect(await client().upload(file, name: 'IMG_0001.jpg'), 'IMG_0001.jpg');
    }, skip: skip);
  });

  group('status of the PC', () {
    test('reads the agents of T3 Code and the activities', () async {
      pc.status = {
        't3code': {
          'state': 'connected',
          'threads': [
            {'id': 't1', 'title': 'Fix the login', 'project': 'web', 'status': 'working', 'event': 'e', 'updatedAt': 'x'}
          ],
        },
        'activities': [
          {'id': 1, 'kind': 'send', 'tool': null, 'bytes': 25, 'total': 100, 'elapsedSeconds': 3},
          {'id': 2, 'kind': 'build', 'tool': 'Rust', 'bytes': null, 'total': null, 'elapsedSeconds': 65},
        ],
        'system': {
          'cpu': {'usage': 23.5, 'frequencyGhz': 4.2, 'temperatureC': null},
          'memory': {'usedGb': 12, 'totalGb': 32, 'percent': 37.5},
          'disk': {'usedGb': 400, 'totalGb': 1000, 'readMbS': 1.5, 'writeMbS': 0},
          'network': {'downloadMbS': 0.5, 'uploadMbS': 0.1},
          'gpu': null,
          'processes': [
            {'name': 'Code', 'pid': 1, 'cpu': 8.5, 'memoryMb': 900, 'count': 12}
          ],
        },
      };
      final status = (await client().status())!;
      expect(status.t3State, 'connected');
      expect(status.threads.single.title, 'Fix the login');
      expect(status.threads.single.status, 'working');
      expect(status.activities.first.fraction, 0.25);
      expect(status.activities.last.fraction, isNull);
      final system = status.system!;
      expect(system.cpu, 23.5);
      expect(system.ramTotalGb, 32);
      expect(system.cpuTemperature, isNull);
      expect(system.gpuUsage, isNull);
      expect(system.processes.single.name, 'Code');
    }, skip: skip);

    test('an older PC gives no status instead of an error', () async {
      expect(await client().status(), isNull);
    }, skip: skip);
  });

  group('clipboard', () {
    test('sends and takes a text once sharing is on', () async {
      expect((await failure(() => client().pcClipboard())).status, 403);
      pc.clipboardShared = true;
      expect(await client().pcClipboard(), isNull);
      await client().setPcClipboard('héllo 👋');
      expect(pc.clipboard, 'héllo 👋');
      expect(await client().pcClipboard(), 'héllo 👋');
    }, skip: skip);
  });

  group('deck', () {
    test('lists the buttons and presses one', () async {
      pc.deck = [
        {'id': 'media.toggle', 'label': 'Play / pause', 'kind': 'action', 'icon': null},
        {'id': 'app.0', 'label': 'Spotify', 'kind': 'app', 'icon': base64Encode([1, 2, 3])},
      ];
      final buttons = await client().deck();
      expect(buttons.map((b) => b.id), ['media.toggle', 'app.0']);
      expect(buttons.last.icon, [1, 2, 3]);
      await client().press('app.0');
      expect(pc.pressed, ['app.0']);
    }, skip: skip);

    test('says when the deck is off or a button is gone', () async {
      expect((await failure(() => client().deck())).status, 403);
      pc.deck = const [];
      expect((await failure(() => client().press('app.3'))).status, 404);
    }, skip: skip);
  });

  group('receiving from the PC', () {
    test('lists the files shared with the phone', () async {
      pc.shared['abc'] = (name: 'report.pdf', data: List.filled(10, 1));
      final files = await client().outbox();
      expect(files.map((f) => (f.id, f.name, f.size)), [('abc', 'report.pdf', 10)]);
    }, skip: skip);

    test('downloads a file and tells the PC it has it', () async {
      final data = List.generate(3000, (i) => (i * 7) % 256);
      pc.shared['abc'] = (name: 'report.pdf', data: data);
      final shared = (await client().outbox()).single;
      final target = File('${scratch.path}/report.pdf');
      final reports = <int>[];

      final api = client();
      await api.download(shared, target, onProgress: (done, _) => reports.add(done));
      await api.finish(shared);

      expect(target.readAsBytesSync(), data);
      expect(File('${target.path}.part').existsSync(), isFalse);
      expect(reports.last, 3000);
      expect(pc.deleted, ['abc']);
      expect(await client().outbox(), isEmpty);
    }, skip: skip);

    test('resumes an interrupted download where it stopped', () async {
      final data = List.generate(2000, (i) => i % 251);
      pc.shared['abc'] = (name: 'big.bin', data: data);
      final shared = (await client().outbox()).single;
      final target = File('${scratch.path}/big.bin');

      pc.breakNextDownloadAfter = 700;
      final error = await failure(() => client().download(shared, target));
      expect(error.message, contains('interrupted'));
      expect(target.existsSync(), isFalse);
      final partial = File('${target.path}.part').lengthSync();
      expect(partial, greaterThan(0));
      expect(partial, lessThan(2000));

      await client().download(shared, target);
      expect(pc.ranges, ['bytes=$partial-']);
      expect(target.readAsBytesSync(), data);
      expect(File('${target.path}.part').existsSync(), isFalse);
    }, skip: skip);

    test('downloads an empty file without asking the PC', () async {
      pc.shared['abc'] = (name: 'empty.txt', data: const []);
      final shared = (await client().outbox()).single;
      final target = File('${scratch.path}/empty.txt');
      await client().download(shared, target);
      expect(target.existsSync(), isTrue);
      expect(target.lengthSync(), 0);
    }, skip: skip);

    test('replaces a file that already has that name', () async {
      pc.shared['abc'] = (name: 'a.txt', data: [1, 2, 3]);
      final shared = (await client().outbox()).single;
      final target = File('${scratch.path}/a.txt')..writeAsBytesSync([9, 9]);
      await client().download(shared, target);
      expect(target.readAsBytesSync(), [1, 2, 3]);
    }, skip: skip);

    test('reports a file that is no longer shared', () async {
      final gone = SharedFile(id: 'nope', name: 'x', size: 4, createdMs: 0);
      final error = await failure(() => client().download(gone, File('${scratch.path}/x')));
      expect(error.status, 404);
    }, skip: skip);
  });
}
