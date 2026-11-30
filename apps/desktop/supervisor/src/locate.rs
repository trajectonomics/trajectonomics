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
                    "The traj binary at {} is not executable.",
                    path.display()
                )
            }
            Self::NotFound => write!(f, "No traj binary was found."),
        }
    }
}

impl std::error::Error for LocateError {}

/// Find `traj` in the override, then on `PATH`, then in `~/.local/bin`.
///
/// A set override is authoritative: an override that is not executable is an error, not a reason
/// to fall through to another candidate.
pub fn locate_traj(
    override_path: Option<OsString>,
    path_var: Option<OsString>,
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
        for directory in std::env::split_paths(&path_var) {
            let candidate = directory.join("traj");
            if is_executable(&candidate) {
                return Ok(candidate);
            }
        }
    }

    if let Some(home) = home {
        let candidate = home.join(".local").join("bin").join("traj");
        if is_executable(&candidate) {
            return Ok(candidate);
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
            Some(OsString::from("/opt/traj")),
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/opt/traj", "/usr/bin/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/opt/traj"));
    }

    #[test]
    fn a_bad_override_does_not_fall_through() {
        let error = locate_traj(
            Some(OsString::from("/opt/traj")),
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/usr/bin/traj", "/home/someone/.local/bin/traj"]),
        )
        .unwrap_err();
        assert_eq!(
            error,
            LocateError::OverrideNotExecutable(PathBuf::from("/opt/traj"))
        );
    }

    #[test]
    fn the_first_executable_directory_on_path_wins() {
        let path = OsString::from("/first:/second:/third");
        let found = locate_traj(
            None,
            Some(path),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/second/traj", "/third/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/second/traj"));
    }

    #[test]
    fn an_empty_path_directory_is_the_current_directory() {
        let found = locate_traj(
            None,
            Some(OsString::from(":/usr/bin")),
            None,
            &executable_in(&["traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("traj"));
    }

    #[test]
    fn a_path_miss_falls_through_to_the_home_directory() {
        let found = locate_traj(
            None,
            Some(OsString::from("/usr/bin")),
            Some(PathBuf::from("/home/someone")),
            &executable_in(&["/home/someone/.local/bin/traj"]),
        )
        .unwrap();
        assert_eq!(found, PathBuf::from("/home/someone/.local/bin/traj"));
    }

    #[test]
    fn nothing_found_is_an_error() {
        let empty = |_: &Path| false;
        assert_eq!(
            locate_traj(None, None, None, &empty).unwrap_err(),
            LocateError::NotFound
        );
        assert_eq!(
            locate_traj(
                None,
                Some(OsString::from("/usr/bin")),
                Some(PathBuf::from("/home/someone")),
                &empty,
            )
            .unwrap_err(),
            LocateError::NotFound
        );
    }
}
