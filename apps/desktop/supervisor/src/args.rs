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
}
