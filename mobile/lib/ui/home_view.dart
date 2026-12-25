import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app/controller.dart';
import '../app/watcher.dart';
import '../protocol/katadacho_client.dart';
import 'deck_view.dart';
import 'format.dart';
import 'monitor_view.dart';
import 'theme.dart';

/// Main screen once the phone is paired: the state of the PC and its files, and how the PC is doing.
class HomeView extends StatefulWidget {
  const HomeView({super.key, required this.controller});

  final AppController controller;

  @override
  State<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<HomeView> {
  int _tab = 0;

  /// Whether the phone watches the PC while the app is closed.
  bool _watching = false;

  @override
  void initState() {
    super.initState();
    isWatching().then((watching) {
      if (mounted) setState(() => _watching = watching);
    });
  }

  Future<void> _toggleWatching() async {
    String? problem;
    if (_watching) {
      await stopWatching();
    } else {
      problem = await startWatching();
    }
    final watching = await isWatching();
    if (!mounted) return;
    setState(() => _watching = watching);
    if (problem != null) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(problem)));
  }

  AppController get controller => widget.controller;

  Future<void> _pick() async {
    final picked = await FilePicker.pickFiles();
    final files = [
      for (final file in picked)
        if (file.path != null) File(file.path!),
    ];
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
    if (ok != true) return;
    if (_watching) await stopWatching();
    await controller.unpair();
  }

  @override
  Widget build(BuildContext context) {
    final online = controller.state == LinkState.online;
    return Scaffold(
      appBar: AppBar(
        title: Text(controller.pc?.pcName ?? 'Katadacho'),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (choice) => choice == 'watch' ? _toggleWatching() : _confirmUnpair(context),
            itemBuilder: (_) => [
              CheckedPopupMenuItem(value: 'watch', checked: _watching, child: const Text('Notify me when closed')),
              const PopupMenuItem(value: 'unpair', child: Text('Forget this PC')),
            ],
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (tab) => setState(() => _tab = tab),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.grid_view_outlined), selectedIcon: Icon(Icons.grid_view_rounded), label: 'Deck'),
          NavigationDestination(
            icon: Icon(Icons.monitor_heart_outlined),
            selectedIcon: Icon(Icons.monitor_heart),
            label: 'Monitor',
          ),
        ],
      ),
      body: _tab == 1
          ? DeckView(controller: controller)
          : _tab == 2
          ? MonitorView(controller: controller)
          : RefreshIndicator(
              onRefresh: controller.refresh,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                children: [
                  _StatusCard(controller: controller),
                  if (online) _ClipboardCard(controller: controller),
                  if (controller.status case final status?) ..._busyWith(status),
                  if (controller.inbox.isNotEmpty) ...[
                    _SectionTitle(
                      'From your PC',
                      action: controller.inbox.length > 1
                          ? TextButton(onPressed: online ? controller.receiveAll : null, child: const Text('Download all'))
                          : null,
                    ),
                    for (final file in controller.inbox)
                      _SharedTile(file: file, onDownload: online ? () => controller.receive(file) : null),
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
      floatingActionButton: _tab != 0
          ? null
          : FloatingActionButton.extended(
              onPressed: online ? _pick : null,
              icon: const Icon(Icons.upload_file),
              label: const Text('Send files'),
            ),
    );
  }
}

/// What the PC is busy with: its live activities, and the agents of T3 Code when it is installed.
List<Widget> _busyWith(PcStatus status) => [
  if (status.activities.isNotEmpty) ...[
    const _SectionTitle('On your PC'),
    for (final activity in status.activities) _ActivityTile(activity: activity),
  ],
  if (status.t3State != 'absent') ...[
    const _SectionTitle('T3 Code'),
    if (status.t3State == 'connected' && status.threads.isEmpty)
      const _Note('No agents right now.')
    else if (status.t3State == 'connected')
      for (final thread in status.threads) _AgentTile(thread: thread)
    else
      _Note(switch (status.t3State) {
        'unpaired' => 'Connect T3 Code in the T3 Code tab of the island.',
        'closed' => 'T3 Code is closed on the PC.',
        _ => status.t3Error ?? 'T3 Code cannot be read.',
      }),
  ],
];

const _activityLabels = {
  'archive': 'Compressing files',
  'convert': 'Converting images',
  'receive': 'Receiving from the phone',
  'send': 'Sending to the phone',
  'update': 'Downloading Katadacho update',
  'installUpdate': 'Installing Katadacho update',
  'download': 'Browser download',
  'build': 'Build',
  'install': 'Installer',
};

class _ActivityTile extends StatelessWidget {
  const _ActivityTile({required this.activity});

  final PcActivity activity;

  @override
  Widget build(BuildContext context) {
    final label = _activityLabels[activity.kind] ?? 'Working';
    final fraction = activity.fraction;
    final seconds = activity.elapsedSeconds;
    final elapsed = seconds < 60 ? '$seconds s' : '${seconds ~/ 60} min';
    return ListTile(
      leading: const Icon(Icons.bolt),
      title: Text(activity.tool == null ? label : '$label, ${activity.tool}'),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(fraction == null ? elapsed : '${(fraction * 100).round()} %, $elapsed'),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: LinearProgressIndicator(value: fraction),
          ),
        ],
      ),
    );
  }
}

class _AgentTile extends StatelessWidget {
  const _AgentTile({required this.thread});

  final AgentThread thread;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (icon, color, label) = switch (thread.status) {
      'approval' => (Icons.front_hand, Colors.amber, 'Needs your approval'),
      'input' => (Icons.help_outline, Colors.amber, 'Has a question for you'),
      'working' => (Icons.autorenew, scheme.primary, 'Working'),
      'failed' => (Icons.error_outline, scheme.error, 'Failed'),
      'limited' => (Icons.hourglass_bottom, scheme.error, 'Stopped by the usage limit'),
      'done' => (Icons.check_circle_outline, Colors.greenAccent, 'Finished'),
      _ => (Icons.pause_circle_outline, scheme.onSurfaceVariant, 'Idle'),
    };
    return ListTile(
      leading: Icon(icon, color: color),
      title: Text(thread.title.isEmpty ? 'Untitled' : thread.title, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(thread.project.isEmpty ? label : '$label, ${thread.project}'),
    );
  }
}

class _Note extends StatelessWidget {
  const _Note(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
    child: Text(text, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
  );
}

/// Moves a text between the clipboards of the phone and the PC, when the user asks: Android lets an app read the
/// clipboard only while it is in front.
class _ClipboardCard extends StatelessWidget {
  const _ClipboardCard({required this.controller});

  final AppController controller;

  void _tell(BuildContext context, String text) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text, maxLines: 3, overflow: TextOverflow.ellipsis)));

  Future<void> _send(BuildContext context) async {
    final text = (await Clipboard.getData(Clipboard.kTextPlain))?.text;
    if (!context.mounted) return;
    if (text == null || text.isEmpty) return _tell(context, 'Copy a text on the phone first.');
    final problem = await controller.sendClipboard(text);
    if (context.mounted) _tell(context, problem ?? 'Copied on your PC.');
  }

  Future<void> _take(BuildContext context) async {
    try {
      final text = await controller.takeClipboard();
      if (!context.mounted) return;
      if (text == null) return _tell(context, 'The clipboard of your PC holds no text to share.');
      await Clipboard.setData(ClipboardData(text: text));
      if (context.mounted) _tell(context, 'Copied on the phone: $text');
    } on ApiException catch (error) {
      if (context.mounted) _tell(context, error.message);
    }
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Row(
        children: [
          const Icon(Icons.content_paste, color: accent),
          const SizedBox(width: 12),
          const Expanded(child: Text('Clipboard')),
          TextButton.icon(onPressed: () => _send(context), icon: const Icon(Icons.north_east), label: const Text('To PC')),
          TextButton.icon(onPressed: () => _take(context), icon: const Icon(Icons.south_west), label: const Text('From PC')),
        ],
      ),
    ),
  );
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
            Row(
              children: [
                Icon(icon, color: color),
                const SizedBox(width: 12),
                Expanded(child: Text(text, style: theme.textTheme.titleMedium)),
                if (state == LinkState.offline) TextButton(onPressed: controller.connect, child: const Text('Retry')),
              ],
            ),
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
    child: Row(
      children: [
        Expanded(
          child: Text(
            text.toUpperCase(),
            style: const TextStyle(fontSize: 11, letterSpacing: 1.2, color: Color(0x99FFFFFF), fontWeight: FontWeight.w600),
          ),
        ),
        ?action,
      ],
    ),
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
          if (!transfer.finished && !failed)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: LinearProgressIndicator(value: transfer.fraction),
            ),
        ],
      ),
    );
  }
}
