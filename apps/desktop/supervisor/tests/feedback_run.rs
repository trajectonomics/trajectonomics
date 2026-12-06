#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tempfile::TempDir;
use traj_desktop_supervisor::run_traj_json;

use common::write_script;

/// The pid a test script wrote to `<script>.pid` for the process it started in the background.
fn grandchild_pid(script: &Path) -> i32 {
    let path = PathBuf::from(format!("{}.pid", script.display()));
    std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("{}: {error}", path.display()))
        .trim()
        .parse()
        .unwrap()
}

/// True while the process runs. A zombie waiting for its new parent to reap it counts as gone.
fn running(pid: i32) -> bool {
    #[cfg(target_os = "linux")]
    {
        std::fs::read_to_string(format!("/proc/{pid}/stat"))
            .ok()
            .and_then(|stat| stat.rsplit(')').next().map(str::to_owned))
            .is_some_and(|rest| !rest.trim_start().starts_with('Z'))
    }
    #[cfg(not(target_os = "linux"))]
    unsafe {
        libc::kill(pid, 0) == 0
    }
}

fn gone_within(pid: i32, limit: Duration) -> bool {
    let until = Instant::now() + limit;
    while Instant::now() < until {
        if !running(pid) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    !running(pid)
}

#[test]
fn a_send_that_outlives_the_deadline_is_killed_and_reported() {
    let _serial = common::serial();
    let dir = TempDir::new().unwrap();
    // The script waits on a background child, so the timeout has a whole group to kill.
    let script = write_script(
        &dir,
        "sleeper.sh",
        "#!/bin/sh\nsleep 30 &\necho $! > \"$0.pid\"\nwait\n",
    );

    let started = Instant::now();
    let error = run_traj_json(&script, &[], &[], Duration::from_secs(1)).unwrap_err();
    assert_eq!(error, "traj_timeout");
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "took {:?}",
        started.elapsed()
    );
    let pid = grandchild_pid(&script);
    assert!(
        gone_within(pid, Duration::from_secs(1)),
        "grandchild {pid} still runs"
    );
}

#[test]
fn a_grandchild_holding_stdout_does_not_hold_the_send_open() {
    let _serial = common::serial();
    let dir = TempDir::new().unwrap();
    let script = write_script(
        &dir,
        "holder.sh",
        "#!/bin/sh\nsleep 30 &\necho $! > \"$0.pid\"\nprintf '%s' '{\"id\":\"0000000000000000000001\"}'\nexit 0\n",
    );

    let started = Instant::now();
    let (code, stdout, stderr) = run_traj_json(&script, &[], &[], Duration::from_secs(10)).unwrap();
    assert_eq!(code, Some(0));
    assert_eq!(stdout, r#"{"id":"0000000000000000000001"}"#);
    assert_eq!(stderr, "");
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "took {:?}",
        started.elapsed()
    );
    let pid = grandchild_pid(&script);
    assert!(
        gone_within(pid, Duration::from_secs(1)),
        "grandchild {pid} still runs"
    );
}

#[test]
fn the_environment_reaches_the_process() {
    let _serial = common::serial();
    let dir = TempDir::new().unwrap();
    let script = write_script(
        &dir,
        "env.sh",
        "#!/bin/sh\nprintf '%s' \"$TRAJ_INTAKE_CLIENT\"\n",
    );
    let env = [("TRAJ_INTAKE_CLIENT".to_owned(), "desktop/0.1.0".to_owned())];

    let (code, stdout, _) = run_traj_json(&script, &[], &env, Duration::from_secs(10)).unwrap();
    assert_eq!(code, Some(0));
    assert_eq!(stdout, "desktop/0.1.0");
}
