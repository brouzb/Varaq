mod commands;
mod convert;
mod files;
mod state;
mod watcher;
mod window;

use convert::ConversionManager;
use files::extract_cli_file_arg;
use state::AppRuntimeState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Manager;
use watcher::FileWatcherRegistry;
use window::{apply_appearance, create_reader_window, initial_dark_guess, wire_window_events};

#[derive(Default)]
struct EarlyLaunchQueue {
    setup_ready: AtomicBool,
    pending_paths: Mutex<Vec<String>>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(EarlyLaunchQueue::default())
        .manage(FileWatcherRegistry::default())
        .manage(ConversionManager::default())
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
                .unwrap_or_else(|_| std::env::temp_dir().join("Varaq"));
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
                apply_appearance(&main_win, dark);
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
            commands::get_startup_context,
            commands::open_markdown_file,
            commands::save_markdown_file,
            commands::export_html_file,
            commands::resolve_editor_image_path,
            commands::start_conversion,
            commands::cancel_conversion,
            commands::reveal_in_explorer,
            commands::resolve_and_open_relative,
            commands::open_external_url,
            commands::open_default_apps_settings,
            commands::set_window_appearance,
            commands::update_preferences,
            commands::set_file_direction,
            commands::set_file_scroll,
            commands::remove_recent_file,
            commands::clear_recent_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Varaq");
}
