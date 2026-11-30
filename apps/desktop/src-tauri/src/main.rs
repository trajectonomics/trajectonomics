use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{Datelike, Local};
use tauri::plugin::Builder as PluginBuilder;
use tauri::webview::PageLoadEvent;
use tauri::{Manager, RunEvent, Url, WebviewWindow};
use traj_desktop_supervisor::{
    LocateError, Running, StartError, dashboard_args, locate_traj, start,
};

type Child = Arc<Mutex<Option<Running>>>;
type Allowed = Arc<Mutex<Option<Url>>>;

fn is_executable(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(path)
            .map(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

/// The app's own origin, or the exact loopback origin the ready line named.
fn is_allowed(url: &Url, allowed: &Allowed) -> bool {
    if url.scheme() == "tauri"
        || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost"))
    {
        return true;
    }
    let guard = allowed.lock().unwrap_or_else(|error| error.into_inner());
    match guard.as_ref() {
        Some(expected) => {
            url.scheme() == expected.scheme()
                && url.host_str() == expected.host_str()
                && url.port_or_known_default() == expected.port_or_known_default()
        }
        None => false,
    }
}

fn is_loopback(url: &Url, allowed: &Allowed) -> bool {
    !is_app_origin(url) && is_allowed(url, allowed)
}

fn is_app_origin(url: &Url) -> bool {
    url.scheme() == "tauri" || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost"))
}

fn show_error(window: &WebviewWindow<tauri::Wry>, message: &str) {
    let script = format!(
        "(() => {{ const element = document.getElementById('error'); if (element) {{ element.textContent = {}; }} document.body.classList.add('failed'); }})()",
        serde_json::to_string(message)
            .unwrap_or_else(|_| "\"Could not start the Dashboard.\"".to_owned()),
    );
    let _ = window.eval(script);
}

fn main() {
    let child: Child = Arc::new(Mutex::new(None));
    let allowed: Allowed = Arc::new(Mutex::new(None));
    let done = Arc::new(AtomicBool::new(false));
    let smoke =
        std::env::var_os("TRAJ_DESKTOP_SMOKE").as_deref() == Some(std::ffi::OsStr::new("1"));

    if smoke {
        let timeout_flag = Arc::clone(&done);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(90));
            if !timeout_flag.load(Ordering::SeqCst) {
                eprintln!("smoke: timed out waiting for the Dashboard");
                std::process::exit(1);
            }
        });
    }

    let guard_allowed = Arc::clone(&allowed);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            PluginBuilder::<tauri::Wry>::new("desktop-navigation-guard")
                .on_navigation(move |_webview, url| {
                    if is_allowed(url, &guard_allowed) {
                        return true;
                    }
                    if url.scheme() == "http" || url.scheme() == "https" {
                        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .build(),
        )
        .manage(child.clone())
        .on_page_load({
            let page_child = Arc::clone(&child);
            let page_allowed = Arc::clone(&allowed);
            let page_done = Arc::clone(&done);
            move |_webview, payload| {
                if !smoke
                    || payload.event() != PageLoadEvent::Finished
                    || !is_loopback(payload.url(), &page_allowed)
                {
                    return;
                }
                println!("smoke: loaded {}", payload.url());
                let _ = io::stdout().flush();
                page_done.store(true, Ordering::SeqCst);
                if let Some(running) = page_child
                    .lock()
                    .unwrap_or_else(|error| error.into_inner())
                    .take()
                {
                    let _ = running.stop(Duration::from_secs(5));
                }
                std::process::exit(0);
            }
        })
        .setup({
            let setup_child = Arc::clone(&child);
            let setup_allowed = Arc::clone(&allowed);
            move |app| {
                let window = app
                    .get_webview_window("main")
                    .expect("tauri.conf.json defines the main window");
                std::thread::spawn(move || {
                    let report = |message: &str| {
                        if smoke {
                            eprintln!("smoke: failed {message}");
                            let _ = io::stderr().flush();
                            std::process::exit(2);
                        }
                        show_error(&window, message);
                    };

                    let traj = match locate_traj(
                        std::env::var_os("TRAJ_DESKTOP_TRAJ"),
                        std::env::var_os("PATH"),
                        std::env::var_os("HOME").map(PathBuf::from),
                        &is_executable,
                    ) {
                        Ok(path) => path,
                        Err(LocateError::NotFound) => {
                            report(
                                "Trajectonomics needs the traj command. Install it from https://trajectonomics.com/docs and open this app again.",
                            );
                            return;
                        }
                        Err(error) => {
                            report(&error.to_string());
                            return;
                        }
                    };

                    let today = Local::now().date_naive();
                    let today = traj_desktop_supervisor::Ymd {
                        year: today.year(),
                        month: today.month(),
                        day: today.day(),
                    };
                    match start(&traj, &dashboard_args(today), Duration::from_secs(120)) {
                        Ok(running) => {
                            let url = match Url::parse(running.url()) {
                                Ok(url) => url,
                                Err(error) => {
                                    report(&format!("The Dashboard gave an invalid URL: {error}"));
                                    return;
                                }
                            };
                            *setup_allowed
                                .lock()
                                .unwrap_or_else(|error| error.into_inner()) = Some(url.clone());
                            *setup_child
                                .lock()
                                .unwrap_or_else(|error| error.into_inner()) = Some(running);
                            if let Err(error) = window.navigate(url) {
                                report(&format!("Could not open the Dashboard: {error}"));
                            }
                        }
                        Err(error) => {
                            let message = match &error {
                                StartError::Exited { stderr, .. }
                                    if stderr.contains("ledger_missing") =>
                                {
                                    "There is no ledger yet. Run `traj init` in a terminal, then open this app again."
                                }
                                _ => return report(&error.to_string()),
                            };
                            report(message);
                        }
                    }
                });
                Ok(())
            }
        })
        .build(tauri::generate_context!())
        .expect("could not build the Trajectonomics Desktop app")
        .run({
            let run_child = Arc::clone(&child);
            move |_app, event| {
                if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
                    if let Some(running) = run_child
                        .lock()
                        .unwrap_or_else(|error| error.into_inner())
                        .take()
                    {
                        let _ = running.stop(Duration::from_secs(5));
                    }
                }
            }
        });
}
