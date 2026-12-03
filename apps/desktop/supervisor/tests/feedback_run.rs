#![cfg(unix)]

mod common;

use std::time::{Duration, Instant};

use tempfile::TempDir;
use traj_desktop_supervisor::run_traj_json;

use common::write_script;

#[test]
fn a_send_that_outlives_the_deadline_is_killed_and_reported() {
    let _serial = common::serial();
    let dir = TempDir::new().unwrap();
    let script = write_script(&dir, "sleeper.sh", "#!/bin/sh\nsleep 30\n");

    let started = Instant::now();
    let error = run_traj_json(&script, &[], &[], Duration::from_secs(1)).unwrap_err();
    assert_eq!(error, "traj_timeout");
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "took {:?}",
        started.elapsed()
    );
}

#[test]
fn a_grandchild_holding_stdout_does_not_hold_the_send_open() {
    let _serial = common::serial();
    let dir = TempDir::new().unwrap();
    let script = write_script(
        &dir,
        "holder.sh",
        "#!/bin/sh\nsleep 30 &\nprintf '%s' '{\"id\":\"0000000000000000000001\"}'\nexit 0\n",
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
