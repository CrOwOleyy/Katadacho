import { listen } from "@tauri-apps/api/event";
import { motion, AnimatePresence } from "motion/react";
import { Activity, Bot, CalendarDays, ClipboardList, Inbox, MessageCircle, NotebookPen, Radio, Search, Settings as SettingsIcon, SlidersHorizontal, Smartphone, Timer as TimerIcon, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ChatTab } from "../features/chat/ChatTab";
import { ActivitiesTab, ActivityChip } from "../features/activities/LiveActivities";
import { ClipboardTab } from "../features/clipboard/ClipboardTab";
import { ControlsTab } from "../features/controls/ControlsTab";
import { DashboardTab } from "../features/dashboard/DashboardTab";
import { DayTab } from "../features/day/DayTab";
import { FilesTab } from "../features/files/FilesTab";
import { LauncherTab } from "../features/launcher/LauncherTab";
import { FocusModesCard } from "../features/focus/FocusModesCard";
import { GuardCard } from "../features/focus/GuardCard";
import { needsUser } from "../features/t3code/news";
import { NoteTab } from "../features/note/NoteTab";
import { PhoneTab } from "../features/phone/PhoneTab";
import { SettingsTab } from "../features/settings/SettingsTab";
import { AiQuestionCard } from "../features/ai/AiQuestionCard";
import { NotificationBanner } from "../features/notifications/NotificationBanner";
import { T3CodeChip } from "../features/t3code/T3CodeChip";
import { T3CodeTab } from "../features/t3code/T3CodeTab";
import { TimerChip } from "../features/timer/TimerChip";
import { TimerTab } from "../features/timer/TimerTab";
import { useNotifications } from "../hooks/useNotifications";
import { useAiQuestion } from "../hooks/useAiQuestion";
import { usePairRequest } from "../hooks/usePairRequest";
import { useFileDrop } from "../hooks/useFileDrop";
import { useFileTray } from "../hooks/useFileTray";
import { useSmartDrop } from "../hooks/useSmartDrop";
import { useChat } from "../hooks/useChat";
import { useCalendar } from "../hooks/useCalendar";
import { useFocusGuard } from "../hooks/useFocusGuard";
import { useFocusMode } from "../hooks/useFocusMode";
import { useFullscreenApp } from "../hooks/useFullscreenApp";
import { useVideoApp } from "../hooks/useVideoApp";
import { useMoodPulse } from "../hooks/useMoodPulse";
import { useSystemIdle } from "../hooks/useSystemIdle";
import { isNight } from "../lib/night";
import { useT3Code } from "../hooks/useT3Code";
import { useLiveActivities } from "../hooks/useLiveActivities";
import { useTimer } from "../hooks/useTimer";
import type { GhostMood } from "../components/mascot/mood";
import { pickMood } from "../components/mascot/pickMood";
import { MascotActivity, Soul } from "../components/soul/Soul";
import { MediaPill } from "../features/media/MediaPill";
import { useLyrics } from "../hooks/useLyrics";
import { useMedia } from "../hooks/useMedia";
import { useClickThroughBounds } from "../hooks/useClickThrough";
import { useMotionConfig } from "../hooks/useMotion";
import { useSettings } from "../store/SettingsContext";
import { islandStyle } from "./appearance";

const HIDDEN = { width: 200, height: 4 };
/** Nothing left on screen, not even the thin bar. */
const GONE = { width: 0, height: 0 };
const IDLE_HEIGHT = 36;
/** Taille de la pilule pendant l'affichage d'une notification. */
const BANNER = { width: 460, height: 68 };
/** Taille de la pilule quand Claude pose une question avec des boutons. */
const QUESTION = { width: 520, height: 124 };
/** Pill size during the breathing pause of the focus guard. */
const GUARD = { width: 520, height: 132 };
/** Largeur de la pilule repliée : base, plus la place du média et du minuteur quand ils sont affichés. */
const IDLE_BASE_WIDTH = 180;
const IDLE_MEDIA_EXTRA = 90;
const IDLE_TIMER_EXTRA = 74;
const IDLE_TRACK_EXTRA = 98;
const IDLE_LYRICS_EXTRA = 212;
const IDLE_AGENTS_EXTRA = 50;
const IDLE_ACTIVITY_EXTRA = 174;
const EXPANDED = { width: 760, height: 480 };
const CLOCK_TICK_MS = 30_000;
/** Inactivité au bout de laquelle la mascotte s'endort. */
const SLEEP_AFTER_SECONDS = 60;
/** Fermeture d'un menu ouvert au clavier si la souris n'est jamais venue dessus. */
const ABANDONED_CLOSE_MS = 20_000;

type Tab = "controls" | "dashboard" | "activities" | "day" | "chat" | "t3code" | "phone" | "files" | "clipboard" | "launcher" | "timer" | "note" | "settings";

const TABS: { id: Tab; label: string; icon: ComponentType<{ size?: number }> }[] = [
  { id: "controls", label: "Controls", icon: SlidersHorizontal },
  { id: "dashboard", label: "Dashboard", icon: Activity },
  { id: "activities", label: "Live Activities", icon: Radio },
  { id: "day", label: "Day", icon: CalendarDays },
  { id: "chat", label: "Claude", icon: MessageCircle },
  { id: "t3code", label: "T3 Code", icon: Bot },
  { id: "phone", label: "Phone", icon: Smartphone },
  { id: "files", label: "Files", icon: Inbox },
  { id: "clipboard", label: "Clipboard", icon: ClipboardList },
  { id: "launcher", label: "Launcher", icon: Search },
  { id: "timer", label: "Timer", icon: TimerIcon },
  { id: "note", label: "Note", icon: NotebookPen },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  return now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/** Vrai si un champ du menu contient du texte en cours de saisie. */
function isTyping(container: HTMLElement | null): boolean {
  const active = document.activeElement;
  if (!container || !active || !container.contains(active)) return false;
  return (
    (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && active.value !== ""
  );
}

export function IslandApp() {
  const [visible, setVisible] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<Tab>("controls");
  const [studio, setStudio] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const [launcherFocus, setLauncherFocus] = useState(0);
  const pillRef = useRef<HTMLDivElement>(null);
  const pointerInside = useRef(false);
  const hoverTimer = useRef<number | undefined>(undefined);
  const time = useClock();
  const mediaInfo = useMedia();
  const { settings } = useSettings();
  const { spring, resize, islandFade: fade, tabSeconds } = useMotionConfig();
  const { openDelayMs, revealDelayMs, closeDelayMs } = settings.animations;
  const { autoHideSeconds, showMediaInPill, hideInFullscreen } = settings.island;
  const live = useLiveActivities(settings.island);
  const hasActivities = live.primary !== undefined;
  const media = showMediaInPill ? mediaInfo : null;
  const lyricsState = useLyrics(mediaInfo, showMediaInPill || (expanded && tab === "controls"));
  const lyrics = media?.playing ? lyricsState.lines : null;
  const { snapshot: timer, finished } = useTimer();
  const focus = useFocusMode(timer.status, mediaInfo?.playing ?? false);
  const guard = useFocusGuard(focus.active !== null && settings.focus[focus.active].blockDistractions);
  const guardStop = guard.stop;
  const gaming = useFullscreenApp(hideInFullscreen, true);
  const { current: toast, pending, dismissCurrent } = useNotifications({
    focus: focus.active !== null && settings.focus[focus.active].onlyClaude,
    gaming,
  });
  const { question: claudeQuestion, answer: answerAiQuestion, error: claudeQuestionError } = useAiQuestion();
  const { request: pairRequest, answer: answerPairRequest, error: pairRequestError } = usePairRequest();
  const calendar = useCalendar();
  const chat = useChat(expanded && tab === "chat");
  const t3code = useT3Code();
  const agents = t3code.state?.state === "connected" ? t3code.state.threads : [];
  const agentsVisible = agents.some((thread) => thread.status === "working" || needsUser(thread));
  const tray = useFileTray();
  const smartDrop = useSmartDrop(tray, expanded && tab === "files");
  // Files dragged onto the island open it on the tray, or stay on the Phone tab when it is already open.
  const dragging = useFileDrop({
    onEnter: () => {
      clearHoverTimer();
      setVisible(true);
      setExpanded(true);
      if (!expanded || tab !== "phone" || !settings.phone.enabled) setTab("files");
    },
    onDrop: (paths, target) => {
      void smartDrop.run(target === "phone" && !settings.phone.enabled ? "tray" : target, paths);
    },
  });
  // A phone asking to be paired uses the same place in the pill as a question from Claude, and comes first.
  // Its id is negative so it can never be mistaken for a Claude question.
  const aiQuestion = useMemo(
    () =>
      pairRequest
        ? { id: -pairRequest.id, question: `Allow ${pairRequest.name} to send and receive files?`, options: ["Allow", "Refuse"] }
        : claudeQuestion,
    [pairRequest, claudeQuestion],
  );
  const aiQuestionError = pairRequest ? pairRequestError : claudeQuestionError;

  // Sans clavier ni souris depuis une minute, la mascotte s'endort.
  const userIdle = useSystemIdle(SLEEP_AFTER_SECONDS);

  const mascotSettings = settings.mascot;
  const moodPulse = useMoodPulse();
  const fullscreenApp = useFullscreenApp(mascotSettings.focusOnFullscreen);
  const videoApp = useVideoApp(mascotSettings.watchVideos);
  const night =
    mascotSettings.sleepAtNight &&
    isNight(new Date().getHours(), mascotSettings.nightStartHour, mascotSettings.nightEndHour);

  const mood: GhostMood = pickMood({
    notification: toast !== null || aiQuestion !== null,
    pulse: mascotSettings.happyOnTasks || moodPulse === "sad" ? moodPulse : null,
    timerFinished: finished !== null,
    timerRunning: timer.status === "running",
    timerPhase: focus.active === "work" || focus.active === "study" ? "focus" : timer.phase,
    fullscreenApp,
    videoApp,
    mediaPlaying: media?.playing ?? false,
    userIdle,
    night: night || focus.active === "sleep",
  });
  const timerVisible = timer.status !== "idle";
  // Game mode: gone while an app fills the island's screen, unless a shortcut opened the menu or a rule lets a
  // notification through.
  const gone = gaming && !expanded && !guardStop && !toast;

  useClickThroughBounds(pillRef);

  const clearHoverTimer = () => window.clearTimeout(hoverTimer.current);

  // A song can start while the handle is hidden. Fullscreen and notification rules still take priority.
  useEffect(() => {
    if (lyrics) setVisible(true);
  }, [lyrics]);

  useEffect(() => {
    if (!visible || expanded || autoHideSeconds === 0 || lyrics || timerVisible || hasActivities || toast !== null || aiQuestion !== null || guardStop) return;
    const timeout = window.setTimeout(() => setVisible(false), autoHideSeconds * 1000);
    return () => window.clearTimeout(timeout);
  }, [visible, expanded, autoHideSeconds, lyrics, timerVisible, hasActivities, toast, aiQuestion, guardStop]);

  useEffect(() => {
    if (hasActivities) setVisible(true);
    // Keep the open list stable when the last activity finishes.
    else if (!expanded && tab === "activities") setTab("controls");
  }, [hasActivities, expanded, tab]);

  // Une phase du minuteur se termine : l'Island réapparaît, même si elle était cachée.
  useEffect(() => {
    if (finished) setVisible(true);
  }, [finished]);

  // Une question de Claude arrive : l'Island réapparaît, même si elle était cachée.
  const aiQuestionId = aiQuestion?.id;
  useEffect(() => {
    if (aiQuestionId !== undefined) setVisible(true);
  }, [aiQuestionId]);

  // The guard takes the place of the menu, if it was open.
  useEffect(() => {
    if (!guardStop) return;
    setVisible(true);
    setExpanded(false);
  }, [guardStop]);

  // Une notification arrive : l'Island réapparaît, même si elle était cachée.
  const toastId = toast?.id;
  useEffect(() => {
    if (toastId !== undefined) setVisible(true);
  }, [toastId]);

  // Un menu ouvert au clavier (Alt+Space) puis abandonné se referme tout seul.
  useEffect(() => {
    if (!expanded) return;
    // The Phone tab stays open: the user leaves it to fetch files in the explorer, then comes back.
    if (tab === "phone" || dragging) return;
    const timeout = window.setTimeout(() => {
      if (!pointerInside.current && !isTyping(pillRef.current)) setExpanded(false);
    }, ABANDONED_CLOSE_MS);
    return () => window.clearTimeout(timeout);
  }, [expanded, launcherFocus, tab, dragging]);

  // Échap ferme le menu déployé sans cacher l'Island.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // Le raccourci global (Alt+Space) affiche l'Island sur le lanceur, prête à recevoir la frappe.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    listen("launcher-hotkey", () => {
      clearHoverTimer();
      setVisible(true);
      setExpanded(true);
      setTab("launcher");
      setLauncherFocus((token) => token + 1);
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch((reason: unknown) => console.error("launcher-hotkey listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  // L'icône de la zone de notification ouvre l'Island, éventuellement sur un onglet précis.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    listen<string | null>("island-open", (event) => {
      clearHoverTimer();
      setVisible(true);
      setExpanded(true);
      const requested = TABS.find((item) => item.id === event.payload);
      if (requested) setTab(requested.id);
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch((reason: unknown) => console.error("island-open listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => clearHoverTimer, []);

  const handleEnter = () => {
    pointerInside.current = true;
    clearHoverTimer();
    const openMenu = () => {
      // Pendant une notification, le survol sert à la lire : il n'ouvre pas le menu.
      if (expanded || toast || aiQuestion || guardStop) return;
      hoverTimer.current = window.setTimeout(() => {
        if (pillRef.current?.querySelector("[data-live-chip]:hover")) setTab("activities");
        setExpanded(true);
      }, openDelayMs);
    };
    if (visible) return openMenu();
    // From the hidden line, the pointer has to stay a moment, so passing by does not bring the island back.
    hoverTimer.current = window.setTimeout(() => {
      setVisible(true);
      openMenu();
    }, revealDelayMs);
  };

  const handleLeave = () => {
    pointerInside.current = false;
    clearHoverTimer();
    if (!expanded || tab === "phone" || dragging) return;
    hoverTimer.current = window.setTimeout(() => {
      if (!pointerInside.current && !isTyping(pillRef.current)) setExpanded(false);
    }, closeDelayMs);
  };

  const songWidth = lyrics ? IDLE_LYRICS_EXTRA : media?.spotify ? IDLE_TRACK_EXTRA : 0;
  const idleSize = {
    width: Math.min(EXPANDED.width, IDLE_BASE_WIDTH + (media ? IDLE_MEDIA_EXTRA : 0) + (timerVisible ? IDLE_TIMER_EXTRA : 0)
      + (agentsVisible ? IDLE_AGENTS_EXTRA : 0) + songWidth + (hasActivities ? IDLE_ACTIVITY_EXTRA : 0)),
    height: lyrics ? 48 : media?.spotify ? 46 : media ? 40 : IDLE_HEIGHT,
  };
  const size = gone ? GONE : !visible ? HIDDEN : expanded ? EXPANDED : aiQuestion ? QUESTION : guardStop ? GUARD : toast ? BANNER : idleSize;

  const timerProgress = timerVisible && timer.totalSeconds > 0
    ? Math.max(0, Math.min(1, 1 - timer.remainingSeconds / timer.totalSeconds)) : undefined;

  const island = (
    <div className="flex h-full w-full justify-center">
      <motion.div
        ref={pillRef}
        data-drop={expanded && tab === "phone" && settings.phone.enabled ? "phone" : "tray"}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onClick={() => {
          // Un clic est une intention explicite : on ouvre sans attendre le délai de survol.
          if (visible && !expanded && !toast && !aiQuestion && !guardStop) {
            clearHoverTimer();
            setExpanded(true);
          }
        }}
        animate={{ width: size.width, height: size.height }}
        transition={resize}
        style={islandStyle(settings.appearance, expanded, visible)}
        data-frost={visible && settings.appearance.blur > 0 ? "" : undefined}
        className={`relative flex flex-col overflow-hidden shadow-2xl ${gone ? "invisible" : "border"}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {visible && expanded && (
            <motion.div
              key="expanded"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="flex h-full flex-col"
            >
              <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <button type="button" aria-label="Customize mascot" title="Customize mascot"
                    className="shrink-0 rounded-full hover:bg-white/5"
                    onClick={() => {
                      setStudio(true);
                      setTab("settings");
                      content.current?.scrollTo(0, 0);
                    }}>
                    <Soul size={40} mood={mood} />
                  </button>
                  <nav className="island-tabs flex min-w-0 flex-1 items-center justify-between rounded-full p-1" aria-label="Sections">
                    {TABS.filter((item) => {
                      if (item.id === "activities") return hasActivities || tab === "activities";
                      if (item.id === "t3code") return t3code.state && t3code.state.state !== "absent";
                      return true;
                    }).map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-label={item.label}
                          aria-current={active ? "page" : undefined}
                          title={item.label}
                          onClick={() => setTab(item.id)}
                          className={`relative rounded-full px-2.5 py-2 text-xs font-semibold transition-colors ${
                            active ? "text-white" : "text-white/60 hover:bg-white/6 hover:text-white"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="active-tab"
                              transition={spring}
                              className="active-tab absolute inset-0 rounded-full"
                            />
                          )}
                          <span className="relative flex items-center gap-1.5 whitespace-nowrap">
                            <Icon size={16} />
                            {active && item.label}
                          </span>
                        </button>
                      );
                    })}
                  </nav>
                </div>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setExpanded(false)}
                  className="ml-1 rounded-full border border-white/10 bg-white/5 p-2 text-white/70 transition-colors hover:bg-white/12 hover:text-white"
                >
                  <X size={16} />
                </button>
              </header>

              <div ref={content} className="island-content min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={tab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: tabSeconds }}
                  >
                    {tab === "controls" && <ControlsTab mood={mood} media={mediaInfo} lyrics={lyricsState} />}
                    {tab === "dashboard" && <DashboardTab />}
                    {tab === "activities" && <ActivitiesTab activities={live.activities} pinned={live.pinned} onPin={live.setPinned} />}
                    {tab === "day" && <DayTab calendar={calendar} />}
                    {tab === "chat" && <ChatTab chat={chat} />}
                    {tab === "t3code" && <T3CodeTab t3code={t3code} />}
                    {tab === "phone" && <PhoneTab dragging={dragging !== null} />}
                    {tab === "files" && <FilesTab tray={tray} dragging={dragging} smartDrop={smartDrop} />}
                    {tab === "clipboard" && <ClipboardTab />}
                    {tab === "timer" && (
                      <div className="flex flex-col gap-3">
                        <TimerTab snapshot={timer} finished={finished} />
                        <FocusModesCard focus={focus} />
                      </div>
                    )}
                    {tab === "note" && <NoteTab />}
                    {tab === "settings" && <SettingsTab studio={studio} onStudio={setStudio} />}
                    {tab === "launcher" && (
                      <LauncherTab focusToken={launcherFocus} onDone={() => setExpanded(false)} />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}
          {visible && !expanded && aiQuestion && (
            <motion.div
              key="ai-question"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="h-full w-full"
            >
              <AiQuestionCard
                question={aiQuestion}
                error={aiQuestionError}
                heading={pairRequest ? "Phone" : undefined}
                onAnswer={(option) => void (pairRequest ? answerPairRequest(option === "Allow") : answerAiQuestion(option))}
              />
            </motion.div>
          )}
          {visible && !expanded && !aiQuestion && guardStop && (
            <motion.div
              key="guard"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="h-full w-full"
            >
              <GuardCard
                stop={guardStop}
                guard={guard}
                mode={focus.active}
                onEndMode={() => {
                  focus.end().catch((reason: unknown) => console.error("ending the focus mode failed", reason));
                  guard.allow(0);
                }}
              />
            </motion.div>
          )}
          {visible && !expanded && !aiQuestion && !guardStop && toast && (
            <motion.div
              key="toast"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="h-full w-full"
            >
              <NotificationBanner
                toast={toast}
                pending={pending}
                showBody={settings.notifications.showBody}
                onDismiss={dismissCurrent}
              />
            </motion.div>
          )}
          {visible && !expanded && !aiQuestion && !guardStop && !toast && (
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="h-full w-full cursor-pointer"
            >
              <MediaPill
                media={media}
                time={time}
                mood={mood}
                lyrics={lyrics}
                timerChip={
                  <>
                    {live.primary && (
                      <ActivityChip
                        activity={live.primary}
                        count={live.activities.length}
                        onOpen={() => {
                          clearHoverTimer();
                          setTab("activities");
                          setExpanded(true);
                        }}
                      />
                    )}
                    {agentsVisible && <T3CodeChip threads={agents} />}
                    {timerVisible && <TimerChip snapshot={timer} flashing={finished !== null} />}
                  </>
                }
              />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
  return <MascotActivity value={{ timerProgress, dragging: !!dragging }}>{island}</MascotActivity>;
}
