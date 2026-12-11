//! The feedback window: the Help menu opens it, and it asks this shell to run
//! `traj feedback send` on the person's behalf.

use std::path::PathBuf;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::Manager;
use traj_desktop_supervisor::{
    feedback_args, feedback_client, parse_feedback_preview, parse_feedback_result, run_traj_json,
};

use crate::{Shared, is_app_origin, locate_app_traj};

/// How long one send may take before the shell stops waiting for it.
const SEND_TIMEOUT: Duration = Duration::from_secs(30);
/// How long the preview behind "What we send" may take.
const PREVIEW_TIMEOUT: Duration = Duration::from_secs(10);
/// How long the sent state stays visible before the window closes. The feedback capability
/// grants no window-close permission, so the shell closes the window itself, after giving the
/// person time to read the kept-until line.
const CLOSE_AFTER: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackSentJson {
    id: String,
    expires_on: String,
}

/// The identity `traj` puts on the send, as the "What we send" box names it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackContext {
    app: String,
    app_version: String,
    platform: Option<String>,
    lang: String,
}

/// The `traj` to run: the worker's, or one located now when the menu was used before the worker
/// stored it, or when the worker's own lookup failed.
fn traj_for(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let shared = app.state::<Arc<Shared>>();
    let cached = shared
        .traj
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .clone();
    if let Some(path) = cached {
        return Ok(path);
    }
    let found = locate_app_traj().map_err(|_| "traj_not_found".to_owned())?;
    *shared
        .traj
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = Some(found.clone());
    Ok(found)
}

/// The environment every feedback run carries: the client the intake service sees.
fn intake_env(app: &tauri::AppHandle) -> Vec<(String, String)> {
    feedback_client(&app.package_info().version.to_string())
        .map(|client| vec![("TRAJ_INTAKE_CLIENT".to_owned(), client)])
        .unwrap_or_default()
}

/// The app, version, platform and language the next send will name.
#[tauri::command]
pub async fn feedback_context(app: tauri::AppHandle) -> Result<FeedbackContext, String> {
    let traj = traj_for(&app)?;
    let env = intake_env(&app);
    let args = vec![
        "feedback".to_owned(),
        "preview".to_owned(),
        "--json".to_owned(),
        "--".to_owned(),
        ".".to_owned(),
    ];

    let (code, stdout, _stderr) = tauri::async_runtime::spawn_blocking(move || {
        run_traj_json(&traj, &args, &env, PREVIEW_TIMEOUT)
    })
    .await
    .map_err(|error| format!("traj_failed: {error}"))??;
    if code != Some(0) {
        return Err("traj_failed".to_owned());
    }

    let preview = parse_feedback_preview(&stdout)?;
    Ok(FeedbackContext {
        app: preview.app,
        app_version: preview.app_version,
        platform: preview.platform,
        lang: preview.lang,
    })
}

/// Send one feedback message through the same `traj` the Dashboard runs.
#[tauri::command]
pub async fn send_feedback(
    app: tauri::AppHandle,
    message: String,
    reply_email: Option<String>,
) -> Result<FeedbackSentJson, String> {
    let traj = traj_for(&app)?;
    let env = intake_env(&app);
    let args = feedback_args(&message, reply_email.as_deref());

    let (code, stdout, stderr) = tauri::async_runtime::spawn_blocking(move || {
        run_traj_json(&traj, &args, &env, SEND_TIMEOUT)
    })
    .await
    .map_err(|error| format!("traj_failed: {error}"))??;
    let sent = parse_feedback_result(code, &stdout, &stderr)?;

    let app = app.clone();
    std::mem::drop(tauri::async_runtime::spawn_blocking(move || {
        thread::sleep(CLOSE_AFTER);
        if let Some(window) = app.get_webview_window("feedback") {
            let _ = window.close();
        }
    }));

    Ok(FeedbackSentJson {
        id: sent.id,
        expires_on: sent.expires_on,
    })
}

/// Open the feedback window, or bring it back to the front when it is already open.
pub fn open(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("feedback") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return;
    }
    let _ = tauri::WebviewWindowBuilder::new(
        app,
        "feedback",
        tauri::WebviewUrl::App("feedback.html".into()),
    )
    .title("Send feedback")
    .theme(Some(tauri::Theme::Light))
    .inner_size(480.0, 600.0)
    .min_inner_size(360.0, 480.0)
    // The bundled page is the only thing this window may load, and it gets no loopback origin.
    .on_navigation(is_app_origin)
    .build();
}
