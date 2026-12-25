//! Secrets of the user, kept by the Windows Credential Manager, or on Linux by the Secret Service (GNOME Keyring,
//! KWallet). `service` names what the secret is for.

#[cfg(any(windows, target_os = "linux"))]
mod system {
    fn entry(service: &str, account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(service, account).map_err(|e| e.to_string())
    }

    pub fn save(service: &str, account: &str, secret: &str) -> Result<(), String> {
        entry(service, account)?.set_password(secret).map_err(|e| e.to_string())
    }

    pub fn load(service: &str, account: &str) -> Result<String, String> {
        entry(service, account)?.get_password().map_err(|_| "The password is gone. Connect again.".to_string())
    }

    pub fn forget(service: &str, account: &str) -> Result<(), String> {
        match entry(service, account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod system {
    const UNAVAILABLE: &str = "Passwords cannot be kept on this system yet.";

    pub fn save(_service: &str, _account: &str, _secret: &str) -> Result<(), String> {
        Err(UNAVAILABLE.to_string())
    }

    pub fn load(_service: &str, _account: &str) -> Result<String, String> {
        Err(UNAVAILABLE.to_string())
    }

    pub fn forget(_service: &str, _account: &str) -> Result<(), String> {
        Ok(())
    }
}

pub use system::{forget, load, save};
