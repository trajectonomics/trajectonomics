use std::fmt;
use std::io::{self, BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use crate::ready::parse_ready_line;

const STDERR_TAIL: usize = 8 * 1024;
const READY_SLICE: Duration = Duration::from_millis(50);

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
    Stopped,
}

impl fmt::Display for StartError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Spawn(error) => write!(f, "Could not start openretire: {error}."),
            Self::Exited { code, stderr } => {
                let code = code
                    .map(|code| code.to_string())
                    .unwrap_or_else(|| "unknown".to_owned());
                write!(
                    f,
                    "openretire exited before the Dashboard was ready (exit code {code}).\n{stderr}"
                )
            }
            Self::Timeout { stderr } => {
                write!(
                    f,
                    "openretire did not report the Dashboard in time.\n{stderr}"
                )
            }
            Self::Stopped => write!(
                f,
                "The app stopped openretire before the Dashboard was ready."
            ),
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

struct Inner {
    child: Mutex<Option<Child>>,
    #[cfg(unix)]
    pgid: Option<i32>,
    stderr: Tail,
    /// The stderr lines until the ready line; dropped then, so later lines do not pile up.
    ready: Mutex<Option<Receiver<String>>>,
    readers: Mutex<Option<(JoinHandle<()>, JoinHandle<()>)>>,
    stopped: AtomicBool,
}

/// A handle on `traj` that exists from the moment it is spawned, before the ready line arrives.
/// Cloning gives every exit path a way to stop the whole process group; ownership is explicit
/// through [`Supervisor::stop`], so dropping a clone does not kill the child.
#[derive(Clone)]
pub struct Supervisor {
    inner: Arc<Inner>,
}

impl fmt::Debug for Supervisor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Supervisor").finish_non_exhaustive()
    }
}

#[cfg(unix)]
fn signal_group(pgid: Option<i32>, signal: libc::c_int) {
    if let Some(pgid) = pgid {
        unsafe {
            libc::killpg(pgid, signal);
        }
    }
}

impl Supervisor {
    /// Spawns `traj` in a NEW process group and starts draining both pipes. Returns at once.
    pub fn spawn(
        traj: &Path,
        args: &[String],
        configure: &dyn Fn(&mut Command),
    ) -> Result<Supervisor, StartError> {
        let mut command = Command::new(traj);
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        configure(&mut command);

        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }

        let mut child = command.spawn().map_err(StartError::Spawn)?;
        #[cfg(unix)]
        let pgid = i32::try_from(child.id()).ok();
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
                // Keep draining: a child that writes more than a pipe can hold must never block
                // on a full stderr pipe while the Shell waits for the ready line.
                let _ = sender.send(line);
            }
        });
        let stdout_reader = thread::spawn(move || {
            let mut stdout = stdout;
            let _ = io::copy(&mut stdout, &mut io::sink());
        });

        Ok(Supervisor {
            inner: Arc::new(Inner {
                child: Mutex::new(Some(child)),
                #[cfg(unix)]
                pgid,
                stderr: tail,
                ready: Mutex::new(Some(receiver)),
                readers: Mutex::new(Some((stderr_reader, stdout_reader))),
                stopped: AtomicBool::new(false),
            }),
        })
    }

    /// Blocks until the ready line (Ok(url)), the child exits (Exited), the timeout (Timeout),
    /// or stop() was called (Stopped).
    pub fn wait_ready(&self, timeout: Duration) -> Result<String, StartError> {
        let deadline = Instant::now() + timeout;
        loop {
            if self.inner.stopped.load(Ordering::SeqCst) {
                return Err(StartError::Stopped);
            }

            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                self.kill_group_and_join();
                return Err(StartError::Timeout {
                    stderr: self.inner.stderr.text(),
                });
            }

            let slice = remaining.min(READY_SLICE);
            let line = {
                let ready = self
                    .inner
                    .ready
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
                match ready.as_ref() {
                    Some(receiver) => receiver.recv_timeout(slice),
                    None => Err(RecvTimeoutError::Disconnected),
                }
            };
            match line {
                Ok(line) => {
                    if let Some(url) = parse_ready_line(&line) {
                        // Nothing reads stderr lines after this: the reader keeps draining the pipe.
                        self.inner
                            .ready
                            .lock()
                            .unwrap_or_else(|error| error.into_inner())
                            .take();
                        return Ok(url);
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    thread::sleep(Duration::from_millis(5));
                }
            }

            if self.inner.stopped.load(Ordering::SeqCst) {
                return Err(StartError::Stopped);
            }

            let exited = self
                .inner
                .child
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .as_mut()
                .and_then(|child| child.try_wait().ok().flatten());
            if let Some(status) = exited {
                let code = status.code();
                self.kill_group_and_join();
                return Err(StartError::Exited {
                    code,
                    stderr: self.inner.stderr.text(),
                });
            }
        }
    }

    /// Kill the group before joining: a grandchild may still hold a pipe open even after the
    /// direct child has exited, so joining first would hang.
    fn kill_group_and_join(&self) {
        #[cfg(unix)]
        signal_group(self.inner.pgid, libc::SIGKILL);
        #[cfg(not(unix))]
        if let Some(child) = self
            .inner
            .child
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .as_mut()
        {
            let _ = child.kill();
        }

        if let Some(child) = self
            .inner
            .child
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .as_mut()
        {
            let _ = child.wait();
        }
        if let Some((stderr_reader, stdout_reader)) = self
            .inner
            .readers
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .take()
        {
            let _ = stderr_reader.join();
            let _ = stdout_reader.join();
        }
    }

    /// Idempotent and thread-safe. Unix: killpg(pgid, SIGTERM), wait up to `grace`, then
    /// killpg(pgid, SIGKILL), then reap. Returns the child's exit code if any.
    pub fn stop(&self, grace: Duration) -> Option<i32> {
        self.inner.stopped.store(true, Ordering::SeqCst);
        let mut child = self
            .inner
            .child
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .take()?;

        #[cfg(unix)]
        signal_group(self.inner.pgid, libc::SIGTERM);
        #[cfg(not(unix))]
        let _ = child.kill();

        // Wait for the whole group, not only the direct child: a launcher can exit on TERM while
        // the real traj it started is still shutting down, or ignores TERM.
        let deadline = Instant::now() + grace;
        let mut code = None;
        let mut reaped = false;
        loop {
            if !reaped && let Ok(Some(status)) = child.try_wait() {
                code = status.code();
                reaped = true;
            }
            if reaped && !self.group_alive() {
                return code;
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }

        #[cfg(unix)]
        signal_group(self.inner.pgid, libc::SIGKILL);
        // Windows: phase 2 (job object)
        #[cfg(not(unix))]
        let _ = child.kill();
        if !reaped {
            code = child.wait().ok().and_then(|status| status.code());
        }
        code
    }

    /// Whether any process is left in the group. The direct child must be reaped first, or its
    /// zombie counts as alive.
    fn group_alive(&self) -> bool {
        #[cfg(unix)]
        {
            self.inner
                .pgid
                .is_some_and(|pgid| unsafe { libc::killpg(pgid, 0) } == 0)
        }
        #[cfg(not(unix))]
        {
            false
        }
    }
}

/// Spawn `traj` and wait for its ready line, with the inherited environment unchanged.
pub fn start(traj: &Path, args: &[String], timeout: Duration) -> Result<Supervisor, StartError> {
    let supervisor = Supervisor::spawn(traj, args, &|_| {})?;
    supervisor.wait_ready(timeout)?;
    Ok(supervisor)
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
        assert!(error.to_string().starts_with("Could not start openretire:"));
    }

    #[test]
    fn a_tail_keeps_only_the_last_bytes() {
        let tail = Tail::default();
        tail.push(&[b'a'; STDERR_TAIL + 10]);
        let text = tail.text();
        assert_eq!(text.len(), STDERR_TAIL);
        assert!(text.bytes().all(|byte| byte == b'a'));
    }

    #[test]
    fn stopped_has_its_own_message() {
        assert_eq!(
            StartError::Stopped.to_string(),
            "The app stopped openretire before the Dashboard was ready."
        );
    }
}
