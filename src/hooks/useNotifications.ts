import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";
import { pulseMood } from "../lib/moodPulse";
import { mayShow, type Moment } from "../lib/notificationRules";
import { onIslandNotice } from "../lib/notifyIsland";
import type { AiNotification } from "../lib/types/ai";
import type { NotificationToast } from "../lib/types/notifications";
import { useSettings } from "../store/SettingsContext";

interface Active extends NotificationToast {
  expiresAt: number;
}

/** Plafond de la file : au-delà, les plus anciennes sont oubliées. */
const MAX_QUEUE = 20;

/**
 * Notifications Windows à afficher dans l'Island. La plus récente est affichée, les autres sont
 * comptées. Chacune disparaît après la durée réglée. Each kind follows its own rule.
 */
export function useNotifications(moment: Moment) {
  const { settings } = useSettings();
  const { enabled, doNotDisturb } = settings.notifications;
  const [queue, setQueue] = useState<Active[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef({ rules: settings.notifications, moment });
  latest.current = { rules: settings.notifications, moment };

  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let active = true;
    // Negative ids, shared by the messages that do not come from the system.
    let ownCounter = 0;

    const push = (toast: NotificationToast) => {
      const { rules, moment: current } = latest.current;
      if (!mayShow(rules, toast.kind, current)) return;
      if (rules.soundEnabled && rules.rules[toast.kind].sound) {
        ipc.playNotificationSound().catch((reason: unknown) => console.error("sound failed", reason));
      }
      const arrival = Date.now();
      setNow(arrival);
      setQueue((previous) => [...previous, { ...toast, expiresAt: arrival + rules.displaySeconds * 1000 }].slice(-MAX_QUEUE));
    };

    const subscribe = <T,>(event: string, handler: (payload: T) => void) => {
      listen<T>(event, (e) => handler(e.payload))
        .then((fn) => {
          if (active) unlisteners.push(fn);
          else fn();
        })
        .catch((reason: unknown) => console.error(`${event} listener failed`, reason));
    };

    subscribe<NotificationToast>("notification-arrived", push);

    // Messages envoyés par Claude Desktop via le pont MCP. Les identifiants négatifs évitent tout conflit.
    subscribe<AiNotification>("ai-notify", (message) => {
      ownCounter += 1;
      push({ id: -ownCounter, kind: "claude", appName: "Claude", title: message.title, body: message.summary, createdMs: Date.now() });
      if (message.status === "done") pulseMood("happy");
      if (message.status === "error") pulseMood("sad");
    });

    unlisteners.push(
      onIslandNotice(({ kind, source, title, body }) => {
        ownCounter += 1;
        push({ id: -ownCounter, kind, appName: source, title, body, createdMs: Date.now() });
      }),
    );

    return () => {
      active = false;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  // Retire les notifications expirées, en se réveillant juste à la prochaine échéance.
  useEffect(() => {
    if (queue.length === 0) return;
    const nextExpiry = Math.min(...queue.map((toast) => toast.expiresAt));
    const timeout = window.setTimeout(() => {
      const current = Date.now();
      setNow(current);
      setQueue((previous) => previous.filter((toast) => toast.expiresAt > current));
    }, Math.max(0, nextExpiry - Date.now()) + 20);
    return () => window.clearTimeout(timeout);
  }, [queue]);

  // La désactivation de la fonction vide immédiatement la file.
  useEffect(() => {
    if (!enabled || doNotDisturb) setQueue([]);
  }, [enabled, doNotDisturb]);

  const dismissCurrent = useCallback(() => {
    setQueue((previous) => previous.slice(0, -1));
  }, []);

  const visibleQueue = queue.filter((toast) => toast.expiresAt > now);
  const current = visibleQueue.length > 0 ? visibleQueue[visibleQueue.length - 1] : null;

  return { current, pending: Math.max(0, visibleQueue.length - 1), dismissCurrent };
}
