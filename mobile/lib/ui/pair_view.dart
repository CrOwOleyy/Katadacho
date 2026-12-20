import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../app/controller.dart';
import '../protocol/pairing_link.dart';

/// First screen: nothing is paired yet.
class PairView extends StatelessWidget {
  const PairView({super.key, required this.controller});

  final AppController controller;

  Future<void> _scan(BuildContext context) async {
    final link = await Navigator.of(context).push<PairingLink>(MaterialPageRoute(builder: (_) => const ScanPage()));
    if (link != null) await controller.pair(link);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final connecting = controller.state == LinkState.connecting;
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Spacer(),
              Text('Katadacho', style: theme.textTheme.displaySmall?.copyWith(fontWeight: FontWeight.w600)),
              const SizedBox(height: 12),
              Text(
                'Send photos and files between this phone and your PC, over your Wi-Fi. Nothing goes through the internet.',
                style: theme.textTheme.bodyLarge?.copyWith(color: theme.colorScheme.onSurfaceVariant),
              ),
              const SizedBox(height: 28),
              const _Step(1, 'On the PC, open Katadacho settings and turn on the phone link.'),
              const _Step(2, 'Press "Pair a phone" to show a QR code.'),
              const _Step(3, 'Scan it here, then allow it on the PC.'),
              if (controller.message != null) ...[
                const SizedBox(height: 16),
                Text(controller.message!, style: TextStyle(color: theme.colorScheme.error)),
              ],
              const Spacer(),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: connecting ? null : () => _scan(context),
                  icon: connecting
                      ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.qr_code_scanner),
                  label: Text(connecting ? 'Waiting for the PC. Allow it there.' : 'Scan the QR code'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Step extends StatelessWidget {
  const _Step(this.number, this.text);

  final int number;
  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$number', style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.primary)),
          const SizedBox(width: 14),
          Expanded(child: Text(text, style: theme.textTheme.bodyLarge)),
        ],
      ),
    );
  }
}

/// The camera, waiting for the pairing QR code of the PC.
class ScanPage extends StatefulWidget {
  const ScanPage({super.key});

  @override
  State<ScanPage> createState() => _ScanPageState();
}

class _ScanPageState extends State<ScanPage> {
  final _scanner = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  bool _done = false;
  String? _hint;

  @override
  void dispose() {
    _scanner.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final barcode in capture.barcodes) {
      final text = barcode.rawValue;
      if (text == null) continue;
      final link = PairingLink.parse(text);
      if (link != null) {
        _done = true;
        Navigator.of(context).pop(link);
        return;
      }
    }
    if (_hint == null) setState(() => _hint = 'This is not a Katadacho pairing code.');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Scan the QR code')),
      body: Stack(
        children: [
          MobileScanner(
            controller: _scanner,
            onDetect: _onDetect,
            errorBuilder: (context, error) => const Center(
              child: Padding(
                padding: EdgeInsets.all(28),
                child: Text(
                  'The camera is not available. Allow camera access to Katadacho in the phone settings to scan the code.',
                  textAlign: TextAlign.center,
                ),
              ),
            ),
          ),
          if (_hint != null)
            Positioned(
              left: 24,
              right: 24,
              bottom: 40,
              child: Card(child: Padding(padding: const EdgeInsets.all(14), child: Text(_hint!, textAlign: TextAlign.center))),
            ),
        ],
      ),
    );
  }
}
