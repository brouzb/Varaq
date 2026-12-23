use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::HashMap;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::files::read_markdown_document;

struct WatcherEntry {
    stop_tx: Sender<()>,
    suppress_until: Arc<Mutex<Option<Instant>>>,
    _watcher: RecommendedWatcher,
}

pub struct FileWatcherRegistry {
    entries: Mutex<HashMap<String, WatcherEntry>>,
}

impl Default for FileWatcherRegistry {
    fn default() -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
        }
    }
}

impl FileWatcherRegistry {
    pub fn suppress_window_briefly(&self, window_label: &str, duration: Duration) {
        if let Ok(guard) = self.entries.lock() {
            if let Some(entry) = guard.get(window_label) {
                if let Ok(mut until) = entry.suppress_until.lock() {
                    *until = Some(Instant::now() + duration);
                }
            }
        }
    }

    pub fn watch_for_window(
        &self,
        app: AppHandle,
        window_label: String,
        target_path: PathBuf,
    ) {
        self.unwatch_window(&window_label);

        let Some(parent_dir) = target_path.parent().map(Path::to_path_buf) else {
            return;
        };
        let Some(target_name) = target_path.file_name().map(|n| n.to_os_string()) else {
            return;
        };

        let (notify_tx, notify_rx) = mpsc::channel::<()>();
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let suppress_until: Arc<Mutex<Option<Instant>>> = Arc::new(Mutex::new(None));

        let name_clone = target_name.clone();
        let watcher_res = notify::recommended_watcher(move |res: notify::Result<Event>| {
            let Ok(event) = res else {
                return;
            };
            let is_relevant_kind = matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Remove(_)
            );
            if !is_relevant_kind {
                return;
            }
            let touches_target = event
                .paths
                .iter()
                .any(|p| p.file_name().map(|n| file_names_match(n, &name_clone)).unwrap_or(false));
            if touches_target {
                let _ = notify_tx.send(());
            }
        });

        let Ok(mut watcher) = watcher_res else {
            return;
        };
        if watcher
            .watch(&parent_dir, RecursiveMode::NonRecursive)
            .is_err()
        {
            return;
        }

        let path_str = target_path.to_string_lossy().into_owned();
        let label_for_thread = window_label.clone();
        let suppress_for_thread = Arc::clone(&suppress_until);

        thread::spawn(move || {
            let debounce = Duration::from_millis(140);
            let mut pending_since: Option<Instant> = None;

            loop {
                if stop_rx.try_recv().is_ok() {
                    break;
                }

                let timeout = if pending_since.is_some() {
                    Duration::from_millis(40)
                } else {
                    Duration::from_millis(250)
                };

                match notify_rx.recv_timeout(timeout) {
                    Ok(()) => {
                        let suppressed = suppress_for_thread
                            .lock()
                            .ok()
                            .and_then(|g| *g)
                            .map(|until| Instant::now() < until)
                            .unwrap_or(false);
                        if !suppressed {
                            pending_since = Some(Instant::now());
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => {
                        if let Some(since) = pending_since {
                            if since.elapsed() >= debounce {
                                pending_since = None;
                                let suppressed = suppress_for_thread
                                    .lock()
                                    .ok()
                                    .and_then(|g| *g)
                                    .map(|until| Instant::now() < until)
                                    .unwrap_or(false);
                                if !suppressed {
                                    if let Ok(doc) = read_markdown_document(&app, &path_str) {
                                        let _ = app.emit_to(&label_for_thread, "file-changed", doc);
                                    }
                                }
                            }
                        }
                    }
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
        });

        if let Ok(mut guard) = self.entries.lock() {
            guard.insert(
                window_label,
                WatcherEntry {
                    stop_tx,
                    suppress_until,
                    _watcher: watcher,
                },
            );
        }
    }

    pub fn unwatch_window(&self, window_label: &str) {
        if let Ok(mut guard) = self.entries.lock() {
            if let Some(entry) = guard.remove(window_label) {
                let _ = entry.stop_tx.send(());
            }
        }
    }
}

fn file_names_match(a: &OsStr, b: &OsStr) -> bool {
    #[cfg(target_os = "windows")]
    {
        match (a.to_str(), b.to_str()) {
            (Some(sa), Some(sb)) => sa.to_lowercase() == sb.to_lowercase(),
            _ => a == b,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        a == b
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_file_names_case_insensitively_on_windows() {
        assert!(file_names_match(OsStr::new("README.md"), OsStr::new("README.md")));
        assert!(!file_names_match(OsStr::new("a.md"), OsStr::new("b.md")));
        #[cfg(target_os = "windows")]
        {
            assert!(file_names_match(OsStr::new("Guide.MD"), OsStr::new("guide.md")));
            assert!(file_names_match(OsStr::new("راهنما.MD"), OsStr::new("راهنما.md")));
        }
    }
}
