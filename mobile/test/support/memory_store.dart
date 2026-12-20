import 'package:katadacho_mobile/data/paired_pc.dart';

/// A [PairingStore] that keeps everything in memory, for tests.
class MemoryStore implements PairingStore {
  PairedPc? pc;
  String? _id;

  @override
  Future<PairedPc?> load() async => pc;

  @override
  Future<void> save(PairedPc pc) async => this.pc = pc;

  @override
  Future<void> clear() async => pc = null;

  @override
  Future<String> deviceId() async => _id ??= newDeviceId();
}
