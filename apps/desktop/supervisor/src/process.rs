use std::fmt;
use std::io::{self, BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::ready::parse_ready_line;

const STDERR_TAIL: usize = 8 * 1024;

#[derive(Debug, Default, Clone)]
struct Tail(Arc<Mutex<Vec<u8>>>);

impl Tail {
    fn push(&self, bytes: &[u8]) {
        let mut buffer = self.0.lock().unwrap_or_else(|error| error.into_inner());
        buffer.extend_from_slice(bytes);
        let excess = buffer.len().saturating_sub(STDERR_TAIL);
        if excess > 0 {
            buffer.drain(..excess).count();
        }
    }

    fn text(&self) -> String {
        let buffer = self.0.lock().unwrap_or_else(|error| error.into_inner());
        String::from_utf8_lossy(&buffer).into_owned()
    }
}

#[derive(Debug)]
pub enum StartError {
    Spawn(io::Error),
    Exited { code: Option<i32>, stderr: String },
    Timeout { stderr: String },
}

impl fmt::Display for StartError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Spawn(error) => write!(f, "Could not start traj: {error}."),
            Self::Exited { code, stderr } => {
                let code = code
                    .map(|code| code.to_string())
                    .unwrap_or_else(|| "unknown".to_owned());
                write!(
                    f,
                    "traj exited before the Dashboard was ready (exit code {code}).\n{stderr}"
                )
            }
            Self::Timeout { stderr } => {
                write!(f, "traj did not report the Dashboard in time.\n{stderr}")
            }
        }
    }
}

impl std::error::Error for StartError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Spawn(error) => Some(error),
            _ => None,
        }
    }
}

/// A `traj dashboard` child whose ready line has been seen. Dropping it kills the child.
#[derive(Debug)]
pub struct Running {
    url: String,
    child: Child,
    stopped: bool,
}

impl Running {
    pub fn url(&self) -> &str {
        &self.url
    }

    /// Ask the child to stop, wait up to `grace`, then kill it. Returns its exit code, if any.
    pub fn stop(self, grace: Duration) -> Option<i32> {
        let mut this = self;
        this.stopped = true;
        this.shutdown(grace)
    }

    fn shutdown(&mut self, grace: Duration) -> Option<i32> {
        if let Some(status) = self.child.try_wait().ok().flatten() {
            return status.code();
        }

        #[cfg(unix)]
        {
            let pid = i32::try_from(self.child.id()).unwrap_or(i32::MAX);
            unsafe {
                libc::kill(pid, libc::SIGTERM);
            }
        }
        #[cfg(not(unix))]
        {
            let _ = self.child.kill();
        }

        let deadline = Instant::now() + grace;
        loop {
            match self.child.try_wait() {
                Ok(Some(status)) => return status.code(),
                Ok(None) if Instant::now() < deadline => {
                    thread::sleep(Duration::from_millis(20));
                }
                Ok(None) | Err(_) => break,
            }
        }

        let _ = self.child.kill();
        self.child.wait().ok().and_then(|status| status.code())
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        if !self.stopped {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

/// Start `traj` with the process environment inherited unchanged.
pub fn start(traj: &Path, args: &[String], timeout: Duration) -> Result<Running, StartError> {
    start_with(traj, args, timeout, &|_| {})
}

/// Start `traj` after `configure` has changed its command, used by tests to set the child's ledger.
pub fn start_with(
    traj: &Path,
    args: &[String],
    timeout: Duration,
    configure: &dyn Fn(&mut Command),
) -> Result<Running, StartError> {
    let mut command = Command::new(traj);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure(&mut command);

    let mut child = command.spawn().map_err(StartError::Spawn)?;
    let stdout = child.stdout.take().expect("stdout is piped");
    let stderr = child.stderr.take().expect("stderr is piped");
    let tail = Tail::default();
    let (sender, receiver) = mpsc::channel::<String>();

    let stderr_tail = tail.clone();
    let stderr_reader = thread::spawn(move || {
        for line in BufReader::new(stderr).lines() {
            let Ok(line) = line else { break };
            stderr_tail.push(line.as_bytes());
            stderr_tail.push(b"\n");
            // The receiver goes away once the ready line is seen. Keep draining anyway: a child
            // that writes more than a pipe can hold must never block on a full stderr pipe.
            let _ = sender.send(line);
        }
    });
    let stdout_reader = thread::spawn(move || {
        let mut stdout = stdout;
        let _ = io::copy(&mut stdout, &mut io::sink());
    });

    let deadline = Instant::now() + timeout;
    let mut readers = Some((stderr_reader, stdout_reader));

    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        match receiver.recv_timeout(remaining) {
            Ok(line) => {
                if let Some(url) = parse_ready_line(&line) {
                    return Ok(Running {
                        url,
                        child,
                        stopped: false,
                    });
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                thread::sleep(Duration::from_millis(20));
            }
        }

        match child.try_wait() {
            Ok(Some(status)) => {
                if let Some((stderr, stdout)) = readers.take() {
                    let _ = stderr.join();
                    let _ = stdout.join();
                }
                return Err(StartError::Exited {
                    code: status.code(),
                    stderr: tail.text(),
                });
            }
            Ok(None) => {}
            Err(_) => {
                if let Some((stderr, stdout)) = readers.take() {
                    let _ = stderr.join();
                    let _ = stdout.join();
                }
                return Err(StartError::Exited {
                    code: None,
                    stderr: tail.text(),
                });
            }
        }

        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            if let Some((stderr, stdout)) = readers.take() {
                let _ = stderr.join();
                let _ = stdout.join();
            }
            return Err(StartError::Timeout {
                stderr: tail.text(),
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_spawn_is_reported() {
        let error = start(
            Path::new("/this/path/does/not/exist/traj"),
            &[],
            Duration::from_millis(100),
        )
        .unwrap_err();
        assert!(matches!(error, StartError::Spawn(_)), "{error}");
        assert!(error.to_string().starts_with("Could not start traj:"));
    }

    #[test]
    fn a_tail_keeps_only_the_last_bytes() {
        let tail = Tail::default();
        tail.push(&[b'a'; STDERR_TAIL + 10]);
        let text = tail.text();
        assert_eq!(text.len(), STDERR_TAIL);
        assert!(text.bytes().all(|byte| byte == b'a'));
    }
}
