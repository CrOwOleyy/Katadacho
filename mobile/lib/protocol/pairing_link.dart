import 'dart:io';

/// What the QR code shown by the PC holds. See `docs/phone-protocol.md`, section Pairing.
class PairingLink {
  const PairingLink({
    required this.hosts,
    required this.port,
    required this.fingerprint,
    required this.pcId,
    required this.pcName,
    required this.token,
  });

  /// Addresses of the PC on the local network, best first.
  final List<String> hosts;
  final int port;

  /// SHA-256 of the PC certificate, in lowercase hex. The phone trusts only this certificate.
  final String fingerprint;
  final String pcId;
  final String pcName;

  /// One-time code that lets this phone ask to be paired.
  final String token;

  /// Reads the text of a scanned QR code. Returns null when it is not a valid Katadacho pairing link, so a
  /// QR code from anywhere else is simply ignored.
  static PairingLink? parse(String text) {
    final uri = Uri.tryParse(text.trim());
    if (uri == null || uri.scheme != 'katadacho' || uri.host != 'pair') return null;
    final query = uri.queryParameters;
    if (query['v'] != '1') return null;

    // Only addresses of the local network are accepted, so a crafted code cannot send this phone elsewhere.
    final hosts = (query['h'] ?? '').split(',').where(isLocalAddress).toList();
    final port = int.tryParse(query['p'] ?? '');
    final fingerprint = (query['fp'] ?? '').toLowerCase();
    final pcId = query['id'] ?? '';
    final token = query['t'] ?? '';
    if (hosts.isEmpty || port == null || port < 1 || port > 65535) return null;
    if (!RegExp(r'^[0-9a-f]{64}$').hasMatch(fingerprint)) return null;
    if (pcId.isEmpty || token.isEmpty) return null;

    final name = (query['n'] ?? '').trim();
    return PairingLink(
      hosts: hosts,
      port: port,
      fingerprint: fingerprint,
      pcId: pcId,
      pcName: name.isEmpty ? 'PC' : name,
      token: token,
    );
  }
}

/// True for the addresses of a home or office network: private, link-local and loopback IPv4.
bool isLocalAddress(String text) {
  final address = InternetAddress.tryParse(text);
  if (address == null || address.type != InternetAddressType.IPv4) return false;
  final [first, second, ...] = address.rawAddress;
  return address.isLoopback ||
      first == 10 ||
      (first == 172 && second >= 16 && second <= 31) ||
      (first == 192 && second == 168) ||
      (first == 169 && second == 254);
}
