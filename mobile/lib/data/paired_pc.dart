import 'dart:convert';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The PC this phone is paired with, and everything needed to talk to it again.
class PairedPc {
  const PairedPc({
    required this.pcId,
    required this.pcName,
    required this.hosts,
    required this.port,
    required this.fingerprint,
    required this.deviceKey,
  });

  factory PairedPc.fromJson(Map<String, dynamic> json) => PairedPc(
        pcId: json['pcId'] as String,
        pcName: json['pcName'] as String,
        hosts: List<String>.from(json['hosts'] as List<dynamic>),
        port: json['port'] as int,
        fingerprint: json['fingerprint'] as String,
        deviceKey: json['deviceKey'] as String,
      );

  final String pcId;
  final String pcName;

  /// Last known addresses of the PC, tried when it cannot be found on the network.
  final List<String> hosts;
  final int port;

  /// Fingerprint of the PC certificate. The phone trusts only this certificate.
  final String fingerprint;

  /// Secret that proves this phone is paired. Never leaves the phone except to the PC.
  final String deviceKey;

  PairedPc copyWith({List<String>? hosts, int? port}) => PairedPc(
        pcId: pcId,
        pcName: pcName,
        hosts: hosts ?? this.hosts,
        port: port ?? this.port,
        fingerprint: fingerprint,
        deviceKey: deviceKey,
      );

  Map<String, dynamic> toJson() => {
        'pcId': pcId,
        'pcName': pcName,
        'hosts': hosts,
        'port': port,
        'fingerprint': fingerprint,
        'deviceKey': deviceKey,
      };
}

/// Where the pairing is kept between launches.
abstract class PairingStore {
  Future<PairedPc?> load();
  Future<void> save(PairedPc pc);

  /// Forgets the PC. The phone id is kept, so pairing again replaces the old pairing on the PC.
  Future<void> clear();

  /// Identifies this phone to the PCs. Made once, then kept.
  Future<String> deviceId();
}

/// A new random phone id: letters and digits only, as the PC requires.
String newDeviceId([Random? random]) {
  final source = random ?? Random.secure();
  return List.generate(16, (_) => source.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}

/// Keeps the pairing in the Android keystore, so the device key is encrypted at rest.
class SecureStore implements PairingStore {
  SecureStore([FlutterSecureStorage? storage]) : _storage = storage ?? const FlutterSecureStorage();

  static const _pcKey = 'paired_pc';
  static const _idKey = 'device_id';
  final FlutterSecureStorage _storage;

  @override
  Future<PairedPc?> load() async {
    final text = await _storage.read(key: _pcKey);
    if (text == null) return null;
    try {
      return PairedPc.fromJson(jsonDecode(text) as Map<String, dynamic>);
    } on Object {
      // A damaged record is the same as no pairing: the user pairs again.
      return null;
    }
  }

  @override
  Future<void> save(PairedPc pc) => _storage.write(key: _pcKey, value: jsonEncode(pc.toJson()));

  @override
  Future<void> clear() => _storage.delete(key: _pcKey);

  @override
  Future<String> deviceId() async {
    final existing = await _storage.read(key: _idKey);
    if (existing != null && existing.isNotEmpty) return existing;
    final id = newDeviceId();
    await _storage.write(key: _idKey, value: id);
    return id;
  }
}
