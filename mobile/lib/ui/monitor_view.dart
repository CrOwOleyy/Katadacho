import 'package:material_ui/material_ui.dart';

import '../app/controller.dart';
import '../protocol/katadacho_client.dart';
import 'theme.dart';

// The same colors as the gauges and activities of the island.
const _cpuColor = accent;
const _ramColor = Color(0xFF5EEAD4);
const _gpuColor = Color(0xFFC4B5FD);
const _diskColor = Color(0xFFFCD34D);

String _rate(double mbs) => mbs >= 1 ? '${mbs.toStringAsFixed(1)} MB/s' : '${(mbs * 1024).round()} KB/s';

/// The Monitor tab: what the Dashboard of the island shows, updated every few seconds.
class MonitorView extends StatelessWidget {
  const MonitorView({super.key, required this.controller});

  final AppController controller;

  @override
  Widget build(BuildContext context) {
    final system = controller.status?.system;
    if (system == null) {
      return _Empty(
        controller.state == LinkState.online
            ? 'Your PC does not share its stats yet. Update Katadacho on the PC.'
            : 'Connect to your PC to see how it is doing.',
      );
    }
    final gpuUsage = system.gpuUsage;
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: _Gauge(
                    title: 'CPU',
                    color: _cpuColor,
                    percent: system.cpu,
                    lines: [
                      '${system.cpuGhz.toStringAsFixed(1)} GHz',
                      if (system.cpuTemperature case final t?) '${t.round()} °C',
                    ],
                    history: controller.cpuHistory,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _Gauge(
                    title: 'Memory',
                    color: _ramColor,
                    percent: system.ramPercent,
                    lines: ['${system.ramUsedGb.toStringAsFixed(1)} of ${system.ramTotalGb.round()} GB'],
                    history: controller.ramHistory,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: gpuUsage == null
                      ? const _Gauge(title: 'GPU', color: _gpuColor, percent: null, lines: ['Not available'])
                      : _Gauge(
                          title: 'GPU',
                          color: _gpuColor,
                          percent: gpuUsage,
                          lines: [
                            system.gpuName ?? '',
                            if ((system.vramTotalMb ?? 0) > 0)
                              '${(system.vramUsedMb! / 1024).toStringAsFixed(1)} of ${(system.vramTotalMb! / 1024).round()} GB',
                          ],
                        ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _Gauge(
                    title: 'Disk',
                    color: _diskColor,
                    percent: system.diskTotalGb > 0 ? system.diskUsedGb / system.diskTotalGb * 100 : null,
                    lines: [
                      '${system.diskUsedGb.round()} of ${system.diskTotalGb.round()} GB',
                      'R ${_rate(system.diskRead)}  W ${_rate(system.diskWrite)}',
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _Bento(
            title: 'Network',
            child: Row(
              children: [
                Expanded(
                  child: _Rate(icon: Icons.arrow_downward, label: 'Download', value: _rate(system.download)),
                ),
                Expanded(
                  child: _Rate(icon: Icons.arrow_upward, label: 'Upload', value: _rate(system.upload)),
                ),
              ],
            ),
          ),
          if (system.processes.isNotEmpty) ...[
            const SizedBox(height: 12),
            _Bento(
              title: 'Busiest apps',
              child: Column(children: [for (final process in system.processes.take(6)) _ProcessRow(process: process)]),
            ),
          ],
        ],
      ),
    );
  }
}

/// A card in the style of the island's bento cards.
class _Bento extends StatelessWidget {
  const _Bento({required this.title, required this.child});

  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: bentoBorder),
      gradient: const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0x0EFFFFFF), Color(0x05FFFFFF)],
      ),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title.toUpperCase(),
          style: const TextStyle(fontSize: 11, letterSpacing: 1.2, color: Color(0x99FFFFFF), fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 12),
        child,
      ],
    ),
  );
}

class _Gauge extends StatelessWidget {
  const _Gauge({required this.title, required this.color, required this.percent, required this.lines, this.history});

  final String title;
  final Color color;

  /// Null when unknown.
  final double? percent;
  final List<String> lines;
  final List<double>? history;

  @override
  Widget build(BuildContext context) {
    final value = percent?.clamp(0, 100).toDouble();
    return _Bento(
      title: title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Semantics(
              label: value == null ? '$title not available' : '$title ${value.round()} percent',
              child: SizedBox.square(
                dimension: 92,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    CircularProgressIndicator(
                      value: value == null ? 0 : value / 100,
                      strokeWidth: 8,
                      strokeCap: StrokeCap.round,
                      color: color,
                      backgroundColor: bentoBorder,
                    ),
                    Center(
                      child: Text(
                        value == null ? '-' : '${value.round()}%',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w600,
                          color: ink,
                          fontFeatures: [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          for (final line in lines)
            if (line.isNotEmpty)
              Text(
                line,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, color: Color(0xB3FFFFFF)),
              ),
          if (history case final points? when points.length > 1) ...[
            const SizedBox(height: 8),
            SizedBox(
              height: 28,
              width: double.infinity,
              child: CustomPaint(painter: _Sparkline(points, color)),
            ),
          ],
        ],
      ),
    );
  }
}

/// Recent values from 0 to 100, oldest on the left.
class _Sparkline extends CustomPainter {
  _Sparkline(this.points, this.color);

  final List<double> points;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final step = size.width / (AppController.historyLength - 1);
    final start = size.width - step * (points.length - 1);
    Offset at(int i) => Offset(start + step * i, size.height * (1 - points[i].clamp(0, 100) / 100));
    final line = Path()..moveTo(at(0).dx, at(0).dy);
    for (var i = 1; i < points.length; i++) {
      line.lineTo(at(i).dx, at(i).dy);
    }
    final fill = Path.from(line)
      ..lineTo(at(points.length - 1).dx, size.height)
      ..lineTo(start, size.height)
      ..close();
    canvas
      ..drawPath(fill, Paint()..color = color.withValues(alpha: 0.12))
      ..drawPath(
        line,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.6
          ..strokeJoin = StrokeJoin.round,
      );
  }

  @override
  bool shouldRepaint(_Sparkline old) => true;
}

class _Rate extends StatelessWidget {
  const _Rate({required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Icon(icon, size: 18, color: accent),
      const SizedBox(width: 8),
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, color: Color(0x99FFFFFF))),
          Text(
            value,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: ink),
          ),
        ],
      ),
    ],
  );
}

class _ProcessRow extends StatelessWidget {
  const _ProcessRow({required this.process});

  final PcProcess process;

  @override
  Widget build(BuildContext context) {
    final memory = process.memoryMb >= 1024
        ? '${(process.memoryMb / 1024).toStringAsFixed(1)} GB'
        : '${process.memoryMb.round()} MB';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(
              process.count > 1 ? '${process.name} (${process.count})' : process.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: ink),
            ),
          ),
          SizedBox(
            width: 64,
            child: Text(
              '${process.cpu.toStringAsFixed(process.cpu < 10 ? 1 : 0)} %',
              textAlign: TextAlign.right,
              style: const TextStyle(color: _cpuColor, fontFeatures: [FontFeature.tabularFigures()]),
            ),
          ),
          SizedBox(
            width: 72,
            child: Text(
              memory,
              textAlign: TextAlign.right,
              style: const TextStyle(color: _ramColor, fontFeatures: [FontFeature.tabularFigures()]),
            ),
          ),
        ],
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
      ),
    ),
  );
}
