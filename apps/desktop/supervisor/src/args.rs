use crate::date::{Ymd, horizon};

/// The exact argument vector the Shell passes to `traj` for one Dashboard run.
pub fn dashboard_args(today: Ymd) -> Vec<String> {
    vec![
        "dashboard".to_owned(),
        "--as-of".to_owned(),
        today.to_string(),
        "--horizon".to_owned(),
        horizon(today).to_string(),
        "--horizon-from".to_owned(),
        "household".to_owned(),
        "--port".to_owned(),
        "0".to_owned(),
    ]
}

/// The same arguments without `--horizon-from household`, for a `traj` that does not know the flag.
pub fn dashboard_args_without_household(today: Ymd) -> Vec<String> {
    vec![
        "dashboard".to_owned(),
        "--as-of".to_owned(),
        today.to_string(),
        "--horizon".to_owned(),
        horizon(today).to_string(),
        "--port".to_owned(),
        "0".to_owned(),
    ]
}

/// Whether a Dashboard start should be retried without the flag: an older `traj` refused
/// `--horizon-from` as an unknown flag and exited with code 2.
pub fn retry_without_household(code: Option<i32>, stderr: &str) -> bool {
    code == Some(2) && stderr.contains("unknown_flag") && stderr.contains("--horizon-from")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passes_an_explicit_as_of_a_thirty_year_horizon_and_lets_the_household_move_it() {
        let today = Ymd::parse("2026-11-30").unwrap();
        assert_eq!(
            dashboard_args(today),
            [
                "dashboard",
                "--as-of",
                "2026-11-30",
                "--horizon",
                "2056-11-30",
                "--horizon-from",
                "household",
                "--port",
                "0",
            ]
        );
    }

    #[test]
    fn the_retry_leaves_out_only_the_household_flag() {
        let today = Ymd::parse("2026-11-30").unwrap();
        assert_eq!(
            dashboard_args_without_household(today),
            [
                "dashboard",
                "--as-of",
                "2026-11-30",
                "--horizon",
                "2056-11-30",
                "--port",
                "0",
            ]
        );
    }

    #[test]
    fn retries_only_an_unknown_flag_refusal_that_names_the_household_flag() {
        let refusal = "error: unknown_flag: Unknown flag: --horizon-from";
        assert!(retry_without_household(Some(2), refusal));
        assert!(!retry_without_household(
            Some(2),
            "unknown_flag: --something-else"
        ));
        assert!(!retry_without_household(Some(1), refusal));
        assert!(!retry_without_household(None, refusal));
        assert!(!retry_without_household(Some(2), "database_busy"));
    }
}
