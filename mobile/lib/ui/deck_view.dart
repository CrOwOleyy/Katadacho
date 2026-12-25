import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app/controller.dart';
import '../protocol/katadacho_client.dart';
import 'theme.dart';

const _actionIcons = {
  'media.previous': Icons.skip_previous_rounded,
  'media.toggle': Icons.play_arrow_rounded,
  'media.next': Icons.skip_next_rounded,
  'volume.down': Icons.volume_down_rounded,
  'volume.mute': Icons.volume_off_rounded,
  'volume.up': Icons.volume_up_rounded,
  'pc.lock': Icons.lock_rounded,
};

/// The Deck tab: keys that control the PC and start the apps picked on it, like a Stream Deck.
class DeckView extends StatefulWidget {
  const DeckView({super.key, required this.controller});

  final AppController controller;

  @override
  State<DeckView> createState() => _DeckViewState();
}

class _DeckViewState extends State<DeckView> {
  AppController get controller => widget.controller;

  @override
  void initState() {
    super.initState();
    controller.loadDeck();
  }

  Future<void> _press(DeckButton button) async {
    HapticFeedback.lightImpact();
    final problem = await controller.press(button);
    if (problem != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(problem)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final buttons = controller.deck;
    final actions = [
      for (final b in buttons ?? const <DeckButton>[])
        if (b.kind != 'app') b,
    ];
    final apps = [
      for (final b in buttons ?? const <DeckButton>[])
        if (b.kind == 'app') b,
    ];
    return RefreshIndicator(
      onRefresh: controller.loadDeck,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          if (buttons == null)
            Padding(
              padding: const EdgeInsets.only(top: 64),
              child: Text(
                controller.deckMessage ?? 'Loading the deck...',
                textAlign: TextAlign.center,
                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
              ),
            )
          else ...[
            const _Heading('Controls'),
            _Grid([for (final button in actions) _Key(button: button, onPressed: () => _press(button))]),
            const _Heading('Apps'),
            if (apps.isEmpty)
              Text(
                'Add apps to the deck in the settings of your PC, under Phone.',
                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
              )
            else
              _Grid([for (final button in apps) _Key(button: button, onPressed: () => _press(button))]),
          ],
        ],
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 16, 0, 10),
    child: Text(
      text.toUpperCase(),
      style: const TextStyle(fontSize: 11, letterSpacing: 1.2, color: Color(0x99FFFFFF), fontWeight: FontWeight.w600),
    ),
  );
}

class _Grid extends StatelessWidget {
  const _Grid(this.children);

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => GridView.count(
    crossAxisCount: 3,
    mainAxisSpacing: 12,
    crossAxisSpacing: 12,
    shrinkWrap: true,
    physics: const NeverScrollableScrollPhysics(),
    children: children,
  );
}

/// One square key, in the style of the island's bento cards.
class _Key extends StatelessWidget {
  const _Key({required this.button, required this.onPressed});

  final DeckButton button;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final icon = button.icon;
    return Semantics(
      button: true,
      label: button.label,
      excludeSemantics: true,
      child: Material(
        color: Colors.transparent,
        child: Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: bentoBorder),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0x14FFFFFF), Color(0x05FFFFFF)],
            ),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            splashColor: accent.withValues(alpha: 0.25),
            highlightColor: accent.withValues(alpha: 0.12),
            onTap: onPressed,
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (icon != null)
                    Image.memory(
                      icon,
                      width: 36,
                      height: 36,
                      gaplessPlayback: true,
                      errorBuilder: (_, _, _) => const Icon(Icons.apps_rounded, size: 34, color: ink),
                    )
                  else
                    Icon(_actionIcons[button.id] ?? Icons.apps_rounded, size: 34, color: button.kind == 'app' ? ink : accent),
                  const SizedBox(height: 8),
                  Text(
                    button.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 12, color: ink),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
