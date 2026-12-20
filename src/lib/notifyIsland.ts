import type { NotificationKind } from "./types/settings";

const EVENT = "katadacho-notify";

export interface IslandNotice {
  kind: NotificationKind;
  /** Shown above the title, like the name of an app. */
  source: string;
  title: string;
  body: string;
}

/** Shows a notification of Katadacho itself in the pill, from anywhere in the interface. */
export function notifyIsland(notice: IslandNotice) {
  window.dispatchEvent(new CustomEvent<IslandNotice>(EVENT, { detail: notice }));
}

export function onIslandNotice(handler: (notice: IslandNotice) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<IslandNotice>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
