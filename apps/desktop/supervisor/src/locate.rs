use std::ffi::OsString;
use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LocateError {
    OverrideNotExecutable(PathBuf),
    NotFound,
}

impl fmt::Display for LocateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::OverrideNotExecutable(path) => {
                write!(
                    f,
                    "The openretire command at {} is not executable.",
                    path.display()
                )
            }
            Self::NotFound => write!(f, "No openretire command was found."),
        }
    }
}

impl std::error::Error for LocateError {}

/// The program names this app looks for, newest program first, each followed by its `.exe`
/// spelling: `openretire` and `openretire.exe` before the legacy `traj` and `traj.exe`, so a
/// Windows `openretire.exe` is not outranked by a `traj` an earlier install left behind.
const NAMES: [&str; 4] = ["openretire", "openretire.exe", "traj", "traj.exe"];

/// The first executable program name in `dir`, if there is one.
fn first_in(dir: &Path, is_executable: &dyn Fn(&Path) -> bool) -> Option<PathBuf> {
    for name in NAMES {
        let candidate = dir.join(name);
        if is_executable(&candidate) {
            return Some(candidate);
        }
    }
    None
}

/// Find `openretire` (or the `traj` alias) in the override, then beside the running executable
/// (`exe_dir`, the bundled sidecar), then on `PATH`, then in `~/.local/bin`.
///
/// The bundled sidecar (`exe_dir`) outranks `PATH`: a packaged app runs its bundled engine, and
/// a stale install on `PATH` must not shadow it. A set override is authoritative: an override
/// that is not executable is an error, not a reason to fall through to another candidate. Every
/// location prefers `openretire` (including its `.exe` spelling) over the legacy `traj`: a
/// machine with both names runs the renamed command, and one with only `traj` keeps working.
pub fn locate_traj(
    override_path: Option<OsString>,
    path_var: Option<OsString>,
    exe_dir: Option<PathBuf>,
    home: Option<PathBuf>,
    is_executable: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, LocateError> {
    if let Some(override_path) = override_path {
        let path = PathBuf::from(override_path);
        return if is_executable(&path) {
            Ok(path)
        } else {
            Err(LocateError::OverrideNotExecutable(path))
        };
    }

    if let Some(exe_dir) = exe_dir
        && let Some(found) = first_in(&exe_dir, is_executable)
    {
        return Ok(found);
    }

    if let Some(path_var) = path_var {
        for name in NAMES {
            for directory in std::env::split_paths(&path_var) {
                let candidate = directory.join(name);
                if is_executable(&candidate) {
                    return Ok(candidate);
                }
            }
        }
    }

    if let Some(home) = home {
        let bin = home.join(".local").join("bin");
        if let Some(found) = first_in(&bin, is_executable) {
            return Ok(found);
        }
    }

    Err(LocateError::NotFound)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn executable_in<'a>(paths: &'a [&'a str]) -> impl Fn(&Path) -> bool + 'a {
        move |path| paths.iter().any(|candidate| Path::new(candidate) == path)
    }

    // String arguments instead of four positional `Option`s at every call site.
    fn find(
        override_path: Option<&str>,
        path: Option<&str>,
        exe_dir: Option<&str>,
        home: Option<&str>,
        executables: &[&str],
    ) -> Result<PathBuf, LocateError> {
        let is_executable = executable_in(executables);
        locate_traj(
            override_path.map(OsString::from),
            path.map(OsString::from),
            exe_dir.map(PathBuf::from),
            home.map(PathBuf::from),
            &is_executable,
        )
    }

    #[test]
    fn an_executable_override_wins() {
        let found = find(
            Some("/opt/openretire"),
            Some("/usr/bin"),
            None,
            Some("/home/someone"),
            &["/opt/openretire", "/usr/bin/openretire"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/opt/openretire"));
    }

    #[test]
    fn a_bad_override_does_not_fall_through() {
        let error = find(
            Some("/opt/openretire"),
            Some("/usr/bin"),
            None,
            Some("/home/someone"),
            &["/usr/bin/openretire", "/home/someone/.local/bin/openretire"],
        )
        .unwrap_err();
        assert_eq!(
            error,
            LocateError::OverrideNotExecutable(PathBuf::from("/opt/openretire"))
        );
    }

    #[test]
    fn the_first_executable_directory_on_path_wins() {
        let found = find(
            None,
            Some("/first:/second:/third"),
            None,
            Some("/home/someone"),
            &["/second/openretire", "/third/openretire"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/second/openretire"));
    }

    #[test]
    fn openretire_on_path_wins_over_a_traj_earlier_on_it() {
        let found = find(
            None,
            Some("/old:/new"),
            None,
            None,
            &["/old/traj", "/new/openretire"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/new/openretire"));
    }

    #[test]
    fn a_traj_only_path_still_runs() {
        let found = find(None, Some("/usr/bin"), None, None, &["/usr/bin/traj"]).unwrap();
        assert_eq!(found, PathBuf::from("/usr/bin/traj"));
    }

    #[test]
    fn an_empty_path_directory_is_the_current_directory() {
        let found = find(None, Some(":/usr/bin"), None, None, &["openretire"]).unwrap();
        assert_eq!(found, PathBuf::from("openretire"));
    }

    #[test]
    fn a_path_miss_falls_through_to_the_home_directory() {
        let found = find(
            None,
            Some("/usr/bin"),
            None,
            Some("/home/someone"),
            &["/home/someone/.local/bin/traj"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/home/someone/.local/bin/traj"));
    }

    #[test]
    fn the_home_directory_prefers_openretire() {
        let found = find(
            None,
            None,
            None,
            Some("/home/someone"),
            &[
                "/home/someone/.local/bin/openretire",
                "/home/someone/.local/bin/traj",
            ],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/home/someone/.local/bin/openretire"));
    }

    #[test]
    fn nothing_found_is_an_error() {
        assert_eq!(
            find(None, None, None, None, &[]).unwrap_err(),
            LocateError::NotFound
        );
        assert_eq!(
            find(None, Some("/usr/bin"), None, Some("/home/someone"), &[]).unwrap_err(),
            LocateError::NotFound
        );
    }

    #[test]
    fn exe_dir_is_found_when_path_and_home_miss() {
        let found = find(
            None,
            Some("/usr/bin"),
            Some("/app"),
            Some("/home/someone"),
            &["/app/traj"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj"));
    }

    #[test]
    fn traj_in_exe_dir_beats_openretire_on_path() {
        let found = find(
            None,
            Some("/usr/bin"),
            Some("/app"),
            None,
            &["/usr/bin/openretire", "/app/traj"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj"));
    }

    #[test]
    fn exe_dir_openretire_beats_openretire_on_path() {
        let found = find(
            None,
            Some("/usr/bin"),
            Some("/app"),
            None,
            &["/usr/bin/openretire", "/app/openretire"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/openretire"));
    }

    #[test]
    fn exe_dir_prefers_openretire_over_traj() {
        let found = find(
            None,
            None,
            Some("/app"),
            None,
            &["/app/openretire", "/app/traj"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/openretire"));
    }

    #[test]
    fn exe_dir_prefers_openretire_exe_over_traj() {
        let found = find(
            None,
            None,
            Some("/app"),
            None,
            &["/app/openretire.exe", "/app/traj"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/openretire.exe"));
    }

    #[test]
    fn exe_dir_finds_a_windows_traj_exe() {
        let found = find(
            None,
            Some("/usr/bin"),
            Some("/app"),
            None,
            &["/app/traj.exe"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj.exe"));
    }

    #[test]
    fn exe_dir_beats_the_home_directory() {
        let found = find(
            None,
            None,
            Some("/app"),
            Some("/home/someone"),
            &["/app/traj", "/home/someone/.local/bin/openretire"],
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj"));
    }
}
