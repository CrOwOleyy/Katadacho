//! What identifies this PC to a phone: a self-signed certificate and a random id. They are made the
//! first time the phone link is used and then kept. The phone does not trust certificate authorities,
//! it only accepts the certificate whose fingerprint was in the pairing QR code.

use std::fs;
use std::path::Path;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use sha2::{Digest, Sha256};

use super::devices::new_secret;

const CERT_FILE: &str = "cert.pem";
const KEY_FILE: &str = "key.pem";
const ID_FILE: &str = "id";

#[derive(Clone, Debug)]
pub struct Identity {
    /// Random id of this PC, sent in discovery announcements so a phone finds its own PC.
    pub id: String,
    pub cert_pem: String,
    pub key_pem: String,
    /// SHA-256 of the certificate, as 64 lowercase hex characters.
    pub fingerprint: String,
}

impl Identity {
    /// Reads the identity stored in `dir`, or makes and saves a new one.
    pub fn load_or_create(dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let cert_path = dir.join(CERT_FILE);
        let key_path = dir.join(KEY_FILE);

        if !cert_path.exists() || !key_path.exists() {
            let certified = rcgen::generate_simple_self_signed(vec!["katadacho.local".to_string()])
                .map_err(|e| format!("Cannot make the certificate: {e}"))?;
            fs::write(&cert_path, certified.cert.pem()).map_err(|e| e.to_string())?;
            fs::write(&key_path, certified.signing_key.serialize_pem()).map_err(|e| e.to_string())?;
        }
        let cert_pem = fs::read_to_string(&cert_path).map_err(|e| e.to_string())?;
        let key_pem = fs::read_to_string(&key_path).map_err(|e| e.to_string())?;
        let fingerprint = fingerprint_of(&cert_pem)?;

        let id_path = dir.join(ID_FILE);
        let id = match fs::read_to_string(&id_path) {
            Ok(id) if !id.trim().is_empty() => id.trim().to_string(),
            _ => {
                let id = new_secret()[..22].to_string();
                fs::write(&id_path, &id).map_err(|e| e.to_string())?;
                id
            }
        };
        Ok(Self { id, cert_pem, key_pem, fingerprint })
    }
}

/// SHA-256 of the DER bytes inside a PEM certificate.
fn fingerprint_of(cert_pem: &str) -> Result<String, String> {
    let body: String = cert_pem.lines().filter(|line| !line.starts_with("-----")).collect();
    let der = STANDARD.decode(body.trim()).map_err(|e| format!("Unreadable certificate: {e}"))?;
    Ok(Sha256::digest(&der).iter().map(|byte| format!("{byte:02x}")).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(label: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("katadacho-identity-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn the_identity_is_made_once_and_then_kept() {
        let dir = scratch("kept");
        let first = Identity::load_or_create(&dir).unwrap();
        let second = Identity::load_or_create(&dir).unwrap();
        assert_eq!(first.id, second.id);
        assert_eq!(first.fingerprint, second.fingerprint);
        assert_eq!(first.cert_pem, second.cert_pem);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_fingerprint_is_a_sha256_in_hex() {
        let dir = scratch("format");
        let identity = Identity::load_or_create(&dir).unwrap();
        assert_eq!(identity.fingerprint.len(), 64);
        assert!(identity.fingerprint.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
        assert!(identity.cert_pem.starts_with("-----BEGIN CERTIFICATE-----"));
        assert!(identity.key_pem.contains("PRIVATE KEY"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn two_pcs_have_different_identities() {
        let (first_dir, second_dir) = (scratch("a"), scratch("b"));
        let first = Identity::load_or_create(&first_dir).unwrap();
        let second = Identity::load_or_create(&second_dir).unwrap();
        assert_ne!(first.id, second.id);
        assert_ne!(first.fingerprint, second.fingerprint);
        let _ = fs::remove_dir_all(&first_dir);
        let _ = fs::remove_dir_all(&second_dir);
    }
}
