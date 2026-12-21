//! Finds, downloads and installs new versions of Katadacho.
//!
//! Each channel has its own feed, a `latest.json` kept on the `updater` GitHub release by the
//! Update feed workflow. Downloads are signed, and the public key in `tauri.conf.json` rejects any
//! file that was not signed by the release key.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::activities::{Kind, LiveActivities};
use crate::notifications::{Toast, EVENT_NOTIFICATION};
use crate::settings::{SettingsState, UpdateChannel};

const FEED_BASE: &str = "https://github.com/CrOwOleyy/Katadacho/releases/download/updater";
pub const EVENT_UPDATE_PROGRESS: &str = "update-progress";
/// Lets the startup settle before going online.
const FIRST_CHECK_DELAY: Duration = Duration::from_secs(30);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
/// Fixed id, so the island shows the update notice once even if it is found twice.
const UPDATE_TOAST_ID: u32 = u32::MAX - 1;

/// The update found by the last check, kept until the user installs it.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

fn feed_url(channel: UpdateChannel) -> Url {
    let file = match channel {
        UpdateChannel::Stable => "stable.json",
        UpdateChannel::Beta => "beta.json",
    };
    Url::parse(&format!("{FEED_BASE}/{file}")).expect("valid feed URL")
}

async fn check(app: &AppHandle) -> Result<Option<UpdateInfo>, String> {
    let channel = app.state::<SettingsState>().snapshot().updates.channel;
    let updater = app
        .updater_builder()
        .endpoints(vec![feed_url(channel)])
        .map_err(|error| error.to_string())?
        .build()
        .map_err(|error| error.to_string())?;
    let update = updater.check().await.map_err(|error| match error {
        // The feed file is missing until a first version is published on this channel.
        tauri_plugin_updater::Error::ReleaseNotFound => {
            "No version published on this channel yet, or GitHub cannot be reached.".to_string()
        }
        other => other.to_string(),
    })?;
    let info = update.as_ref().map(|update| UpdateInfo {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        notes: update.body.clone(),
    });
    *app.state::<PendingUpdate>().0.lock().unwrap_or_else(|e| e.into_inner()) = update;
    Ok(info)
}

/// Looks for a newer version on the chosen channel.
#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    check(&app).await
}

/// Downloads the update found by the last check, installs it and restarts the app.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    let update = app
        .state::<PendingUpdate>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
        .ok_or("No update to install. Check again.")?;
    let mut downloaded = 0u64;
    let activity = app.state::<LiveActivities>().begin(Kind::Update, None);
    let emitter = app.clone();
    update
        .download_and_install(
            |chunk, total| {
                downloaded += chunk as u64;
                activity.progress(downloaded, total);
                let _ = emitter.emit(EVENT_UPDATE_PROGRESS, Progress { downloaded, total });
            },
            || activity.installing(),
        )
        .await
        .map_err(|error| error.to_string())?;
    // On Windows the installer has already closed the app. Elsewhere, start the new version.
    app.restart();
}

/// Checks in the background at startup, then every few hours, and tells the user through the island.
pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK_DELAY).await;
        loop {
            if app.state::<SettingsState>().snapshot().updates.auto_check {
                match check(&app).await {
                    Ok(Some(info)) => {
                        let toast = Toast {
                            kind: "updates",
                            id: UPDATE_TOAST_ID,
                            app_name: "Katadacho".into(),
                            title: format!("Version {} is available", info.version),
                            body: "Install it from Settings, Updates.".into(),
                            created_ms: now_ms(),
                        };
                        let _ = app.emit(EVENT_NOTIFICATION, toast);
                    }
                    Ok(None) => {}
                    Err(error) => eprintln!("update check failed: {error}"),
                }
            }
            tokio::time::sleep(CHECK_INTERVAL).await;
        }
    });
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_channel_reads_its_own_feed() {
        assert!(feed_url(UpdateChannel::Stable).as_str().ends_with("/updater/stable.json"));
        assert!(feed_url(UpdateChannel::Beta).as_str().ends_with("/updater/beta.json"));
    }
}
