import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../app/controller.dart';
import '../protocol/katadacho_client.dart';
import 'format.dart';

/// Main screen once the phone is paired: the state of the PC, what it shares, and what was transferred.
class HomeView extends StatelessWidget {
  const HomeView({super.key, required this.controller});

  final AppController controller;

  Future<void> _pick() async {
    final picked = await FilePicker.pickFiles();
    final files = [for (final file in picked) if (file.path != null) File(file.path!)];
    if (files.isNotEmpty) await controller.send(files);
  }

  Future<void> _confirmUnpair(BuildContext context) async {
    final name = controller.pc?.pcName ?? 'this PC';
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Forget $name?'),
        content: const Text('You will have to scan a new QR code to link this phone again.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Forget')),
        ],
      ),
    );
    if (ok == true) await controller.unpair();
  }

  @override
  Widget build(BuildContext context) {
    final online = controller.state == LinkState.online;
    return Scaffold(
      appBar: AppBar(
        title: Text(controller.pc?.pcName ?? 'Katadacho'),
        actions: [
          PopupMenuButton<String>(
            onSelected: (_) => _confirmUnpair(context),
            itemBuilder: (_) => const [PopupMenuItem(value: 'unpair', child: Text('Forget this PC'))],
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: controller.refresh,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          children: [
            _StatusCard(controller: controller),
            if (controller.inbox.isNotEmpty) ...[
              _SectionTitle(
                'From your PC',
                action: controller.inbox.length > 1
                    ? TextButton(onPressed: online ? controller.receiveAll : null, child: const Text('Download all'))
                    : null,
              ),
              for (final file in controller.inbox) _SharedTile(file: file, onDownload: online ? () => controller.receive(file) : null),
            ],
            if (controller.transfers.isNotEmpty) ...[
              const _SectionTitle('Transfers'),
              for (final transfer in controller.transfers) _TransferTile(transfer: transfer),
            ],
            if (controller.inbox.isEmpty && controller.transfers.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 48),
                child: Text(
                  'Nothing yet. Send a file with the button below, share one from another app, or drop files on the island of your PC.',
                  textAlign: TextAlign.center,
                ),
              ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: online ? _pick : null,
        icon: const Icon(Icons.upload_file),
        label: const Text('Send files'),
      ),
    );
  }
}

class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.controller});

  final AppController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final state = controller.state;
    final (icon, color, text) = switch (state) {
      LinkState.online => (Icons.check_circle, Colors.greenAccent, 'Connected'),
      LinkState.connecting || LinkState.loading => (Icons.sync, theme.colorScheme.primary, 'Looking for your PC...'),
      _ => (Icons.cloud_off, theme.colorScheme.error, 'PC not reachable'),
    };
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Icon(icon, color: color),
              const SizedBox(width: 12),
              Expanded(child: Text(text, style: theme.textTheme.titleMedium)),
              if (state == LinkState.offline) TextButton(onPressed: controller.connect, child: const Text('Retry')),
            ]),
            if (controller.message != null) ...[
              const SizedBox(height: 8),
              Text(controller.message!, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
            ],
          ],
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text, {this.action});

  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 20, 0, 4),
        child: Row(children: [
          Expanded(child: Text(text, style: Theme.of(context).textTheme.titleSmall)),
          ?action,
        ]),
      );
}

class _SharedTile extends StatelessWidget {
  const _SharedTile({required this.file, required this.onDownload});

  final SharedFile file;
  final VoidCallback? onDownload;

  @override
  Widget build(BuildContext context) => ListTile(
        leading: const Icon(Icons.insert_drive_file_outlined),
        title: Text(file.name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Text(formatBytes(file.size)),
        trailing: IconButton(icon: const Icon(Icons.download), tooltip: 'Download', onPressed: onDownload),
      );
}

class _TransferTile extends StatelessWidget {
  const _TransferTile({required this.transfer});

  final Transfer transfer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final upload = transfer.kind == TransferKind.upload;
    final String status;
    if (transfer.error != null) {
      status = transfer.error!;
    } else if (transfer.finished) {
      status = upload ? 'Sent to the PC' : 'Saved in Downloads/Katadacho';
    } else {
      status = '${formatBytes(transfer.done)} of ${formatBytes(transfer.total)}';
    }
    final failed = transfer.error != null;
    return ListTile(
      leading: Icon(
        failed ? Icons.error_outline : (upload ? Icons.arrow_upward : Icons.arrow_downward),
        color: failed ? theme.colorScheme.error : null,
      ),
      title: Text(transfer.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(status, style: failed ? TextStyle(color: theme.colorScheme.error) : null),
          if (!transfer.finished && !failed) Padding(padding: const EdgeInsets.only(top: 6), child: LinearProgressIndicator(value: transfer.fraction)),
        ],
      ),
    );
  }
}
