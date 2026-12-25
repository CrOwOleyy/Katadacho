//! Link between this PC and a phone running the Katadacho Android app: files travel both ways over the
//! local network. The protocol is described in `docs/phone-protocol.md`.

mod code;
mod deck;
mod devices;
mod discovery;
pub(crate) mod files;
mod identity;
mod limiter;
mod outbox;
mod pairing;
mod server;
mod tls;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum_server::Handle;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::db::Database;
use crate::notifications::{Toast, EVENT_NOTIFICATION};
use crate::settings::SettingsState;
use crate::state::AppPaths;
use devices::Device;
use identity::Identity;
use outbox::OutboxItem;
use server::{Host, Shared};

/// A phone asks to be paired and waits for the user's answer.
pub const EVENT_PAIR_REQUEST: &str = "phone-pair-request";
/// Phones or shared files changed: the interface should read them again.
pub const EVENT_CHANGED: &str = "phone-changed";
/// Notices from the phone link take ids from here up, away from the ids the system notifications use.
const FIRST_TOAST_ID: u32 = 0x8000_0000;
static NEXT_TOAST: AtomicU32 = AtomicU32::new(0);
const STOP_GRACE: Duration = Duration::from_secs(2);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PairRequestEvent {
    id: u64,
    name: String,
}

/// The server that is running right now.
struct Active {
    shared: Arc<Shared>,
    handle: Handle<SocketAddr>,
    port: u16,
    /// Kept alive so the PC stays visible on the network, and withdrawn when the server stops.
    _announcement: Option<discovery::Announcement>,
}

/// Application state of the phone link: the running server, if any, and why it could not start.
#[derive(Default)]
pub struct PhoneLink {
    active: Mutex<Option<Active>>,
    error: Mutex<Option<String>>,
}

impl PhoneLink {
    fn set_error(&self, error: Option<String>) {
        *self.error.lock().unwrap_or_else(|e| e.into_inner()) = error;
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}

fn pc_name() -> String {
    sysinfo::System::host_name().unwrap_or_else(|_| "My PC".to_string())
}

/// Shows a short notice in the island.
fn notify(app: &AppHandle, app_name: &str, title: &str, body: &str) {
    let toast = Toast {
        kind: "phone",
        id: FIRST_TOAST_ID + NEXT_TOAST.fetch_add(1, Ordering::SeqCst) % 0x1000_0000,
        app_name: app_name.to_string(),
        title: title.to_string(),
        body: body.to_string(),
        created_ms: now_ms(),
    };
    let _ = app.emit(EVENT_NOTIFICATION, toast);
}

/// Where files from phones are saved: `Downloads\Katadacho`.
fn inbox_dir(app: &AppHandle) -> PathBuf {
    let base = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| app.state::<AppPaths>().data_dir.clone());
    base.join("Katadacho")
}

/// What the server asks of the application, answered with the database, the settings and the island.
struct TauriHost {
    app: AppHandle,
    pc_id: String,
    pc_name: String,
    /// Opened at the first request, so nothing is read while no phone looks.
    sampler: Mutex<Option<crate::telemetry::collector::Sampler>>,
}

impl TauriHost {
    fn database(&self) -> State<'_, Database> {
        self.app.state::<Database>()
    }
}

impl Host for TauriHost {
    fn clipboard_shared(&self) -> bool {
        self.app.state::<SettingsState>().snapshot().phone.clipboard_enabled
    }

    fn clipboard_text(&self) -> Option<String> {
        crate::clipboard::shareable_text()
    }

    fn set_clipboard_text(&self, text: &str) -> Result<(), String> {
        crate::clipboard::set_text(text)
    }

    fn deck(&self) -> futures_util::future::BoxFuture<'static, Option<serde_json::Value>> {
        let app = self.app.clone();
        Box::pin(async move { deck::buttons(&app).await.map(|buttons| serde_json::to_value(buttons).unwrap_or_default()) })
    }

    fn press(&self, id: String) -> futures_util::future::BoxFuture<'static, Result<(), server::DeckError>> {
        let app = self.app.clone();
        Box::pin(async move { deck::press(&app, &id).await })
    }

    fn system_stats(&self) -> Option<serde_json::Value> {
        let mut sampler = self.sampler.lock().unwrap_or_else(|e| e.into_inner());
        if sampler.is_none() {
            *sampler = crate::telemetry::collector::Sampler::open().ok();
        }
        sampler.as_mut().map(|sampler| serde_json::to_value(sampler.read()).unwrap_or_default())
    }

    fn t3code(&self) -> futures_util::future::BoxFuture<'static, serde_json::Value> {
        let app = self.app.clone();
        Box::pin(async move {
            match crate::t3code::t3code_state(app).await {
                Ok(state) => serde_json::to_value(state).unwrap_or_default(),
                Err(error) => serde_json::json!({ "state": "error", "error": error }),
            }
        })
    }

    fn pc_id(&self) -> String {
        self.pc_id.clone()
    }

    fn pc_name(&self) -> String {
        self.pc_name.clone()
    }

    fn authenticate(&self, key: &str) -> Option<Device> {
        devices::authenticate(&self.database(), key, now_ms()).ok().flatten()
    }

    fn is_paired(&self, device_id: &str) -> bool {
        devices::exists(&self.database(), device_id).unwrap_or(false)
    }

    fn paired_count(&self) -> usize {
        // If the list cannot be read, act as if it were full rather than let anyone in.
        devices::list(&self.database()).map(|list| list.len()).unwrap_or(usize::MAX)
    }

    fn save_device(&self, device_id: &str, name: &str, key_hash: &str) -> Result<(), String> {
        devices::add(&self.database(), device_id, name, key_hash, now_ms())?;
        let _ = self.app.emit(EVENT_CHANGED, ());
        Ok(())
    }

    fn ask_pairing(&self, request_id: u64, device_name: &str) {
        // Show the island so the question cannot go unseen.
        let _ = self.app.emit(crate::tray::EVENT_ISLAND_OPEN, None::<&str>);
        let _ = self.app.emit(EVENT_PAIR_REQUEST, PairRequestEvent { id: request_id, name: device_name.to_string() });
    }

    fn max_file_bytes(&self) -> u64 {
        let megabytes = self.app.state::<SettingsState>().snapshot().phone.max_file_mb;
        u64::from(megabytes) * 1024 * 1024
    }

    fn inbox_dir(&self) -> PathBuf {
        inbox_dir(&self.app)
    }

    fn file_received(&self, device: &Device, name: &str, _size: u64) {
        notify(&self.app, &device.name, "File received", name);
        let _ = self.app.emit(EVENT_CHANGED, ());
    }
}

fn read_saved_port(dir: &std::path::Path) -> u16 {
    std::fs::read_to_string(dir.join("port")).ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0)
}

fn start_server(app: &AppHandle) -> Result<(), String> {
    let link = app.state::<PhoneLink>();
    let mut active = link.active.lock().unwrap_or_else(|e| e.into_inner());
    if active.is_some() {
        return Ok(());
    }

    let dir = app.state::<AppPaths>().data_dir.join("phone");
    let identity = Identity::load_or_create(&dir)?;
    let listener = tls::bind(read_saved_port(&dir))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    // Keep the port, so a phone that knows this PC keeps finding it.
    let _ = std::fs::write(dir.join("port"), port.to_string());

    // Without the announcement the QR code still works, so a failure here does not stop the server.
    let announcement = discovery::Announcement::start(&identity.id, &pc_name(), port, &identity.fingerprint)
        .map_err(|error| eprintln!("phone link: {error}"))
        .ok();

    let host = TauriHost {
        app: app.clone(),
        pc_id: identity.id.clone(),
        pc_name: pc_name(),
        sampler: Mutex::new(None),
    };
    let activities = app.state::<crate::activities::LiveActivities>().inner().clone();
    let shared = Arc::new(Shared::new(Box::new(host), activities));
    let handle = Handle::<SocketAddr>::new();

    let app_for_task = app.clone();
    let (task_shared, task_handle) = (shared.clone(), handle.clone());
    tauri::async_runtime::spawn(async move {
        if let Err(error) = tls::serve(task_shared, &identity, listener, task_handle).await {
            eprintln!("phone link stopped: {error}");
            let link = app_for_task.state::<PhoneLink>();
            link.set_error(Some(error));
            *link.active.lock().unwrap_or_else(|e| e.into_inner()) = None;
            let _ = app_for_task.emit(EVENT_CHANGED, ());
        }
    });

    *active = Some(Active { shared, handle, port, _announcement: announcement });
    Ok(())
}

fn stop_server(app: &AppHandle) {
    let link = app.state::<PhoneLink>();
    let stopped = link.active.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(active) = stopped {
        active.shared.token.cancel();
        active.handle.graceful_shutdown(Some(STOP_GRACE));
    }
}

/// Starts or stops the server so it matches the setting. Does nothing when it already does.
pub fn apply(app: &AppHandle, enabled: bool) {
    let link = app.state::<PhoneLink>();
    if enabled {
        link.set_error(start_server(app).err());
    } else {
        stop_server(app);
        link.set_error(None);
    }
    let _ = app.emit(EVENT_CHANGED, ());
}

/// Runs once at startup: the phone link is only on if the user turned it on before.
pub fn start(app: AppHandle) {
    if app.state::<SettingsState>().snapshot().phone.enabled {
        apply(&app, true);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneStatus {
    running: bool,
    port: Option<u16>,
    pc_name: String,
    addresses: Vec<String>,
    inbox: String,
    devices: Vec<Device>,
    outbox: Vec<OutboxItem>,
    error: Option<String>,
}

#[tauri::command]
pub fn phone_status(app: AppHandle, link: State<'_, PhoneLink>, database: State<'_, Database>) -> PhoneStatus {
    let active = link.active.lock().unwrap_or_else(|e| e.into_inner());
    PhoneStatus {
        running: active.is_some(),
        port: active.as_ref().map(|active| active.port),
        pc_name: pc_name(),
        addresses: code::local_addresses().iter().map(ToString::to_string).collect(),
        inbox: inbox_dir(&app).to_string_lossy().into_owned(),
        devices: devices::list(&database).unwrap_or_default(),
        outbox: active.as_ref().map(|active| active.shared.outbox.all()).unwrap_or_default(),
        error: link.error.lock().unwrap_or_else(|e| e.into_inner()).clone(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingCode {
    uri: String,
    svg: String,
    expires_in_seconds: u64,
}

/// Makes a new QR code. The previous one stops working.
#[tauri::command]
pub fn phone_start_pairing(app: AppHandle, link: State<'_, PhoneLink>) -> Result<PairingCode, String> {
    let active = link.active.lock().unwrap_or_else(|e| e.into_inner());
    let active = active.as_ref().ok_or("Turn the phone link on first.")?;
    let identity = Identity::load_or_create(&app.state::<AppPaths>().data_dir.join("phone"))?;
    let token = active.shared.token.issue(Instant::now());
    let uri = code::pairing_uri(&code::local_addresses(), active.port, &identity.fingerprint, &identity.id, &pc_name(), &token);
    let svg = code::qr_svg(&uri)?;
    Ok(PairingCode { uri, svg, expires_in_seconds: pairing::TOKEN_LIFETIME.as_secs() })
}

#[tauri::command]
pub fn phone_cancel_pairing(link: State<'_, PhoneLink>) {
    if let Some(active) = link.active.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        active.shared.token.cancel();
    }
}

/// The user's answer to "Allow this phone?". False if the request already expired.
#[tauri::command]
pub fn phone_answer_pairing(link: State<'_, PhoneLink>, id: u64, allow: bool) -> bool {
    link.active
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .is_some_and(|active| active.shared.requests.answer(id, allow))
}

#[tauri::command]
pub fn phone_remove_device(app: AppHandle, database: State<'_, Database>, id: String) -> Result<(), String> {
    devices::remove(&database, &id)?;
    let _ = app.emit(EVENT_CHANGED, ());
    Ok(())
}

/// What the notice says about the files that were just shared: their name, or how many there are.
fn share_summary(names: &[String]) -> String {
    match names {
        [only] => only.clone(),
        many => format!("{} files", many.len()),
    }
}

/// Shares files from the PC and tells the user what happened. `device_id` limits them to one phone,
/// otherwise every paired phone can take them. Returns how many were shared.
#[tauri::command]
pub fn phone_share_files(
    app: AppHandle,
    link: State<'_, PhoneLink>,
    paths: Vec<String>,
    device_id: Option<String>,
) -> Result<usize, String> {
    let active = link.active.lock().unwrap_or_else(|e| e.into_inner());
    let active = active.as_ref().ok_or("Turn the phone link on first.")?;

    let mut shared = Vec::new();
    let mut first_error = None;
    for path in paths {
        match active.shared.outbox.add(PathBuf::from(path), device_id.clone(), now_ms()) {
            Ok(item) => shared.push(item.name),
            Err(error) => {
                first_error.get_or_insert(error);
            }
        }
    }
    if !shared.is_empty() {
        notify(&app, "Phone", "Ready for your phone", &share_summary(&shared));
        let _ = app.emit(EVENT_CHANGED, ());
    }
    if let Some(error) = first_error {
        notify(&app, "Phone", "Could not send", &error);
    }
    Ok(shared.len())
}

#[tauri::command]
pub fn phone_cancel_share(app: AppHandle, link: State<'_, PhoneLink>, id: String) -> bool {
    let cancelled = link
        .active
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .is_some_and(|active| active.shared.outbox.cancel(&id));
    if cancelled {
        let _ = app.emit(EVENT_CHANGED, ());
    }
    cancelled
}

#[tauri::command]
pub fn phone_open_inbox(app: AppHandle) -> Result<(), String> {
    let dir = inbox_dir(&app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    app.opener().open_path(dir.to_string_lossy().into_owned(), None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_notice_names_a_single_file_and_counts_several() {
        assert_eq!(share_summary(&["photo.png".to_string()]), "photo.png");
        assert_eq!(share_summary(&["a.txt".to_string(), "b.txt".to_string(), "c.txt".to_string()]), "3 files");
    }
}
