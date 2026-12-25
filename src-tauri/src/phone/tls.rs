//! Wraps the phone router in TLS, using this PC's self-signed certificate, and picks the port.

use std::net::{SocketAddr, TcpListener};
use std::sync::Arc;

use axum_server::tls_rustls::RustlsConfig;
use axum_server::Handle;

use super::identity::Identity;
use super::server::{router, Shared};

/// Ports tried when the saved one is not free. Away from the common development ports.
pub const PORT_RANGE: std::ops::RangeInclusive<u16> = 47000..=47999;
const PORT_ATTEMPTS: usize = 30;

/// Opens the listening socket on every interface. The saved port is tried first so a phone that already
/// knows this PC keeps finding it, then random ports from the range.
pub fn bind(preferred: u16) -> Result<TcpListener, String> {
    let span = (PORT_RANGE.end() - PORT_RANGE.start() + 1) as u32;
    // 0 means no saved port. A saved port outside the range (an older version could pick any) is not
    // reused either, so the port stays where the firewall rule and the docs expect it.
    let mut candidates = Vec::with_capacity(PORT_ATTEMPTS + 1);
    if PORT_RANGE.contains(&preferred) {
        candidates.push(preferred);
    }
    for _ in 0..PORT_ATTEMPTS {
        let mut bytes = [0u8; 4];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        candidates.push(PORT_RANGE.start() + (u32::from_le_bytes(bytes) % span) as u16);
    }
    for port in candidates {
        if let Ok(listener) = TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], port))) {
            listener.set_nonblocking(true).map_err(|e| e.to_string())?;
            return Ok(listener);
        }
    }
    Err("No free port is available for the phone link.".to_string())
}

/// Serves the phone API over HTTPS until `handle` asks it to stop.
pub async fn serve(
    shared: Arc<Shared>,
    identity: &Identity,
    listener: TcpListener,
    handle: Handle<SocketAddr>,
) -> Result<(), String> {
    let config = RustlsConfig::from_pem(identity.cert_pem.clone().into_bytes(), identity.key_pem.clone().into_bytes())
        .await
        .map_err(|e| format!("Cannot use the certificate: {e}"))?;
    let app = router(shared).into_make_service_with_connect_info::<SocketAddr>();
    axum_server::from_tcp_rustls(listener, config)
        .map_err(|e| e.to_string())?
        .handle(handle)
        .serve(app)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::phone::devices::Device;
    use crate::phone::server::Host;

    struct NoHost;

    impl Host for NoHost {
        fn pc_id(&self) -> String {
            "pc-1".into()
        }
        fn pc_name(&self) -> String {
            "Test PC".into()
        }
        fn authenticate(&self, _key: &str) -> Option<Device> {
            None
        }
        fn is_paired(&self, _device_id: &str) -> bool {
            false
        }
        fn paired_count(&self) -> usize {
            0
        }
        fn save_device(&self, _device_id: &str, _name: &str, _key_hash: &str) -> Result<(), String> {
            Ok(())
        }
        fn ask_pairing(&self, _request_id: u64, _device_name: &str) {}
        fn max_file_bytes(&self) -> u64 {
            0
        }
        fn inbox_dir(&self) -> std::path::PathBuf {
            std::env::temp_dir()
        }
        fn file_received(&self, _device: &Device, _name: &str, _size: u64) {}
        fn t3code(&self) -> futures_util::future::BoxFuture<'static, serde_json::Value> {
            Box::pin(async { serde_json::Value::Null })
        }
        fn system_stats(&self) -> Option<serde_json::Value> {
            None
        }
        fn clipboard_shared(&self) -> bool {
            false
        }
        fn clipboard_text(&self) -> Option<String> {
            None
        }
        fn set_clipboard_text(&self, _text: &str) -> Result<(), String> {
            Ok(())
        }
        fn deck(&self) -> futures_util::future::BoxFuture<'static, Option<serde_json::Value>> {
            Box::pin(async { None })
        }
        fn press(&self, _id: String) -> futures_util::future::BoxFuture<'static, Result<(), super::super::server::DeckError>> {
            Box::pin(async { Err(super::super::server::DeckError::Off) })
        }
    }

    fn run<F: std::future::Future>(future: F) -> F::Output {
        tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap().block_on(future)
    }

    #[test]
    fn the_server_answers_over_tls_with_our_certificate() {
        let dir = std::env::temp_dir().join(format!("katadacho-tls-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let identity = Identity::load_or_create(&dir).unwrap();

        run(async {
            let listener = bind(0).unwrap();
            let port = listener.local_addr().unwrap().port();
            let handle = Handle::<SocketAddr>::new();
            let shared = Arc::new(Shared::new(Box::new(NoHost), Default::default()));
            let server = tokio::spawn({
                let (identity, handle) = (identity.clone(), handle.clone());
                async move { serve(shared, &identity, listener, handle).await }
            });

            // The certificate is self-signed, so it is not checked against authorities here. The real
            // phone checks its fingerprint instead.
            let client = reqwest::Client::builder().no_proxy().danger_accept_invalid_certs(true).build().unwrap();
            let response = client.get(format!("https://127.0.0.1:{port}/v1/ping")).send().await.unwrap();
            assert_eq!(response.status().as_u16(), 200);
            assert!(response.text().await.unwrap().contains("\"id\":\"pc-1\""));

            // Plain HTTP must not work on this port.
            let plain = client.get(format!("http://127.0.0.1:{port}/v1/ping")).send().await;
            assert!(plain.is_err() || !plain.unwrap().status().is_success());

            handle.graceful_shutdown(Some(Duration::from_secs(1)));
            assert!(server.await.unwrap().is_ok());
        });
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn no_saved_port_or_one_outside_the_range_gives_a_port_in_the_range() {
        for preferred in [0, 50594, 80] {
            let listener = bind(preferred).unwrap();
            assert!(PORT_RANGE.contains(&listener.local_addr().unwrap().port()), "{preferred}");
        }
    }

    #[test]
    fn a_taken_port_is_replaced_by_a_free_one() {
        let first = bind(47123).unwrap();
        let taken = first.local_addr().unwrap().port();
        let second = bind(taken).unwrap();
        assert_ne!(second.local_addr().unwrap().port(), taken);
        assert!(PORT_RANGE.contains(&second.local_addr().unwrap().port()) || taken == 47123);
    }
}
