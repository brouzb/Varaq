use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicUsize;
use std::sync::Mutex;

const MAX_RECENT_FILES: usize = 10;
const MAX_SCROLL_ENTRIES: usize = 120;
const DEFAULT_SIDEBAR_WIDTH: f64 = 304.0;

fn default_theme() -> String {
    "auto".to_string()
}

fn default_zoom() -> f64 {
    1.0
}

fn default_sidebar_open() -> bool {
    true
}

fn default_sidebar_width() -> f64 {
    DEFAULT_SIDEBAR_WIDTH
}

fn default_overwrite_existing() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFileEntry {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeometry {
    pub width: f64,
    pub height: f64,
    pub x: i32,
    pub y: i32,
    pub maximized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedState {
    #[serde(default)]
    pub recent_files: Vec<RecentFileEntry>,
    #[serde(default)]
    pub per_file_direction: HashMap<String, String>,
    #[serde(default)]
    pub per_file_scroll: HashMap<String, f64>,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_zoom")]
    pub zoom: f64,
    #[serde(default = "default_sidebar_open")]
    pub sidebar_open: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: f64,
    #[serde(default = "default_overwrite_existing")]
    pub overwrite_existing: bool,
    #[serde(default)]
    pub window: Option<WindowGeometry>,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            recent_files: Vec::new(),
            per_file_direction: HashMap::new(),
            per_file_scroll: HashMap::new(),
            theme: default_theme(),
            zoom: default_zoom(),
            sidebar_open: default_sidebar_open(),
            sidebar_width: default_sidebar_width(),
            overwrite_existing: default_overwrite_existing(),
            window: None,
        }
    }
}

impl PersistedState {
    pub fn record_recent_file(&mut self, path: &str, name: &str) {
        let key = normalize_path_key(path);
        self.recent_files
            .retain(|entry| normalize_path_key(&entry.path) != key);
        self.recent_files.insert(
            0,
            RecentFileEntry {
                path: path.to_string(),
                name: name.to_string(),
            },
        );
        self.recent_files.truncate(MAX_RECENT_FILES);
    }

    pub fn remove_recent_file(&mut self, path: &str) {
        let key = normalize_path_key(path);
        self.recent_files
            .retain(|entry| normalize_path_key(&entry.path) != key);
    }

    pub fn set_file_direction(&mut self, path: &str, direction: &str) {
        let key = normalize_path_key(path);
        let dir = match direction {
            "ltr" => "ltr",
            "rtl" => "rtl",
            _ => "auto",
        };
        if dir == "auto" {
            self.per_file_direction.remove(&key);
        } else {
            self.per_file_direction.insert(key, dir.to_string());
        }
    }

    pub fn set_file_scroll(&mut self, path: &str, scroll_top: f64) {
        let key = normalize_path_key(path);
        if !scroll_top.is_finite() || scroll_top <= 4.0 {
            self.per_file_scroll.remove(&key);
            return;
        }
        if self.per_file_scroll.len() >= MAX_SCROLL_ENTRIES
            && !self.per_file_scroll.contains_key(&key)
        {
            if let Some(evict_key) = self.per_file_scroll.keys().next().cloned() {
                self.per_file_scroll.remove(&evict_key);
            }
        }
        self.per_file_scroll.insert(key, scroll_top.round());
    }
}

pub fn normalize_path_key(path: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        path.replace('/', "\\").to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        path.to_string()
    }
}

pub fn load_persisted_state(config_dir: &Path) -> PersistedState {
    let state_path = config_dir.join("state.json");
    let Ok(raw) = fs::read_to_string(&state_path) else {
        return PersistedState::default();
    };
    let mut parsed: PersistedState = serde_json::from_str(&raw).unwrap_or_default();
    parsed.zoom = parsed.zoom.clamp(0.6, 2.5);
    parsed.sidebar_width = parsed.sidebar_width.clamp(220.0, 520.0);
    if !matches!(parsed.theme.as_str(), "auto" | "light" | "dark") {
        parsed.theme = default_theme();
    }
    parsed
}

pub fn save_persisted_state(config_dir: &Path, state: &PersistedState) {
    if fs::create_dir_all(config_dir).is_err() {
        return;
    }
    let state_path = config_dir.join("state.json");
    let Ok(json) = serde_json::to_string_pretty(state) else {
        return;
    };

    // Atomic write-and-rename prevents corrupted state.json on concurrent writes or crashes.
    let tmp_path = config_dir.join(format!("state.{}.tmp", std::process::id()));
    if fs::write(&tmp_path, &json).is_ok() {
        if fs::rename(&tmp_path, &state_path).is_err() {
            let _ = fs::write(&state_path, &json);
            let _ = fs::remove_file(&tmp_path);
        }
    } else {
        let _ = fs::write(&state_path, &json);
    }
}

pub struct AppRuntimeState {
    pub config_dir: PathBuf,
    pub persisted: Mutex<PersistedState>,
    pub pending_files: Mutex<HashMap<String, String>>,
    pub window_counter: AtomicUsize,
}

impl AppRuntimeState {
    pub fn new(config_dir: PathBuf) -> Self {
        let persisted = load_persisted_state(&config_dir);
        Self {
            config_dir,
            persisted: Mutex::new(persisted),
            pending_files: Mutex::new(HashMap::new()),
            window_counter: AtomicUsize::new(1),
        }
    }

    pub fn persist_snapshot(&self, guard: &PersistedState) {
        save_persisted_state(&self.config_dir, guard);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_files_dedup_and_cap() {
        let mut s = PersistedState::default();
        for i in 0..14 {
            s.record_recent_file(&format!("C:\\docs\\file{i}.md"), &format!("file{i}.md"));
        }
        assert_eq!(s.recent_files.len(), MAX_RECENT_FILES);
        assert_eq!(s.recent_files[0].name, "file13.md");

        s.record_recent_file("c:/docs/FILE5.MD", "FILE5.MD");
        assert_eq!(s.recent_files.len(), MAX_RECENT_FILES);
        assert_eq!(s.recent_files[0].name, "FILE5.MD");
    }

    #[test]
    fn file_direction_roundtrip() {
        let mut s = PersistedState::default();
        s.set_file_direction("D:\\Docs\\Fa.md", "rtl");
        assert_eq!(
            s.per_file_direction.get(&normalize_path_key("d:/docs/fa.md")),
            Some(&"rtl".to_string())
        );
        s.set_file_direction("D:\\Docs\\Fa.md", "auto");
        assert!(s
            .per_file_direction
            .get(&normalize_path_key("d:/docs/fa.md"))
            .is_none());
    }

    #[test]
    fn file_scroll_roundtrip_and_zero_cleanup() {
        let mut s = PersistedState::default();
        s.set_file_scroll("D:\\Docs\\Book.md", 1420.4);
        assert_eq!(
            s.per_file_scroll.get(&normalize_path_key("d:/docs/book.md")),
            Some(&1420.0)
        );
        s.set_file_scroll("D:\\Docs\\Book.md", 0.0);
        assert!(s
            .per_file_scroll
            .get(&normalize_path_key("d:/docs/book.md"))
            .is_none());
    }
}