use std::sync::atomic::Ordering;
use tauri::window::Color;
use tauri::{AppHandle, Manager, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::state::{AppRuntimeState, WindowGeometry};
use crate::convert::ConversionManager;
use crate::watcher::FileWatcherRegistry;

pub fn apply_appearance(window: &WebviewWindow, is_dark: bool) -> &'static str {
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

pub fn initial_dark_guess(theme_pref: &str, window: &WebviewWindow) -> bool {
    match theme_pref {
        "dark" => true,
        "light" => false,
        _ => matches!(window.theme(), Ok(Theme::Dark)),
    }
}

pub fn save_window_geometry(window: &WebviewWindow, state: &AppRuntimeState) {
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

pub fn wire_window_events(window: &WebviewWindow) {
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
            if app.webview_windows().len() <= 1 {
                if let Some(conv) = app.try_state::<ConversionManager>() {
                    conv.cancel();
                }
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

pub fn create_reader_window(app: &AppHandle, initial_file: Option<String>) {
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
        let w = geom.map(|g| g.width.clamp(480.0, 3000.0)).unwrap_or(1060.0);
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
        apply_appearance(&win, dark);
    }
}
