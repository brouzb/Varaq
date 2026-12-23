pub mod cmap_repair;
pub mod epub;
pub mod html_md;
pub mod pdf;
pub mod persian;

use serde::Serialize;
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter};

use crate::files::{atomic_write_utf8, strip_win32_verbatim_prefix};

pub(crate) enum ConvertOutcome {
    Skip(String),
    Error(String),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertProgressEvent {
    pub current: usize,
    pub total: usize,
    pub queued: usize,
    pub file: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertItemEvent {
    pub status: String,
    pub file: String,
    pub folder: String,
    pub target: String,
    pub detail: String,
    pub can_edit: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertDoneEvent {
    pub ok: usize,
    pub exists: usize,
    pub skip: usize,
    pub err: usize,
    pub total: usize,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueResult {
    pub added: usize,
    pub ignored: usize,
    pub duplicates: usize,
    pub total_in_run: usize,
    pub was_already_running: bool,
}

#[derive(Debug, Clone)]
enum QueueEvent {
    Progress(ConvertProgressEvent),
    Item(ConvertItemEvent),
    Done(ConvertDoneEvent),
}

struct QueuedTask {
    path: PathBuf,
    key: String,
    overwrite: bool,
}

#[derive(Default)]
struct QueueState {
    running: bool,
    cancel_requested: bool,
    queue: VecDeque<QueuedTask>,
    queued_keys: HashSet<String>,
    in_flight_key: Option<String>,
    current_file: String,
    started_count: usize,
    total_enqueued: usize,
    ok: usize,
    exists: usize,
    skip: usize,
    err: usize,
}

#[derive(Clone, Default)]
pub struct ConversionManager {
    state: Arc<Mutex<QueueState>>,
}

type EventSink = Arc<dyn Fn(QueueEvent) + Send + Sync>;
type ConvertFn = Arc<dyn Fn(&Path, bool) -> ConvertItemEvent + Send + Sync>;

impl ConversionManager {
    pub fn cancel(&self) {
        if let Ok(mut st) = self.state.lock() {
            if st.running {
                st.cancel_requested = true;
                st.queue.clear();
                st.queued_keys.clear();
                st.total_enqueued = st.started_count;
            }
        }
    }

    pub fn enqueue_paths(
        &self,
        app: AppHandle,
        window_label: String,
        raw_paths: Vec<String>,
        overwrite: bool,
    ) -> EnqueueResult {
        let sink: EventSink = Arc::new(move |evt| match evt {
            QueueEvent::Progress(p) => {
                let _ = app.emit_to(&window_label, "convert-progress", p);
            }
            QueueEvent::Item(it) => {
                let _ = app.emit_to(&window_label, "convert-item", it);
            }
            QueueEvent::Done(d) => {
                let _ = app.emit_to(&window_label, "convert-done", d);
            }
        });
        let convert_fn: ConvertFn = Arc::new(convert_one_to_disk);
        self.enqueue_with_driver(&raw_paths, overwrite, sink, convert_fn)
    }

    fn enqueue_with_driver(
        &self,
        raw_paths: &[String],
        overwrite: bool,
        sink: EventSink,
        convert_fn: ConvertFn,
    ) -> EnqueueResult {
        // Walk directories & validate extensions BEFORE locking the queue mutex.
        let (docs, ignored) = collect_convertible_documents(raw_paths);

        let mut ignored_events: Vec<ConvertItemEvent> = Vec::with_capacity(ignored.len());
        for ig in &ignored {
            let file = ig
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();
            let folder = ig
                .parent()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default();
            ignored_events.push(ConvertItemEvent {
                status: "skip".to_string(),
                file: if file.is_empty() {
                    ig.to_string_lossy().into_owned()
                } else {
                    file
                },
                folder,
                target: ig.to_string_lossy().into_owned(),
                detail: "Unsupported file type".to_string(),
                can_edit: false,
            });
        }

        let mut should_spawn_worker = false;
        let mut progress_update: Option<ConvertProgressEvent> = None;
        let result: EnqueueResult;

        {
            let mut st = self.state.lock().unwrap_or_else(|p| p.into_inner());
            let was_already_running = st.running;

            let mut added = 0usize;
            let mut duplicates = 0usize;

            for doc_path in docs {
                let key = norm_dedup_key(&doc_path);
                let is_in_flight = st.in_flight_key.as_deref() == Some(key.as_str());
                if is_in_flight || st.queued_keys.contains(&key) {
                    duplicates += 1;
                    continue;
                }
                st.queued_keys.insert(key.clone());
                st.queue.push_back(QueuedTask {
                    path: doc_path,
                    key,
                    overwrite,
                });
                added += 1;
            }

            if was_already_running {
                // If user dropped new files right after pressing Cancel while last item was
                // still finishing, clear cancel_requested so the new drops are never lost.
                if added > 0 && st.cancel_requested {
                    st.cancel_requested = false;
                }
                st.total_enqueued += added;
                st.skip += ignored_events.len();
                if added > 0 {
                    progress_update = Some(ConvertProgressEvent {
                        current: st.started_count,
                        total: st.total_enqueued,
                        queued: st.queue.len(),
                        file: st.current_file.clone(),
                    });
                }
                result = EnqueueResult {
                    added,
                    ignored: ignored_events.len(),
                    duplicates,
                    total_in_run: st.total_enqueued,
                    was_already_running: true,
                };
            } else if added > 0 {
                st.running = true;
                st.cancel_requested = false;
                st.started_count = 0;
                st.total_enqueued = added;
                st.current_file.clear();
                st.ok = 0;
                st.exists = 0;
                st.skip = ignored_events.len();
                st.err = 0;
                should_spawn_worker = true;
                result = EnqueueResult {
                    added,
                    ignored: ignored_events.len(),
                    duplicates,
                    total_in_run: st.total_enqueued,
                    was_already_running: false,
                };
            } else {
                result = EnqueueResult {
                    added: 0,
                    ignored: ignored_events.len(),
                    duplicates,
                    total_in_run: 0,
                    was_already_running: false,
                };
            }
        }

        // Emit ignored items outside mutex lock
        for evt in ignored_events {
            sink(QueueEvent::Item(evt));
        }

        if let Some(prog) = progress_update {
            sink(QueueEvent::Progress(prog));
        }

        if should_spawn_worker {
            let state_arc = Arc::clone(&self.state);
            thread::spawn(move || {
                run_queue_worker(state_arc, sink, convert_fn);
            });
        }

        result
    }
}

fn run_queue_worker(state_arc: Arc<Mutex<QueueState>>, sink: EventSink, convert_fn: ConvertFn) {
    loop {
        let next_step: Result<(QueuedTask, ConvertProgressEvent), ConvertDoneEvent> = {
            let mut st = state_arc.lock().unwrap_or_else(|p| p.into_inner());
            st.in_flight_key = None;

            if st.cancel_requested {
                st.queue.clear();
                st.queued_keys.clear();
                st.running = false;
                st.cancel_requested = false;
                let done = ConvertDoneEvent {
                    ok: st.ok,
                    exists: st.exists,
                    skip: st.skip,
                    err: st.err,
                    total: st.started_count,
                    cancelled: true,
                };
                Err(done)
            } else if let Some(task) = st.queue.pop_front() {
                st.queued_keys.remove(&task.key);
                st.in_flight_key = Some(task.key.clone());
                st.started_count += 1;
                let file_name = task
                    .path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("document")
                    .to_string();
                st.current_file = file_name.clone();
                let progress = ConvertProgressEvent {
                    current: st.started_count,
                    total: st.total_enqueued,
                    queued: st.queue.len(),
                    file: file_name,
                };
                Ok((task, progress))
            } else {
                st.running = false;
                st.cancel_requested = false;
                let done = ConvertDoneEvent {
                    ok: st.ok,
                    exists: st.exists,
                    skip: st.skip,
                    err: st.err,
                    total: st.total_enqueued,
                    cancelled: false,
                };
                Err(done)
            }
        };

        match next_step {
            Ok((task, progress)) => {
                sink(QueueEvent::Progress(progress));
                let evt = convert_fn(&task.path, task.overwrite);
                {
                    let mut st = state_arc.lock().unwrap_or_else(|p| p.into_inner());
                    match evt.status.as_str() {
                        "ok" => st.ok += 1,
                        "exists" => st.exists += 1,
                        "skip" => st.skip += 1,
                        _ => st.err += 1,
                    }
                }
                sink(QueueEvent::Item(evt));
            }
            Err(done) => {
                sink(QueueEvent::Done(done));
                break;
            }
        }
    }
}

pub fn is_convertible_extension(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(ext.to_ascii_lowercase().as_str(), "pdf" | "epub")
}

fn norm_dedup_key(path: &Path) -> String {
    let abs = fs::canonicalize(path)
        .map(strip_win32_verbatim_prefix)
        .unwrap_or_else(|_| path.to_path_buf());
    #[cfg(target_os = "windows")]
    {
        abs.to_string_lossy().replace('/', "\\").to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        abs.to_string_lossy().into_owned()
    }
}

fn walk_dir_collect(dir: &Path, docs: &mut Vec<PathBuf>, seen: &mut HashSet<String>) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<PathBuf> = rd.filter_map(|e| e.ok().map(|x| x.path())).collect();
    entries.sort();
    for entry in entries {
        if entry.is_dir() {
            walk_dir_collect(&entry, docs, seen);
        } else if entry.is_file() && is_convertible_extension(&entry) {
            if seen.insert(norm_dedup_key(&entry)) {
                docs.push(entry);
            }
        }
    }
}

pub fn collect_convertible_documents(raw_paths: &[String]) -> (Vec<PathBuf>, Vec<PathBuf>) {
    let mut docs = Vec::new();
    let mut seen = HashSet::new();
    let mut ignored = Vec::new();

    for raw in raw_paths {
        let trimmed = raw.trim().trim_matches('"');
        if trimmed.is_empty() {
            continue;
        }
        let p = PathBuf::from(trimmed);
        if p.is_dir() {
            walk_dir_collect(&p, &mut docs, &mut seen);
        } else if p.is_file() && is_convertible_extension(&p) {
            if seen.insert(norm_dedup_key(&p)) {
                docs.push(p);
            }
        } else {
            ignored.push(p);
        }
    }
    (docs, ignored)
}

pub fn convert_one_to_disk(doc_path: &Path, overwrite: bool) -> ConvertItemEvent {
    let file_name = doc_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document")
        .to_string();
    let folder_path = doc_path.parent().unwrap_or_else(|| Path::new(""));
    let folder = folder_path.to_string_lossy().into_owned();
    let stem = doc_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("document");
    let ext = doc_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let out_path = folder_path.join(format!("{stem}.md"));

    if !overwrite && out_path.is_file() {
        return ConvertItemEvent {
            status: "exists".to_string(),
            file: file_name,
            folder,
            target: out_path.to_string_lossy().into_owned(),
            detail: "Already exists (kept safe)".to_string(),
            can_edit: true,
        };
    }

    let (source_tag, conv_res) = match ext.as_str() {
        "pdf" => ("PDF", pdf::convert_pdf_to_markdown(doc_path)),
        "epub" => ("EPUB", epub::convert_epub_to_markdown(doc_path)),
        _ => (
            "FILE",
            Err(ConvertOutcome::Skip("Unsupported file type".to_string())),
        ),
    };

    match conv_res {
        Ok(md_text) => match atomic_write_utf8(&out_path, &md_text) {
            Ok(()) => ConvertItemEvent {
                status: "ok".to_string(),
                file: file_name,
                folder,
                target: out_path.to_string_lossy().into_owned(),
                detail: format!("{source_tag} -> .md"),
                can_edit: true,
            },
            Err(e) => ConvertItemEvent {
                status: "error".to_string(),
                file: file_name,
                folder,
                target: doc_path.to_string_lossy().into_owned(),
                detail: e.message,
                can_edit: false,
            },
        },
        Err(ConvertOutcome::Skip(reason)) => ConvertItemEvent {
            status: "skip".to_string(),
            file: file_name,
            folder,
            target: doc_path.to_string_lossy().into_owned(),
            detail: reason,
            can_edit: false,
        },
        Err(ConvertOutcome::Error(msg)) => ConvertItemEvent {
            status: "error".to_string(),
            file: file_name,
            folder,
            target: doc_path.to_string_lossy().into_owned(),
            detail: msg,
            can_edit: false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    fn make_temp_pdfs(tag: &str, names: &[&str]) -> (PathBuf, Vec<String>) {
        let dir = std::env::temp_dir().join(format!("varaq_q_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut paths = Vec::new();
        for name in names {
            let p = dir.join(name);
            fs::write(&p, b"%PDF-1.4\n").unwrap();
            paths.push(p.to_string_lossy().into_owned());
        }
        (dir, paths)
    }

    #[test]
    fn appends_new_drops_to_tail_in_fifo_order_and_deduplicates_active_items() {
        let (dir, files) = make_temp_pdfs("fifo", &["a.pdf", "b.pdf", "c.pdf", "d.pdf"]);
        let mgr = ConversionManager::default();
        let (tx, rx) = mpsc::channel::<QueueEvent>();
        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let gate_rx = Arc::new(Mutex::new(gate_rx));
        let (started_tx, started_rx) = mpsc::channel::<String>();

        let sink: EventSink = Arc::new(move |e| {
            let _ = tx.send(e);
        });
        let convert_fn: ConvertFn = Arc::new(move |p, _| {
            let fname = p.file_name().unwrap().to_string_lossy().into_owned();
            let _ = started_tx.send(fname.clone());
            if fname == "a.pdf" {
                let _ = gate_rx.lock().unwrap().recv_timeout(Duration::from_secs(3));
            }
            ConvertItemEvent {
                status: "ok".to_string(),
                file: fname,
                folder: String::new(),
                target: p.to_string_lossy().into_owned(),
                detail: "PDF -> .md".to_string(),
                can_edit: true,
            }
        });

        // Batch 1: [a.pdf, b.pdf]
        let r1 = mgr.enqueue_with_driver(&files[0..2], true, Arc::clone(&sink), Arc::clone(&convert_fn));
        assert_eq!(r1.added, 2);
        assert!(!r1.was_already_running);

        // Wait until a.pdf is actively in-flight
        assert_eq!(started_rx.recv_timeout(Duration::from_secs(2)).unwrap(), "a.pdf");

        // While a.pdf is running, drop [a.pdf (in-flight dup), b.pdf (queued dup), c.pdf, d.pdf]
        let r2 = mgr.enqueue_with_driver(&files[0..4], true, Arc::clone(&sink), Arc::clone(&convert_fn));
        assert!(r2.was_already_running);
        assert_eq!(r2.added, 2);
        assert_eq!(r2.duplicates, 2);
        assert_eq!(r2.total_in_run, 4);

        // Release a.pdf and collect all events until Done
        let _ = gate_tx.send(());
        let mut processed_order = Vec::new();
        let mut done_event = None;
        while let Ok(evt) = rx.recv_timeout(Duration::from_secs(3)) {
            match evt {
                QueueEvent::Item(it) => processed_order.push(it.file),
                QueueEvent::Done(d) => {
                    done_event = Some(d);
                    break;
                }
                QueueEvent::Progress(_) => {}
            }
        }

        assert_eq!(processed_order, vec!["a.pdf", "b.pdf", "c.pdf", "d.pdf"]);
        let done = done_event.expect("must emit exactly one Done event after full queue drains");
        assert_eq!(done.ok, 4);
        assert_eq!(done.total, 4);
        assert!(!done.cancelled);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancel_drains_pending_queue_and_allows_clean_restart() {
        let (dir, files) = make_temp_pdfs("cancel", &["1.pdf", "2.pdf", "3.pdf"]);
        let mgr = ConversionManager::default();
        let (tx, rx) = mpsc::channel::<QueueEvent>();
        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let gate_rx = Arc::new(Mutex::new(gate_rx));
        let (started_tx, started_rx) = mpsc::channel::<String>();

        let sink: EventSink = Arc::new(move |e| {
            let _ = tx.send(e);
        });
        let convert_fn: ConvertFn = Arc::new(move |p, _| {
            let fname = p.file_name().unwrap().to_string_lossy().into_owned();
            let _ = started_tx.send(fname.clone());
            if fname == "1.pdf" {
                let _ = gate_rx.lock().unwrap().recv_timeout(Duration::from_secs(3));
            }
            ConvertItemEvent {
                status: "ok".to_string(),
                file: fname,
                folder: String::new(),
                target: p.to_string_lossy().into_owned(),
                detail: "ok".to_string(),
                can_edit: true,
            }
        });

        mgr.enqueue_with_driver(&files, true, Arc::clone(&sink), Arc::clone(&convert_fn));
        assert_eq!(started_rx.recv_timeout(Duration::from_secs(2)).unwrap(), "1.pdf");

        mgr.cancel();
        let _ = gate_tx.send(());

        let mut items = Vec::new();
        let mut done_ev = None;
        while let Ok(evt) = rx.recv_timeout(Duration::from_secs(3)) {
            match evt {
                QueueEvent::Item(it) => items.push(it.file),
                QueueEvent::Done(d) => {
                    done_ev = Some(d);
                    break;
                }
                QueueEvent::Progress(_) => {}
            }
        }
        assert_eq!(items, vec!["1.pdf"]);
        assert!(done_ev.unwrap().cancelled);

        // Fresh enqueue after cancel must start cleanly
        let r_after = mgr.enqueue_with_driver(&files[2..3], true, Arc::clone(&sink), Arc::clone(&convert_fn));
        assert!(!r_after.was_already_running);
        assert_eq!(r_after.added, 1);
        let mut done2 = None;
        while let Ok(evt) = rx.recv_timeout(Duration::from_secs(3)) {
            if let QueueEvent::Done(d) = evt {
                done2 = Some(d);
                break;
            }
        }
        assert_eq!(done2.unwrap().ok, 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
