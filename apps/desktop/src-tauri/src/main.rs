use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{Datelike, Local};
use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewWindowBuilder};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindow};
use traj_desktop_supervisor::navigate::{self, Navigation};
use traj_desktop_supervisor::{
    LocateError, StartError, StartPageError, Supervisor, dashboard_args,
    dashboard_args_without_household, is_dashboard_title, locate_error, locate_traj, message_error,
    retry_without_household, start_error,
};

mod feedback;

struct Shared {
    supervisor: Mutex<Option<Supervisor>>,
    shutting_down: AtomicBool,
    /// Whether a start worker is running, so "Try again" cannot start a second one.
    starting: AtomicBool,
    pending_error: Mutex<Option<StartPageError>>,
    loopback: Mutex<Option<Url>>,
    /// The `traj` the worker located; feedback runs the same binary the Dashboard does.
    traj: Mutex<Option<PathBuf>>,
    smoke: bool,
}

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

/// The `openretire` command this app runs, located one way for the worker and for feedback.
fn locate_app_traj() -> Result<PathBuf, LocateError> {
    locate_traj(
        std::env::var_os("TRAJ_DESKTOP_TRAJ"),
        std::env::var_os("PATH"),
        std::env::var_os("HOME").map(PathBuf::from),
        &is_executable,
    )
}

fn shutdown(shared: &Shared) {
    shared.shutting_down.store(true, Ordering::SeqCst);
    // Hold the lock while stopping: a second caller (a signal during a window close) waits here
    // until traj is gone, instead of finding nothing and exiting before the SIGKILL.
    let mut slot = shared
        .supervisor
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    if let Some(supervisor) = slot.take() {
        let _ = supervisor.stop(Duration::from_secs(5));
    }
}

/// Hand one failed start to the loading page (`ui/index.js`): the next step, the detail
/// behind Details, and the install link where there is one. Serialised as JSON, so no part
/// of the failure can break out of the script.
fn error_script(page_error: &StartPageError) -> String {
    let payload = serde_json::json!({
        "message": page_error.next_step,
        "detail": page_error.detail,
        "linkUrl": page_error.link_url,
        "linkLabel": page_error.link_label,
    })
    .to_string();
    format!(
        "(() => {{ const payload = {payload}; const apply = () => {{ if (window.__openRetireStartError) {{ window.__openRetireStartError(payload); }} else {{ const e = document.getElementById('error-next'); if (e) e.textContent = payload.message; const box = document.getElementById('error'); if (box) box.hidden = false; document.body && document.body.classList.add('failed'); }} }}; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', apply, {{ once: true }}) : apply(); }})()"
    )
}

fn report(shared: &Shared, window: &WebviewWindow<tauri::Wry>, page_error: StartPageError) {
    if shared.smoke {
        eprintln!("smoke: failed {}", page_error.next_step);
        if let Some(detail) = &page_error.detail {
            eprintln!("{detail}");
        }
        let _ = io::stderr().flush();
        shutdown(shared);
        std::process::exit(2);
    }
    *shared
        .pending_error
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = Some(page_error.clone());
    let _ = window.eval(error_script(&page_error));
}

fn is_app_origin(url: &Url) -> bool {
    matches!(
        navigate::decide(url, None, cfg!(windows)),
        Navigation::Allow
    )
}

fn send_feedback_menu(app: &tauri::AppHandle<tauri::Wry>) -> tauri::Result<Menu<tauri::Wry>> {
    let item = MenuItem::with_id(app, "send-feedback", "Send feedback…", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    {
        // Start from the standard macOS menu, so Edit, copy/paste and Quit survive, and add the
        // item to its Help submenu rather than replacing the whole menu bar.
        let menu = Menu::default(app)?;
        let mut appended = false;
        for entry in menu.items()? {
            if entry.id() == tauri::menu::HELP_SUBMENU_ID
                && let Some(help) = entry.as_submenu()
            {
                help.append(&item)?;
                appended = true;
                break;
            }
        }
        if !appended {
            let help = Submenu::with_items(app, "Help", true, &[&item])?;
            help.set_as_help_menu_for_nsapp()?;
            menu.append(&help)?;
        }
        Ok(menu)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let help = Submenu::with_items(app, "Help", true, &[&item])?;
        Menu::with_items(app, &[&help])
    }
}

fn same_origin(url: &Url, loopback: &Url) -> bool {
    url.scheme() == loopback.scheme()
        && url.host_str() == loopback.host_str()
        && url.port_or_known_default() == loopback.port_or_known_default()
}

#[cfg(unix)]
fn watch_signals(shared: Arc<Shared>) {
    use signal_hook::consts::{SIGHUP, SIGINT, SIGTERM};
    use signal_hook::iterator::Signals;

    std::thread::spawn(move || {
        let mut signals =
            Signals::new([SIGTERM, SIGINT, SIGHUP]).expect("could not install signal handlers");
        if let Some(signal) = signals.forever().next() {
            shutdown(&shared);
            std::process::exit(128 + signal);
        }
    });
}

fn run_worker(window: WebviewWindow<tauri::Wry>, shared: Arc<Shared>) {
    if shared.shutting_down.load(Ordering::SeqCst) {
        return;
    }
    let traj = match locate_app_traj() {
        Ok(path) => path,
        Err(error) => {
            report(&shared, &window, locate_error(&error));
            return;
        }
    };
    *shared
        .traj
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = Some(traj.clone());

    let today = Local::now().date_naive();
    let today = traj_desktop_supervisor::Ymd {
        year: today.year(),
        month: today.month(),
        day: today.day(),
    };

    // Check, spawn and store under one lock, so a shutdown either runs before the spawn (and none
    // happens) or waits for the store (and stops what was spawned). Nothing is left unowned.
    let spawn = |args: &[String]| -> Option<Result<Supervisor, StartError>> {
        let mut slot = shared
            .supervisor
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if shared.shutting_down.load(Ordering::SeqCst) {
            return None;
        }
        Some(
            Supervisor::spawn(&traj, args, &|_| {}).inspect(|supervisor| {
                *slot = Some(supervisor.clone());
            }),
        )
    };
    let mut supervisor = match spawn(&dashboard_args(today)) {
        Some(Ok(supervisor)) => supervisor,
        Some(Err(error)) => {
            report(&shared, &window, start_error(&error));
            return;
        }
        None => return,
    };
    let mut retried = false;

    loop {
        match supervisor.wait_ready(Duration::from_secs(120)) {
            Ok(ready) => {
                let url = match Url::parse(&ready) {
                    Ok(url) => url,
                    Err(error) => {
                        report(
                            &shared,
                            &window,
                            message_error(&format!("The Dashboard gave an invalid URL: {error}")),
                        );
                        return;
                    }
                };
                *shared
                    .loopback
                    .lock()
                    .unwrap_or_else(|error| error.into_inner()) = Some(url.clone());
                if let Err(error) = window.navigate(url) {
                    // The page never opened: stop the Dashboard and clear the slot, so
                    // "Try again" can start it again instead of refusing as already open.
                    let _ = supervisor.stop(Duration::from_secs(5));
                    *shared
                        .loopback
                        .lock()
                        .unwrap_or_else(|error| error.into_inner()) = None;
                    report(
                        &shared,
                        &window,
                        message_error(&format!("Could not open the Dashboard: {error}")),
                    );
                }
                return;
            }
            Err(StartError::Stopped) => return,
            Err(error) => {
                if !retried
                    && let StartError::Exited { code, stderr } = &error
                    && retry_without_household(*code, stderr)
                {
                    retried = true;
                    eprintln!(
                        "openretire does not take --horizon-from; starting it again without the flag."
                    );
                    supervisor = match spawn(&dashboard_args_without_household(today)) {
                        Some(Ok(supervisor)) => supervisor,
                        Some(Err(error)) => {
                            report(&shared, &window, start_error(&error));
                            return;
                        }
                        None => return,
                    };
                    continue;
                }
                report(&shared, &window, start_error(&error));
                return;
            }
        }
    }
}

/// Run the start worker once, unless one is already running. The first launch and
/// "Try again" share this one gate, so no path can start two workers at once.
fn spawn_worker(shared: Arc<Shared>, window: WebviewWindow<tauri::Wry>) -> bool {
    if shared
        .starting
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return false;
    }
    *shared
        .pending_error
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = None;
    std::thread::spawn(move || {
        run_worker(window, Arc::clone(&shared));
        shared.starting.store(false, Ordering::SeqCst);
    });
    true
}

/// "Try again" on the bundled loading page: run the start worker once more.
///
/// Granted only to the main window with no remote origin (`capabilities/loading.json`), so
/// the loopback Dashboard page, which loads from a remote origin in this same window,
/// cannot call it. The guards here are the second lock: never once the Dashboard is open,
/// and never twice at once.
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

fn main() {
    let smoke =
        std::env::var_os("TRAJ_DESKTOP_SMOKE").as_deref() == Some(std::ffi::OsStr::new("1"));
    let shared = Arc::new(Shared {
        supervisor: Mutex::new(None),
        shutting_down: AtomicBool::new(false),
        starting: AtomicBool::new(false),
        pending_error: Mutex::new(None),
        loopback: Mutex::new(None),
        traj: Mutex::new(None),
        smoke,
    });

    #[cfg(unix)]
    watch_signals(Arc::clone(&shared));

    if smoke {
        let timeout_shared = Arc::clone(&shared);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(90));
            if !timeout_shared.shutting_down.load(Ordering::SeqCst) {
                eprintln!("smoke: timed out waiting for the Dashboard");
                shutdown(&timeout_shared);
                std::process::exit(1);
            }
        });
    }

    tauri::Builder::default()
        .manage(Arc::clone(&shared))
        .invoke_handler(tauri::generate_handler![
            feedback::send_feedback,
            feedback::feedback_context,
            retry_start
        ])
        .on_menu_event(|app, event| {
            if event.id() == "send-feedback" {
                feedback::open(app);
            }
        })
        .setup({
            let setup_shared = Arc::clone(&shared);
            move |app| {
                let nav_shared = Arc::clone(&setup_shared);
                let new_window_shared = Arc::clone(&setup_shared);
                let title_shared = Arc::clone(&setup_shared);
                let page_shared = Arc::clone(&setup_shared);
                let worker_shared = Arc::clone(&setup_shared);

                let window =
                    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                        .title("OpenRetire")
                        .theme(Some(tauri::Theme::Dark))
                        .inner_size(1280.0, 800.0)
                        .min_inner_size(360.0, 480.0)
                        .on_navigation(move |url| {
                            let loopback = nav_shared
                                .loopback
                                .lock()
                                .unwrap_or_else(|error| error.into_inner());
                            match navigate::decide(url, loopback.as_ref(), cfg!(windows)) {
                                Navigation::Allow => true,
                                Navigation::OpenExternally => {
                                    let _ =
                                        tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                                    false
                                }
                                Navigation::Block => false,
                            }
                        })
                        .on_new_window(move |url, _features| {
                            let loopback = new_window_shared
                                .loopback
                                .lock()
                                .unwrap_or_else(|error| error.into_inner());
                            if matches!(
                                navigate::decide(&url, loopback.as_ref(), cfg!(windows)),
                                Navigation::OpenExternally
                            ) {
                                let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                            }
                            NewWindowResponse::Deny
                        })
                        .on_document_title_changed(move |window, title| {
                            if !smoke || !is_dashboard_title(&title) {
                                return;
                            }
                            let url = match window.url() {
                                Ok(url) => url,
                                Err(_) => return,
                            };
                            let loopback = title_shared
                                .loopback
                                .lock()
                                .unwrap_or_else(|error| error.into_inner())
                                .clone();
                            if let Some(loopback) = loopback
                                && same_origin(&url, &loopback)
                            {
                                println!("smoke: loaded {url} ({title})");
                                let _ = io::stdout().flush();
                                shutdown(&title_shared);
                                std::process::exit(0);
                            }
                        })
                        .on_page_load(move |window, payload| {
                            if payload.event() != PageLoadEvent::Finished
                                || !is_app_origin(payload.url())
                            {
                                return;
                            }
                            let message = page_shared
                                .pending_error
                                .lock()
                                .unwrap_or_else(|error| error.into_inner())
                                .clone();
                            if let Some(message) = message {
                                let _ = window.eval(error_script(&message));
                            }
                        })
                        .build()?;

                app.handle().set_menu(send_feedback_menu(app.handle())?)?;
                let _ = spawn_worker(worker_shared, window);
                Ok(())
            }
        })
        .build(tauri::generate_context!())
        .expect("could not build the OpenRetire Desktop app")
        .run({
            let run_shared = Arc::clone(&shared);
            move |_app, event| {
                if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
                    shutdown(&run_shared);
                }
            }
        });
}
