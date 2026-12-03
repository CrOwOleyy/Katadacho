import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/protocol/pairing_link.dart';

final fingerprint = 'ab' * 32;

String link({String hosts = '192.168.1.20,10.0.0.7', String port = '47123', String? fp, String id = 'pc-id', String name = "Ryad's%20PC", String token = 'tok_en-1', String version = '1'}) {
  return 'katadacho://pair?v=$version&h=$hosts&p=$port&fp=${fp ?? fingerprint}&id=$id&n=$name&t=$token';
}

void main() {
  group('PairingLink.parse', () {
    test('reads the link the PC makes', () {
      final parsed = PairingLink.parse(link())!;
      expect(parsed.hosts, ['192.168.1.20', '10.0.0.7']);
      expect(parsed.port, 47123);
      expect(parsed.fingerprint, fingerprint);
      expect(parsed.pcId, 'pc-id');
      expect(parsed.pcName, "Ryad's PC");
      expect(parsed.token, 'tok_en-1');
    });

    test('ignores text that is not a pairing link', () {
      for (final text in ['', 'hello', 'https://example.com', 'katadacho://other?v=1', 'katadacho://pair']) {
        expect(PairingLink.parse(text), isNull, reason: text);
      }
    });

    test('refuses another protocol version', () {
      expect(PairingLink.parse(link(version: '2')), isNull);
    });

    test('refuses a missing or malformed field', () {
      expect(PairingLink.parse(link(port: '0')), isNull);
      expect(PairingLink.parse(link(port: '70000')), isNull);
      expect(PairingLink.parse(link(port: 'abc')), isNull);
      expect(PairingLink.parse(link(fp: 'ab12')), isNull);
      expect(PairingLink.parse(link(fp: 'zz' * 32)), isNull);
      expect(PairingLink.parse(link(id: '')), isNull);
      expect(PairingLink.parse(link(token: '')), isNull);
    });

    test('accepts an uppercase fingerprint', () {
      expect(PairingLink.parse(link(fp: fingerprint.toUpperCase()))?.fingerprint, fingerprint);
    });

    test('keeps only addresses of the local network', () {
      final parsed = PairingLink.parse(link(hosts: '8.8.8.8,192.168.1.5,evil.example.com'))!;
      expect(parsed.hosts, ['192.168.1.5']);
      expect(PairingLink.parse(link(hosts: '8.8.8.8,1.1.1.1')), isNull);
    });

    test('falls back to a plain name', () {
      expect(PairingLink.parse(link(name: ''))?.pcName, 'PC');
    });
  });

  group('isLocalAddress', () {
    test('accepts private, link-local and loopback addresses', () {
      for (final address in ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.47', '169.254.1.1', '127.0.0.1']) {
        expect(isLocalAddress(address), isTrue, reason: address);
      }
    });

    test('refuses public addresses, names and IPv6', () {
      for (final address in ['8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', 'example.com', '::1', '']) {
        expect(isLocalAddress(address), isFalse, reason: address);
      }
    });
  });
}
