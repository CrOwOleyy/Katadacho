//! Files the user shared from the PC and that phones can download. The files stay where they are, only
//! their path is remembered, and the list is lost when the app closes.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;

use super::devices::new_secret;

/// Oldest items are dropped past this many, so the list cannot grow forever.
const MAX_ITEMS: usize = 50;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct OutboxItem {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub created_ms: i64,
    #[serde(skip)]
    pub path: PathBuf,
    /// The only phone that may take the file, or `None` for every paired phone.
    #[serde(skip)]
    pub device_id: Option<String>,
    /// Phones that already took the file. They no longer see it.
    #[serde(skip)]
    delivered_to: HashSet<String>,
}

impl OutboxItem {
    fn is_for(&self, device_id: &str) -> bool {
        self.device_id.as_deref().is_none_or(|target| target == device_id) && !self.delivered_to.contains(device_id)
    }
}

#[derive(Default)]
pub struct Outbox {
    items: Mutex<Vec<OutboxItem>>,
}

impl Outbox {
    /// Shares a file. It must exist and be a regular file, not a folder.
    pub fn add(&self, path: PathBuf, device_id: Option<String>, now_ms: i64) -> Result<OutboxItem, String> {
        let metadata = std::fs::metadata(&path).map_err(|e| format!("Cannot read the file: {e}"))?;
        if !metadata.is_file() {
            return Err("Only files can be sent, not folders.".to_string());
        }
        let name = path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        let item = OutboxItem {
            id: new_secret()[..16].to_string(),
            name,
            size: metadata.len(),
            created_ms: now_ms,
            path,
            device_id,
            delivered_to: HashSet::new(),
        };
        let mut items = self.items.lock().unwrap_or_else(|e| e.into_inner());
        items.push(item.clone());
        if items.len() > MAX_ITEMS {
            items.remove(0);
        }
        Ok(item)
    }

    /// Everything still waiting for this phone, oldest first.
    pub fn list_for(&self, device_id: &str) -> Vec<OutboxItem> {
        let items = self.items.lock().unwrap_or_else(|e| e.into_inner());
        items.iter().filter(|item| item.is_for(device_id)).cloned().collect()
    }

    /// One item, only if this phone may take it.
    pub fn get_for(&self, id: &str, device_id: &str) -> Option<OutboxItem> {
        let items = self.items.lock().unwrap_or_else(|e| e.into_inner());
        items.iter().find(|item| item.id == id && item.is_for(device_id)).cloned()
    }

    /// Records that this phone took the file. False when it was not waiting for that phone.
    pub fn mark_delivered(&self, id: &str, device_id: &str) -> bool {
        let mut items = self.items.lock().unwrap_or_else(|e| e.into_inner());
        let Some(item) = items.iter_mut().find(|item| item.id == id && item.is_for(device_id)) else {
            return false;
        };
        item.delivered_to.insert(device_id.to_string());
        // A file for one phone is done once that phone has it.
        if item.device_id.is_some() {
            items.retain(|item| item.id != id);
        }
        true
    }

    /// The user takes a file off the list.
    pub fn cancel(&self, id: &str) -> bool {
        let mut items = self.items.lock().unwrap_or_else(|e| e.into_inner());
        let before = items.len();
        items.retain(|item| item.id != id);
        items.len() != before
    }

    /// Every item, for the list shown on the PC.
    pub fn all(&self) -> Vec<OutboxItem> {
        self.items.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(label: &str, content: &[u8]) -> PathBuf {
        let path = std::env::temp_dir().join(format!("katadacho-outbox-{label}-{}.txt", std::process::id()));
        std::fs::write(&path, content).unwrap();
        path
    }

    #[test]
    fn a_shared_file_is_listed_with_its_size() {
        let outbox = Outbox::default();
        let path = temp_file("size", b"hello");
        let item = outbox.add(path.clone(), None, 10).unwrap();
        assert_eq!(item.size, 5);
        assert!(item.name.starts_with("katadacho-outbox-size"));
        assert_eq!(outbox.list_for("phone-1").len(), 1);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn folders_and_missing_files_are_refused() {
        let outbox = Outbox::default();
        assert!(outbox.add(std::env::temp_dir(), None, 0).is_err());
        assert!(outbox.add(PathBuf::from("does-not-exist.bin"), None, 0).is_err());
    }

    #[test]
    fn a_file_for_one_phone_is_hidden_from_the_others() {
        let outbox = Outbox::default();
        let path = temp_file("target", b"x");
        let item = outbox.add(path.clone(), Some("phone-1".into()), 0).unwrap();
        assert_eq!(outbox.list_for("phone-1").len(), 1);
        assert!(outbox.list_for("phone-2").is_empty());
        assert!(outbox.get_for(&item.id, "phone-2").is_none());
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn a_file_for_everyone_is_taken_phone_by_phone() {
        let outbox = Outbox::default();
        let path = temp_file("everyone", b"x");
        let item = outbox.add(path.clone(), None, 0).unwrap();
        assert!(outbox.mark_delivered(&item.id, "phone-1"));
        assert!(outbox.list_for("phone-1").is_empty());
        assert_eq!(outbox.list_for("phone-2").len(), 1);
        assert!(!outbox.mark_delivered(&item.id, "phone-1"));
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn a_file_for_one_phone_disappears_once_taken() {
        let outbox = Outbox::default();
        let path = temp_file("once", b"x");
        let item = outbox.add(path.clone(), Some("phone-1".into()), 0).unwrap();
        assert!(outbox.mark_delivered(&item.id, "phone-1"));
        assert!(outbox.all().is_empty());
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn the_user_can_cancel_a_share() {
        let outbox = Outbox::default();
        let path = temp_file("cancel", b"x");
        let item = outbox.add(path.clone(), None, 0).unwrap();
        assert!(outbox.cancel(&item.id));
        assert!(!outbox.cancel(&item.id));
        assert!(outbox.list_for("phone-1").is_empty());
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn the_list_is_capped() {
        let outbox = Outbox::default();
        let path = temp_file("cap", b"x");
        for _ in 0..MAX_ITEMS + 5 {
            outbox.add(path.clone(), None, 0).unwrap();
        }
        assert_eq!(outbox.all().len(), MAX_ITEMS);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn paths_are_never_serialized() {
        let outbox = Outbox::default();
        let path = temp_file("json", b"x");
        let item = outbox.add(path.clone(), Some("phone-1".into()), 7).unwrap();
        let json = serde_json::to_string(&item).unwrap();
        assert!(json.contains("\"createdMs\":7"));
        assert!(!json.contains("\"path\"") && !json.contains("deviceId") && !json.contains("phone-1"));
        // Only the file name is shown, never the folder it is in.
        let folder = std::env::temp_dir().to_string_lossy().replace('\\', "\\\\");
        assert!(!json.contains(&folder));
        let _ = std::fs::remove_file(path);
    }
}
