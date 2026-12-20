/** What the guard did on one day. */
export interface GuardDay {
  day: string;
  stopped: number;
  turnedBack: number;
}

/** The saved counters, or fresh ones when they are from another day or unreadable. */
export function readGuardDay(text: string, today: string): GuardDay {
  const fresh = { day: today, stopped: 0, turnedBack: 0 };
  try {
    const saved = JSON.parse(text) as Partial<GuardDay> | null;
    return saved?.day === today ? { ...fresh, stopped: Number(saved.stopped) || 0, turnedBack: Number(saved.turnedBack) || 0 } : fresh;
  } catch {
    return fresh;
  }
}
