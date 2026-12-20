import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/data/paired_pc.dart';
import 'package:katadacho_mobile/data/pc_locator.dart';

import 'support/fake_pc.dart';

PairedPc pairedWith(FakePc pc, {List<String> hosts = const ['127.0.0.1'], String? fingerprint, String pcId = 'pc-1'}) => PairedPc(
      pcId: pcId,
      pcName: 'Test PC',
      hosts: hosts,
      port: pc.port,
      fingerprint: fingerprint ?? pc.fingerprint,
      deviceKey: deviceKey,
    );

void main() {
  group('PairedPc', () {
    test('survives being saved and read back', () {
      const pc = PairedPc(
        pcId: 'id',
        pcName: 'My PC',
        hosts: ['192.168.1.2', '10.0.0.3'],
        port: 47123,
        fingerprint: 'ab',
        deviceKey: 'secret',
      );
      final back = PairedPc.fromJson(pc.toJson());
      expect(back.toJson(), pc.toJson());
    });

    test('copyWith changes only the address', () {
      const pc = PairedPc(pcId: 'id', pcName: 'My PC', hosts: ['1.1.1.1'], port: 1, fingerprint: 'ab', deviceKey: 'k');
      final moved = pc.copyWith(hosts: ['192.168.1.9'], port: 47200);
      expect(moved.hosts, ['192.168.1.9']);
      expect(moved.port, 47200);
      expect((moved.pcId, moved.fingerprint, moved.deviceKey), ('id', 'ab', 'k'));
    });
  });

  group('newDeviceId', () {
    test('only holds characters the PC accepts', () {
      final id = newDeviceId();
      expect(id, matches(RegExp(r'^[0-9a-f]{32}$')));
    });

    test('is different each time', () {
      expect(newDeviceId(), isNot(newDeviceId()));
    });

    test('is repeatable with a given random source', () {
      expect(newDeviceId(Random(1)), newDeviceId(Random(1)));
    });
  });

  group('PcLocator', () {
    final skip = opensslAvailable ? false : 'openssl is not installed';
    late FakePc pc;

    setUp(() async {
      if (opensslAvailable) pc = await FakePc.start();
    });

    tearDown(() async {
      if (opensslAvailable) await pc.stop();
    });

    test('uses the saved address when discovery finds nothing', () async {
      final locator = PcLocator(discover: (_) async => const []);
      final found = await locator.find(pairedWith(pc));
      expect(found?.endpoint, (host: '127.0.0.1', port: pc.port));
      found?.client.close();
    }, skip: skip);

    test('prefers what discovery found, which follows an address change', () async {
      final asked = <String>[];
      final locator = PcLocator(discover: (id) async {
        asked.add(id);
        return [(host: '127.0.0.1', port: pc.port)];
      });
      // The saved address is wrong: the PC has moved.
      final found = await locator.find(pairedWith(pc, hosts: ['192.0.2.1']));
      expect(asked, ['pc-1']);
      expect(found?.endpoint.host, '127.0.0.1');
      found?.client.close();
    }, skip: skip);

    test('still finds the PC when discovery fails', () async {
      final locator = PcLocator(discover: (_) async => throw StateError('no multicast'));
      final found = await locator.find(pairedWith(pc));
      expect(found, isNotNull);
      found?.client.close();
    }, skip: skip);

    test('gives up when the PC is nowhere', () async {
      final locator = PcLocator(discover: (_) async => const []);
      // A PC that was there when pairing and has been switched off since.
      final switchedOff = await FakePc.start();
      final paired = pairedWith(switchedOff);
      await switchedOff.stop();
      expect(await locator.find(paired), isNull);
    }, skip: skip);

    test('does not accept a PC with another certificate', () async {
      final locator = PcLocator(discover: (_) async => const []);
      expect(await locator.find(pairedWith(pc, fingerprint: 'ab' * 32)), isNull);
    }, skip: skip);

    test('does not accept a PC with another id', () async {
      final locator = PcLocator(discover: (_) async => const []);
      expect(await locator.find(pairedWith(pc, pcId: 'someone-else')), isNull);
    }, skip: skip);
  });
}
