use crate::date::{Ymd, horizon};

/// The exact argument vector the Shell passes to `traj` for one Dashboard run.
pub fn dashboard_args(today: Ymd) -> Vec<String> {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passes_an_explicit_as_of_and_a_thirty_year_horizon() {
        let today = Ymd::parse("2026-11-30").unwrap();
        assert_eq!(
            dashboard_args(today),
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
}
