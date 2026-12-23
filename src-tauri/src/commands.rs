use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

use crate::convert::{ConversionManager, EnqueueResult};
use crate::files::{
    read_markdown_document, resolve_editor_image_markdown_path, resolve_relative_markdown_path,
    reveal_path_in_explorer, save_html_export, save_markdown_document, FileError, OpenedDocument,
};
use crate::state::{AppRuntimeState, PersistedState};
use crate::watcher::FileWatcherRegistry;
use crate::window::{apply_appearance, initial_dark_guess};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupContext {
    pub initial_file: Option<String>,
    pub system_locale: String,
    pub persisted: PersistedState,
    pub vibrancy_mode: String,
    pub app_name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreferencesPatch {
    pub theme: Option<String>,
    pub zoom: Option<f64>,
    pub sidebar_open: Option<bool>,
    pub sidebar_width: Option<f64>,
    pub overwrite_existing: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorImageRef {
    pub alt: String,
    pub markdown_path: String,
}

fn resolve_system_locale() -> String {
    if let Ok(override_loc) = std::env::var("VARAQ_LOCALE") {
        if !override_loc.trim().is_empty() {
            return override_loc;
        }
    }
    sys_locale::get_locale().unwrap_or_else(|| "en-US".to_string())
}

#[tauri::command]
pub fn get_startup_context(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppRuntimeState>,
) -> StartupContext {
    let initial_file = state
        .pending_files
        .lock()
        .ok()
        .and_then(|mut map| map.remove(window.label()));

    let persisted = state
        .persisted
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let dark = initial_dark_guess(&persisted.theme, &window);
    let vibrancy_mode = apply_appearance(&window, dark).to_string();

    StartupContext {
        initial_file,
        system_locale: resolve_system_locale(),
        persisted,
        vibrancy_mode,
        app_name: app.package_info().name.clone(),
    }
}

#[tauri::command]
pub fn open_markdown_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppRuntimeState>,
    watchers: State<'_, FileWatcherRegistry>,
    path: String,
) -> Result<OpenedDocument, FileError> {
    let doc = read_markdown_document(&app, &path)?;

    if let Ok(mut guard) = state.persisted.lock() {
        guard.record_recent_file(&doc.path, &doc.file_name);
        state.persist_snapshot(&guard);
    }

    watchers.watch_for_window(
        app.clone(),
        window.label().to_string(),
        PathBuf::from(&doc.path),
    );

    Ok(doc)
}

#[tauri::command]
pub fn save_markdown_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppRuntimeState>,
    watchers: State<'_, FileWatcherRegistry>,
    path: String,
    content: String,
) -> Result<OpenedDocument, FileError> {
    let label = window.label().to_string();
    watchers.suppress_window_briefly(&label, Duration::from_millis(650));

    let doc = save_markdown_document(&app, &path, &content)?;

    if let Ok(mut guard) = state.persisted.lock() {
        guard.record_recent_file(&doc.path, &doc.file_name);
        state.persist_snapshot(&guard);
    }

    watchers.watch_for_window(app.clone(), label.clone(), PathBuf::from(&doc.path));
    watchers.suppress_window_briefly(&label, Duration::from_millis(650));

    Ok(doc)
}

#[tauri::command]
pub fn export_html_file(path: String, html: String) -> Result<String, FileError> {
    save_html_export(&path, &html)
}

#[tauri::command]
pub fn resolve_editor_image_path(
    doc_path: Option<String>,
    image_path: String,
) -> Result<EditorImageRef, FileError> {
    let (alt, markdown_path) =
        resolve_editor_image_markdown_path(doc_path.as_deref(), &image_path)?;
    Ok(EditorImageRef { alt, markdown_path })
}

#[tauri::command]
pub async fn start_conversion(
    app: AppHandle,
    window: WebviewWindow,
    manager: State<'_, ConversionManager>,
    paths: Vec<String>,
    overwrite: bool,
) -> Result<EnqueueResult, String> {
    let mgr = manager.inner().clone();
    let label = window.label().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        mgr.enqueue_paths(app, label, paths, overwrite)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cancel_conversion(manager: State<'_, ConversionManager>) {
    manager.cancel();
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), FileError> {
    reveal_path_in_explorer(&path)
}

#[tauri::command]
pub fn resolve_and_open_relative(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppRuntimeState>,
    watchers: State<'_, FileWatcherRegistry>,
    base_file: String,
    relative_path: String,
) -> Result<OpenedDocument, FileError> {
    let target = resolve_relative_markdown_path(&base_file, &relative_path)?;
    open_markdown_file(app, window, state, watchers, target)
}

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let allowed = trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:");
    if !allowed {
        return Err("Blocked unsupported external URL scheme.".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_default_apps_settings(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url("ms-settings:defaultapps", None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_window_appearance(window: WebviewWindow, is_dark: bool) -> String {
    apply_appearance(&window, is_dark).to_string()
}

#[tauri::command]
pub fn update_preferences(state: State<'_, AppRuntimeState>, patch: PreferencesPatch) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        if let Some(theme) = patch.theme {
            if matches!(theme.as_str(), "auto" | "light" | "dark") {
                guard.theme = theme;
            }
        }
        if let Some(zoom) = patch.zoom {
            guard.zoom = zoom.clamp(0.6, 2.5);
        }
        if let Some(sidebar_open) = patch.sidebar_open {
            guard.sidebar_open = sidebar_open;
        }
        if let Some(width) = patch.sidebar_width {
            if width.is_finite() {
                guard.sidebar_width = width.clamp(220.0, 520.0);
            }
        }
        if let Some(overwrite) = patch.overwrite_existing {
            guard.overwrite_existing = overwrite;
        }
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[tauri::command]
pub fn set_file_direction(
    state: State<'_, AppRuntimeState>,
    path: String,
    direction: String,
) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.set_file_direction(&path, &direction);
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[tauri::command]
pub fn set_file_scroll(state: State<'_, AppRuntimeState>, path: String, scroll_top: f64) {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.set_file_scroll(&path, scroll_top);
        state.persist_snapshot(&guard);
    }
}

#[tauri::command]
pub fn remove_recent_file(state: State<'_, AppRuntimeState>, path: String) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.remove_recent_file(&path);
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[tauri::command]
pub fn clear_recent_files(state: State<'_, AppRuntimeState>) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.recent_files.clear();
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}
