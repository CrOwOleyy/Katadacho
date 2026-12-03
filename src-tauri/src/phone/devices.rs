//! Phones paired with this PC. A phone proves who it is with a device key made at pairing time. Only
//! a SHA-256 hash of that key is stored, so the database alone cannot be used to impersonate a phone.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::db::Database;

/// Most phones that can be paired at the same time.
pub const MAX_DEVICES: usize = 4;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub paired_at_ms: i64,
    pub last_seen_ms: Option<i64>,
}

/// 32 random bytes as URL-safe text, used for device keys and pairing tokens.
pub fn new_secret() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("system random generator unavailable");
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn hash_key(key: &str) -> String {
    Sha256::digest(key.as_bytes()).iter().map(|byte| format!("{byte:02x}")).collect()
}

fn from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Device> {
    Ok(Device { id: row.get(0)?, name: row.get(1)?, paired_at_ms: row.get(2)?, last_seen_ms: row.get(3)? })
}

const COLUMNS: &str = "id, name, paired_at, last_seen_at";

pub fn list(database: &Database) -> Result<Vec<Device>, String> {
    database.with(|connection| {
        let mut statement = connection.prepare(&format!("SELECT {COLUMNS} FROM phone_devices ORDER BY paired_at"))?;
        statement.query_map([], from_row)?.collect()
    })
}

/// Saves a phone. Pairing the same phone again replaces its key, so an old key stops working.
pub fn add(database: &Database, id: &str, name: &str, key_hash: &str, now_ms: i64) -> Result<(), String> {
    database.with(|connection| {
        connection.execute(
            "INSERT INTO phone_devices (id, name, key_hash, paired_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET name = ?2, key_hash = ?3, paired_at = ?4, last_seen_at = NULL",
            params![id, name, key_hash, now_ms],
        )?;
        Ok(())
    })
}

/// True when this phone is already paired, so pairing it again does not use a new slot.
pub fn exists(database: &Database, id: &str) -> Result<bool, String> {
    database.with(|connection| {
        connection
            .query_row("SELECT 1 FROM phone_devices WHERE id = ?1", [id], |_| Ok(()))
            .optional()
            .map(|found| found.is_some())
    })
}

pub fn remove(database: &Database, id: &str) -> Result<(), String> {
    database.with(|connection| {
        connection.execute("DELETE FROM phone_devices WHERE id = ?1", [id])?;
        Ok(())
    })
}

/// The phone that owns this device key, if any. Records that it was seen just now.
pub fn authenticate(database: &Database, key: &str, now_ms: i64) -> Result<Option<Device>, String> {
    let hash = hash_key(key);
    database.with(|connection| {
        let device = connection
            .query_row(&format!("SELECT {COLUMNS} FROM phone_devices WHERE key_hash = ?1"), [&hash], from_row)
            .optional()?;
        if let Some(device) = &device {
            connection.execute("UPDATE phone_devices SET last_seen_at = ?1 WHERE id = ?2", params![now_ms, device.id])?;
        }
        Ok(device.map(|device| Device { last_seen_ms: Some(now_ms), ..device }))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn database() -> Database {
        let connection = rusqlite::Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&connection).unwrap();
        Database(std::sync::Mutex::new(connection))
    }

    #[test]
    fn secrets_are_long_and_different_each_time() {
        let (first, second) = (new_secret(), new_secret());
        assert_eq!(first.len(), 43);
        assert_ne!(first, second);
    }

    #[test]
    fn a_paired_phone_is_found_by_its_key_only() {
        let database = database();
        let key = new_secret();
        add(&database, "phone-1", "Pixel 8", &hash_key(&key), 1_000).unwrap();

        let found = authenticate(&database, &key, 2_000).unwrap().unwrap();
        assert_eq!(found.id, "phone-1");
        assert_eq!(found.last_seen_ms, Some(2_000));
        assert_eq!(authenticate(&database, "not the key", 2_000).unwrap(), None);
    }

    #[test]
    fn the_key_itself_is_never_stored() {
        let database = database();
        let key = new_secret();
        add(&database, "phone-1", "Pixel 8", &hash_key(&key), 1_000).unwrap();
        let stored: String = database
            .with(|connection| connection.query_row("SELECT key_hash FROM phone_devices", [], |row| row.get(0)))
            .unwrap();
        assert_ne!(stored, key);
        assert_eq!(stored.len(), 64);
    }

    #[test]
    fn pairing_again_replaces_the_old_key() {
        let database = database();
        let (old, new) = (new_secret(), new_secret());
        add(&database, "phone-1", "Pixel 8", &hash_key(&old), 1_000).unwrap();
        add(&database, "phone-1", "Pixel 8 Pro", &hash_key(&new), 3_000).unwrap();

        assert_eq!(list(&database).unwrap().len(), 1);
        assert_eq!(authenticate(&database, &old, 4_000).unwrap(), None);
        assert_eq!(authenticate(&database, &new, 4_000).unwrap().unwrap().name, "Pixel 8 Pro");
    }

    #[test]
    fn a_removed_phone_can_no_longer_connect() {
        let database = database();
        let key = new_secret();
        add(&database, "phone-1", "Pixel 8", &hash_key(&key), 1_000).unwrap();
        assert!(exists(&database, "phone-1").unwrap());

        remove(&database, "phone-1").unwrap();
        assert!(!exists(&database, "phone-1").unwrap());
        assert_eq!(authenticate(&database, &key, 2_000).unwrap(), None);
    }
}
