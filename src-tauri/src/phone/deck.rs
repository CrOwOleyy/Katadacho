//! The deck: buttons a paired phone can press to control this PC, like a Stream Deck. Off until the user turns it on.
//! A phone only sends the id of a button: the apps behind the buttons are chosen on this PC, never by the phone.

use std::process::Command;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::server::DeckError;
use crate::settings::{DeckApp, SettingsState};
use crate::state::AppPaths;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Button {
    pub id: String,
    pub label: String,
    /// `action` for a built-in button, `app` for an app chosen by the user.
    pub kind: &'static str,
    /// PNG in base64, for apps whose icon can be read.
    pub icon: Option<String>,
}

/// Built-in buttons: id and label. The ids are part of the phone protocol.
const ACTIONS: [(&str, &str); 7] = [
    ("media.previous", "Previous"),
    ("media.toggle", "Play / pause"),
    ("media.next", "Next"),
    ("volume.down", "Volume down"),
    ("volume.mute", "Mute"),
    ("volume.up", "Volume up"),
    ("pc.lock", "Lock PC"),
];
const VOLUME_STEP: u8 = 10;

#[derive(Debug, PartialEq)]
enum Press<'a> {
    Action(&'static str),
    App(&'a DeckApp),
}

fn resolve<'a>(apps: &'a [DeckApp], id: &str) -> Option<Press<'a>> {
    if let Some(&(action, _)) = ACTIONS.iter().find(|(known, _)| *known == id) {
        return Some(Press::Action(action));
    }
    let index: usize = id.strip_prefix("app.")?.parse().ok()?;
    apps.get(index).map(Press::App)
}

/// The buttons, or None while the deck is turned off.
pub async fn buttons(app: &AppHandle) -> Option<Vec<Button>> {
    let settings = app.state::<SettingsState>().snapshot().phone;
    if !settings.deck_enabled {
        return None;
    }
    let mut buttons: Vec<Button> = ACTIONS
        .iter()
        .map(|(id, label)| Button { id: id.to_string(), label: label.to_string(), kind: "action", icon: None })
        .collect();
    for (index, entry) in settings.deck_apps.into_iter().enumerate() {
        let icon = crate::launcher::commands::get_launcher_icon(app.state::<AppPaths>(), entry.path).await.ok();
        buttons.push(Button { id: format!("app.{index}"), label: entry.name, kind: "app", icon });
    }
    Some(buttons)
}

pub async fn press(app: &AppHandle, id: &str) -> Result<(), DeckError> {
    let settings = app.state::<SettingsState>().snapshot().phone;
    if !settings.deck_enabled {
        return Err(DeckError::Off);
    }
    let result = match resolve(&settings.deck_apps, id).ok_or(DeckError::Unknown)? {
        Press::App(entry) => {
            let path = entry.path.clone();
            blocking(move || crate::launcher::commands::launch_item(path, None)).await
        }
        Press::Action("media.previous") => crate::media::controls::media_previous().await,
        Press::Action("media.toggle") => crate::media::controls::media_toggle_play_pause().await,
        Press::Action("media.next") => crate::media::controls::media_next().await,
        Press::Action("volume.mute") => crate::controls::toggle_mute().await.map(|_| ()),
        Press::Action(volume @ ("volume.up" | "volume.down")) => {
            let level = crate::controls::get_audio_state().await.map_err(DeckError::Failed)?.volume;
            let level = if volume == "volume.up" { level.saturating_add(VOLUME_STEP).min(100) } else { level.saturating_sub(VOLUME_STEP) };
            crate::controls::set_master_volume(level).await
        }
        Press::Action("pc.lock") => blocking(lock).await,
        Press::Action(other) => Err(format!("The button {other} does nothing yet.")),
    };
    result.map_err(DeckError::Failed)
}

async fn blocking(work: impl FnOnce() -> Result<(), String> + Send + 'static) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

fn lock() -> Result<(), String> {
    #[cfg(windows)]
    let status = Command::new("rundll32.exe").arg("user32.dll,LockWorkStation").status();
    #[cfg(not(windows))]
    let status = Command::new("loginctl").arg("lock-session").status();
    match status {
        Ok(status) if status.success() => Ok(()),
        _ => Err("The PC could not be locked.".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_phone_can_only_press_known_buttons() {
        let apps = [DeckApp { name: "Spotify".into(), path: "C:\\Spotify.exe".into() }];
        assert_eq!(resolve(&apps, "media.toggle"), Some(Press::Action("media.toggle")));
        assert_eq!(resolve(&apps, "app.0"), Some(Press::App(&apps[0])));
        assert_eq!(resolve(&apps, "app.1"), None);
        assert_eq!(resolve(&apps, "app.-1"), None);
        assert_eq!(resolve(&apps, "C:\\Windows\\System32\\cmd.exe"), None);
        assert_eq!(resolve(&apps, "media"), None);
    }
}
