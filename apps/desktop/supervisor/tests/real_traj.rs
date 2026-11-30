mod common;

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

use tempfile::TempDir;
use traj_desktop_supervisor::{Supervisor, Ymd, dashboard_args};

use common::write_script;

fn traj_bin() -> PathBuf {
    PathBuf::from(std::env::var_os("TRAJ_BIN").expect("TRAJ_BIN must name a built traj"))
}

fn today() -> Ymd {
    Ymd::parse("2026-11-30").unwrap()
}

#[test]
#[ignore = "needs TRAJ_BIN"]
fn the_ready_line_leads_to_a_serving_dashboard() {
    let _serial = common::serial();
    let home = TempDir::new().unwrap();
    let traj = traj_bin();

    let init = Command::new(&traj)
        .arg("init")
        .env("TRAJ_HOME", home.path())
        .env("DO_NOT_TRACK", "1")
        .status()
        .unwrap();
    assert!(init.success(), "traj init failed: {init}");

    let supervisor = Supervisor::spawn(&traj, &dashboard_args(today()), &|cmd| {
        cmd.env("TRAJ_HOME", home.path()).env("DO_NOT_TRACK", "1");
    })
    .unwrap();
    let url = supervisor.wait_ready(Duration::from_secs(120)).unwrap();
    let address = url.strip_prefix("http://127.0.0.1:").expect(&url);
    let port: u16 = address.strip_suffix('/').expect(&url).parse().unwrap();

    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    write!(
        stream,
        "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    )
    .unwrap();

    let mut response = Vec::new();
    let mut chunk = [0_u8; 8192];
    while response.len() < 1024 * 1024 {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(count) => {
                response.extend_from_slice(&chunk[..count]);
                if response
                    .to_ascii_lowercase()
                    .windows(5)
                    .any(|w| w == b"<html")
                {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let response = String::from_utf8_lossy(&response);
    assert!(
        response.starts_with("HTTP/1.1 200") || response.starts_with("HTTP/1.0 200"),
        "unexpected response: {response}"
    );
    assert!(
        response.to_ascii_lowercase().contains("<html"),
        "no HTML in response: {response}"
    );

    let started = Instant::now();
    let _ = supervisor.stop(Duration::from_secs(5));
    assert!(started.elapsed() < Duration::from_secs(6));
}

#[test]
#[ignore = "needs TRAJ_BIN"]
fn a_missing_ledger_still_serves_the_dashboard() {
    // web ADR 0050: with no ledger, traj dashboard serves and the page offers create-ledger.
    let _serial = common::serial();
    let home = TempDir::new().unwrap();
    let traj = traj_bin();

    let supervisor = Supervisor::spawn(&traj, &dashboard_args(today()), &|cmd| {
        cmd.env("TRAJ_HOME", home.path()).env("DO_NOT_TRACK", "1");
    })
    .unwrap();
    let url = supervisor.wait_ready(Duration::from_secs(120)).unwrap();
    assert!(url.starts_with("http://127.0.0.1:"), "url: {url}");
    supervisor.stop(Duration::from_secs(5));
    assert!(
        !home.path().join("traj.db").exists(),
        "serving must not create the ledger"
    );
}

#[cfg(unix)]
#[test]
#[ignore = "needs TRAJ_BIN"]
fn stopping_a_launcher_also_stops_the_real_traj() {
    let _serial = common::serial();
    let home = TempDir::new().unwrap();
    let traj = traj_bin();

    let init = Command::new(&traj)
        .arg("init")
        .env("TRAJ_HOME", home.path())
        .env("DO_NOT_TRACK", "1")
        .status()
        .unwrap();
    assert!(init.success(), "traj init failed: {init}");

    let scripts = TempDir::new().unwrap();
    let launcher = write_script(
        &scripts,
        "launcher.sh",
        &format!("#!/bin/sh\n\"{}\" \"$@\" &\nwait\n", traj.display()),
    );
    let supervisor = Supervisor::spawn(&launcher, &dashboard_args(today()), &|cmd| {
        cmd.env("TRAJ_HOME", home.path()).env("DO_NOT_TRACK", "1");
    })
    .unwrap();
    let url = supervisor.wait_ready(Duration::from_secs(120)).unwrap();
    let address = url.strip_prefix("http://127.0.0.1:").expect(&url);
    let port: u16 = address.strip_suffix('/').expect(&url).parse().unwrap();

    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    write!(
        stream,
        "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    )
    .unwrap();
    let mut response = Vec::new();
    let mut chunk = [0_u8; 8192];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(count) => {
                response.extend_from_slice(&chunk[..count]);
                if response
                    .to_ascii_lowercase()
                    .windows(5)
                    .any(|w| w == b"<html")
                {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let response = String::from_utf8_lossy(&response);
    assert!(
        response.starts_with("HTTP/1.1 200") || response.starts_with("HTTP/1.0 200"),
        "unexpected response: {response}"
    );

    supervisor.stop(Duration::from_secs(5));

    let mut refused = false;
    for _ in 0..50 {
        if TcpStream::connect(("127.0.0.1", port)).is_err() {
            refused = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    assert!(refused, "traj still serves on port {port} after stop");
}
