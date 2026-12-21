//! Smart Drop writes new copies into the Katadacho downloads folder. Originals stay where they are.
mod archive;
mod convert;

use std::fs::{self, File};
use std::path::{Path, PathBuf};

use serde::Deserialize;
use tauri::{AppHandle, Manager};

use crate::activities::{Kind, LiveActivities};
use crate::phone::files::create_unique;

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    CopyPaths,
    Archive,
    Png,
    Jpeg,
}

#[tauri::command]
pub async fn smart_drop(app: AppHandle, action: Action, paths: Vec<PathBuf>) -> Result<Option<PathBuf>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        validate(&paths)?;
        if action == Action::CopyPaths {
            copy(&path_list(&paths)?)?;
            return Ok(None);
        }
        let folder = app.path().download_dir().map_err(|_| "Cannot find your Downloads folder.")?.join("Katadacho");
        let live = app.state::<LiveActivities>();
        create(action, &paths, &folder, &live).map(Some)
    })
    .await
    .map_err(|_| "The file operation was interrupted.".to_string())?
}

fn validate(paths: &[PathBuf]) -> Result<(), String> {
    if paths.is_empty() || paths.iter().any(|path| !path.is_absolute()) {
        return Err("Drop one or more local files.".into());
    }
    Ok(())
}

fn path_list(paths: &[PathBuf]) -> Result<String, String> {
    let list: Vec<_> = paths.iter().map(|path| path.to_str().ok_or("Invalid path.")).collect::<Result<_, _>>()?;
    if list.iter().any(|path| path.contains(['\n', '\r', '\0'])) {
        return Err("A path contains a line break or invalid character.".into());
    }
    Ok(list.join(if cfg!(windows) { "\r\n" } else { "\n" }))
}

#[cfg(windows)]
fn copy(text: &str) -> Result<(), String> {
    crate::clipboard::paste::put_text(text)
}

#[cfg(target_os = "linux")]
fn copy(text: &str) -> Result<(), String> {
    crate::clipboard::linux::put_back(Some(text), None, false)
}

#[cfg(not(any(windows, target_os = "linux")))]
fn copy(_: &str) -> Result<(), String> {
    Err(crate::platform::unsupported("Copy paths"))
}

fn create(action: Action, paths: &[PathBuf], folder: &Path, live: &LiveActivities) -> Result<PathBuf, String> {
    let first = paths.first().ok_or("No files selected.")?;
    if action == Action::Archive {
        return archive::create(paths, folder, live);
    }
    if paths.len() != 1 || !fs::symlink_metadata(first).is_ok_and(|metadata| metadata.is_file()) {
        return Err("Choose a single image file to convert.".into());
    }
    let stem = first.file_stem().and_then(|stem| stem.to_str()).ok_or("Invalid file name.")?;
    let extension = if action == Action::Jpeg { "jpg" } else { "png" };
    let _activity = live.begin(Kind::Convert, None);
    save_new(folder, &format!("{stem}.{extension}"), |file| convert::write(first, file, action == Action::Jpeg))
}

fn save_new(folder: &Path, name: &str, write: impl FnOnce(&mut File) -> Result<(), String>) -> Result<PathBuf, String> {
    let (path, mut file) = create_unique(folder, name).map_err(|_| "Cannot create a file in Downloads/Katadacho.")?;
    let result =
        write(&mut file).and_then(|()| file.sync_all().map_err(|_| "Could not finish saving the file.".into()));
    drop(file);
    if let Err(error) = result {
        // Only this operation's newly reserved path can be incomplete.
        let _ = fs::remove_file(&path);
        return Err(error);
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgba, RgbaImage};
    use std::io::Read;

    fn scratch(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "katadacho-drop-{}-{label}-{}",
            std::process::id(),
            getrandom::u64().unwrap()
        ));
        fs::create_dir(&dir).unwrap();
        dir
    }

    #[test]
    fn path_copy_preserves_spaces_and_order_and_rejects_bad_selections() {
        let paths = [PathBuf::from("a b"), PathBuf::from("f.txt")];
        assert_eq!(path_list(&paths).unwrap().lines().collect::<Vec<_>>(), ["a b", "f.txt"]);
        assert!(path_list(&[PathBuf::from("a\nb")]).is_err());
        assert!(validate(&[]).is_err());
        assert!(validate(&paths).is_err());
    }

    #[test]
    fn png_and_jpeg_round_trip_without_overwriting_files() {
        let dir = scratch("convert");
        let source = dir.join("a.png");
        RgbaImage::from_pixel(9, 7, Rgba([0u8, 0, 0, 0])).save(&source).unwrap();
        let before = fs::read(&source).unwrap();
        fs::write(dir.join("a.jpg"), b"keep").unwrap();
        let live = LiveActivities::default();
        let jpg = create(Action::Jpeg, std::slice::from_ref(&source), &dir, &live).unwrap();
        assert_eq!(jpg, dir.join("a (2).jpg"));
        assert_eq!(fs::read(dir.join("a.jpg")).unwrap(), b"keep");
        assert_eq!(image::guess_format(&fs::read(&jpg).unwrap()).unwrap(), ImageFormat::Jpeg);
        let png = create(Action::Png, &[jpg], &dir, &live).unwrap();
        assert_eq!(image::open(png).unwrap().to_rgb8().get_pixel(0, 0).0, [255; 3]);
        assert_eq!(before, fs::read(source).unwrap());
        assert!(live.transfers().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_bad_image_leaves_no_partial_file() {
        let dir = scratch("error");
        let path = dir.join("bad.png");
        fs::write(&path, b"not an image").unwrap();
        let live = LiveActivities::default();
        assert!(create(Action::Jpeg, &[path], &dir, &live).is_err());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        assert!(live.transfers().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_zip_inside_the_selected_folder_does_not_include_itself() {
        let dir = scratch("self");
        fs::write(dir.join("readme.txt"), b"keep").unwrap();
        let live = LiveActivities::default();
        let zip = create(Action::Archive, std::slice::from_ref(&dir), &dir, &live).unwrap();
        let archive = zip::ZipArchive::new(File::open(&zip).unwrap()).unwrap();
        assert_eq!(archive.len(), 2);
        assert!(archive.file_names().all(|name| name.is_ok_and(|name| !name.ends_with(".zip"))));
        drop(archive);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_missing_source_does_not_leave_an_empty_archive() {
        let dir = scratch("missing");
        let live = LiveActivities::default();
        assert!(create(Action::Archive, &[dir.join("missing")], &dir, &live).is_err());
        assert!(fs::read_dir(&dir).unwrap().next().is_none());
        assert!(live.transfers().is_empty());
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn zip_keeps_both_names_and_relative_folders_and_compresses_data() {
        let dir = scratch("zip");
        let sub = dir.join("Photos");
        fs::create_dir_all(sub.join("Empty")).unwrap();
        let first = sub.join("test.txt");
        let second = dir.join("test.txt");
        fs::write(&first, vec![b'a'; 300_000]).unwrap();
        fs::write(&second, "different").unwrap();
        let live = LiveActivities::default();
        let zip = create(Action::Archive, &[first, second, sub], &dir, &live).unwrap();
        let mut archive = zip::ZipArchive::new(File::open(zip).unwrap()).unwrap();
        assert_eq!(archive.len(), 5);
        assert!(archive.by_name("Photos/Empty/").unwrap().is_dir());
        assert!(archive.by_name("test.txt").unwrap().compressed_size() < 300_000);
        let mut text = String::new();
        archive.by_name("test (2).txt").unwrap().read_to_string(&mut text).unwrap();
        assert_eq!(text, "different");
        assert_eq!(archive.by_name("Photos/test.txt").unwrap().size(), 300_000);
        drop(archive);
        assert!(live.transfers().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
