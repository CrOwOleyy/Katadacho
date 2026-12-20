import type { T3Status, T3Thread } from "../../lib/types/t3code";

/** What the notification says. The other statuses are not worth one. */
export const NEWS: Partial<Record<T3Status, string>> = {
  approval: "Needs your approval",
  input: "Has a question for you",
  done: "Finished",
  failed: "Failed",
  limited: "Stopped by the usage limit",
};

export const needsUser = (thread: T3Thread) => thread.status === "approval" || thread.status === "input";

/** Threads with something to announce since the previous reading. Nothing is announced on the first one. */
export function news(previous: T3Thread[] | null, next: T3Thread[]): T3Thread[] {
  if (!previous) return [];
  const before = new Map(previous.map((thread) => [thread.id, thread]));
  return next.filter((thread) => {
    if (!NEWS[thread.status]) return false;
    const old = before.get(thread.id);
    // A thread seen for the first time may be an old one coming back to the list: only a request is sure to be new.
    if (!old) return needsUser(thread);
    return old.status !== thread.status || old.event !== thread.event;
  });
}
