//! The file tray keeps paths, not copies: this tells the interface what is still on the disk.

use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub is_folder: bool,
    pub size: u64,
}

/// One entry per path, in the same order. `None` when the file was moved or deleted.
#[tauri::command]
pub async fn get_file_infos(paths: Vec<String>) -> Vec<Option<FileInfo>> {
    // Async so that a slow network drive never freezes the window.
    tauri::async_runtime::spawn_blocking(move || paths.iter().map(|path| info(path)).collect())
        .await
        .unwrap_or_default()
}

fn info(path: &str) -> Option<FileInfo> {
    let metadata = std::fs::metadata(path).ok()?;
    Some(FileInfo { is_folder: metadata.is_dir(), size: metadata.len() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_files_are_reported_as_gone() {
        let manifest = concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml");
        assert!(info(manifest).is_some_and(|file| !file.is_folder && file.size > 0));
        assert!(info(env!("CARGO_MANIFEST_DIR")).is_some_and(|folder| folder.is_folder));
        assert_eq!(info("/no/such/file"), None);
    }
}
