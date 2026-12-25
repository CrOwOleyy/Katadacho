//! Only active work lives here. No file names, paths or command lines go to the webview.
mod system;

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::settings::SettingsState;

const TICK: Duration = Duration::from_millis(500);
const SCAN_INTERVAL: Duration = Duration::from_secs(2);

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Archive,
    Convert,
    Receive,
    Send,
    Update,
    InstallUpdate,
    Download,
    Build,
    Install,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Activity {
    id: u64,
    kind: Kind,
    tool: Option<&'static str>,
    bytes: Option<u64>,
    total: Option<u64>,
    elapsed_seconds: u64,
}

struct Job {
    started: Instant,
    activity: Activity,
}

impl Job {
    fn new(kind: Kind, tool: Option<&'static str>, bytes: Option<u64>, total: Option<u64>) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        Self {
            started: Instant::now(),
            activity: Activity {
                id: NEXT.fetch_add(1, Ordering::Relaxed),
                kind,
                tool,
                bytes,
                total,
                elapsed_seconds: 0,
            },
        }
    }

    fn snapshot(&self) -> Activity {
        Activity { elapsed_seconds: self.started.elapsed().as_secs(), ..self.activity.clone() }
    }
}

#[derive(Clone, Default)]
pub struct LiveActivities {
    jobs: Arc<Mutex<BTreeMap<u64, Job>>>,
    worker: Arc<OnceLock<thread::Thread>>,
}

impl LiveActivities {
    pub fn wake(&self) {
        if let Some(worker) = self.worker.get() {
            worker.unpark();
        }
    }

    pub fn begin(&self, kind: Kind, total: Option<u64>) -> Transfer {
        let job = Job::new(kind, None, total.map(|_| 0), total);
        let id = job.activity.id;
        self.jobs.lock().unwrap_or_else(|e| e.into_inner()).insert(id, job);
        self.wake();
        Transfer { id, owner: self.clone() }
    }

    pub(crate) fn snapshot(&self) -> Vec<Activity> {
        self.jobs.lock().unwrap_or_else(|e| e.into_inner()).values().map(Job::snapshot).collect()
    }

    #[cfg(test)]
    pub fn transfers(&self) -> Vec<(Kind, Option<u64>, Option<u64>)> {
        self.snapshot().into_iter().map(|a| (a.kind, a.bytes, a.total)).collect()
    }
}

/// Owned by the actual future or response body, so cancellation also removes the activity.
pub struct Transfer {
    id: u64,
    owner: LiveActivities,
}

impl Transfer {
    pub fn progress(&self, bytes: u64, total: Option<u64>) {
        if let Some(job) = self.owner.jobs.lock().unwrap_or_else(|e| e.into_inner()).get_mut(&self.id) {
            job.activity.bytes = Some(bytes);
            job.activity.total = total;
        }
    }

    pub fn installing(&self) {
        if let Some(job) = self.owner.jobs.lock().unwrap_or_else(|e| e.into_inner()).get_mut(&self.id) {
            job.activity.kind = Kind::InstallUpdate;
            job.activity.bytes = None;
            job.activity.total = None;
        }
        self.owner.wake();
    }
}

impl Drop for Transfer {
    fn drop(&mut self) {
        self.owner.jobs.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.id);
        self.owner.wake();
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let live = app.state::<LiveActivities>();
        let _ = live.worker.set(thread::current());
        let settings = app.state::<SettingsState>();
        let mut scanner = system::Scanner::default();
        let mut previous = Vec::new();
        loop {
            let config = settings.0.read().unwrap_or_else(|e| e.into_inner()).island.clone();
            let mut active = Vec::new();
            if config.live_activities {
                active = live.snapshot();
            }
            let downloads = config.live_activities && config.watch_downloads;
            let tools = config.live_activities && config.watch_builds_and_installs;
            scanner.collect(downloads, tools, || app.path().download_dir().ok(), &mut active);
            // Elapsed time also refreshes a webview that mounted in the middle of a job.
            if active != previous && app.emit("live-activities", &active).is_ok() {
                previous = active;
            }
            if !previous.is_empty() {
                thread::park_timeout(TICK);
            } else if downloads || tools {
                thread::park_timeout(SCAN_INTERVAL);
            } else {
                thread::park();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn concurrent_streams_are_removed_independently_on_drop() {
        let live = LiveActivities::default();
        let first = live.begin(Kind::Send, Some(500));
        let second = live.begin(Kind::Receive, Some(100));
        first.progress(250, Some(500));
        assert_eq!(live.snapshot()[0].bytes, Some(250));
        drop(first);
        let active = live.snapshot();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].kind, Kind::Receive);
        drop(second);
        assert!(live.snapshot().is_empty());
    }

    #[test]
    fn installing_replaces_the_update_without_claiming_byte_progress() {
        let live = LiveActivities::default();
        let update = live.begin(Kind::Update, None);
        update.progress(40, Some(50));
        update.installing();
        let active = live.snapshot();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].id, update.id);
        assert_eq!(active[0].kind, Kind::InstallUpdate);
        assert_eq!((active[0].total, active[0].bytes), (None, None));
    }
}
