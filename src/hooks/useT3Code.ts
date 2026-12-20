import { useCallback, useEffect, useRef, useState } from "react";
import { NEWS, news } from "../features/t3code/news";
import { ipc } from "../lib/ipc";
import { pulseMood } from "../lib/moodPulse";
import { notifyIsland } from "../lib/notifyIsland";
import type { T3State, T3Thread } from "../lib/types/t3code";

/** shortcut: asked every few seconds, follow the server's WebSocket if 5 s of delay is ever too long. */
const CONNECTED_MS = 5_000;
const AWAY_MS = 30_000;

export interface T3Code {
  /** Null before the first answer. */
  state: T3State | null;
  error: string | null;
  connect: (code: string) => Promise<void>;
  disconnect: () => Promise<void>;
}

async function announce(threads: T3Thread[]) {
  // With T3 Code in front, the user already sees it.
  const app = await ipc.getForegroundApp().catch(() => null);
  if (app?.process.startsWith("T3 Code")) return;
  for (const thread of threads) {
    notifyIsland({
      kind: "claude",
      source: "T3 Code",
      title: thread.title,
      body: [NEWS[thread.status], thread.project].filter(Boolean).join(" · "),
    });
    if (thread.status === "done") pulseMood("happy");
    if (thread.status === "failed") pulseMood("sad");
  }
}

/** Follows the agents of T3 Code, and announces the ones that finished or wait for the user. */
export function useT3Code(): T3Code {
  const [state, setState] = useState<T3State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previous = useRef<T3Thread[] | null>(null);
  /** Changes to read again at once. */
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const load = async () => {
      let next = AWAY_MS;
      try {
        const read = await ipc.t3CodeState();
        if (!active) return;
        setState(read);
        setError(null);
        if (read.state === "connected") {
          next = CONNECTED_MS;
          const changed = news(previous.current, read.threads);
          previous.current = read.threads;
          if (changed.length > 0) void announce(changed);
        }
      } catch (reason) {
        if (!active) return;
        setError(String(reason));
      }
      timer = window.setTimeout(() => void load(), next);
    };
    void load();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [round]);

  const connect = useCallback(async (code: string) => {
    await ipc.connectT3Code(code);
    setRound((value) => value + 1);
  }, []);

  const disconnect = useCallback(async () => {
    await ipc.disconnectT3Code();
    previous.current = null;
    setRound((value) => value + 1);
  }, []);

  return { state, error, connect, disconnect };
}
