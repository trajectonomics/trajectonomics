//! The feedback window: the Help menu opens it, and it asks this shell to run
//! `traj feedback send` on the person's behalf.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::Manager;
use traj_desktop_supervisor::{
    FeedbackSent, feedback_args, feedback_client, parse_feedback_result,
};

use crate::{Shared, is_app_origin};

/// How long one send may take before the shell stops waiting for it.
const SEND_TIMEOUT: Duration = Duration::from_secs(30);
/// How long the sent state stays visible before the window closes.
const CLOSE_AFTER: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackSentJson {
    id: String,
    expires_on: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FeedbackContext {
    version: String,
    os: String,
}

/// The app version and operating system the "What we send" box names.
#[tauri::command]
pub fn feedback_context(app: tauri::AppHandle) -> FeedbackContext {
    FeedbackContext {
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS.to_owned(),
    }
}

/// Send one feedback message through the same `traj` the Dashboard runs.
#[tauri::command]
pub async fn send_feedback(
    app: tauri::AppHandle,
    message: String,
    reply_email: Option<String>,
) -> Result<FeedbackSentJson, String> {
    let traj = {
        let shared = app.state::<Arc<Shared>>();
        let path = shared
            .traj
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clone();
        path.ok_or_else(|| "traj_not_found".to_owned())?
    };
    let client = feedback_client(&app.package_info().version.to_string());
    let args = feedback_args(&message, reply_email.as_deref());

    let sent = tauri::async_runtime::spawn_blocking(move || run(&traj, &args, client.as_deref()))
        .await
        .map_err(|error| format!("traj_failed: {error}"))??;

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
    .inner_size(480.0, 600.0)
    .min_inner_size(360.0, 480.0)
    // The bundled page is the only thing this window may load, and it gets no loopback origin.
    .on_navigation(is_app_origin)
    .build();
}

fn run(traj: &Path, args: &[String], client: Option<&str>) -> Result<FeedbackSent, String> {
    let mut command = Command::new(traj);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(client) = client {
        command.env("TRAJ_INTAKE_CLIENT", client);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("traj_failed: {error}"))?;
    let mut stdout = child.stdout.take().expect("stdout is piped");
    let mut stderr = child.stderr.take().expect("stderr is piped");
    let out_reader = thread::spawn(move || read_to_string(&mut stdout));
    let err_reader = thread::spawn(move || read_to_string(&mut stderr));

    let deadline = Instant::now() + SEND_TIMEOUT;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {}
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("traj_failed: {error}"));
            }
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err("traj_timeout".to_owned());
        }
        thread::sleep(Duration::from_millis(25));
    };

    let printed = format!(
        "{}\n{}",
        out_reader.join().unwrap_or_default(),
        err_reader.join().unwrap_or_default()
    );
    parse_feedback_result(status.code(), &printed)
}

fn read_to_string(reader: &mut impl Read) -> String {
    let mut text = String::new();
    let _ = reader.read_to_string(&mut text);
    text
}
