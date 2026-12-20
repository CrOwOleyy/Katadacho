import '../protocol/katadacho_client.dart';
import 'paired_pc.dart';

/// An address where a PC may answer.
typedef Endpoint = ({String host, int port});

/// Looks for the PC with this id on the network. Returns what it found, possibly nothing.
typedef Discover = Future<List<Endpoint>> Function(String pcId);

typedef ClientFactory = KatadachoClient Function(PairedPc pc, Endpoint endpoint);

KatadachoClient _defaultFactory(PairedPc pc, Endpoint endpoint) => KatadachoClient(
      host: endpoint.host,
      port: endpoint.port,
      fingerprint: pc.fingerprint,
      deviceKey: pc.deviceKey,
    );

/// A connection to the paired PC, and where it was reached.
class Found {
  const Found(this.client, this.endpoint);

  final KatadachoClient client;
  final Endpoint endpoint;
}

/// Finds the paired PC: first where it announces itself on the Wi-Fi, which follows it when its address
/// changes, then at the addresses saved when pairing.
class PcLocator {
  PcLocator({required this.discover, ClientFactory? factory}) : _factory = factory ?? _defaultFactory;

  final Discover discover;
  final ClientFactory _factory;

  Future<Found?> find(PairedPc pc) async {
    final candidates = <Endpoint>[];
    void add(Endpoint endpoint) {
      if (!candidates.contains(endpoint)) candidates.add(endpoint);
    }

    try {
      (await discover(pc.pcId)).forEach(add);
    } on Object {
      // Discovery is a convenience: the saved addresses still work without it.
    }
    for (final host in pc.hosts) {
      add((host: host, port: pc.port));
    }

    for (final endpoint in candidates) {
      final client = _factory(pc, endpoint);
      try {
        // The certificate is already pinned, the id check also rules out another Katadacho PC that
        // somehow got the same fingerprint.
        if (await client.ping() == pc.pcId) return Found(client, endpoint);
      } on ApiException {
        // Not here: try the next address.
      }
      client.close();
    }
    return null;
  }
}
