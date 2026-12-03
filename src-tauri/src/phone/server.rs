//! The HTTP side of the phone link, as described in `docs/phone-protocol.md`. It knows nothing about
//! Tauri: everything it needs from the application goes through the `Host` trait, so it can be tested
//! with plain HTTP requests. TLS is added around this router when the server is started.

use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, Request, State};
use axum::http::{header, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};

use super::devices::{hash_key, new_secret, Device, MAX_DEVICES};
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
}

/// State shared by every request, and by the application commands that drive pairing and sharing.
pub struct Shared {
    pub host: Box<dyn Host>,
    pub token: PairingToken,
    pub requests: PairingRequests,
    pub limiter: FailureLimiter,
    pub outbox: Outbox,
    pub approval_timeout: Duration,
}

impl Shared {
    pub fn new(host: Box<dyn Host>) -> Self {
        Self {
            host,
            token: PairingToken::default(),
            requests: PairingRequests::default(),
            limiter: FailureLimiter::default(),
            outbox: Outbox::default(),
            approval_timeout: APPROVAL_TIMEOUT,
        }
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
        .route("/v1/outbox", get(list_outbox))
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

#[cfg(test)]
mod tests {
    use std::future::Future;
    use std::sync::Mutex;

    use super::*;

    #[derive(Default)]
    struct FakeHost {
        devices: Mutex<Vec<(String, String, String)>>,
    }

    impl Host for FakeHost {
        fn pc_id(&self) -> String {
            "pc-1".into()
        }
        fn pc_name(&self) -> String {
            "Test PC".into()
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
        let mut shared = Shared::new(Box::new(host));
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

        /// Answers the next pairing request, as the user would in the island.
        fn answer_next(&self, allow: bool) -> tokio::task::JoinHandle<()> {
            let shared = self.shared.clone();
            tokio::spawn(async move {
                for _ in 0..200 {
                    if shared.requests.answer(1, allow) {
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
