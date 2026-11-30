use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use tempfile::TempDir;

/// Write an executable shell script at runtime; these tests run without TRAJ_BIN.
pub fn write_script(dir: &TempDir, name: &str, body: &str) -> PathBuf {
    let path = Path::new(dir.path()).join(name);
    std::fs::write(&path, body).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = std::fs::metadata(&path).unwrap().permissions();
        permissions.set_mode(0o755);
        std::fs::set_permissions(&path, permissions).unwrap();
    }
    path
}

static SERIAL: Mutex<()> = Mutex::new(());

/// Tests that spawn a process run one at a time. Another test's fork can inherit, until its exec,
/// the write descriptor of a script this test has just written, and exec of a file that is open for
/// writing fails with ETXTBSY ("Text file busy"). Hold the guard for the whole test.
pub fn serial() -> MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(|error| error.into_inner())
}
