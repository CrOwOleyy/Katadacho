import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/app/controller.dart';
import 'package:katadacho_mobile/data/paired_pc.dart';
import 'package:katadacho_mobile/data/pc_locator.dart';
import 'package:katadacho_mobile/protocol/pairing_link.dart';

import 'support/fake_pc.dart';
import 'support/memory_store.dart';

void main() {
  final skip = opensslAvailable ? false : 'openssl is not installed';
  late FakePc pc;
  late MemoryStore store;
  late Directory scratch;
  late List<(String, List<int>)> saved;
  late AppController controller;

  AppController makeController({Discover? discover}) => AppController(
        store: store,
        locator: PcLocator(discover: discover ?? (_) async => const []),
        saveDownload: (file, name) async => saved.add((name, List<int>.of(file.readAsBytesSync()))),
        tempDir: Directory('${scratch.path}/inbox'),
      );

  setUp(() async {
    if (!opensslAvailable) return;
    pc = await FakePc.start();
    store = MemoryStore();
    saved = [];
    scratch = await Directory.systemTemp.createTemp('katadacho_controller_test');
    controller = makeController();
  });

  tearDown(() async {
    if (!opensslAvailable) return;
    controller.dispose();
    await pc.stop();
    await scratch.delete(recursive: true);
  });

  PairingLink link({List<String>? hosts, String token = 'good-token', String pcId = 'pc-1'}) => PairingLink(
        hosts: hosts ?? ['127.0.0.1'],
        port: pc.port,
        fingerprint: pc.fingerprint,
        pcId: pcId,
        pcName: 'Test PC',
        token: token,
      );

  PairedPc savedPairing({String key = deviceKey, List<String> hosts = const ['127.0.0.1']}) =>
      PairedPc(pcId: 'pc-1', pcName: 'Test PC', hosts: hosts, port: pc.port, fingerprint: pc.fingerprint, deviceKey: key);

  group('starting', () {
    test('is unpaired when nothing was saved', () async {
      await controller.init();
      expect(controller.state, LinkState.unpaired);
    }, skip: skip);

    test('reconnects to the saved PC and lists what it shares', () async {
      store.pc = savedPairing();
      pc.shared['a'] = (name: 'report.pdf', data: [1, 2, 3]);
      await controller.init();
      expect(controller.state, LinkState.online);
      expect(controller.inbox.map((f) => f.name), ['report.pdf']);
    }, skip: skip);

    test('is offline, with a clear message, when the PC is off', () async {
      store.pc = savedPairing();
      await pc.stop();
      pc = await FakePc.start(); // a different PC, so the saved certificate no longer matches
      await controller.init();
      expect(controller.state, LinkState.offline);
      expect(controller.message, contains('Cannot find Test PC'));
    }, skip: skip);

    test('goes back to pairing when the PC removed this phone', () async {
      store.pc = savedPairing(key: 'revoked-key');
      await controller.init();
      expect(controller.state, LinkState.unpaired);
      expect(controller.message, contains('removed on the PC'));
      expect(store.pc, isNull);
    }, skip: skip);

    test('remembers where the PC moved to', () async {
      store.pc = savedPairing(hosts: ['192.0.2.1']);
      final moved = makeController(discover: (_) async => [(host: '127.0.0.1', port: pc.port)]);
      await moved.init();
      expect(moved.state, LinkState.online);
      expect(store.pc?.hosts.first, '127.0.0.1');
      moved.dispose();
    }, skip: skip);
  });

  group('pairing', () {
    test('saves the PC and connects once the user allows it', () async {
      expect(await controller.pair(link()), isTrue);
      expect(controller.state, LinkState.online);
      expect(store.pc?.deviceKey, deviceKey);
      expect(store.pc?.pcName, 'Test PC');
    }, skip: skip);

    test('stays unpaired when the PC refuses', () async {
      expect(await controller.pair(link(token: 'bad')), isFalse);
      expect(controller.state, LinkState.unpaired);
      expect(controller.message, 'Pairing was refused on the PC.');
      expect(store.pc, isNull);
    }, skip: skip);

    test('refuses a PC that is not the one in the QR code', () async {
      expect(await controller.pair(link(pcId: 'someone-else')), isFalse);
      expect(controller.message, contains('did not match'));
      expect(store.pc, isNull);
    }, skip: skip);

    test('tries the next address when one cannot be reached', () async {
      expect(await controller.pair(link(hosts: ['127.0.0.2', '127.0.0.1'])), isTrue);
      expect(controller.state, LinkState.online);
    }, skip: skip);

    test('forgets the PC when asked', () async {
      await controller.pair(link());
      await controller.unpair();
      expect(controller.state, LinkState.unpaired);
      expect(store.pc, isNull);
      expect(controller.pc, isNull);
    }, skip: skip);
  });

  group('sending', () {
    test('uploads each file and keeps a record of it', () async {
      await controller.pair(link());
      final first = File('${scratch.path}/one.txt')..writeAsStringSync('one');
      final second = File('${scratch.path}/two.txt')..writeAsStringSync('twotwo');
      await controller.send([first, second]);

      expect(pc.uploads.keys, containsAll(['one.txt', 'two.txt']));
      expect(controller.transfers.length, 2);
      expect(controller.transfers.every((t) => t.finished && t.error == null), isTrue);
      expect(controller.transfers.every((t) => t.fraction == 1.0), isTrue);
    }, skip: skip);

    test('reports a file that cannot be read without stopping the others', () async {
      await controller.pair(link());
      final missing = File('${scratch.path}/missing.txt');
      final present = File('${scratch.path}/present.txt')..writeAsStringSync('x');
      await controller.send([missing, present]);

      expect(pc.uploads.keys, ['present.txt']);
      expect(controller.transfers.where((t) => t.error != null).single.name, 'missing.txt');
    }, skip: skip);
  });

  group('receiving', () {
    test('downloads a shared file, saves it and tells the PC', () async {
      pc.shared['a'] = (name: 'report.pdf', data: [10, 20, 30]);
      await controller.pair(link());
      await controller.receive(controller.inbox.single);

      expect(saved.single.$1, 'report.pdf');
      expect(saved.single.$2, [10, 20, 30]);
      expect(pc.deleted, ['a']);
      expect(controller.inbox, isEmpty);
      expect(controller.transfers.single.finished, isTrue);
      // The waiting copy is removed once it is saved.
      expect(Directory('${scratch.path}/inbox').listSync(), isEmpty);
    }, skip: skip);

    test('takes everything the PC shared', () async {
      pc.shared['a'] = (name: 'a.txt', data: [1]);
      pc.shared['b'] = (name: 'b.txt', data: [2]);
      await controller.pair(link());
      await controller.receiveAll();

      expect(saved.map((s) => s.$1), unorderedEquals(['a.txt', 'b.txt']));
      expect(controller.inbox, isEmpty);
    }, skip: skip);

    test('a name sent by the PC cannot escape the folder', () async {
      pc.shared['a'] = (name: '../../evil.sh', data: [1]);
      await controller.pair(link());
      await controller.receive(controller.inbox.single);
      expect(saved.single.$1, 'evil.sh');
    }, skip: skip);

    test('keeps the file on the PC when it cannot be saved', () async {
      pc.shared['a'] = (name: 'a.txt', data: [1]);
      final failing = AppController(
        store: store,
        locator: PcLocator(discover: (_) async => const []),
        saveDownload: (_, _) async => throw const FileSystemException('disk full'),
        tempDir: Directory('${scratch.path}/inbox'),
      );
      await failing.pair(link());
      await failing.receive(failing.inbox.single);

      expect(failing.transfers.single.error, contains('Cannot save'));
      expect(pc.deleted, isEmpty);
      expect(failing.inbox, hasLength(1));
      failing.dispose();
    }, skip: skip);
  });

  group('safeFileName', () {
    test('keeps only the last part and drops forbidden characters', () {
      expect(safeFileName('photo.jpg'), 'photo.jpg');
      expect(safeFileName('../../a/b/c.txt'), 'c.txt');
      expect(safeFileName(r'C:\Users\me\secret.txt'), 'secret.txt');
      expect(safeFileName('a<b>c:d"e|f?g*h.txt'), 'abcdefgh.txt');
    });

    test('falls back to a plain name', () {
      for (final bad in ['', '..', '.', '   ', '///']) {
        expect(safeFileName(bad), 'file', reason: bad);
      }
    });
  });
}
