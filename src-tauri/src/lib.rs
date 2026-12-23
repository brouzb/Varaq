mod files;
mod state;
mod watcher;

use files::{
    extract_cli_file_arg, read_markdown_document, resolve_relative_markdown_path, FileError,
    OpenedDocument,
};
use serde::{Deserialize, Serialize};
use state::{AppRuntimeState, PersistedState, WindowGeometry};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::window::Color;
use tauri::{AppHandle, Manager, State, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_opener::OpenerExt;
use watcher::FileWatcherRegistry;

#[derive(Default)]
struct EarlyLaunchQueue {
    setup_ready: AtomicBool,
    pending_paths: Mutex<Vec<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct StartupContext {
    initial_file: Option<String>,
    system_locale: String,
    persisted: PersistedState,
    vibrancy_mode: String,
    app_name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreferencesPatch {
    theme: Option<String>,
    zoom: Option<f64>,
    sidebar_open: Option<bool>,
    sidebar_width: Option<f64>,
}

fn resolve_system_locale() -> String {
    if let Ok(override_loc) = std::env::var("MDVIEW_LOCALE") {
        if !override_loc.trim().is_empty() {
            return override_loc;
        }
    }
    sys_locale::get_locale().unwrap_or_else(|| "en-US".to_string())
}

fn apply_appearance_internal(window: &WebviewWindow, is_dark: bool) -> &'static str {
    let theme = if is_dark { Theme::Dark } else { Theme::Light };
    let _ = window.set_theme(Some(theme));

    if window_vibrancy::apply_mica(window, Some(is_dark)).is_ok() {
        let _ = window.set_background_color(Some(Color(0, 0, 0, 0)));
        "mica"
    } else {
        let solid = if is_dark {
            Color(20, 20, 22, 255)
        } else {
            Color(245, 245, 247, 255)
        };
        let _ = window.set_background_color(Some(solid));
        "solid"
    }
}

fn initial_dark_guess(theme_pref: &str, window: &WebviewWindow) -> bool {
    match theme_pref {
        "dark" => true,
        "light" => false,
        _ => matches!(window.theme(), Ok(Theme::Dark)),
    }
}

fn save_window_geometry(window: &WebviewWindow, state: &AppRuntimeState) {
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let is_maximized = window.is_maximized().unwrap_or(false);
    let Ok(size) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let width = (size.width as f64 / scale).clamp(480.0, 4000.0);
    let height = (size.height as f64 / scale).clamp(380.0, 3000.0);

    let (x, y) = match window.outer_position() {
        Ok(pos) => (pos.x.max(-200), pos.y.max(-50)),
        Err(_) => (100, 100),
    };

    if let Ok(mut guard) = state.persisted.lock() {
        guard.window = Some(WindowGeometry {
            width,
            height,
            x,
            y,
            maximized: is_maximized,
        });
        state.persist_snapshot(&guard);
    }
}

fn wire_window_events(window: &WebviewWindow) {
    let win_clone = window.clone();
    let label = window.label().to_string();

    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { .. } => {
            let app = win_clone.app_handle();
            if let Some(state) = app.try_state::<AppRuntimeState>() {
                save_window_geometry(&win_clone, state.inner());
            }
            if let Some(watchers) = app.try_state::<FileWatcherRegistry>() {
                watchers.unwatch_window(&label);
            }
        }
        WindowEvent::Destroyed => {
            let app = win_clone.app_handle();
            if let Some(watchers) = app.try_state::<FileWatcherRegistry>() {
                watchers.unwatch_window(&label);
            }
        }
        _ => {}
    });
}

fn create_reader_window(app: &AppHandle, initial_file: Option<String>) {
    let Some(state) = app.try_state::<AppRuntimeState>() else {
        return;
    };
    let n = state.window_counter.fetch_add(1, Ordering::Relaxed);
    let label = format!("doc-{n}");

    if let Some(path) = initial_file {
        if let Ok(mut pending) = state.pending_files.lock() {
            pending.insert(label.clone(), path);
        }
    }

    let (width, height, pos_offset) = {
        let guard = state.persisted.lock().ok();
        let geom = guard.as_ref().and_then(|g| g.window.as_ref());
        let w = geom.map(|g| g.width.clamp(480.0, 3000.0)).unwrap_or(980.0);
        let h = geom.map(|g| g.height.clamp(380.0, 2200.0)).unwrap_or(740.0);
        let offset = ((n % 6) as f64) * 28.0;
        (w, h, offset)
    };

    let app_name = app.package_info().name.clone();
    let mut builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title(app_name)
        .inner_size(width, height)
        .min_inner_size(480.0, 380.0)
        .decorations(true)
        .transparent(true)
        .visible(false);

    if let Ok(guard) = state.persisted.lock() {
        if let Some(geom) = &guard.window {
            let x = (geom.x as f64 + pos_offset).max(20.0);
            let y = (geom.y as f64 + pos_offset).max(20.0);
            builder = builder.position(x, y);
        }
    }

    if let Ok(win) = builder.build() {
        wire_window_events(&win);
        let theme_pref = state
            .persisted
            .lock()
            .map(|g| g.theme.clone())
            .unwrap_or_else(|_| "auto".to_string());
        let dark = initial_dark_guess(&theme_pref, &win);
        apply_appearance_internal(&win, dark);
    }
}

#[tauri::command]
fn get_startup_context(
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
    let vibrancy_mode = apply_appearance_internal(&window, dark).to_string();

    StartupContext {
        initial_file,
        system_locale: resolve_system_locale(),
        persisted,
        vibrancy_mode,
        app_name: app.package_info().name.clone(),
    }
}

#[tauri::command]
fn open_markdown_file(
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
fn resolve_and_open_relative(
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
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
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
fn open_default_apps_settings(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url("ms-settings:defaultapps", None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_window_appearance(window: WebviewWindow, is_dark: bool) -> String {
    apply_appearance_internal(&window, is_dark).to_string()
}

#[tauri::command]
fn update_preferences(state: State<'_, AppRuntimeState>, patch: PreferencesPatch) -> PersistedState {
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
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[tauri::command]
fn set_file_direction(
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
fn set_file_scroll(state: State<'_, AppRuntimeState>, path: String, scroll_top: f64) {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.set_file_scroll(&path, scroll_top);
        state.persist_snapshot(&guard);
    }
}

#[tauri::command]
fn remove_recent_file(state: State<'_, AppRuntimeState>, path: String) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.remove_recent_file(&path);
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[tauri::command]
fn clear_recent_files(state: State<'_, AppRuntimeState>) -> PersistedState {
    if let Ok(mut guard) = state.persisted.lock() {
        guard.recent_files.clear();
        state.persist_snapshot(&guard);
        return guard.clone();
    }
    PersistedState::default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(EarlyLaunchQueue::default())
        .manage(FileWatcherRegistry::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let file_arg = extract_cli_file_arg(&args);
            let queue = app.state::<EarlyLaunchQueue>();
            if !queue.setup_ready.load(Ordering::Acquire) {
                if let Some(path) = file_arg {
                    if let Ok(mut pending) = queue.pending_paths.lock() {
                        pending.push(path);
                    }
                }
                return;
            }

            let app_handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Some(file_path) = file_arg {
                    create_reader_window(&app_handle, Some(file_path));
                } else if let Some(existing) = app_handle.webview_windows().values().next() {
                    let _ = existing.unminimize();
                    let _ = existing.set_focus();
                } else {
                    create_reader_window(&app_handle, None);
                }
            });
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("MDView"));
            let runtime_state = AppRuntimeState::new(config_dir);

            let args: Vec<String> = std::env::args().collect();
            if let Some(initial_file) = extract_cli_file_arg(&args) {
                if let Ok(mut pending) = runtime_state.pending_files.lock() {
                    pending.insert("main".to_string(), initial_file);
                }
            }

            let saved_geom = runtime_state
                .persisted
                .lock()
                .ok()
                .and_then(|g| g.window.clone());
            let theme_pref = runtime_state
                .persisted
                .lock()
                .map(|g| g.theme.clone())
                .unwrap_or_else(|_| "auto".to_string());

            app.manage(runtime_state);

            if let Some(main_win) = app.get_webview_window("main") {
                if let Some(geom) = saved_geom {
                    let _ = main_win.set_size(tauri::LogicalSize::new(
                        geom.width.clamp(480.0, 3000.0),
                        geom.height.clamp(380.0, 2200.0),
                    ));
                    let _ = main_win.set_position(tauri::PhysicalPosition::new(
                        geom.x.max(-200),
                        geom.y.max(-50),
                    ));
                    if geom.maximized {
                        let _ = main_win.maximize();
                    }
                }
                wire_window_events(&main_win);
                let dark = initial_dark_guess(&theme_pref, &main_win);
                apply_appearance_internal(&main_win, dark);
            }

            let queue = app.state::<EarlyLaunchQueue>();
            queue.setup_ready.store(true, Ordering::Release);
            let queued_paths: Vec<String> = queue
                .pending_paths
                .lock()
                .map(|mut p| p.drain(..).collect())
                .unwrap_or_default();
            for queued_path in queued_paths {
                create_reader_window(app.handle(), Some(queued_path));
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_startup_context,
            open_markdown_file,
            resolve_and_open_relative,
            open_external_url,
            open_default_apps_settings,
            set_window_appearance,
            update_preferences,
            set_file_direction,
            set_file_scroll,
            remove_recent_file,
            clear_recent_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MDView");
}
