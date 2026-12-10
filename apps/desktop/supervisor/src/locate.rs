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

/// The program names this app looks for, newest first: `openretire`, then the `traj` an earlier
/// install left in place, then both again with the `.exe` a Windows install or bundled sidecar
/// carries. The `.exe` names never match on Unix (no such file sits beside the executable), so
/// Unix preference is unchanged.
const NAMES: [&str; 4] = ["openretire", "traj", "openretire.exe", "traj.exe"];

/// Find `openretire` (or the `traj` alias) in the override, then on `PATH`, then beside the
/// running executable (`exe_dir`, the bundled sidecar), then in `~/.local/bin`.
///
/// A set override is authoritative: an override that is not executable is an error, not a reason
/// to fall through to another candidate. Every location prefers `openretire`: a machine with both
/// names runs the renamed command, and one with only `traj` keeps working.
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

    if let Some(exe_dir) = exe_dir {
        for name in NAMES {
            let candidate = exe_dir.join(name);
            if is_executable(&candidate) {
                return Ok(candidate);
            }
        }
    }

    if let Some(home) = home {
        let bin = home.join(".local").join("bin");
        for name in NAMES {
            let candidate = bin.join(name);
            if is_executable(&candidate) {
                return Ok(candidate);
            }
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

    #[test]
    fn an_executable_override_wins() {
        let found = locate_traj(
            Some(OsString::from("/opt/openretire")),
            Some(OsString::from("/usr/bin")),
            None,
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/opt/openretire", "/usr/bin/openretire"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/opt/openretire"));
    }

    #[test]
    fn a_bad_override_does_not_fall_through() {
        let error = locate_traj(
            Some(OsString::from("/opt/openretire")),
            Some(OsString::from("/usr/bin")),
            None,
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/usr/bin/openretire", "/home/someone/.local/bin/openretire"]),
        )
        .unwrap_err();
        assert_eq!(
            error,
            LocateError::OverrideNotExecutable(PathBuf::from("/opt/openretire"))
        );
    }

    #[test]
    fn the_first_executable_directory_on_path_wins() {
        let path = OsString::from("/first:/second:/third");
        let found = locate_traj(
            None,
            Some(path),
            None,
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/second/openretire", "/third/openretire"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/second/openretire"));
    }

    #[test]
    fn openretire_on_path_wins_over_a_traj_earlier_on_it() {
        let path = OsString::from("/old:/new");
        let found = locate_traj(
            None,
            Some(path),
            None,
            None,
            &executable_in(&["/old/traj", "/new/openretire"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/new/openretire"));
    }

    #[test]
    fn a_traj_only_path_still_runs() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            None,
            None,
            &executable_in(&["/usr/bin/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/usr/bin/traj"));
    }

    #[test]
    fn an_empty_path_directory_is_the_current_directory() {
        let found = locate_traj(
            None,
            Some(OsString::from(":/usr/bin")),
            None,
            None,
            &executable_in(&["openretire"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("openretire"));
    }

    #[test]
    fn a_path_miss_falls_through_to_the_home_directory() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            None,
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/home/someone/.local/bin/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/home/someone/.local/bin/traj"));
    }

    #[test]
    fn the_home_directory_prefers_openretire() {
        let found = locate_traj(
            None,
            None,
            None,
            Some(PathBuf::from("/home/someone")),
            &executable_in(&[
                "/home/someone/.local/bin/openretire",
                "/home/someone/.local/bin/traj",
            ]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/home/someone/.local/bin/openretire"));
    }

    #[test]
    fn nothing_found_is_an_error() {
        let empty = |_: &Path| false;
        assert_eq!(
            locate_traj(None, None, None, None, &empty).unwrap_err(),
            LocateError::NotFound
        );
        assert_eq!(
            locate_traj(
                None,
                Some(OsString::from("/usr/bin")),
                None,
                Some(PathBuf::from("/home/someone")),
                &empty,
            )
            .unwrap_err(),
            LocateError::NotFound
        );
    }

    #[test]
    fn exe_dir_is_found_when_path_and_home_miss() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/app")),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/app/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj"));
    }

    #[test]
    fn openretire_on_path_beats_traj_in_exe_dir() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/app")),
            None,
            &executable_in(&["/usr/bin/openretire", "/app/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/usr/bin/openretire"));
    }

    #[test]
    fn exe_dir_prefers_openretire_over_traj() {
        let found = locate_traj(
            None,
            None,
            Some(PathBuf::from("/app")),
            None,
            &executable_in(&["/app/openretire", "/app/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/openretire"));
    }

    #[test]
    fn exe_dir_finds_a_windows_traj_exe() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/app")),
            None,
            &executable_in(&["/app/traj.exe"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj.exe"));
    }

    #[test]
    fn exe_dir_beats_the_home_directory() {
        let found = locate_traj(
            None,
            None,
            Some(PathBuf::from("/app")),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/app/traj", "/home/someone/.local/bin/openretire"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/app/traj"));
    }
}
