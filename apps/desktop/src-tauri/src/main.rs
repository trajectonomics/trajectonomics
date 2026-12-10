use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{Datelike, Local};
use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewWindowBuilder};
use tauri::{RunEvent, Url, WebviewUrl, WebviewWindow};
use traj_desktop_supervisor::navigate::{self, Navigation};
use traj_desktop_supervisor::{
    LocateError, StartError, Supervisor, dashboard_args, dashboard_args_without_household,
    is_dashboard_title, locate_traj, retry_without_household,
};

mod feedback;

struct Shared {
    supervisor: Mutex<Option<Supervisor>>,
    shutting_down: AtomicBool,
    pending_error: Mutex<Option<String>>,
    loopback: Mutex<Option<Url>>,
    /// The `traj` the worker located; feedback runs the same binary the Dashboard does.
    traj: Mutex<Option<PathBuf>>,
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

/// The help page the splash links to when the Dashboard cannot open.
const DOCS_URL: &str = "https://trajectonomics.com/docs";

/// The one plain sentence the splash shows for a locate failure: no paths, flags or detail.
/// The detail itself goes to stderr (see the call sites), where only a developer reads it.
fn plain_locate_error(error: &LocateError) -> &'static str {
    match error {
        LocateError::NotFound => {
            "OpenRetire could not find its bundled engine. Reinstall OpenRetire."
        }
        LocateError::OverrideNotExecutable(_) => {
            "OpenRetire found its engine but could not run it."
        }
    }
}

/// The one plain sentence the splash shows for a start failure, by kind: no exit codes,
/// stderr dumps or paths.
fn plain_start_error(error: &StartError) -> &'static str {
    match error {
        StartError::Spawn(_) => "OpenRetire could not start on this computer.",
        StartError::Exited { .. } => "OpenRetire closed before the Dashboard was ready.",
        StartError::Timeout { .. } => "OpenRetire took too long to start.",
        StartError::Stopped => "OpenRetire was stopped before the Dashboard was ready.",
    }
}

/// The `openretire` command this app runs, located one way for the worker and for feedback.
/// The bundled sidecar beside this executable outranks `PATH` (see `locate_traj`).
fn locate_app_traj() -> Result<PathBuf, LocateError> {
    locate_traj(
        std::env::var_os("TRAJ_DESKTOP_TRAJ"),
        std::env::var_os("PATH"),
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(Path::to_path_buf)),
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

fn error_script(message: &str) -> String {
    let message = serde_json::to_string(message)
        .unwrap_or_else(|_| "\"OpenRetire could not start on this computer.\"".to_owned());
    let docs = serde_json::to_string(DOCS_URL)
        .unwrap_or_else(|_| "\"https://trajectonomics.com/docs\"".to_owned());
    // The sentence, the help link and the next step are built with DOM APIs and textContent
    // only: nothing interpolated is ever parsed as markup.
    format!(
        r##"(() => {{ const apply = () => {{ const heading = document.getElementById('heading'); if (heading) heading.textContent = "OpenRetire couldn't open"; const e = document.getElementById('error'); if (e) {{ e.textContent = ''; const sentence = document.createElement('p'); sentence.textContent = {message}; e.appendChild(sentence); const help = document.createElement('p'); const link = document.createElement('a'); link.href = {docs}; link.textContent = 'OpenRetire help'; help.appendChild(link); e.appendChild(help); const again = document.createElement('p'); again.textContent = 'Close this window and open OpenRetire again.'; e.appendChild(again); }} if (document.body) document.body.classList.add('failed'); }}; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', apply) : apply(); }})()"##
    )
}

fn report(shared: &Shared, window: &WebviewWindow<tauri::Wry>, smoke: bool, message: &str) {
    if smoke {
        eprintln!("smoke: failed {message}");
        let _ = io::stderr().flush();
        shutdown(shared);
        std::process::exit(2);
    }
    *shared
        .pending_error
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = Some(message.to_owned());
    let _ = window.eval(error_script(message));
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

fn worker(window: WebviewWindow<tauri::Wry>, shared: Arc<Shared>, smoke: bool) {
    if shared.shutting_down.load(Ordering::SeqCst) {
        return;
    }
    let traj = match locate_app_traj() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("openretire locate failed: {error}");
            return report(&shared, &window, smoke, plain_locate_error(&error));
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
            eprintln!("openretire spawn failed: {error}");
            return report(&shared, &window, smoke, plain_start_error(&error));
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
                        eprintln!("openretire ready line gave an invalid URL: {error}");
                        return report(
                            &shared,
                            &window,
                            smoke,
                            "OpenRetire could not open the Dashboard.",
                        );
                    }
                };
                *shared
                    .loopback
                    .lock()
                    .unwrap_or_else(|error| error.into_inner()) = Some(url.clone());
                if let Err(error) = window.navigate(url) {
                    eprintln!("could not open the Dashboard: {error}");
                    report(
                        &shared,
                        &window,
                        smoke,
                        "OpenRetire could not open the Dashboard.",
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
                            eprintln!("openretire spawn failed: {error}");
                            return report(&shared, &window, smoke, plain_start_error(&error));
                        }
                        None => return,
                    };
                    continue;
                }
                eprintln!("openretire did not start: {error}");
                let message = match &error {
                    StartError::Exited { stderr, .. } if stderr.contains("ledger_missing") => {
                        "There is no ledger yet. The help page shows how to create one."
                    }
                    _ => return report(&shared, &window, smoke, plain_start_error(&error)),
                };
                report(&shared, &window, smoke, message);
                return;
            }
        }
    }
}

fn main() {
    let shared = Arc::new(Shared {
        supervisor: Mutex::new(None),
        shutting_down: AtomicBool::new(false),
        pending_error: Mutex::new(None),
        loopback: Mutex::new(None),
        traj: Mutex::new(None),
    });
    let smoke =
        std::env::var_os("TRAJ_DESKTOP_SMOKE").as_deref() == Some(std::ffi::OsStr::new("1"));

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
            feedback::feedback_context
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
                        .theme(Some(tauri::Theme::Light))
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
                std::thread::spawn(move || worker(window, worker_shared, smoke));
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
