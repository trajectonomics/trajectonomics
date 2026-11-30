#![cfg(unix)]

mod common;

use std::io;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use tempfile::TempDir;
use traj_desktop_supervisor::{StartError, Supervisor, start};

use common::write_script;

fn is_gone(pid: i32) -> bool {
    let result = unsafe { libc::kill(pid, 0) };
    result == -1 && io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH)
}

fn wait_until_gone(pid: i32) -> bool {
    for _ in 0..100 {
        if is_gone(pid) {
            return true;
        }
        thread::sleep(Duration::from_millis(20));
    }
    false
}

#[test]
fn a_grandchild_holding_stderr_dies_on_timeout() {
    let dir = TempDir::new().unwrap();
    let pid_file = dir.path().join("gc.pid");
    let script = write_script(
        &dir,
        "holder.sh",
        &format!(
            "#!/bin/sh\nsleep 1000 &\necho $! > \"{}\"\nwait\n",
            pid_file.display()
        ),
    );

    let started = Instant::now();
    let error = start(&script, &[], Duration::from_secs(1)).unwrap_err();
    assert!(matches!(error, StartError::Timeout { .. }), "{error}");
    assert!(started.elapsed() < Duration::from_secs(3), "{started:?}");

    let pid: i32 = std::fs::read_to_string(pid_file)
        .unwrap()
        .trim()
        .parse()
        .unwrap();
    assert!(wait_until_gone(pid), "grandchild {pid} still alive");
}

#[test]
fn stop_while_starting_returns_stopped_within_a_second() {
    let dir = TempDir::new().unwrap();
    let pid_file = dir.path().join("parent.pid");
    let script = write_script(
        &dir,
        "sleeper.sh",
        &format!(
            "#!/bin/sh\necho $$ > \"{}\"\nsleep 1000\n",
            pid_file.display()
        ),
    );

    let supervisor = Supervisor::spawn(&script, &[], &|_| {}).unwrap();
    let (sender, receiver) = mpsc::channel();
    let waiter = supervisor.clone();
    let ready_thread = thread::spawn(move || {
        let result = waiter.wait_ready(Duration::from_secs(60));
        let _ = sender.send(result);
    });
    let stopper = supervisor.clone();
    let stop_thread = thread::spawn(move || {
        thread::sleep(Duration::from_millis(200));
        stopper.stop(Duration::from_secs(1));
    });

    let result = receiver
        .recv_timeout(Duration::from_secs(1))
        .expect("wait_ready did not notice stop");
    assert!(matches!(result, Err(StartError::Stopped)), "{result:?}");
    stop_thread.join().unwrap();
    ready_thread.join().unwrap();

    let pid: i32 = std::fs::read_to_string(pid_file)
        .unwrap()
        .trim()
        .parse()
        .unwrap();
    assert!(wait_until_gone(pid), "child {pid} still alive");
}
