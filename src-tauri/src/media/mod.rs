//! Média en cours de lecture : titre, artiste, état de lecture et pochette.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, State};

pub mod controls;
mod cover;
#[cfg(windows)]
mod gsmtc;
pub mod levels;
#[cfg(target_os = "linux")]
mod mpris;

pub const EVENT_MEDIA_CHANGED: &str = "media-changed";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub title: String,
    pub artist: String,
    pub playing: bool,
    pub spotify: bool,
    pub cover_base64: Option<String>,
    pub cover_mime: Option<String>,
}

/// Only classify a desktop player by its session ID, never by the track or a browser title.
fn is_spotify(source: &str) -> bool {
    let source = source.to_ascii_lowercase();
    let id = source.strip_prefix("org.mpris.mediaplayer2.").unwrap_or(&source);
    matches!(id, "spotify" | "spotify.exe" | "spotify.desktop")
        || (id.starts_with("spotifyab.spotifymusic_") && id.ends_with("!spotify"))
        || (source.starts_with("org.mpris.mediaplayer2.") && id.starts_with("spotify."))
}

#[test]
fn spotify_desktop_sessions() {
    assert!(is_spotify("Spotify.exe"));
    assert!(is_spotify("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"));
    assert!(is_spotify("org.mpris.MediaPlayer2.spotify"));
    assert!(is_spotify("org.mpris.MediaPlayer2.spotify.instance42"));
    assert!(!is_spotify("org.mpris.MediaPlayer2.chromium.instance1"));
    assert!(!is_spotify("notspotify.exe"));
    assert!(!is_spotify(""));
}

/// Dernier état connu, pour que le frontend puisse le relire au montage sans attendre un événement.
#[derive(Default)]
pub struct MediaState(Mutex<Option<MediaInfo>>);

impl MediaState {
    #[cfg_attr(not(windows), allow(dead_code))]
    pub(crate) fn set(&self, info: Option<MediaInfo>) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = info;
    }
}

#[tauri::command]
pub fn get_media_state(state: State<'_, MediaState>) -> Option<MediaInfo> {
    state.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Lance la surveillance du média en cours. Windows : contrôles multimédias système. Linux : MPRIS.
/// Les autres systèmes ne signalent aucun média : la pilule reste simplement sans pochette.
pub fn start(app: AppHandle) {
    #[cfg(windows)]
    gsmtc::start(app);
    #[cfg(target_os = "linux")]
    mpris::start(app);
    #[cfg(not(any(windows, target_os = "linux")))]
    drop(app);
}
