use std::path::{Path, PathBuf};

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
