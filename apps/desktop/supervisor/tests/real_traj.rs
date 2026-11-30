use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

use tempfile::TempDir;
use traj_desktop_supervisor::{StartError, Ymd, dashboard_args, start_with};

fn traj_bin() -> PathBuf {
    PathBuf::from(std::env::var_os("TRAJ_BIN").expect("TRAJ_BIN must name a built traj"))
}

fn today() -> Ymd {
    Ymd::parse("2026-11-30").unwrap()
}

#[test]
#[ignore = "needs TRAJ_BIN"]
fn the_ready_line_leads_to_a_serving_dashboard() {
    let home = TempDir::new().unwrap();
    let traj = traj_bin();

    let init = Command::new(&traj)
        .arg("init")
        .env("TRAJ_HOME", home.path())
        .env("DO_NOT_TRACK", "1")
        .status()
        .unwrap();
    assert!(init.success(), "traj init failed: {init}");

    let running = start_with(
        &traj,
        &dashboard_args(today()),
        Duration::from_secs(120),
        &|cmd| {
            cmd.env("TRAJ_HOME", home.path()).env("DO_NOT_TRACK", "1");
        },
    )
    .unwrap();

    let url = running.url().to_string();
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
    let _ = running.stop(Duration::from_secs(5));
    assert!(started.elapsed() < Duration::from_secs(6));
}

#[test]
#[ignore = "needs TRAJ_BIN"]
fn a_missing_ledger_exits_with_code_four() {
    let home = TempDir::new().unwrap();
    let traj = traj_bin();

    let error = start_with(
        &traj,
        &dashboard_args(today()),
        Duration::from_secs(120),
        &|cmd| {
            cmd.env("TRAJ_HOME", home.path()).env("DO_NOT_TRACK", "1");
        },
    )
    .unwrap_err();

    match error {
        StartError::Exited { code, stderr } => {
            assert_eq!(code, Some(4), "stderr: {stderr}");
            assert!(stderr.contains("ledger_missing"), "stderr: {stderr}");
        }
        other => panic!("expected Exited, got {other}"),
    }
}
