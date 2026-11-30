use std::fmt;

/// A calendar date the caller chose. This module never reads the clock.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ymd {
    pub year: i32,
    pub month: u32,
    pub day: u32,
}

impl Ymd {
    /// Parse the exact `YYYY-MM-DD` form, rejecting an impossible date.
    pub fn parse(value: &str) -> Option<Self> {
        let bytes = value.as_bytes();
        if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
            return None;
        }
        if !bytes[..4].iter().all(u8::is_ascii_digit)
            || !bytes[5..7].iter().all(u8::is_ascii_digit)
            || !bytes[8..10].iter().all(u8::is_ascii_digit)
        {
            return None;
        }
        let year = value[..4].parse().ok()?;
        let month = value[5..7].parse().ok()?;
        let day = value[8..10].parse().ok()?;
        if year < 1 || !(1..=12).contains(&month) || day < 1 || day > days_in_month(year, month) {
            return None;
        }
        Some(Self { year, month, day })
    }
}

impl fmt::Display for Ymd {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:04}-{:02}-{:02}", self.year, self.month, self.day)
    }
}

/// The same month and day thirty years later, with 29 February folded to 28 in a non-leap year.
pub fn horizon(today: Ymd) -> Ymd {
    let year = today.year + 30;
    let day = if today.month == 2 && today.day == 29 && !is_leap(year) {
        28
    } else {
        today.day
    };
    Ymd {
        year,
        month: today.month,
        day,
    }
}

fn is_leap(year: i32) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap(year) => 29,
        2 => 28,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_a_calendar_date() {
        let date = Ymd::parse("2026-11-30").unwrap();
        assert_eq!(
            date,
            Ymd {
                year: 2026,
                month: 11,
                day: 30
            }
        );
        assert_eq!(date.to_string(), "2026-11-30");
    }

    #[test]
    fn refuses_a_date_that_is_not_that_form() {
        for value in [
            "2026-2-30",
            "26-11-30",
            "2026-11-30\n",
            "2026-13-01",
            "2026-02-30",
            "2025-02-29",
            "",
        ] {
            assert_eq!(Ymd::parse(value), None, "{value}");
        }
        assert_eq!(Ymd::parse("2028-02-29").unwrap().day, 29);
    }

    #[test]
    fn the_horizon_is_thirty_years_later() {
        let today = Ymd::parse("2026-11-30").unwrap();
        assert_eq!(horizon(today).to_string(), "2056-11-30");
    }

    #[test]
    fn a_leap_day_in_a_non_leap_target_is_the_day_before() {
        let today = Ymd::parse("2028-02-29").unwrap();
        assert_eq!(horizon(today).to_string(), "2058-02-28");
        let today = Ymd::parse("2000-02-29").unwrap();
        assert_eq!(horizon(today).to_string(), "2030-02-28");
    }
}
