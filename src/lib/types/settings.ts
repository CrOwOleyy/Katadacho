export interface AnimationSettings {
  enabled: boolean;
  speed: number;
  openDelayMs: number;
  revealDelayMs: number;
  closeDelayMs: number;
  tabTransitionMs: number;
}

export interface AppearanceSettings {
  accent: string;
  surface: string;
  opacity: number;
  blur: number;
  glow: number;
  shape: "pill" | "rounded" | "notch";
  motion: "spring" | "smooth" | "instant";
}

export interface IslandSettings {
  autoHideSeconds: number;
  showMediaInPill: boolean;
  hideInFullscreen: boolean;
  showLyrics: boolean;
  lyricsSpotifyOnly: boolean;
  liveActivities: boolean;
  watchDownloads: boolean;
  watchBuildsAndInstalls: boolean;
}

export interface TimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoStartNext: boolean;
  soundEnabled: boolean;
}

export type NotificationKind = "system" | "claude" | "calendar" | "phone" | "updates";

export interface NotificationRule {
  show: boolean;
  sound: boolean;
  duringFocus: boolean;
  duringGames: boolean;
}

export interface NotificationSettings {
  enabled: boolean;
  displaySeconds: number;
  showBody: boolean;
  soundEnabled: boolean;
  blockedApps: string[];
  doNotDisturb: boolean;
  rules: Record<NotificationKind, NotificationRule>;
}

export interface ClipboardSettings {
  detectSecrets: boolean;
  secretTtlMinutes: number;
}

export type LauncherHotkey = "copilot" | "alt+space" | "ctrl+alt+space" | "ctrl+shift+space";

export interface HotkeySettings {
  launcher: LauncherHotkey;
}

export const MASCOT_STYLES = [
  "vanilla", "opal", "plush", "cosmos", "visor", "origami", "mochi", "aurora", "melody", "voxel",
] as const;
export type MascotStyle = (typeof MASCOT_STYLES)[number];

export interface MascotDesign {
  tint: string | null;
  energy: number;
  spring: boolean;
}

export interface MascotSettings {
  style: MascotStyle;
  designs: Partial<Record<MascotStyle, MascotDesign>>;
  happyOnTasks: boolean;
  focusOnFullscreen: boolean;
  watchVideos: boolean;
  sleepAtNight: boolean;
  nightStartHour: number;
  nightEndHour: number;
  followCursor: boolean;
}

export type UpdateChannel = "stable" | "beta";

export interface UpdateSettings {
  channel: UpdateChannel;
  autoCheck: boolean;
}

export interface PhoneSettings {
  enabled: boolean;
  maxFileMb: number;
  /** Lets paired phones press the buttons of the deck. */
  deckEnabled: boolean;
  deckApps: DeckApp[];
  /** Lets paired phones read and set the text of the clipboard. */
  clipboardEnabled: boolean;
}

export interface DeckApp {
  name: string;
  path: string;
}

/** Same limit as `MAX_DECK_APPS` in `settings.rs`. */
export const MAX_DECK_APPS = 24;

export type FocusModeId = "work" | "study" | "sleep" | "game";

export interface FocusMode {
  /** 0 = until the user ends it. */
  minutes: number;
  blockDistractions: boolean;
  onlyClaude: boolean;
  keepMusic: boolean;
}

export interface FocusSettings extends Record<FocusModeId, FocusMode> {
  guard: boolean;
  breathSeconds: number;
  sites: string[];
  words: string[];
}

export interface WeatherSettings {
  /** Empty = no weather. */
  city: string;
  latitude: number;
  longitude: number;
}

export interface CalendarSettings {
  /** Secret iCal link. Empty = no calendar. */
  url: string;
  remind: boolean;
}

export interface MailSettings {
  /** Empty = no mailbox. */
  address: string;
  server: string;
}

export interface Settings {
  mascot: MascotSettings;
  appearance: AppearanceSettings;
  hotkeys: HotkeySettings;
  animations: AnimationSettings;
  island: IslandSettings;
  timer: TimerSettings;
  notifications: NotificationSettings;
  clipboard: ClipboardSettings;
  updates: UpdateSettings;
  phone: PhoneSettings;
  focus: FocusSettings;
  weather: WeatherSettings;
  calendar: CalendarSettings;
  mail: MailSettings;
}
