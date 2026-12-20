import type { NotificationKind, NotificationSettings } from "./types/settings";

export interface Moment {
  /** A focus mode where only Claude can reach the user. */
  focus: boolean;
  /** Game mode hides the island. */
  gaming: boolean;
}

/** Whether this kind of notification may appear now. */
export function mayShow(settings: NotificationSettings, kind: NotificationKind, moment: Moment): boolean {
  const rule = settings.rules[kind];
  if (settings.doNotDisturb || !rule.show) return false;
  if (kind === "system" && !settings.enabled) return false;
  return (!moment.focus || rule.duringFocus) && (!moment.gaming || rule.duringGames);
}
