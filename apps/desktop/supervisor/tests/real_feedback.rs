// Only the serial guard is used here; the script helper belongs to the other integration test.
#[allow(dead_code)]
mod common;

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use tempfile::TempDir;
use traj_desktop_supervisor::{feedback_args, feedback_client, parse_feedback_result};

fn traj_bin() -> PathBuf {
    PathBuf::from(std::env::var_os("TRAJ_BIN").expect("TRAJ_BIN must name a built traj"))
}

/// A local intake service: answers every request with the receipt the real one issues, so the test
/// never touches intake.trajectonomics.com.
struct Stub {
    port: u16,
    requests: Arc<Mutex<Vec<String>>>,
}

impl Stub {
    fn start() -> Self {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let requests = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&requests);
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(stream) = stream else { break };
                let request = read_request(stream);
                if let Ok(mut seen) = seen.lock() {
                    seen.push(request);
                }
            }
        });
        Self { port, requests }
    }

    fn url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    fn request(&self) -> String {
        self.requests
            .lock()
            .unwrap()
            .first()
            .cloned()
            .unwrap_or_default()
    }
}

fn read_request(mut stream: TcpStream) -> String {
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    let mut request = Vec::new();
    let mut chunk = [0_u8; 4096];
    loop {
        let body_starts = request
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .map(|index| index + 4);
        if let Some(start) = body_starts {
            let head = String::from_utf8_lossy(&request[..start]).to_ascii_lowercase();
            let length = head
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .and_then(|value| value.trim().parse::<usize>().ok())
                .unwrap_or(0);
            if request.len() >= start + length {
                break;
            }
        }
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(count) => request.extend_from_slice(&chunk[..count]),
            Err(_) => break,
        }
    }

    let body = r#"{"id":"0000000000000000000001","secret":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","kind":"feedback","expiresOn":"2027-05-31"}"#;
    let response = format!(
        "HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    String::from_utf8_lossy(&request).into_owned()
}

#[test]
#[ignore = "needs TRAJ_BIN"]
fn a_feedback_send_reaches_the_service_and_reports_its_receipt() {
    let _serial = common::serial();
    let home = TempDir::new().unwrap();
    let stub = Stub::start();
    let client = feedback_client("0.1.0").unwrap();

    let output = Command::new(traj_bin())
        .args(feedback_args(
            "The projection is wrong.",
            Some("nok@example.com"),
        ))
        .env("TRAJ_HOME", home.path())
        .env("DO_NOT_TRACK", "1")
        .env("TRAJ_INTAKE_URL", stub.url())
        .env("TRAJ_INTAKE_CLIENT", &client)
        .output()
        .unwrap();

    let printed = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let sent = parse_feedback_result(output.status.code(), &printed).unwrap();
    assert_eq!(sent.id, "0000000000000000000001");
    assert_eq!(sent.expires_on, "2027-05-31");

    let request = stub.request();
    assert!(
        request.starts_with("POST /v1/feedback "),
        "unexpected request line in {request}"
    );
    assert!(
        request
            .to_ascii_lowercase()
            .contains("x-intake-client: desktop/0.1.0"),
        "the desktop client was not named in {request}"
    );
    assert!(
        request.contains(r#""message":"The projection is wrong.""#),
        "the message did not arrive in {request}"
    );
    assert!(
        request.contains(r#""replyEmail":"nok@example.com""#),
        "the reply email did not arrive in {request}"
    );
}
