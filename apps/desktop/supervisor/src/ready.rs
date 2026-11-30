const PREFIX: &str = "The Dashboard is on http://127.0.0.1:";
const SUFFIX: &str = "/ . Press Ctrl-C to stop.";

/// Return the loopback URL from a ready line, or `None` for anything else.
pub fn parse_ready_line(line: &str) -> Option<String> {
    let line = line.strip_suffix('\r').unwrap_or(line);
    let rest = line.strip_prefix(PREFIX)?;
    let port = rest.strip_suffix(SUFFIX)?;
    if port.is_empty() || !port.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let port: u32 = port.parse().ok()?;
    if !(1..=65535).contains(&port) {
        return None;
    }
    Some(format!("http://127.0.0.1:{port}/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_the_exact_ready_line() {
        let line = "The Dashboard is on http://127.0.0.1:39051/ . Press Ctrl-C to stop.";
        assert_eq!(
            parse_ready_line(line),
            Some("http://127.0.0.1:39051/".to_owned())
        );
        assert_eq!(
            parse_ready_line(&format!("{line}\r")),
            Some("http://127.0.0.1:39051/".to_owned())
        );
    }

    #[test]
    fn accepts_the_port_range() {
        for (port, url) in [
            (1, "http://127.0.0.1:1/"),
            (65535, "http://127.0.0.1:65535/"),
        ] {
            assert_eq!(
                parse_ready_line(&format!(
                    "The Dashboard is on http://127.0.0.1:{port}/ . Press Ctrl-C to stop."
                )),
                Some(url.to_owned())
            );
        }
    }

    #[test]
    fn refuses_anything_else() {
        let lines = [
            "The Dashboard is on http://localhost:39051/ . Press Ctrl-C to stop.",
            "The Dashboard is on http://example.com:39051/ . Press Ctrl-C to stop.",
            "The Dashboard is on https://127.0.0.1:39051/ . Press Ctrl-C to stop.",
            "The Dashboard is on http://127.0.0.1/ . Press Ctrl-C to stop.",
            "The Dashboard is on http://127.0.0.1:39051/ . Press Ctrl-C to stop. More",
            "The Dashboard is on http://127.0.0.1:0/ . Press Ctrl-C to stop.",
            "The Dashboard is on http://127.0.0.1:65536/ . Press Ctrl-C to stop.",
            "The Dashboard is on http://127.0.0.1:39o51/ . Press Ctrl-C to stop.",
            "the dashboard is on http://127.0.0.1:39051/ . Press Ctrl-C to stop.",
            "",
        ];
        for line in lines {
            assert_eq!(parse_ready_line(line), None, "{line}");
        }
    }
}
