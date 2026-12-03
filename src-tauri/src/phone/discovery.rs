//! Lets a phone on the same Wi-Fi find this PC without typing an address, by announcing the service
//! `_katadacho._tcp` with mDNS while the phone link is on. See `docs/phone-protocol.md`, Discovery.

use std::collections::HashMap;

use mdns_sd::{ServiceDaemon, ServiceInfo};

pub const SERVICE_TYPE: &str = "_katadacho._tcp.local.";
/// A DNS-SD instance name is limited to 63 bytes.
const MAX_INSTANCE_BYTES: usize = 60;
/// Characters of the certificate fingerprint announced: enough to recognise the PC, not the whole key.
const FINGERPRINT_PREFIX: usize = 16;

/// The PC name, cut so it fits in an instance name.
fn instance_name(pc_name: &str) -> String {
    let mut name = String::new();
    for character in pc_name.chars().filter(|c| !c.is_control()) {
        if name.len() + character.len_utf8() > MAX_INSTANCE_BYTES {
            break;
        }
        name.push(character);
    }
    let name = name.trim().to_string();
    if name.is_empty() { "Katadacho".to_string() } else { name }
}

/// A host name that is always valid: letters and digits from the PC id.
fn host_name(pc_id: &str) -> String {
    let short: String = pc_id.chars().filter(char::is_ascii_alphanumeric).take(8).collect::<String>().to_lowercase();
    format!("katadacho-{short}.local.")
}

pub fn service_info(pc_id: &str, pc_name: &str, port: u16, fingerprint: &str) -> Result<ServiceInfo, String> {
    let properties: HashMap<String, String> = HashMap::from([
        ("v".to_string(), "1".to_string()),
        ("id".to_string(), pc_id.to_string()),
        ("fp".to_string(), fingerprint.chars().take(FINGERPRINT_PREFIX).collect()),
    ]);
    // No address given: the library keeps them up to date with the network by itself.
    ServiceInfo::new(SERVICE_TYPE, &instance_name(pc_name), &host_name(pc_id), "", port, properties)
        .map(ServiceInfo::enable_addr_auto)
        .map_err(|e| format!("Cannot describe the service: {e}"))
}

/// The announcement, for as long as this value lives.
pub struct Announcement {
    daemon: ServiceDaemon,
}

impl Announcement {
    pub fn start(pc_id: &str, pc_name: &str, port: u16, fingerprint: &str) -> Result<Self, String> {
        let daemon = ServiceDaemon::new().map_err(|e| format!("Cannot start the announcement: {e}"))?;
        daemon
            .register(service_info(pc_id, pc_name, port, fingerprint)?)
            .map_err(|e| format!("Cannot announce this PC: {e}"))?;
        Ok(Self { daemon })
    }
}

impl Drop for Announcement {
    fn drop(&mut self) {
        let _ = self.daemon.shutdown();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_announcement_carries_the_id_and_a_fingerprint_prefix() {
        let info = service_info("pc-abc123", "Ryad PC", 47123, &"ab".repeat(32)).unwrap();
        assert_eq!(info.get_property_val_str("v"), Some("1"));
        assert_eq!(info.get_property_val_str("id"), Some("pc-abc123"));
        assert_eq!(info.get_property_val_str("fp"), Some("abababababababab"));
        assert_eq!(info.get_port(), 47123);
        assert_eq!(info.get_fullname(), "Ryad PC._katadacho._tcp.local.");
        assert!(info.is_addr_auto());
    }

    #[test]
    fn the_whole_fingerprint_is_never_announced() {
        let info = service_info("id", "PC", 1, &"cd".repeat(32)).unwrap();
        assert_eq!(info.get_property_val_str("fp").unwrap().len(), FINGERPRINT_PREFIX);
    }

    #[test]
    fn long_and_odd_names_still_make_a_valid_instance_name() {
        assert!(instance_name(&"é".repeat(100)).len() <= MAX_INSTANCE_BYTES);
        assert_eq!(instance_name(""), "Katadacho");
        assert_eq!(instance_name("\n\t"), "Katadacho");
        assert!(service_info("id", &"x".repeat(300), 1, "ff").is_ok());
    }

    #[test]
    fn the_host_name_only_holds_letters_digits_and_dashes() {
        assert_eq!(host_name("Ab_Cd-12/34!xyz"), "katadacho-abcd1234.local.");
        assert_eq!(host_name("___"), "katadacho-.local.");
    }
}
