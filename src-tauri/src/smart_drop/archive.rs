use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};

use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

use super::save_new;
use crate::activities::{Kind, LiveActivities};

const MAX_ENTRIES: usize = 50_000;
const READ_ERROR: &str = "Cannot read a source file. Check access and try again.";
const WRITE_ERROR: &str = "Could not write the ZIP. Check available disk space.";

struct Entry {
    path: PathBuf,
    name: String,
    size: Option<u64>,
}

fn unique_name(path: &Path, used: &mut HashSet<String>) -> Result<String, String> {
    let name = path.file_name().and_then(|n| n.to_str()).ok_or("Cannot archive a drive or invalid name.")?;
    // A name valid on Linux can become an absolute path or a path separator on Windows.
    if name.contains(['\\', ':']) || name.chars().any(char::is_control) || name.trim_end().ends_with('.') {
        return Err("A name is unsafe to extract on another system. Rename it before compressing.".into());
    }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or(name);
    let mut candidate = name.to_string();
    let mut index = 2;
    while !used.insert(candidate.to_lowercase()) {
        candidate = format!("{stem} ({index}){}", &name[stem.len()..]);
        index += 1;
    }
    Ok(candidate)
}

fn collect(path: &Path, name: String, entries: &mut Vec<Entry>, depth: usize) -> Result<(), String> {
    if entries.len() >= MAX_ENTRIES || depth > 64 {
        return Err("Choose a smaller selection (up to 50,000 entries and 64 folder levels).".into());
    }
    let metadata = fs::symlink_metadata(path).map_err(|_| READ_ERROR)?;
    if metadata.is_file() {
        entries.push(Entry { path: path.into(), name, size: Some(metadata.len()) });
        return Ok(());
    }
    if !metadata.is_dir() {
        return Err("Remove symbolic links and special files from the selection.".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0 {
            return Err("Cannot follow a folder link or junction.".into());
        }
    }
    entries.push(Entry { path: path.into(), name: format!("{name}/"), size: None });
    let mut names = HashSet::new();
    for child in fs::read_dir(path).map_err(|_| READ_ERROR)? {
        let path = child.map_err(|_| READ_ERROR)?.path();
        let base = unique_name(&path, &mut names)?;
        collect(&path, format!("{name}/{base}"), entries, depth + 1)?;
    }
    Ok(())
}

pub(super) fn create(paths: &[PathBuf], output: &Path, live: &LiveActivities) -> Result<PathBuf, String> {
    let activity = live.begin(Kind::Archive, None);
    let mut entries = Vec::new();
    let mut names = HashSet::new();
    // Enumerate first so a ZIP written inside a selected folder cannot include itself.
    for path in paths {
        let name = unique_name(path, &mut names)?;
        collect(path, name, &mut entries, 0)?;
    }
    let total = entries
        .iter()
        .filter_map(|entry| entry.size)
        .try_fold(0u64, u64::checked_add)
        .ok_or("The selection is too large.")?;
    activity.progress(0, Some(total));
    let stem = match paths {
        [one] => one.file_stem().and_then(|s| s.to_str()).unwrap_or("Archive"),
        _ => "Archive",
    };
    save_new(output, &format!("{stem}.zip"), |file| {
        let mut archive = ZipWriter::new(BufWriter::new(file));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let mut buffer = vec![0u8; 128 * 1024];
        let mut done = 0;
        for entry in entries {
            let Some(size) = entry.size else {
                archive.add_directory(entry.name, SimpleFileOptions::default()).map_err(|_| WRITE_ERROR)?;
                continue;
            };
            let mut input = File::open(entry.path).map_err(|_| READ_ERROR)?;
            archive.start_file(entry.name, options.large_file(size >= u32::MAX as u64)).map_err(|_| WRITE_ERROR)?;
            let mut remaining = size;
            while remaining > 0 {
                let length = remaining.min(buffer.len() as u64) as usize;
                input.read_exact(&mut buffer[..length]).map_err(|_| READ_ERROR)?;
                archive.write_all(&buffer[..length]).map_err(|_| WRITE_ERROR)?;
                done += length as u64;
                remaining -= length as u64;
                activity.progress(done, Some(total));
            }
            if input.metadata().map_err(|_| READ_ERROR)?.len() != size {
                return Err("A file changed during compression. Try again.".into());
            }
        }
        archive.finish().map_err(|_| WRITE_ERROR)?.flush().map_err(|_| WRITE_ERROR.to_string())
    })
}
