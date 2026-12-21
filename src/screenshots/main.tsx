// Screenshot page: renders the real island with fictional data, for the README.
// Run `pnpm dev`, then open /screenshots.html?scene=controls (see SCENES). `body[data-ready]` is set
// once the scene has settled, so a headless browser knows when to take the picture.

import { emit, TauriEvent } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "../styles/globals.css";
import { IslandApp } from "../island/IslandApp";
import { THEMES } from "../island/appearance";
import type { LiveActivity } from "../lib/types/activities";
import type { MediaInfo, MediaPosition } from "../lib/types/media";
import { FALLBACK, SettingsProvider } from "../store/SettingsContext";
import * as fixtures from "./fixtures";

/** Each scene opens the island on one tab; `pill` keeps it collapsed, `mixer` scrolls Controls down. */
const SCENES = ["pill", "activities", "activity-pill", "controls", "mixer", "dashboard", "clipboard", "launcher", "timer", "files", "smart-drop", "note", "guard", "day", "chat", "t3code", "t3code-pair", "lyrics", "player", "settings", "appearance", "mascot"] as const;
type Scene = (typeof SCENES)[number];

const requested = new URLSearchParams(window.location.search).get("scene");
const scene: Scene = SCENES.includes(requested as Scene) ? (requested as Scene) : "controls";

const settings = { ...FALLBACK, mail: { address: "sam@example.com", server: "imap.example.com" }, weather: fixtures.city, calendar: { url: scene === "day" ? "https://example.com/demo.ics" : "", remind: true }, focus: { ...FALLBACK.focus, guard: scene === "guard" }, island: { ...FALLBACK.island, autoHideSeconds: 0 } };
const dropPath = "C:\\Users\\Sam\\Pictures\\Coast at sunset.png";
if (scene === "appearance") settings.appearance = THEMES.Iris;
if (scene === "smart-drop") {
  settings.phone = { ...settings.phone, enabled: true };
  fixtures.fileInfos[dropPath] = { isFolder: false, size: 3_720_000 };
}
const showActivities = scene === "activities" || scene === "activity-pill";
if (showActivities) {
  settings.island.watchDownloads = true;
  settings.island.watchBuildsAndInstalls = true;
}
const lyricScene = scene === "lyrics" || scene === "player";
if (lyricScene) {
  settings.island.showLyrics = true;
  settings.island.lyricsSpotifyOnly = true;
}

// Keep the demo offline even when a tester turns on lyrics in Controls.
const demoLines = [
  "[01:14.00] We trace the glow of the city",
  "[01:20.00] Last train over the bay",
  "[01:25.00] All the lights are turning blue",
  "[01:31.00] In the mirror of the freeway",
  "[01:38.00] Drive until the morning breaks",
];
const fetchLocal = window.fetch.bind(window);
window.fetch = (input, init) => String(input).startsWith("https://lrclib.net/")
  ? Promise.resolve(Response.json([{ duration: fixtures.mediaPosition.durationSeconds, syncedLyrics: demoLines.join("\n") }]))
  : fetchLocal(input, init);

const timer = scene === "timer" ? fixtures.focusTimer : fixtures.idleTimer;
const timers: number[] = [];
let levelTimer: number | undefined;

type NowPlaying = MediaInfo & Partial<Omit<MediaPosition, "playing">>;

/**
 * Optional real track for the media screenshots, in public/screenshot-media.json (ignored by git):
 * { title, artist, coverBase64, coverMime, positionSeconds, durationSeconds }. Without it, the page
 * uses the fictional track.
 */
let nowPlaying: NowPlaying | null = null;
let started = performance.now();
let offset = fixtures.mediaPosition.positionSeconds;
function demoSeconds() {
  return offset + (nowPlaying?.playing ? (performance.now() - started) / 1000 : 0);
}

async function loadNowPlaying(): Promise<NowPlaying | null> {
  try {
    const response = await fetch("/screenshot-media.json", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as NowPlaying;
    return data.title ? { ...data, spotify: data.spotify ?? false, playing: true } : null;
  } catch {
    // The dev server answers unknown paths with the HTML page: not JSON, so no real track.
    return null;
  }
}

function every(milliseconds: number, action: (tick: number) => void) {
  let tick = 0;
  action(tick);
  timers.push(window.setInterval(() => action(++tick), milliseconds));
}

mockIPC(
  (command, args) => {
    const payload = (args ?? {}) as Record<string, unknown>;
    switch (command) {
      case "get_settings":
        return settings;
      case "save_settings":
        return payload.settings;
      case "reset_settings":
        return FALLBACK;
      case "get_media_state":
        return nowPlaying ?? fixtures.media();
      case "media_seek":
        offset = Number(payload.seconds);
        started = performance.now();
        return null;
      case "media_toggle_play_pause":
        offset = demoSeconds();
        started = performance.now();
        if (nowPlaying) {
          nowPlaying = { ...nowPlaying, playing: !nowPlaying.playing };
          void emit("media-changed", nowPlaying);
        }
        return null;
      case "media_position":
        return {
          positionSeconds: demoSeconds(),
          durationSeconds: nowPlaying?.durationSeconds ?? fixtures.mediaPosition.durationSeconds,
          playing: nowPlaying?.playing ?? false,
        };
      case "start_audio_levels":
        window.clearInterval(levelTimer);
        levelTimer = window.setInterval(() => {
          void emit("audio-level", 0.35 + 0.3 * Math.abs(Math.sin(performance.now() / 86)));
        }, 60);
        return null;
      case "stop_audio_levels":
        window.clearInterval(levelTimer);
        return null;
      case "get_audio_state":
        return fixtures.audio;
      case "get_network_bt_state":
        return fixtures.network;
      case "get_brightness":
        return 72;
      case "get_app_volumes":
        return fixtures.appVolumes;
      case "get_launcher_icon": {
        const draw = fixtures.ICONS[String(payload.path)];
        if (!draw) throw new Error("no icon");
        return draw();
      }
      case "start_system_stats":
        every(400, (tick) => void emit("system-stats", fixtures.stats(tick)));
        return null;
      case "get_clipboard_history":
        return fixtures.clipboard();
      case "ask_claude": {
        const channel = payload.onText as { onmessage: (text: string) => void };
        channel.onmessage("Here is a short plan:\n\n1. Write the **outline**\n2. Draft one part a day\n3. Keep `Friday` to review");
        return { sessionId: "demo" };
      }
      case "t3code_state":
        if (scene === "t3code-pair") return { state: "unpaired" };
        return scene === "t3code" ? { state: "connected", threads: fixtures.t3Threads } : { state: "absent" };
      case "count_unread_mail":
        return 4;
      case "fetch_calendar":
        return fixtures.calendar();
      case "get_document":
        return fixtures.documents[String(payload.name)] ?? null;
      case "get_file_infos":
        return (payload.paths as string[]).map((path) => fixtures.fileInfos[path] ?? null);
      case "smart_drop": {
        if (payload.action === "copyPaths") return null;
        const ext = payload.action === "archive" ? "zip" : payload.action === "jpeg" ? "jpg" : "png";
        const result = `C:\\Users\\Sam\\Downloads\\Katadacho\\Coast at sunset.${ext}`;
        fixtures.fileInfos[result] = { isFolder: false, size: 1_872_000 };
        return result;
      }
      case "phone_share_files":
        return (payload.paths as string[]).length;
      case "search_launcher":
        return String(payload.query ?? "").trim() ? fixtures.launcherResults : [];
      case "timer_get":
        return timer;
      case "get_hotkey_status":
        return { choice: settings.hotkeys.launcher, active: true, error: null };
      case "get_claude_bridge_status":
        return [{ path: "claude_desktop_config.json", exists: true, installed: true, upToDate: true }];
      case "get_notification_access":
        return "allowed";
      case "get_foreground_app":
        return scene === "guard" ? { process: "chrome.exe", title: "Cat video - YouTube - Google Chrome" } : null;
      case "get_idle_seconds":
        return 0;
      case "is_fullscreen_app_active":
      case "plugin:autostart|is_enabled":
        return false;
      default:
        return null;
    }
  },
  { shouldMockEvents: true },
);


const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function clickButton(label: string) {
  const button = [...document.querySelectorAll("button")].find((element) => element.ariaLabel === label);
  button?.click();
}

/** Types into a React-controlled input, as a user would. */
function type(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const TAB_LABELS: Partial<Record<Scene, string>> = {
  dashboard: "Dashboard",
  clipboard: "Clipboard",
  launcher: "Launcher",
  timer: "Timer",
  files: "Files",
  day: "Day",
  chat: "Claude",
  t3code: "T3 Code",
  "t3code-pair": "T3 Code",
  note: "Note",
  settings: "Settings",
  appearance: "Settings",
  mascot: "Customize mascot",
};

async function play() {
  await wait(800);
  if (scene === "smart-drop") {
    await emit(TauriEvent.DRAG_ENTER, { paths: [dropPath], position: { x: 450, y: 12 } });
    await wait(900);
    const tile = document.querySelector("[data-drop=archive]")?.getBoundingClientRect();
    if (tile) {
      const position = { x: (tile.left + tile.width / 2) * devicePixelRatio, y: (tile.top + tile.height / 2) * devicePixelRatio };
      await emit(TauriEvent.DRAG_OVER, { position });
    }
  } else if (showActivities) {
    await emit<LiveActivity[]>("live-activities", [
      { id: 1, kind: "receive", tool: null, bytes: 335544320, total: 524288000, elapsedSeconds: 23 },
      { id: 2, kind: "download", tool: null, bytes: 60712550, total: null, elapsedSeconds: 12 },
      { id: 3, kind: "build", tool: "Rust", bytes: null, total: null, elapsedSeconds: 74 },
      { id: 4, kind: "install", tool: "Windows Installer", bytes: null, total: null, elapsedSeconds: 9 },
    ]);
    await wait(600);
    if (scene === "activities") document.querySelector<HTMLButtonElement>("[data-live-chip]")?.click();
  } else if (scene !== "pill" && scene !== "guard" && scene !== "lyrics") {
    // The pill is the first element inside the island root: a click opens the menu.
    (document.querySelector("#root > div > div") as HTMLElement | null)?.click();
    await wait(700);
    const tab = TAB_LABELS[scene];
    if (tab) clickButton(tab);
    await wait(500);
    if (scene === "launcher") {
      const input = document.querySelector("input[type='text'], input:not([type])") as HTMLInputElement | null;
      if (input) type(input, "fi");
    }
    if (scene === "mixer") {
      // The tab content scrolls: bring the mixer, at the bottom of Controls, into view.
      const scroller = [...document.querySelectorAll<HTMLElement>("*")].find(
        (element) => element.scrollHeight > element.clientHeight + 20 && getComputedStyle(element).overflowY === "auto",
      );
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }
  }
  // Long enough for charts to fill and springs to settle.
  await wait(scene === "dashboard" ? 6000 : 1500);
  document.body.dataset.ready = "true";
}

async function start() {
  if (scene === "smart-drop") mockWindows("island");
  nowPlaying = (lyricScene ? null : await loadNowPlaying()) ?? fixtures.media();
  offset = nowPlaying.positionSeconds ?? fixtures.mediaPosition.positionSeconds;
  started = performance.now();
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <SettingsProvider>
        <IslandApp />
      </SettingsProvider>
    </React.StrictMode>,
  );
  await play();
}

void start();
