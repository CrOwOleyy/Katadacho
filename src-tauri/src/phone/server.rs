//! The HTTP side of the phone link, as described in `docs/phone-protocol.md`. It knows nothing about
//! Tauri: everything it needs from the application goes through the `Host` trait, so it can be tested
//! with plain HTTP requests. TLS is added around this router when the server is started.

use std::collections::HashSet;
use std::io::SeekFrom;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::extract::{ConnectInfo, Path, Request, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use bytes::Bytes;
use futures_util::future::BoxFuture;
use futures_util::StreamExt;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};

use crate::activities::{Kind, LiveActivities};
use super::devices::{hash_key, new_secret, Device, MAX_DEVICES};
use super::files;
use super::limiter::FailureLimiter;
use super::outbox::{Outbox, OutboxItem};
use super::pairing::{PairingRequests, PairingToken, APPROVAL_TIMEOUT};

pub const PROTOCOL_VERSION: u32 = 1;
const MAX_DEVICE_NAME_CHARS: usize = 40;
const MAX_DEVICE_ID_CHARS: usize = 64;

/// What the server needs from the application around it.
pub trait Host: Send + Sync + 'static {
    fn pc_id(&self) -> String;
    fn pc_name(&self) -> String;
    /// The phone that owns this device key, if any.
    fn authenticate(&self, key: &str) -> Option<Device>;
    fn is_paired(&self, device_id: &str) -> bool;
    fn paired_count(&self) -> usize;
    fn save_device(&self, device_id: &str, name: &str, key_hash: &str) -> Result<(), String>;
    /// Shows "Allow this phone?" to the user. The answer comes back through `Shared::requests`.
    fn ask_pairing(&self, request_id: u64, device_name: &str);
    /// Largest file a phone may send, in bytes.
    fn max_file_bytes(&self) -> u64;
    /// Folder where received files are saved.
    fn inbox_dir(&self) -> PathBuf;
    /// Tells the user a file arrived. `name` is the name it was saved under.
    fn file_received(&self, device: &Device, name: &str, size: u64);
    /// State of the agents of T3 Code, as JSON (see `GET /v1/status`).
    fn t3code(&self) -> BoxFuture<'static, Value>;
    /// CPU, memory, disk, network and GPU, as JSON (see `GET /v1/status`). Blocks while it reads.
    fn system_stats(&self) -> Option<Value>;
    /// Buttons of the deck, as JSON, or None while it is turned off.
    fn deck(&self) -> BoxFuture<'static, Option<Value>>;
    fn press(&self, id: String) -> BoxFuture<'static, Result<(), DeckError>>;
    /// Whether phones may read and set the clipboard.
    fn clipboard_shared(&self) -> bool;
    /// Blocks while it reads.
    fn clipboard_text(&self) -> Option<String>;
    /// Blocks while it writes.
    fn set_clipboard_text(&self, text: &str) -> Result<(), String>;
}

/// Longest text a phone may put on the clipboard, in bytes.
pub const MAX_CLIPBOARD_BYTES: usize = 256 * 1024;

pub enum DeckError {
    Off,
    Unknown,
    Failed(String),
}

impl From<DeckError> for ApiError {
    fn from(error: DeckError) -> Self {
        match error {
            DeckError::Off => ApiError::new(StatusCode::FORBIDDEN, "The deck is turned off on the PC."),
            DeckError::Unknown => ApiError::new(StatusCode::NOT_FOUND, "This button is not on the deck anymore."),
            DeckError::Failed(message) => ApiError(StatusCode::INTERNAL_SERVER_ERROR, message),
        }
    }
}

/// State shared by every request, and by the application commands that drive pairing and sharing.
pub struct Shared {
    pub host: Box<dyn Host>,
    activities: LiveActivities,
    pub token: PairingToken,
    pub requests: PairingRequests,
    pub limiter: FailureLimiter,
    pub outbox: Outbox,
    pub approval_timeout: Duration,
    /// Phones that are sending a file right now. A phone sends one file at a time.
    uploading: Mutex<HashSet<String>>,
}

impl Shared {
    pub fn new(host: Box<dyn Host>, activities: LiveActivities) -> Self {
        Self {
            host,
            activities,
            token: PairingToken::default(),
            requests: PairingRequests::default(),
            limiter: FailureLimiter::default(),
            outbox: Outbox::default(),
            approval_timeout: APPROVAL_TIMEOUT,
            uploading: Mutex::new(HashSet::new()),
        }
    }
}

/// Holds a phone's upload slot, and gives it back when the upload ends, however it ends.
struct UploadSlot<'a> {
    shared: &'a Shared,
    device_id: String,
}

impl<'a> UploadSlot<'a> {
    fn claim(shared: &'a Shared, device_id: &str) -> Option<Self> {
        let mut uploading = shared.uploading.lock().unwrap_or_else(|e| e.into_inner());
        uploading.insert(device_id.to_string()).then(|| Self { shared, device_id: device_id.to_string() })
    }
}

impl Drop for UploadSlot<'_> {
    fn drop(&mut self) {
        self.shared.uploading.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.device_id);
    }
}

pub struct ApiError(StatusCode, String);

impl ApiError {
    fn new(status: StatusCode, message: &str) -> Self {
        Self(status, message.to_string())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

pub fn router(shared: Arc<Shared>) -> Router {
    let protected = Router::new()
        .route("/v1/files", post(upload))
        .route("/v1/outbox", get(list_outbox))
        .route("/v1/outbox/{id}", get(download).delete(finish_download))
        .route("/v1/status", get(status))
        .route("/v1/deck", get(deck))
        .route("/v1/deck/{id}", post(press))
        .route("/v1/clipboard", get(read_clipboard).post(write_clipboard))
        .layer(middleware::from_fn_with_state(shared.clone(), authenticate));
    Router::new()
        .route("/v1/ping", get(ping))
        .route("/v1/pair", post(pair))
        .merge(protected)
        .layer(middleware::from_fn(local_only))
        .with_state(shared)
}

/// Private, link-local and loopback addresses only. The phone link never answers the internet.
pub fn is_local_address(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_loopback() || ip.is_private() || ip.is_link_local(),
        IpAddr::V6(ip) => match ip.to_ipv4_mapped() {
            Some(mapped) => is_local_address(IpAddr::V4(mapped)),
            None => {
                let first = ip.segments()[0];
                ip.is_loopback() || (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80
            }
        },
    }
}

fn peer_ip(request: &Request) -> Option<IpAddr> {
    request.extensions().get::<ConnectInfo<SocketAddr>>().map(|info| info.0.ip())
}

async fn local_only(request: Request, next: Next) -> Response {
    if peer_ip(&request).is_some_and(is_local_address) {
        next.run(request).await
    } else {
        ApiError::new(StatusCode::FORBIDDEN, "Only the local network is allowed.").into_response()
    }
}

async fn authenticate(State(shared): State<Arc<Shared>>, mut request: Request, next: Next) -> Response {
    let Some(ip) = peer_ip(&request) else {
        return ApiError::new(StatusCode::FORBIDDEN, "Unknown origin.").into_response();
    };
    let now = Instant::now();
    if shared.limiter.is_blocked(ip, now) {
        return ApiError::new(StatusCode::TOO_MANY_REQUESTS, "Too many failed attempts. Try again in a minute.")
            .into_response();
    }
    let key = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    match key.and_then(|key| shared.host.authenticate(key)) {
        Some(device) => {
            shared.limiter.record_success(ip);
            request.extensions_mut().insert(device);
            next.run(request).await
        }
        None => {
            shared.limiter.record_failure(ip, now);
            ApiError::new(StatusCode::UNAUTHORIZED, "Unknown or revoked device key.").into_response()
        }
    }
}

async fn ping(State(shared): State<Arc<Shared>>) -> Json<Value> {
    Json(json!({ "app": "katadacho", "protocol": PROTOCOL_VERSION, "id": shared.host.pc_id() }))
}

#[derive(Deserialize)]
struct PairRequest {
    token: String,
    #[serde(rename = "deviceId")]
    device_id: String,
    name: String,
}

fn clean_device_name(raw: &str) -> String {
    let cleaned: String = raw.chars().filter(|c| !c.is_control()).take(MAX_DEVICE_NAME_CHARS).collect();
    let cleaned = cleaned.trim();
    if cleaned.is_empty() { "Phone".to_string() } else { cleaned.to_string() }
}

fn is_valid_device_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_DEVICE_ID_CHARS
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

async fn pair(
    State(shared): State<Arc<Shared>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Json(request): Json<PairRequest>,
) -> Result<Json<Value>, ApiError> {
    let now = Instant::now();
    if shared.limiter.is_blocked(peer.ip(), now) {
        return Err(ApiError::new(StatusCode::TOO_MANY_REQUESTS, "Too many failed attempts. Try again in a minute."));
    }
    if !is_valid_device_id(&request.device_id) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "The device id is not valid."));
    }
    if !shared.token.redeem(&request.token, now) {
        shared.limiter.record_failure(peer.ip(), now);
        return Err(ApiError::new(StatusCode::UNAUTHORIZED, "The pairing code is wrong or expired."));
    }
    if !shared.host.is_paired(&request.device_id) && shared.host.paired_count() >= MAX_DEVICES {
        return Err(ApiError::new(StatusCode::CONFLICT, "Too many phones are paired. Remove one on the PC first."));
    }

    let name = clean_device_name(&request.name);
    let (request_id, answer) = shared.requests.register();
    shared.host.ask_pairing(request_id, &name);
    let allowed = tokio::time::timeout(shared.approval_timeout, answer).await;
    shared.requests.forget(request_id);
    if !matches!(allowed, Ok(Ok(true))) {
        return Err(ApiError::new(StatusCode::FORBIDDEN, "Pairing was refused on the PC."));
    }

    let key = new_secret();
    shared
        .host
        .save_device(&request.device_id, &name, &hash_key(&key))
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot save the phone."))?;
    Ok(Json(json!({ "deviceKey": key, "pcId": shared.host.pc_id(), "pcName": shared.host.pc_name() })))
}

async fn list_outbox(State(shared): State<Arc<Shared>>, Extension(device): Extension<Device>) -> Json<Vec<OutboxItem>> {
    Json(shared.outbox.list_for(&device.id))
}

/// What the PC is busy with, for the phone to show. Read only.
async fn status(State(shared): State<Arc<Shared>>) -> Json<Value> {
    let reader = shared.clone();
    let system = tokio::task::spawn_blocking(move || reader.host.system_stats()).await.ok().flatten();
    Json(json!({ "t3code": shared.host.t3code().await, "activities": shared.activities.snapshot(), "system": system }))
}

async fn deck(State(shared): State<Arc<Shared>>) -> Result<Json<Value>, ApiError> {
    let buttons = shared.host.deck().await.ok_or(DeckError::Off)?;
    Ok(Json(json!({ "buttons": buttons })))
}

async fn press(State(shared): State<Arc<Shared>>, Path(id): Path<String>) -> Result<StatusCode, ApiError> {
    shared.host.press(id).await?;
    Ok(StatusCode::NO_CONTENT)
}

fn clipboard_off() -> ApiError {
    ApiError::new(StatusCode::FORBIDDEN, "Clipboard sharing is turned off on the PC.")
}

async fn read_clipboard(State(shared): State<Arc<Shared>>) -> Result<Json<Value>, ApiError> {
    if !shared.host.clipboard_shared() {
        return Err(clipboard_off());
    }
    let reader = shared.clone();
    let text = tokio::task::spawn_blocking(move || reader.host.clipboard_text()).await.ok().flatten();
    Ok(Json(json!({ "text": text })))
}

#[derive(Deserialize)]
struct ClipboardBody {
    text: String,
}

async fn write_clipboard(State(shared): State<Arc<Shared>>, body: Bytes) -> Result<StatusCode, ApiError> {
    if !shared.host.clipboard_shared() {
        return Err(clipboard_off());
    }
    if body.len() > MAX_CLIPBOARD_BYTES {
        return Err(ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "This text is too long for the clipboard."));
    }
    let ClipboardBody { text } = serde_json::from_slice(&body)
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "Send the text as JSON: { \"text\": \"...\" }."))?;
    let writer = shared.clone();
    tokio::task::spawn_blocking(move || writer.host.set_clipboard_text(&text))
        .await
        .map_err(|error| error.to_string())
        .and_then(|result| result)
        .map_err(|message| ApiError(StatusCode::INTERNAL_SERVER_ERROR, message))?;
    Ok(StatusCode::NO_CONTENT)
}

/// Saves the body of the request as a file, as it arrives. It is never held in memory as a whole.
async fn upload(
    State(shared): State<Arc<Shared>>,
    Extension(device): Extension<Device>,
    request: Request,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let declared = request
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .ok_or_else(|| ApiError::new(StatusCode::LENGTH_REQUIRED, "Content-Length is required."))?;
    if declared > shared.host.max_file_bytes() {
        return Err(ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "The file is larger than the allowed size."));
    }
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .map(files::percent_decode)
        .unwrap_or_default();

    let _slot = UploadSlot::claim(&shared, &device.id)
        .ok_or_else(|| ApiError::new(StatusCode::CONFLICT, "Another upload from this phone is still running."))?;
    let (path, file) = files::create_unique(&shared.host.inbox_dir(), &name)
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot create the file on the PC."))?;

    let mut file = tokio::fs::File::from_std(file);
    let mut stream = request.into_body().into_data_stream();
    let activity = shared.activities.begin(Kind::Receive, Some(declared));
    let mut written = 0u64;
    let outcome: Result<(), ApiError> = async {
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "The upload was interrupted."))?;
            written += chunk.len() as u64;
            if written > declared {
                return Err(ApiError::new(StatusCode::BAD_REQUEST, "The body is longer than Content-Length."));
            }
            file.write_all(&chunk)
                .await
                .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot write the file on the PC."))?;
            activity.progress(written, Some(declared));
        }
        file.flush()
            .await
            .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot write the file on the PC."))?;
        if written != declared {
            return Err(ApiError::new(StatusCode::BAD_REQUEST, "The file is incomplete."));
        }
        Ok(())
    }
    .await;
    drop(file);
    if let Err(error) = outcome {
        // Never leave half a file behind.
        let _ = tokio::fs::remove_file(&path).await;
        return Err(error);
    }

    let saved = path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
    shared.host.file_received(&device, &saved, written);
    Ok((StatusCode::CREATED, Json(json!({ "name": saved, "size": written }))))
}

/// Reads a `Range` header. `Ok(None)` means send everything, `Ok(Some((start, length)))` a part, and
/// `Err` a range that cannot be satisfied. Only a single range is supported.
fn parse_range(header: Option<&str>, size: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some(header) = header else { return Ok(None) };
    let Some(spec) = header.strip_prefix("bytes=") else { return Ok(None) };
    if spec.contains(',') {
        return Ok(None);
    }
    let (first, last) = spec.split_once('-').ok_or(())?;
    let range = match (first.trim(), last.trim()) {
        // `-500`: the last 500 bytes.
        ("", suffix) => {
            let suffix: u64 = suffix.parse().map_err(|_| ())?;
            if suffix == 0 || size == 0 {
                return Err(());
            }
            let length = suffix.min(size);
            (size - length, length)
        }
        (start, "") => {
            let start: u64 = start.parse().map_err(|_| ())?;
            if start >= size {
                return Err(());
            }
            (start, size - start)
        }
        (start, end) => {
            let (start, end): (u64, u64) = (start.parse().map_err(|_| ())?, end.parse().map_err(|_| ())?);
            if start > end || start >= size {
                return Err(());
            }
            (start, end.min(size - 1) - start + 1)
        }
    };
    Ok(Some(range))
}

async fn download(
    State(shared): State<Arc<Shared>>,
    Extension(device): Extension<Device>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let item = shared
        .outbox
        .get_for(&id, &device.id)
        .ok_or_else(|| ApiError::new(StatusCode::NOT_FOUND, "No such file for this phone."))?;
    let mut file = tokio::fs::File::open(&item.path)
        .await
        .map_err(|_| ApiError::new(StatusCode::NOT_FOUND, "The file is no longer on the PC."))?;
    let size = file
        .metadata()
        .await
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot read the file."))?
        .len();

    let range = headers.get(header::RANGE).and_then(|value| value.to_str().ok());
    let part = parse_range(range, size).map_err(|_| {
        ApiError::new(StatusCode::RANGE_NOT_SATISFIABLE, "The requested range is outside the file.")
    })?;
    let (start, length) = part.unwrap_or((0, size));
    file.seek(SeekFrom::Start(start))
        .await
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot read the file."))?;

    // Measure the requested range only. A resumed download can start at any offset.
    let activity = shared.activities.begin(Kind::Send, Some(length));
    let stream = futures_util::stream::unfold((file, length, activity), move |(mut file, remaining, activity)| async move {
        if remaining == 0 {
            return None;
        }
        let mut buffer = vec![0u8; remaining.min(64 * 1024) as usize];
        match file.read(&mut buffer).await {
            Ok(0) => None,
            Ok(read) => {
                buffer.truncate(read);
                let left = remaining - read as u64;
                activity.progress(length - left, Some(length));
                Some((Ok::<Bytes, std::io::Error>(Bytes::from(buffer)), (file, left, activity)))
            }
            Err(error) => Some((Err(error), (file, 0, activity))),
        }
    });

    let mut response = Response::builder()
        .status(if part.is_some() { StatusCode::PARTIAL_CONTENT } else { StatusCode::OK })
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(header::CONTENT_LENGTH, length)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename*=UTF-8''{}", files::percent_encode(&item.name)),
        );
    if part.is_some() && length > 0 {
        response = response.header(header::CONTENT_RANGE, format!("bytes {start}-{}/{size}", start + length - 1));
    }
    response
        .body(Body::from_stream(stream))
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "Cannot build the response."))
}

/// The phone has the file: it leaves this phone's list.
async fn finish_download(
    State(shared): State<Arc<Shared>>,
    Extension(device): Extension<Device>,
    Path(id): Path<String>,
) -> StatusCode {
    if shared.outbox.mark_delivered(&id, &device.id) { StatusCode::NO_CONTENT } else { StatusCode::NOT_FOUND }
}

#[cfg(test)]
mod tests {
    use std::future::Future;
    use std::sync::Mutex;

    use super::*;

    struct FakeHost {
        devices: Mutex<Vec<(String, String, String)>>,
        inbox: PathBuf,
        max_bytes: u64,
        received: Arc<Mutex<Vec<(String, String, u64)>>>,
        deck_on: bool,
        pressed: Arc<Mutex<Vec<String>>>,
        clipboard_on: bool,
        clipboard: Arc<Mutex<Option<String>>>,
    }

    impl Default for FakeHost {
        fn default() -> Self {
            static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            let inbox = std::env::temp_dir().join(format!("katadacho-server-{}-{number}", std::process::id()));
            let _ = std::fs::remove_dir_all(&inbox);
            Self {
                devices: Mutex::new(Vec::new()),
                inbox,
                max_bytes: 1 << 20,
                received: Arc::new(Mutex::new(Vec::new())),
                deck_on: false,
                pressed: Arc::new(Mutex::new(Vec::new())),
                clipboard_on: false,
                clipboard: Arc::new(Mutex::new(None)),
            }
        }
    }

    impl Host for FakeHost {
        fn max_file_bytes(&self) -> u64 {
            self.max_bytes
        }
        fn inbox_dir(&self) -> PathBuf {
            self.inbox.clone()
        }
        fn file_received(&self, device: &Device, name: &str, size: u64) {
            self.received.lock().unwrap().push((device.id.clone(), name.to_string(), size));
        }
        fn pc_id(&self) -> String {
            "pc-1".into()
        }
        fn pc_name(&self) -> String {
            "Test PC".into()
        }
        fn t3code(&self) -> BoxFuture<'static, Value> {
            Box::pin(async { json!({ "state": "absent" }) })
        }
        fn system_stats(&self) -> Option<Value> {
            Some(json!({ "cpu": { "usage": 12.5 } }))
        }
        fn clipboard_shared(&self) -> bool {
            self.clipboard_on
        }
        fn clipboard_text(&self) -> Option<String> {
            self.clipboard.lock().unwrap().clone()
        }
        fn set_clipboard_text(&self, text: &str) -> Result<(), String> {
            *self.clipboard.lock().unwrap() = Some(text.to_string());
            Ok(())
        }
        fn deck(&self) -> BoxFuture<'static, Option<Value>> {
            let on = self.deck_on;
            Box::pin(async move { on.then(|| json!([{ "id": "media.toggle", "label": "Play / pause", "kind": "action" }])) })
        }
        fn press(&self, id: String) -> BoxFuture<'static, Result<(), DeckError>> {
            let (on, pressed) = (self.deck_on, self.pressed.clone());
            Box::pin(async move {
                match (on, id.as_str()) {
                    (false, _) => Err(DeckError::Off),
                    (true, "media.toggle") => {
                        pressed.lock().unwrap().push(id);
                        Ok(())
                    }
                    _ => Err(DeckError::Unknown),
                }
            })
        }
        fn authenticate(&self, key: &str) -> Option<Device> {
            let hash = hash_key(key);
            let devices = self.devices.lock().unwrap();
            devices.iter().find(|(_, _, stored)| *stored == hash).map(|(id, name, _)| Device {
                id: id.clone(),
                name: name.clone(),
                paired_at_ms: 0,
                last_seen_ms: None,
            })
        }
        fn is_paired(&self, device_id: &str) -> bool {
            self.devices.lock().unwrap().iter().any(|(id, _, _)| id == device_id)
        }
        fn paired_count(&self) -> usize {
            self.devices.lock().unwrap().len()
        }
        fn save_device(&self, device_id: &str, name: &str, key_hash: &str) -> Result<(), String> {
            let mut devices = self.devices.lock().unwrap();
            devices.retain(|(id, _, _)| id != device_id);
            devices.push((device_id.into(), name.into(), key_hash.into()));
            Ok(())
        }
        fn ask_pairing(&self, _request_id: u64, _device_name: &str) {}
    }

    struct Running {
        shared: Arc<Shared>,
        base: String,
        client: reqwest::Client,
    }

    fn run<F: Future>(future: F) -> F::Output {
        tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap().block_on(future)
    }

    async fn start(host: FakeHost, approval_timeout: Duration) -> Running {
        let mut shared = Shared::new(Box::new(host), LiveActivities::default());
        shared.approval_timeout = approval_timeout;
        let shared = Arc::new(shared);
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let app = router(shared.clone()).into_make_service_with_connect_info::<SocketAddr>();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        Running {
            shared,
            base: format!("http://{address}"),
            client: reqwest::Client::builder().no_proxy().build().unwrap(),
        }
    }

    impl Running {
        async fn get(&self, path: &str, key: Option<&str>) -> (u16, String) {
            let mut request = self.client.get(format!("{}{path}", self.base));
            if let Some(key) = key {
                request = request.header("Authorization", format!("Bearer {key}"));
            }
            let response = request.send().await.unwrap();
            (response.status().as_u16(), response.text().await.unwrap())
        }

        async fn pair(&self, token: &str, device_id: &str, name: &str) -> (u16, String) {
            let body = json!({ "token": token, "deviceId": device_id, "name": name }).to_string();
            let response = self
                .client
                .post(format!("{}/v1/pair", self.base))
                .header("Content-Type", "application/json")
                .body(body)
                .send()
                .await
                .unwrap();
            (response.status().as_u16(), response.text().await.unwrap())
        }

        /// Sends a file as a phone would. `name` is sent in `X-File-Name` when given.
        async fn upload(&self, key: &str, name: Option<&str>, content: Vec<u8>) -> (u16, String) {
            let mut request = self
                .client
                .post(format!("{}/v1/files", self.base))
                .header("Authorization", format!("Bearer {key}"))
                .body(content);
            if let Some(name) = name {
                request = request.header("X-File-Name", name);
            }
            let response = request.send().await.unwrap();
            (response.status().as_u16(), response.text().await.unwrap())
        }

        async fn download(&self, path: &str, key: &str, range: Option<&str>) -> (u16, HeaderMap, Vec<u8>) {
            let mut request =
                self.client.get(format!("{}{path}", self.base)).header("Authorization", format!("Bearer {key}"));
            if let Some(range) = range {
                request = request.header("Range", range);
            }
            let response = request.send().await.unwrap();
            let (status, headers) = (response.status().as_u16(), response.headers().clone());
            (status, headers, response.bytes().await.unwrap().to_vec())
        }

        async fn delete(&self, path: &str, key: &str) -> u16 {
            let response = self
                .client
                .delete(format!("{}{path}", self.base))
                .header("Authorization", format!("Bearer {key}"))
                .send()
                .await
                .unwrap();
            response.status().as_u16()
        }

        async fn send_json(&self, path: &str, key: &str, body: &str) -> u16 {
            let request = self
                .client
                .post(format!("{}{path}", self.base))
                .header("Authorization", format!("Bearer {key}"))
                .header("Content-Type", "application/json")
                .body(body.to_string());
            request.send().await.unwrap().status().as_u16()
        }

        async fn post(&self, path: &str, key: &str) -> u16 {
            let request = self.client.post(format!("{}{path}", self.base)).header("Authorization", format!("Bearer {key}"));
            request.send().await.unwrap().status().as_u16()
        }

        /// Pairs a phone the quick way and returns its key.
        async fn paired(&self, device_id: &str) -> String {
            let token = self.shared.token.issue(Instant::now());
            let answer = self.answer_next(true);
            let (status, body) = self.pair(&token, device_id, "Phone").await;
            answer.await.unwrap();
            assert_eq!(status, 200, "{body}");
            key_of(&body)
        }

        /// Answers the next pairing request, as the user would in the island.
        fn answer_next(&self, allow: bool) -> tokio::task::JoinHandle<()> {
            let shared = self.shared.clone();
            tokio::spawn(async move {
                for _ in 0..200 {
                    if (1..=10).any(|id| shared.requests.answer(id, allow)) {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            })
        }
    }

    fn key_of(body: &str) -> String {
        serde_json::from_str::<Value>(body).unwrap()["deviceKey"].as_str().unwrap().to_string()
    }

    #[test]
    fn ping_answers_without_a_key() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let (status, body) = server.get("/v1/ping", None).await;
            assert_eq!(status, 200);
            let json: Value = serde_json::from_str(&body).unwrap();
            assert_eq!(json["app"], "katadacho");
            assert_eq!(json["protocol"], 1);
            assert_eq!(json["id"], "pc-1");
        });
    }

    #[test]
    fn protected_routes_need_a_valid_key() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            assert_eq!(server.get("/v1/outbox", None).await.0, 401);
            assert_eq!(server.get("/v1/outbox", Some("nope")).await.0, 401);
            assert_eq!(server.get("/v1/status", None).await.0, 401);
        });
    }

    #[test]
    fn the_clipboard_is_shared_only_once_turned_on() {
        run(async {
            let off = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = off.paired("phone-1").await;
            assert_eq!(off.get("/v1/clipboard", Some(&key)).await.0, 403);
            assert_eq!(off.send_json("/v1/clipboard", &key, r#"{"text":"hi"}"#).await, 403);

            let on = start(FakeHost { clipboard_on: true, ..FakeHost::default() }, Duration::from_secs(5)).await;
            let key = on.paired("phone-1").await;
            assert_eq!(on.get("/v1/clipboard", Some(&key)).await.1, r#"{"text":null}"#);
            assert_eq!(on.send_json("/v1/clipboard", &key, r#"{"text":"from the phone"}"#).await, 204);
            assert_eq!(on.get("/v1/clipboard", Some(&key)).await.1, r#"{"text":"from the phone"}"#);
            assert_eq!(on.send_json("/v1/clipboard", &key, "not json").await, 400);
            let long = format!(r#"{{"text":"{}"}}"#, "a".repeat(MAX_CLIPBOARD_BYTES));
            assert_eq!(on.send_json("/v1/clipboard", &key, &long).await, 413);
        });
    }

    #[test]
    fn the_deck_works_only_once_turned_on() {
        run(async {
            let off = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = off.paired("phone-1").await;
            assert_eq!(off.get("/v1/deck", Some(&key)).await.0, 403);
            assert_eq!(off.post("/v1/deck/media.toggle", &key).await, 403);

            let host = FakeHost { deck_on: true, ..FakeHost::default() };
            let pressed = host.pressed.clone();
            let on = start(host, Duration::from_secs(5)).await;
            let key = on.paired("phone-1").await;
            assert_eq!(on.post("/v1/deck/media.toggle", "nope").await, 401);
            let (status, body) = on.get("/v1/deck", Some(&key)).await;
            assert_eq!(status, 200, "{body}");
            assert_eq!(serde_json::from_str::<Value>(&body).unwrap()["buttons"][0]["id"], "media.toggle");
            assert_eq!(on.post("/v1/deck/media.toggle", &key).await, 204);
            assert_eq!(on.post("/v1/deck/app.7", &key).await, 404);
            assert_eq!(*pressed.lock().unwrap(), ["media.toggle"]);
        });
    }

    #[test]
    fn a_paired_phone_reads_what_the_pc_is_busy_with() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let _build = server.shared.activities.begin(Kind::Send, Some(10));
            let (status, body) = server.get("/v1/status", Some(&key)).await;
            assert_eq!(status, 200, "{body}");
            let body: Value = serde_json::from_str(&body).unwrap();
            assert_eq!(body["t3code"]["state"], "absent");
            assert_eq!(body["activities"][0]["kind"], "send");
            assert_eq!(body["activities"][0]["total"], 10);
            assert_eq!(body["system"]["cpu"]["usage"], 12.5);
        });
    }

    #[test]
    fn repeated_wrong_keys_get_blocked() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            for _ in 0..5 {
                assert_eq!(server.get("/v1/outbox", Some("guess")).await.0, 401);
            }
            assert_eq!(server.get("/v1/outbox", Some("guess")).await.0, 429);
        });
    }

    #[test]
    fn a_phone_pairs_after_the_user_allows_it() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            let answer = server.answer_next(true);
            let (status, body) = server.pair(&token, "phone-1", "Pixel 8").await;
            answer.await.unwrap();
            assert_eq!(status, 200, "{body}");
            let json: Value = serde_json::from_str(&body).unwrap();
            assert_eq!(json["pcId"], "pc-1");
            assert_eq!(json["pcName"], "Test PC");

            // The key it got now opens the protected routes.
            let (status, body) = server.get("/v1/outbox", Some(&key_of(&body))).await;
            assert_eq!((status, body.as_str()), (200, "[]"));
        });
    }

    #[test]
    fn a_refused_phone_gets_no_key() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            let answer = server.answer_next(false);
            let (status, body) = server.pair(&token, "phone-1", "Pixel 8").await;
            answer.await.unwrap();
            assert_eq!(status, 403);
            assert!(!body.contains("deviceKey"));
            assert_eq!(server.shared.host.paired_count(), 0);
        });
    }

    #[test]
    fn nobody_answering_counts_as_a_refusal() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_millis(150)).await;
            let token = server.shared.token.issue(Instant::now());
            let (status, _) = server.pair(&token, "phone-1", "Pixel 8").await;
            assert_eq!(status, 403);
            assert!(!server.shared.requests.is_waiting());
            assert_eq!(server.shared.host.paired_count(), 0);
        });
    }

    #[test]
    fn a_pairing_code_works_once() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            let answer = server.answer_next(true);
            assert_eq!(server.pair(&token, "phone-1", "Pixel 8").await.0, 200);
            answer.await.unwrap();
            assert_eq!(server.pair(&token, "phone-2", "Other").await.0, 401);
        });
    }

    #[test]
    fn a_wrong_pairing_code_is_refused() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            server.shared.token.issue(Instant::now());
            assert_eq!(server.pair("wrong", "phone-1", "Pixel 8").await.0, 401);
        });
    }

    #[test]
    fn a_bad_device_id_is_refused_before_anything_else() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            assert_eq!(server.pair(&token, "../etc", "Pixel 8").await.0, 400);
            assert_eq!(server.pair(&token, "", "Pixel 8").await.0, 400);
            // The code was not spent by those attempts.
            let answer = server.answer_next(true);
            assert_eq!(server.pair(&token, "phone-1", "Pixel 8").await.0, 200);
            answer.await.unwrap();
        });
    }

    #[test]
    fn no_more_than_four_phones_can_be_paired() {
        run(async {
            let host = FakeHost::default();
            for number in 0..MAX_DEVICES {
                host.save_device(&format!("phone-{number}"), "Old", &hash_key(&format!("key-{number}"))).unwrap();
            }
            let server = start(host, Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            assert_eq!(server.pair(&token, "phone-new", "New").await.0, 409);
        });
    }

    #[test]
    fn a_paired_phone_can_pair_again_when_full() {
        run(async {
            let host = FakeHost::default();
            for number in 0..MAX_DEVICES {
                host.save_device(&format!("phone-{number}"), "Old", &hash_key(&format!("key-{number}"))).unwrap();
            }
            let server = start(host, Duration::from_secs(5)).await;
            let token = server.shared.token.issue(Instant::now());
            let answer = server.answer_next(true);
            assert_eq!(server.pair(&token, "phone-0", "Renamed").await.0, 200);
            answer.await.unwrap();
        });
    }

    #[test]
    fn an_uploaded_file_is_saved_and_announced() {
        run(async {
            let host = FakeHost::default();
            let (inbox, received) = (host.inbox.clone(), host.received.clone());
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            let (status, body) = server.upload(&key, Some("holiday.txt"), b"sunny".to_vec()).await;
            assert_eq!(status, 201, "{body}");
            let json: Value = serde_json::from_str(&body).unwrap();
            assert_eq!((json["name"].as_str(), json["size"].as_u64()), (Some("holiday.txt"), Some(5)));
            assert_eq!(std::fs::read(inbox.join("holiday.txt")).unwrap(), b"sunny");
            assert_eq!(*received.lock().unwrap(), vec![("phone-1".to_string(), "holiday.txt".to_string(), 5)]);
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn an_uploaded_name_cannot_leave_the_folder() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            let (status, _) = server.upload(&key, Some("..%2F..%2Fevil.txt"), b"x".to_vec()).await;
            assert_eq!(status, 201);
            assert!(inbox.join("evil.txt").exists());
            assert!(!inbox.parent().unwrap().join("evil.txt").exists());
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn unicode_names_and_missing_names_are_handled() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            server.upload(&key, Some("caf%C3%A9%20noir.png"), b"1".to_vec()).await;
            server.upload(&key, None, b"2".to_vec()).await;
            assert!(inbox.join("café noir.png").exists());
            assert!(inbox.join("file").exists());
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn two_uploads_with_the_same_name_do_not_overwrite_each_other() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            server.upload(&key, Some("a.txt"), b"first".to_vec()).await;
            let (_, body) = server.upload(&key, Some("a.txt"), b"second".to_vec()).await;
            assert!(body.contains("a (2).txt"));
            assert_eq!(std::fs::read(inbox.join("a.txt")).unwrap(), b"first");
            assert_eq!(std::fs::read(inbox.join("a (2).txt")).unwrap(), b"second");
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn a_file_over_the_limit_is_refused_and_not_created() {
        run(async {
            let mut host = FakeHost::default();
            host.max_bytes = 10;
            let (inbox, received) = (host.inbox.clone(), host.received.clone());
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            let (status, _) = server.upload(&key, Some("big.bin"), vec![0u8; 11]).await;
            assert_eq!(status, 413);
            assert!(!inbox.join("big.bin").exists());
            assert!(received.lock().unwrap().is_empty());
            // A file exactly at the limit is fine.
            assert_eq!(server.upload(&key, Some("ok.bin"), vec![0u8; 10]).await.0, 201);
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn an_upload_needs_a_content_length() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;

            // A streamed body has no length known in advance, so it is sent in chunks.
            let chunks = futures_util::stream::iter(vec![Ok::<_, std::io::Error>(Bytes::from_static(b"abc"))]);
            let response = server
                .client
                .post(format!("{}/v1/files", server.base))
                .header("Authorization", format!("Bearer {key}"))
                .body(reqwest::Body::wrap_stream(chunks))
                .send()
                .await
                .unwrap();
            assert_eq!(response.status().as_u16(), 411);
            assert!(!inbox.exists() || std::fs::read_dir(&inbox).unwrap().next().is_none());
            let _ = std::fs::remove_dir_all(inbox);
        });
    }

    #[test]
    fn an_upload_without_a_key_saves_nothing() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;

            let (status, _) = server.upload("not-a-key", Some("a.txt"), b"x".to_vec()).await;
            assert_eq!(status, 401);
            assert!(!inbox.exists());
        });
    }

    #[test]
    fn a_phone_downloads_a_file_shared_with_it() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let path = std::env::temp_dir().join(format!("katadacho-share-{}.txt", std::process::id()));
            std::fs::write(&path, b"0123456789").unwrap();
            let item = server.shared.outbox.add(path.clone(), None, 5).unwrap();

            let (_, listing) = server.get("/v1/outbox", Some(&key)).await;
            let listed: Value = serde_json::from_str(&listing).unwrap();
            assert_eq!(listed[0]["id"], item.id.as_str());
            assert_eq!(listed[0]["size"], 10);

            let (status, headers, content) = server.download(&format!("/v1/outbox/{}", item.id), &key, None).await;
            assert_eq!((status, content.as_slice()), (200, b"0123456789".as_slice()));
            assert_eq!(headers["content-length"], "10");
            assert_eq!(headers["accept-ranges"], "bytes");
            assert!(headers["content-disposition"].to_str().unwrap().starts_with("attachment; filename*=UTF-8''"));
            let _ = std::fs::remove_file(path);
        });
    }

    #[test]
    fn a_download_can_resume_with_a_range() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let path = std::env::temp_dir().join(format!("katadacho-range-{}.txt", std::process::id()));
            std::fs::write(&path, b"0123456789").unwrap();
            let item = server.shared.outbox.add(path.clone(), None, 5).unwrap();
            let url = format!("/v1/outbox/{}", item.id);

            let (status, headers, content) = server.download(&url, &key, Some("bytes=4-")).await;
            assert_eq!((status, content.as_slice()), (206, b"456789".as_slice()));
            assert_eq!(headers["content-range"], "bytes 4-9/10");
            let (status, _, content) = server.download(&url, &key, Some("bytes=2-4")).await;
            assert_eq!((status, content.as_slice()), (206, b"234".as_slice()));
            let (_, _, content) = server.download(&url, &key, Some("bytes=-3")).await;
            assert_eq!(content, b"789");
            assert_eq!(server.download(&url, &key, Some("bytes=10-")).await.0, 416);
            let _ = std::fs::remove_file(path);
        });
    }

    #[test]
    fn live_progress_ends_if_a_resumed_download_is_interrupted() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let device = server.shared.host.authenticate(&key).unwrap();
            let path = std::env::temp_dir().join(format!("katadacho-progress-{}.bin", std::process::id()));
            std::fs::write(&path, vec![0u8; 200_000]).unwrap();
            let item = server.shared.outbox.add(path.clone(), None, 5).unwrap();
            let mut headers = HeaderMap::new();
            headers.insert(header::RANGE, "bytes=50000-".parse().unwrap());
            let response = download(State(server.shared.clone()), Extension(device), Path(item.id), headers)
                .await
                .unwrap_or_else(|_| panic!("the range should be readable"));
            let mut stream = response.into_body().into_data_stream();
            let first = stream.next().await.unwrap().unwrap();
            assert_eq!(server.shared.activities.transfers(), [(Kind::Send, Some(first.len() as u64), Some(150_000))]);
            drop(stream);
            assert!(server.shared.activities.transfers().is_empty());
            let _ = std::fs::remove_file(path);
        });
    }

    #[test]
    fn a_short_upload_leaves_no_live_progress() {
        run(async {
            let host = FakeHost::default();
            let inbox = host.inbox.clone();
            let server = start(host, Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let device = server.shared.host.authenticate(&key).unwrap();
            let request = Request::builder()
                .header(header::CONTENT_LENGTH, "10")
                .header("X-File-Name", "short.txt")
                .body(Body::from("first"))
                .unwrap();
            let error = upload(State(server.shared.clone()), Extension(device), request).await.unwrap_err();
            assert_eq!(error.0, StatusCode::BAD_REQUEST);
            assert!(server.shared.activities.transfers().is_empty());
            assert!(!inbox.join("short.txt").exists());
            let _ = std::fs::remove_dir(inbox);
        });
    }

    #[test]
    fn a_phone_cannot_download_a_file_meant_for_another() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let first = server.paired("phone-1").await;
            let second = server.paired("phone-2").await;
            let path = std::env::temp_dir().join(format!("katadacho-private-{}.txt", std::process::id()));
            std::fs::write(&path, b"secret").unwrap();
            let item = server.shared.outbox.add(path.clone(), Some("phone-1".into()), 5).unwrap();
            let url = format!("/v1/outbox/{}", item.id);

            assert_eq!(server.download(&url, &second, None).await.0, 404);
            assert_eq!(server.delete(&url, &second).await, 404);
            assert_eq!(server.download(&url, &first, None).await.0, 200);
            let _ = std::fs::remove_file(path);
        });
    }

    #[test]
    fn a_delivered_file_leaves_the_list() {
        run(async {
            let server = start(FakeHost::default(), Duration::from_secs(5)).await;
            let key = server.paired("phone-1").await;
            let path = std::env::temp_dir().join(format!("katadacho-done-{}.txt", std::process::id()));
            std::fs::write(&path, b"x").unwrap();
            let item = server.shared.outbox.add(path.clone(), None, 5).unwrap();
            let url = format!("/v1/outbox/{}", item.id);

            assert_eq!(server.delete(&url, &key).await, 204);
            assert_eq!(server.download(&url, &key, None).await.0, 404);
            assert_eq!(server.get("/v1/outbox", Some(&key)).await.1, "[]");
            assert_eq!(server.delete(&url, &key).await, 404);
            let _ = std::fs::remove_file(path);
        });
    }

    #[test]
    fn range_headers_are_read_correctly() {
        assert_eq!(parse_range(None, 10), Ok(None));
        assert_eq!(parse_range(Some("bytes=0-"), 10), Ok(Some((0, 10))));
        assert_eq!(parse_range(Some("bytes=3-5"), 10), Ok(Some((3, 3))));
        // An end past the file is cut to the file.
        assert_eq!(parse_range(Some("bytes=8-99"), 10), Ok(Some((8, 2))));
        assert_eq!(parse_range(Some("bytes=-4"), 10), Ok(Some((6, 4))));
        assert_eq!(parse_range(Some("bytes=-99"), 10), Ok(Some((0, 10))));
        // Several ranges are not supported: the whole file is sent.
        assert_eq!(parse_range(Some("bytes=0-1,4-5"), 10), Ok(None));
        for bad in ["bytes=10-", "bytes=5-2", "bytes=-0", "bytes=abc-", "bytes=1"] {
            assert_eq!(parse_range(Some(bad), 10), Err(()), "{bad}");
        }
        assert_eq!(parse_range(Some("bytes=0-"), 0), Err(()));
    }

    #[test]
    fn device_names_are_cleaned() {
        assert_eq!(clean_device_name("  Pixel 8\n\t "), "Pixel 8");
        assert_eq!(clean_device_name("\n"), "Phone");
        assert_eq!(clean_device_name(&"x".repeat(200)).chars().count(), MAX_DEVICE_NAME_CHARS);
    }

    #[test]
    fn only_local_addresses_are_allowed() {
        let local = ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.50", "169.254.3.4", "::1", "fe80::1", "fd12::5"];
        let remote = ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2001:4860:4860::8888"];
        for address in local {
            assert!(is_local_address(address.parse().unwrap()), "{address} should be local");
        }
        for address in remote {
            assert!(!is_local_address(address.parse().unwrap()), "{address} should not be local");
        }
        // An IPv4 address wrapped in IPv6 is judged as the IPv4 address.
        assert!(is_local_address("::ffff:192.168.1.5".parse().unwrap()));
        assert!(!is_local_address("::ffff:8.8.8.8".parse().unwrap()));
    }
}
