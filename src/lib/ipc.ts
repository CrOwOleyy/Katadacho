import { Channel, invoke } from "@tauri-apps/api/core";
import type { AppVolume, AudioState, IslandBounds, NetworkBluetoothState } from "./types/controls";
import type { SpeedtestEvent } from "./types/speedtest";
import type { ClipboardFilter, ClipboardItem } from "./types/clipboard";
import type { LauncherResult } from "./types/launcher";
import type { FileAction, FileInfo } from "./types/files";
import type { MediaInfo, MediaPosition } from "./types/media";
import type { CleanResult } from "./types/memory";
import type { Settings } from "./types/settings";
import type { TimerSnapshot } from "./types/timer";
import type { NotificationAccess } from "./types/notifications";
import type { HotkeyStatus } from "./types/hotkeys";
import type { ClaudeConfigStatus } from "./types/ai";
import type { UpdateInfo } from "./types/updates";
import type { ForegroundApp } from "./videoApps";
import type { PairingCode, PhoneStatus } from "./types/phone";
import type { T3State } from "./types/t3code";

export const ipc = {
  updateIslandBounds: (bounds: IslandBounds) => invoke<void>("update_island_bounds", { bounds }),

  getAudioState: () => invoke<AudioState>("get_audio_state"),
  setMasterVolume: (level: number) => invoke<void>("set_master_volume", { level }),
  toggleMute: () => invoke<boolean>("toggle_mute"),
  setDefaultAudioDevice: (deviceId: string) =>
    invoke<void>("set_default_audio_device", { deviceId }),
  getAppVolumes: () => invoke<AppVolume[]>("get_app_volumes"),
  setAppVolume: (id: string, level: number) => invoke<void>("set_app_volume", { id, level }),
  toggleAppMute: (id: string) => invoke<boolean>("toggle_app_mute", { id }),

  getBrightness: () => invoke<number>("get_brightness"),
  setBrightness: (level: number) => invoke<void>("set_brightness", { level }),

  getNetworkBtState: () => invoke<NetworkBluetoothState>("get_network_bt_state"),
  toggleWifi: (enable: boolean) => invoke<void>("toggle_wifi", { enable }),
  toggleBluetooth: (enable: boolean) => invoke<void>("toggle_bluetooth", { enable }),

  cleanMemoryQuick: () => invoke<CleanResult>("clean_memory_quick"),
  cleanMemoryDeep: () => invoke<CleanResult>("clean_memory_deep"),

  startSystemStats: () => invoke<void>("start_system_stats"),
  stopSystemStats: () => invoke<void>("stop_system_stats"),
  killProcess: (pid: number) => invoke<void>("kill_process", { pid }),

  getClipboardHistory: (searchQuery: string, filter: ClipboardFilter, limit = 200) =>
    invoke<ClipboardItem[]>("get_clipboard_history", { searchQuery, filter, limit }),
  togglePinClipboard: (id: number) => invoke<boolean>("toggle_pin_clipboard", { id }),
  deleteClipboardItem: (id: number) => invoke<void>("delete_clipboard_item", { id }),
  pasteClipboardItem: (id: number, simulatePaste: boolean) =>
    invoke<void>("paste_clipboard_item", { id, simulatePaste }),

  searchLauncher: (query: string) => invoke<LauncherResult[]>("search_launcher", { query }),
  launchItem: (path: string, runAsAdmin: boolean) => invoke<void>("launch_item", { path, runAsAdmin }),
  openItemLocation: (path: string) => invoke<void>("open_item_location", { path }),
  reindexLauncher: () => invoke<void>("reindex_launcher"),
  getFileInfos: (paths: string[]) => invoke<(FileInfo | null)[]>("get_file_infos", { paths }),
  smartDrop: (action: FileAction, paths: string[]) => invoke<string | null>("smart_drop", { action, paths }),
  /** Starts a native drag of these files, as if they came from the file manager. `icon` is a PNG in base64. */
  dragFiles: (paths: string[], icon: string) =>
    invoke<void>("plugin:drag|start_drag", {
      item: paths,
      image: `data:image/png;base64,${icon}`,
      onEvent: new Channel<unknown>(),
    }),
  getLauncherIcon: (path: string) => invoke<string>("get_launcher_icon", { path }),
  getHotkeyStatus: () => invoke<HotkeyStatus>("get_hotkey_status"),

  getClaudeBridgeStatus: () => invoke<ClaudeConfigStatus[]>("get_claude_bridge_status"),
  installClaudeMcpBridge: () => invoke<string[]>("install_claude_mcp_bridge"),
  uninstallClaudeMcpBridge: () => invoke<string[]>("uninstall_claude_mcp_bridge"),
  answerAiQuestion: (id: number, answer: string) => invoke<boolean>("answer_ai_question", { id, answer }),

  getMediaState: () => invoke<MediaInfo | null>("get_media_state"),
  mediaTogglePlayPause: () => invoke<void>("media_toggle_play_pause"),
  mediaNext: () => invoke<void>("media_next"),
  mediaPrevious: () => invoke<void>("media_previous"),
  mediaSeek: (seconds: number) => invoke<void>("media_seek", { seconds }),
  mediaPosition: () => invoke<MediaPosition | null>("media_position"),
  startAudioLevels: () => invoke<void>("start_audio_levels"),
  stopAudioLevels: () => invoke<void>("stop_audio_levels"),

  timerGet: () => invoke<TimerSnapshot>("timer_get"),
  timerStartPomodoro: () => invoke<TimerSnapshot>("timer_start_pomodoro"),
  timerStartCountdown: (seconds: number) => invoke<TimerSnapshot>("timer_start_countdown", { seconds }),
  timerPause: () => invoke<TimerSnapshot>("timer_pause"),
  timerResume: () => invoke<TimerSnapshot>("timer_resume"),
  timerReset: () => invoke<TimerSnapshot>("timer_reset"),
  timerSkip: () => invoke<TimerSnapshot>("timer_skip"),

  playNotificationSound: () => invoke<void>("play_notification_sound"),
  getNotificationAccess: () => invoke<NotificationAccess>("get_notification_access"),
  requestNotificationAccess: () => invoke<NotificationAccess>("request_notification_access"),

  /** Sends a message to Claude. `sessionId` continues a conversation; the answer has the one to use next. */
  askClaude: (message: string, sessionId: string | null, onText: (text: string) => void) => {
    const channel = new Channel<string>();
    channel.onmessage = onText;
    return invoke<{ sessionId: string | null }>("ask_claude", { message, sessionId, onText: channel });
  },
  stopClaude: () => invoke<void>("stop_claude"),

  connectMail: (server: string, address: string, password: string) =>
    invoke<number>("connect_mail", { server, address, password }),
  disconnectMail: (address: string) => invoke<void>("disconnect_mail", { address }),
  countUnreadMail: (server: string, address: string) => invoke<number>("count_unread_mail", { server, address }),

  t3CodeState: () => invoke<T3State>("t3code_state"),
  connectT3Code: (code: string) => invoke<void>("connect_t3code", { code }),
  disconnectT3Code: () => invoke<void>("disconnect_t3code"),
  openT3Code: () => invoke<void>("open_t3code"),

  fetchCalendar: (url: string) => invoke<string>("fetch_calendar", { url }),

  getDocument: (name: string) => invoke<string | null>("get_document", { name }),
  saveDocument: (name: string, value: string) => invoke<void>("save_document", { name, value }),

  getForegroundApp: () => invoke<ForegroundApp | null>("get_foreground_app"),
  setAsideWindow: (title: string) => invoke<boolean>("set_aside_window", { title }),
  bringBackWindow: () => invoke<void>("bring_back_window"),

  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  resetSettings: () => invoke<Settings>("reset_settings"),

  checkForUpdate: () => invoke<UpdateInfo | null>("check_for_update"),
  installUpdate: () => invoke<void>("install_update"),

  phoneStatus: () => invoke<PhoneStatus>("phone_status"),
  phoneStartPairing: () => invoke<PairingCode>("phone_start_pairing"),
  phoneCancelPairing: () => invoke<void>("phone_cancel_pairing"),
  phoneAnswerPairing: (id: number, allow: boolean) => invoke<boolean>("phone_answer_pairing", { id, allow }),
  phoneRemoveDevice: (id: string) => invoke<void>("phone_remove_device", { id }),
  phoneShareFiles: (paths: string[], deviceId: string | null = null) =>
    invoke<number>("phone_share_files", { paths, deviceId }),
  phoneCancelShare: (id: string) => invoke<boolean>("phone_cancel_share", { id }),
  phoneOpenInbox: () => invoke<void>("phone_open_inbox"),

  runSpeedtest: (onEvent: (event: SpeedtestEvent) => void) => {
    const channel = new Channel<SpeedtestEvent>();
    channel.onmessage = onEvent;
    return invoke<void>("run_speedtest", { channel });
  },
};
