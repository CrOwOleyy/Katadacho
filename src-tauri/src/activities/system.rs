//! Optional local detection. File growth and running tools tell us nothing about a final percentage.
use std::collections::{BTreeMap, HashMap};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

use super::{Activity, Job, Kind, SCAN_INTERVAL};

const STALLED: Duration = Duration::from_secs(10);

#[derive(Default)]
pub(super) struct Scanner {
    last_scan: Option<Instant>,
    downloads: HashMap<OsString, PartialFile>,
    tools: BTreeMap<&'static str, Job>,
    system: Option<System>,
}

impl Scanner {
    pub(super) fn collect(
        &mut self,
        downloads: bool,
        tools: bool,
        folder: impl FnOnce() -> Option<PathBuf>,
        active: &mut Vec<Activity>,
    ) {
        if !downloads {
            self.downloads.clear();
        }
        if !tools {
            self.tools.clear();
            self.system = None;
        }
        if !downloads && !tools {
            self.last_scan = None;
            return;
        }

        let now = Instant::now();
        if self.last_scan.is_none_or(|last| now.duration_since(last) >= SCAN_INTERVAL) {
            self.last_scan = Some(now);
            if downloads {
                let files = folder().map(|dir| partial_files(&dir)).unwrap_or_default();
                sample_downloads(&mut self.downloads, files, now);
            }
            if tools {
                if self.system.is_none() {
                    self.system = System::new().ok();
                }
                let running = self.system.as_mut().map(running_tools).unwrap_or_default();
                self.tools.retain(|name, _| running.contains_key(name));
                for (name, kind) in running {
                    self.tools.entry(name).or_insert_with(|| Job::new(kind, Some(name), None, None));
                }
            }
        }

        let mut files: Vec<_> =
            self.downloads.values().filter_map(|file| file.job.as_ref().map(Job::snapshot)).collect();
        files.sort_by_key(|file| file.id);
        active.extend(files);
        active.extend(self.tools.values().map(Job::snapshot));
    }
}

struct PartialFile {
    size: u64,
    last_growth: Instant,
    job: Option<Job>,
}

fn partial_files(dir: &Path) -> Vec<(OsString, u64)> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let extension = path.extension()?.to_str()?;
            if !extension.eq_ignore_ascii_case("crdownload") && !extension.eq_ignore_ascii_case("part") {
                return None;
            }
            let metadata = entry.metadata().ok()?;
            metadata.is_file().then(|| (entry.file_name(), metadata.len()))
        })
        .collect()
}

fn sample_downloads(previous: &mut HashMap<OsString, PartialFile>, files: Vec<(OsString, u64)>, now: Instant) {
    // A leftover .part file from an old session must never wake the island.
    let mut next = HashMap::new();
    for (name, size) in files {
        let mut file = previous.remove(&name).unwrap_or(PartialFile { size, last_growth: now, job: None });
        if size > file.size {
            file.last_growth = now;
            let job = file.job.get_or_insert_with(|| Job::new(Kind::Download, None, None, None));
            job.activity.bytes = Some(size);
        } else if size < file.size || now.duration_since(file.last_growth) >= STALLED {
            file.job = None;
        }
        file.size = size;
        next.insert(name, file);
    }
    *previous = next;
}

fn running_tools(system: &mut System) -> BTreeMap<&'static str, Kind> {
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().without_tasks());
    system
        .processes()
        .values()
        .filter_map(|process| {
            let name = process.name().to_str()?;
            let parent = process
                .parent()
                .and_then(|pid| system.process(pid))
                .and_then(|p| p.name().to_str())
                .unwrap_or_default();
            classify(name, parent)
        })
        .collect()
}

// Group parallel compiler workers. Avoid long-lived hosts like cargo run, dotnet and the MSI service.
fn classify(name: &str, parent: &str) -> Option<(&'static str, Kind)> {
    let name = name.to_ascii_lowercase();
    Some(match name.strip_suffix(".exe").unwrap_or(&name) {
        "rustc" => ("Rust", Kind::Build),
        "cl" | "clang" | "clang++" | "clang-cl" | "gcc" | "g++" | "cc1" | "cc1plus" => ("C/C++", Kind::Build),
        "javac" => ("Java", Kind::Build),
        "ninja" => ("Ninja", Kind::Build),
        "setup" | "installer" if name.ends_with(".exe") => ("Setup", Kind::Install),
        "msiexec" if !parent.eq_ignore_ascii_case("services.exe") && !parent.eq_ignore_ascii_case("msiexec.exe") => {
            ("Windows Installer", Kind::Install)
        }
        "dpkg" => ("dpkg", Kind::Install),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_growing_downloads_are_visible_and_stalled_or_renamed_files_disappear() {
        let mut files = HashMap::new();
        let now = Instant::now();
        let sample = |size| vec![(OsString::from("a.part"), size)];
        sample_downloads(&mut files, sample(3), now);
        sample_downloads(&mut files, sample(3), now + STALLED);
        assert!(files.values().next().unwrap().job.is_none());
        sample_downloads(&mut files, sample(5), now + STALLED);
        assert_eq!(files.values().next().unwrap().job.as_ref().unwrap().activity.bytes, Some(5));
        sample_downloads(&mut files, sample(5), now + STALLED * 2);
        assert!(files.values().next().unwrap().job.is_none());
        sample_downloads(&mut files, sample(7), now + STALLED * 3);
        sample_downloads(&mut files, vec![], now + STALLED * 3);
        assert!(files.is_empty());
    }

    #[test]
    fn a_browser_download_reports_growth_without_exposing_its_name() {
        let dir = std::env::temp_dir().join(format!("katadacho-download-test-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let file = dir.join("private.zip.crdownload");
        std::fs::write(&file, b"start").unwrap();
        std::fs::write(dir.join("ignore.zip"), b"done").unwrap();
        let mut scanner = Scanner::default();
        let mut active = Vec::new();
        scanner.collect(true, false, || Some(dir.clone()), &mut active);
        assert!(active.is_empty());
        std::fs::write(&file, b"more bytes").unwrap();
        scanner.last_scan = None;
        scanner.collect(true, false, || Some(dir.clone()), &mut active);
        assert_eq!(active.len(), 1);
        assert_eq!((active[0].bytes, active[0].total), (Some(10), None));
        assert!(!serde_json::to_string(&active).unwrap().contains("private"));
        std::fs::rename(file, dir.join("private.zip")).unwrap();
        scanner.last_scan = None;
        active.clear();
        scanner.collect(true, false, || Some(dir.clone()), &mut active);
        assert!(active.is_empty());
        for name in ["ignore.zip", "private.zip"] {
            std::fs::remove_file(dir.join(name)).unwrap();
        }
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn disabling_scans_drops_state_and_never_looks_up_downloads() {
        let mut scanner = Scanner::default();
        scanner.tools.insert("Rust", Job::new(Kind::Build, Some("Rust"), None, None));
        let mut active = Vec::new();
        scanner.collect(false, false, || panic!("unexpected lookup"), &mut active);
        assert!(active.is_empty() && scanner.tools.is_empty());
    }

    #[test]
    fn long_lived_processes_are_not_jobs() {
        assert_eq!(classify("Rustc.EXE", "cargo.exe"), Some(("Rust", Kind::Build)));
        assert_eq!(classify("cc1plus", "g++"), Some(("C/C++", Kind::Build)));
        assert_eq!(classify("msiexec.exe", "explorer.exe"), Some(("Windows Installer", Kind::Install)));
        assert_eq!(classify("msiexec.exe", "Services.exe"), None);
        assert_eq!(classify("rust-analyzer", "code"), None);
        assert_eq!(classify("cargo", "bash"), None);
    }
}
