use std::sync::Arc;

use tauri::Manager;

use crate::{Shared, spawn_worker};

/// "Try again" on the bundled loading page: run the start worker once more.
///
/// Granted only to the main window with no remote origin (`capabilities/loading.json`), so
/// the loopback Dashboard page, which loads from a remote origin in this same window,
/// cannot call it. The guards here are the second lock: never once the Dashboard is open,
/// and never twice at once.
///
/// Lives in its own module, like the feedback commands: a `#[tauri::command]` in the
/// crate root collides with the app-manifest codegen (`__cmd__retry_start` defined twice).
#[tauri::command]
pub fn retry_start(app: tauri::AppHandle) -> Result<(), String> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let already_open = shared
        .loopback
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .is_some();
    if already_open {
        return Err("already_open".to_owned());
    }
    let Some(window) = app.get_webview_window("main") else {
        return Err("no_window".to_owned());
    };
    if spawn_worker(shared, window) {
        Ok(())
    } else {
        Err("already_starting".to_owned())
    }
}
