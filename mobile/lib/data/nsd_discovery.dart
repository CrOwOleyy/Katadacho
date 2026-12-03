import 'dart:async';
import 'dart:convert';

import 'package:nsd/nsd.dart';

import '../protocol/pairing_link.dart';
import 'pc_locator.dart';

const _serviceType = '_katadacho._tcp';

/// Listens for the PC announcement (mDNS) on the Wi-Fi. Returns as soon as the PC with this id answers, or
/// what was found when [timeout] ends.
Future<List<Endpoint>> discoverOnWifi(String pcId, {Duration timeout = const Duration(seconds: 3)}) async {
  final found = <Endpoint>[];
  final done = Completer<void>();
  final discovery = await startDiscovery(_serviceType, ipLookupType: IpLookupType.v4);

  discovery.addServiceListener((service, status) {
    if (status != ServiceStatus.found) return;
    final id = service.txt?['id'];
    final port = service.port;
    if (id == null || utf8.decode(id, allowMalformed: true) != pcId || port == null) return;
    for (final address in service.addresses ?? const []) {
      if (isLocalAddress(address.address)) found.add((host: address.address, port: port));
    }
    if (found.isNotEmpty && !done.isCompleted) done.complete();
  });

  try {
    await done.future.timeout(timeout);
  } on TimeoutException {
    // Nothing answered in time: return what we have.
  } finally {
    await stopDiscovery(discovery);
  }
  return found;
}
