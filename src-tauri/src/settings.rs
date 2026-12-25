//! Réglages de l'application, stockés en JSON dans la table `settings`.
//! Chaque groupe a des valeurs par défaut : ajouter un champ plus tard n'invalide pas
//! les réglages déjà enregistrés.

use std::collections::BTreeMap;
use std::sync::RwLock;

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::Database;

pub const EVENT_SETTINGS_CHANGED: &str = "settings-changed";
const STORAGE_KEY: &str = "app";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct AnimationSettings {
    /// Désactive toutes les animations de mouvement si `false`.
    pub enabled: bool,
    /// Multiplicateur de vitesse : 1.0 normal, 2.0 deux fois plus rapide, 0.5 deux fois plus lent.
    pub speed: f32,
    /// Survol nécessaire avant l'ouverture du menu, en millisecondes.
    pub open_delay_ms: u32,
    /// Hover time on the hidden line before the island comes back, in milliseconds.
    pub reveal_delay_ms: u32,
    /// Délai avant fermeture quand la souris quitte le menu, en millisecondes.
    pub close_delay_ms: u32,
    /// Durée du fondu entre deux onglets, en millisecondes.
    pub tab_transition_ms: u32,
}

impl Default for AnimationSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            speed: 1.0,
            open_delay_ms: 300,
            reveal_delay_ms: 250,
            close_delay_ms: 450,
            tab_transition_ms: 140,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum IslandShape {
    Rounded,
    Notch,
    #[serde(other)]
    Pill,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum IslandMotion {
    Smooth,
    Instant,
    #[serde(other)]
    Spring,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct AppearanceSettings {
    pub accent: String,
    pub surface: String,
    pub opacity: u32,
    pub blur: u32,
    pub glow: u32,
    pub shape: IslandShape,
    pub motion: IslandMotion,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            accent: "#7c9cff".into(),
            surface: "#08080a".into(),
            opacity: 100,
            blur: 0,
            glow: 0,
            shape: IslandShape::Pill,
            motion: IslandMotion::Spring,
        }
    }
}

fn valid_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color.bytes().skip(1).all(|c| c.is_ascii_hexdigit())
}

impl AppearanceSettings {
    fn sanitize(&mut self) {
        if !valid_color(&self.accent) {
            self.accent = Self::default().accent;
        }
        if !valid_color(&self.surface) {
            self.surface = Self::default().surface;
        }
        self.opacity = self.opacity.clamp(60, 100);
        self.blur = self.blur.min(24);
        self.glow = self.glow.min(100);
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct IslandSettings {
    /// Secondes avant que l'Island se cache une fois repliée. 0 = ne jamais se cacher.
    pub auto_hide_seconds: u32,
    pub show_media_in_pill: bool,
    /// Hides the island while a game or a video fills its screen.
    pub hide_in_fullscreen: bool,
    /// Looks up the lyrics of the song on lrclib.net. Off by default: it sends the title and the artist.
    pub show_lyrics: bool,
    /// Preserve the source selection of existing users who already enabled all players.
    pub lyrics_spotify_only: bool,
    pub live_activities: bool,
    pub watch_downloads: bool,
    pub watch_builds_and_installs: bool,
}

impl Default for IslandSettings {
    fn default() -> Self {
        Self {
            auto_hide_seconds: 15,
            show_media_in_pill: true,
            hide_in_fullscreen: true,
            show_lyrics: false,
            lyrics_spotify_only: false,
            live_activities: true,
            watch_downloads: false,
            watch_builds_and_installs: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct TimerSettings {
    pub focus_minutes: u32,
    pub short_break_minutes: u32,
    pub long_break_minutes: u32,
    pub sessions_before_long_break: u32,
    /// Enchaîne automatiquement la phase suivante sans attendre un clic.
    pub auto_start_next: bool,
    pub sound_enabled: bool,
}

impl Default for TimerSettings {
    fn default() -> Self {
        Self {
            focus_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            sessions_before_long_break: 4,
            auto_start_next: false,
            sound_enabled: true,
        }
    }
}

/// What one kind of notification may do.
#[derive(Serialize, Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct NotificationRule {
    pub show: bool,
    /// Plays a sound, if sounds are on at all.
    pub sound: bool,
    /// Also during a focus mode where only Claude can reach the user.
    pub during_focus: bool,
    /// Also while game mode hides the island.
    pub during_games: bool,
}

impl Default for NotificationRule {
    fn default() -> Self {
        Self { show: true, sound: true, during_focus: false, during_games: false }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct NotificationRules {
    /// Apps of the PC.
    pub system: NotificationRule,
    pub claude: NotificationRule,
    pub calendar: NotificationRule,
    pub phone: NotificationRule,
    pub updates: NotificationRule,
}

impl Default for NotificationRules {
    fn default() -> Self {
        let rule = NotificationRule::default();
        Self {
            system: rule,
            claude: NotificationRule { during_focus: true, ..rule },
            calendar: rule,
            phone: rule,
            updates: NotificationRule { sound: false, ..rule },
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct NotificationSettings {
    pub enabled: bool,
    /// Durée d'affichage d'une notification dans l'Island, en secondes.
    pub display_seconds: u32,
    /// Affiche le texte du message, pas seulement le nom de l'application.
    pub show_body: bool,
    pub sound_enabled: bool,
    /// Noms d'applications dont les notifications sont ignorées.
    pub blocked_apps: Vec<String>,
    /// Nothing is shown at all while this is on.
    pub do_not_disturb: bool,
    pub rules: NotificationRules,
}

impl Default for NotificationSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            display_seconds: 6,
            show_body: true,
            sound_enabled: false,
            blocked_apps: Vec::new(),
            do_not_disturb: false,
            rules: NotificationRules::default(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct ClipboardSettings {
    /// Repère les clés d'API, jetons et mots de passe copiés à la main.
    pub detect_secrets: bool,
    /// Minutes avant l'effacement automatique d'un secret non épinglé.
    pub secret_ttl_minutes: u32,
}

impl Default for ClipboardSettings {
    fn default() -> Self {
        Self {
            detect_secrets: true,
            secret_ttl_minutes: 2,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct HotkeySettings {
    /// Raccourci du lanceur : `copilot`, `alt+space`, `ctrl+alt+space` ou `ctrl+shift+space`.
    pub launcher: String,
}

impl Default for HotkeySettings {
    fn default() -> Self {
        Self {
            launcher: crate::launcher::hotkey::DEFAULT_CHOICE.to_string(),
        }
    }
}

const MASCOTS: [&str; 10] = [
    "vanilla", "opal", "plush", "cosmos", "visor", "origami", "mochi", "aurora", "melody", "voxel",
];

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct MascotDesign {
    pub tint: Option<String>,
    pub energy: u32,
    pub spring: bool,
}

impl Default for MascotDesign {
    fn default() -> Self {
        Self { tint: None, energy: 100, spring: true }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct MascotSettings {
    pub style: String,
    pub designs: BTreeMap<String, MascotDesign>,
    /// Le fantôme se réjouit après une tâche réussie (speedtest, nettoyage de la RAM…).
    pub happy_on_tasks: bool,
    /// Le fantôme se concentre quand une application passe en plein écran.
    pub focus_on_fullscreen: bool,
    /// Le fantôme prend l'humeur « visionnage » pendant une vidéo ou une série (lecteur, streaming).
    pub watch_videos: bool,
    /// Le fantôme s'endort la nuit.
    pub sleep_at_night: bool,
    /// Heure de début de la nuit (0 à 23).
    pub night_start_hour: u32,
    /// Heure de fin de la nuit (0 à 23).
    pub night_end_hour: u32,
    /// The ghost's eyes follow the mouse pointer.
    pub follow_cursor: bool,
}

impl Default for MascotSettings {
    fn default() -> Self {
        Self {
            style: MASCOTS[0].into(),
            designs: BTreeMap::new(),
            happy_on_tasks: true,
            focus_on_fullscreen: true,
            watch_videos: true,
            sleep_at_night: true,
            night_start_hour: 23,
            night_end_hour: 7,
            follow_cursor: true,
        }
    }
}

/// Where updates come from.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    /// Official releases only.
    #[default]
    Stable,
    /// Test versions before they are released, plus every official release.
    Beta,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateSettings {
    pub channel: UpdateChannel,
    /// Looks for a new version at startup, then every few hours.
    pub auto_check: bool,
}

impl Default for UpdateSettings {
    fn default() -> Self {
        Self { channel: UpdateChannel::Stable, auto_check: true }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct PhoneSettings {
    /// Listens for paired phones on the local network. Off until the user turns it on.
    pub enabled: bool,
    /// Largest file a phone may send, in megabytes.
    pub max_file_mb: u32,
    /// Lets paired phones press the buttons of the deck. Off until the user turns it on.
    pub deck_enabled: bool,
    /// Apps the deck can start, chosen on this PC.
    pub deck_apps: Vec<DeckApp>,
    /// Lets paired phones read and set the text of the clipboard. Off until the user turns it on.
    pub clipboard_enabled: bool,
}

/// Most apps on the deck.
pub const MAX_DECK_APPS: usize = 24;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeckApp {
    pub name: String,
    pub path: String,
}

impl Default for PhoneSettings {
    fn default() -> Self {
        Self { enabled: false, max_file_mb: 2048, deck_enabled: false, deck_apps: Vec::new(), clipboard_enabled: false }
    }
}

/// Where to show the weather for. Nothing is looked up while `city` is empty.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct WeatherSettings {
    pub city: String,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct CalendarSettings {
    /// Secret iCal link of the user's calendar. Empty = no calendar.
    pub url: String,
    /// Announces events ten minutes before they start.
    pub remind: bool,
}

impl Default for CalendarSettings {
    fn default() -> Self {
        Self { url: String::new(), remind: true }
    }
}

/// Mailbox whose unread messages are counted. The password is kept by the system, not here.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MailSettings {
    /// Empty = no mailbox.
    pub address: String,
    /// IMAP server.
    pub server: String,
}

/// What happens while one of the focus modes is on.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct FocusMode {
    /// Length in minutes. 0 = until the user ends it.
    pub minutes: u32,
    /// Sets distracting sites and apps aside.
    pub block_distractions: bool,
    /// Holds back every notification except the messages from Claude.
    pub only_claude: bool,
    /// Pauses what is playing at the start when `false`.
    pub keep_music: bool,
}

impl Default for FocusMode {
    fn default() -> Self {
        Self { minutes: 50, block_distractions: true, only_claude: true, keep_music: true }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct FocusSettings {
    /// A short breathing pause before a distracting site or app, even without a focus mode.
    pub guard: bool,
    /// Length of the pause, in seconds.
    pub breath_seconds: u32,
    /// Distracting sites and apps, by identifier (the list lives in the interface).
    pub sites: Vec<String>,
    /// More words to look for in window titles.
    pub words: Vec<String>,
    pub work: FocusMode,
    pub study: FocusMode,
    pub sleep: FocusMode,
    pub game: FocusMode,
}

impl Default for FocusSettings {
    fn default() -> Self {
        Self {
            guard: false,
            breath_seconds: 5,
            sites: ["youtube", "tiktok", "instagram"].map(String::from).to_vec(),
            words: Vec::new(),
            work: FocusMode::default(),
            study: FocusMode { minutes: 25, ..FocusMode::default() },
            sleep: FocusMode { minutes: 0, block_distractions: false, keep_music: false, ..FocusMode::default() },
            game: FocusMode { minutes: 0, block_distractions: false, ..FocusMode::default() },
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub hotkeys: HotkeySettings,
    pub animations: AnimationSettings,
    pub appearance: AppearanceSettings,
    pub island: IslandSettings,
    pub timer: TimerSettings,
    pub notifications: NotificationSettings,
    pub clipboard: ClipboardSettings,
    pub mascot: MascotSettings,
    pub updates: UpdateSettings,
    pub phone: PhoneSettings,
    pub focus: FocusSettings,
    pub weather: WeatherSettings,
    pub calendar: CalendarSettings,
    pub mail: MailSettings,
}

impl Settings {
    /// Ramène chaque valeur dans une plage sûre, pour qu'un réglage absurde ne casse pas l'interface.
    pub fn sanitized(mut self) -> Self {
        let a = &mut self.animations;
        a.speed = a.speed.clamp(0.25, 3.0);
        a.open_delay_ms = a.open_delay_ms.min(3000);
        a.reveal_delay_ms = a.reveal_delay_ms.min(3000);
        a.close_delay_ms = a.close_delay_ms.min(5000);
        a.tab_transition_ms = a.tab_transition_ms.min(1000);

        self.appearance.sanitize();
        self.island.auto_hide_seconds = self.island.auto_hide_seconds.min(3600);

        let t = &mut self.timer;
        t.focus_minutes = t.focus_minutes.clamp(1, 180);
        t.short_break_minutes = t.short_break_minutes.clamp(1, 60);
        t.long_break_minutes = t.long_break_minutes.clamp(1, 120);
        t.sessions_before_long_break = t.sessions_before_long_break.clamp(1, 12);

        let n = &mut self.notifications;
        n.display_seconds = n.display_seconds.clamp(2, 60);
        n.blocked_apps.retain(|name| !name.trim().is_empty());

        self.clipboard.secret_ttl_minutes = self.clipboard.secret_ttl_minutes.clamp(1, 1440);

        if !MASCOTS.contains(&self.mascot.style.as_str()) {
            self.mascot.style = MASCOTS[0].into();
        }
        self.mascot.designs.retain(|name, design| {
            design.tint = design.tint.take().filter(|color| valid_color(color));
            design.energy = design.energy.min(150);
            MASCOTS.contains(&name.as_str())
        });
        self.mascot.night_start_hour = self.mascot.night_start_hour.min(23);
        self.mascot.night_end_hour = self.mascot.night_end_hour.min(23);

        self.weather.latitude = self.weather.latitude.clamp(-90.0, 90.0);
        self.weather.longitude = self.weather.longitude.clamp(-180.0, 180.0);

        let f = &mut self.focus;
        f.breath_seconds = f.breath_seconds.clamp(3, 30);
        f.words.retain(|word| !word.trim().is_empty());
        for mode in [&mut f.work, &mut f.study, &mut f.sleep, &mut f.game] {
            mode.minutes = mode.minutes.min(600);
        }

        self.phone.max_file_mb = self.phone.max_file_mb.clamp(1, 20_480);
        self.phone.deck_apps.truncate(MAX_DECK_APPS);

        if !crate::launcher::hotkey::CHOICES.contains(&self.hotkeys.launcher.as_str()) {
            self.hotkeys.launcher = crate::launcher::hotkey::DEFAULT_CHOICE.to_string();
        }
        self
    }
}

/// Copie en mémoire des réglages, lisible par les modules Rust (minuteur, notifications).
pub struct SettingsState(pub RwLock<Settings>);

impl SettingsState {
    pub fn snapshot(&self) -> Settings {
        self.0.read().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

pub fn load(database: &Database) -> Settings {
    let stored: Option<String> = database
        .with(|conn| {
            conn.query_row("SELECT value FROM settings WHERE key = ?1", params![STORAGE_KEY], |row| row.get(0))
                .optional()
        })
        .unwrap_or(None);

    stored
        .and_then(|json| serde_json::from_str::<Settings>(&json).ok())
        .unwrap_or_default()
        .sanitized()
}

#[tauri::command]
pub fn get_settings(state: State<'_, SettingsState>) -> Settings {
    state.snapshot()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    database: State<'_, Database>,
    state: State<'_, SettingsState>,
    settings: Settings,
) -> Result<Settings, String> {
    let settings = settings.sanitized();
    let json = serde_json::to_string(&settings).map_err(|e| e.to_string())?;

    database.with(|conn| {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![STORAGE_KEY, json],
        )
    })?;

    let previous = state.snapshot();
    *state.0.write().unwrap_or_else(|e| e.into_inner()) = settings.clone();
    if previous.hotkeys.launcher != settings.hotkeys.launcher {
        crate::launcher::hotkey::apply(&app, &settings.hotkeys.launcher);
    }
    if previous.phone.enabled != settings.phone.enabled {
        crate::phone::apply(&app, settings.phone.enabled);
    }
    app.state::<crate::activities::LiveActivities>().wake();
    let _ = app.emit(EVENT_SETTINGS_CHANGED, settings.clone());
    Ok(settings)
}


/// Remet tous les réglages à leurs valeurs par défaut et notifie le frontend.
#[tauri::command]
pub fn reset_settings(
    app: AppHandle,
    database: State<'_, Database>,
    state: State<'_, SettingsState>,
) -> Result<Settings, String> {
    save_settings(app, database, state, Settings::default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_fields_fall_back_to_defaults() {
        let settings: Settings = serde_json::from_str(r#"{"timer":{"focusMinutes":50}}"#).unwrap();
        assert_eq!(settings.timer.focus_minutes, 50);
        assert_eq!(settings.timer.short_break_minutes, 5);
        assert_eq!(settings.animations.open_delay_ms, 300);
        assert_eq!(settings.appearance.accent, "#7c9cff");
        assert_eq!(settings.appearance.surface, "#08080a");
        assert_eq!(settings.appearance.opacity, 100);
        assert_eq!(settings.appearance.shape, IslandShape::Pill);
        assert_eq!(settings.appearance.motion, IslandMotion::Spring);
        assert!(settings.island.live_activities);
        assert!(!settings.island.watch_downloads);
        assert!(!settings.island.watch_builds_and_installs);
    }

    #[test]
    fn mascot_designs_survive_reload_and_reject_unknown_styles() {
        let json = r##"{"mascot":{"style":"opal","designs":{"opal":{"tint":"#88bbff","energy":65,"spring":false},
            "cosmos":{"tint":"invalid","energy":555},"unknown":{}},"followCursor":false}}"##;
        let settings = serde_json::from_str::<Settings>(json).unwrap().sanitized();
        let saved = serde_json::to_string(&settings).unwrap();
        let mut reloaded = serde_json::from_str::<Settings>(&saved).unwrap();
        let mascot = &reloaded.mascot;
        assert_eq!(mascot.style, "opal");
        assert!(!mascot.follow_cursor);
        assert_eq!(mascot.designs.len(), 2);
        assert_eq!(mascot.designs["opal"].tint.as_deref(), Some("#88bbff"));
        assert_eq!(mascot.designs["opal"].energy, 65);
        assert!(!mascot.designs["opal"].spring);
        assert!(mascot.designs["cosmos"].tint.is_none());
        assert_eq!(mascot.designs["cosmos"].energy, 150);
        assert!(mascot.designs["cosmos"].spring);
        reloaded.mascot.style = "unknown".into();
        assert_eq!(reloaded.sanitized().mascot.style, "vanilla");
        let old = serde_json::from_str::<MascotSettings>(r#"{"followCursor":false}"#).unwrap();
        assert_eq!(old.style, "vanilla");
        assert!(old.designs.is_empty());
        assert!(!old.follow_cursor);
    }

    #[test]
    fn appearance_validates_colors_and_keeps_unrelated_settings() {
        let json = r##"{"appearance":{"accent":"url(bad)","surface":"#F0EEDD","opacity":0,"blur":300,
            "glow":500,"shape":"future","motion":"unknown"},"island":{"showLyrics":true}}"##;
        let settings = serde_json::from_str::<Settings>(json).unwrap().sanitized();
        let appearance = settings.appearance;
        assert_eq!(appearance.accent, "#7c9cff");
        assert_eq!(appearance.surface, "#F0EEDD");
        assert_eq!((appearance.opacity, appearance.blur, appearance.glow), (60, 24, 100));
        assert_eq!(appearance.shape, IslandShape::Pill);
        assert_eq!(appearance.motion, IslandMotion::Spring);
        assert!(settings.island.show_lyrics);
        assert!(!settings.island.lyrics_spotify_only);
    }

    #[test]
    fn appearance_round_trips_with_the_other_settings() {
        let json = r##"{"appearance":{"accent":"#ff9955","surface":"#101020","opacity":82,"blur":10,
            "glow":65,"shape":"notch","motion":"smooth"}}"##;
        let settings = serde_json::from_str::<Settings>(json).unwrap().sanitized();
        let saved = serde_json::to_string(&settings).unwrap();
        let loaded = serde_json::from_str::<Settings>(&saved).unwrap().appearance;
        assert_eq!(loaded.shape, IslandShape::Notch);
        assert_eq!(loaded.motion, IslandMotion::Smooth);
        assert_eq!(loaded.accent, "#ff9955");
        assert_eq!((loaded.opacity, loaded.blur, loaded.glow), (82, 10, 65));
    }

    #[test]
    fn sanitizing_clamps_out_of_range_values() {
        let mut settings = Settings::default();
        settings.animations.speed = 99.0;
        settings.timer.focus_minutes = 0;
        settings.notifications.display_seconds = 0;
        settings.focus.breath_seconds = 0;
        settings.focus.sleep.minutes = 9999;
        settings.notifications.blocked_apps = vec!["  ".into(), "Discord".into()];

        let clean = settings.sanitized();
        assert_eq!(clean.animations.speed, 3.0);
        assert_eq!(clean.timer.focus_minutes, 1);
        assert_eq!(clean.notifications.display_seconds, 2);
        assert_eq!(clean.focus.breath_seconds, 3);
        assert_eq!(clean.focus.sleep.minutes, 600);
        assert_eq!(clean.notifications.blocked_apps, vec!["Discord".to_string()]);
    }
}

#[cfg(test)]
mod phone_tests {
    use super::*;

    #[test]
    fn the_phone_link_is_off_by_default() {
        assert!(!Settings::default().phone.enabled);
        assert!(!Settings::default().phone.deck_enabled);
        assert!(!Settings::default().phone.clipboard_enabled);
        let from_old_settings: Settings = serde_json::from_str(r#"{"timer":{"focusMinutes":50}}"#).unwrap();
        assert!(!from_old_settings.phone.enabled);
    }

    #[test]
    fn the_file_size_limit_stays_in_range() {
        let mut settings = Settings::default();
        settings.phone.max_file_mb = 0;
        assert_eq!(settings.clone().sanitized().phone.max_file_mb, 1);
        settings.phone.max_file_mb = u32::MAX;
        assert_eq!(settings.sanitized().phone.max_file_mb, 20_480);
    }
}

#[cfg(test)]
mod hotkey_tests {
    use super::*;

    #[test]
    fn unknown_launcher_hotkey_falls_back_to_default() {
        let mut settings = Settings::default();
        settings.hotkeys.launcher = "ctrl+f13".into();
        assert_eq!(settings.sanitized().hotkeys.launcher, crate::launcher::hotkey::DEFAULT_CHOICE);
    }

    #[test]
    fn copilot_key_is_a_valid_choice() {
        let mut settings = Settings::default();
        settings.hotkeys.launcher = "copilot".into();
        assert_eq!(settings.sanitized().hotkeys.launcher, "copilot");
    }
}
