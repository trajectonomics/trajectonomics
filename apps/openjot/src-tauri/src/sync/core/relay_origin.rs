//! A relay origin as it is written (ported from `packages/sync-core/src/relay-origin.ts`; ADR 0010,
//! decision 2): `https` on any host with no default port `:443`, or `http` to `127.0.0.1`, `localhost`
//! or `[::1]` with an explicit port other than `:80`. Nothing may follow the port, so there is no path,
//! query, fragment, user info, white space or trailing slash.

use std::sync::LazyLock;

use regex::Regex;

/// The loopback hosts an `http` relay may name, which need an explicit port.
const LOOPBACK_HOSTS: [&str; 3] = ["127.0.0.1", "localhost", "[::1]"];

/// The origin's shape: the scheme, a lowercase DNS name or a bracketed IPv6 literal, and an optional
/// port of up to five digits. The character classes are ASCII, as in the TypeScript pattern.
static ORIGIN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(https|http)://((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:]+\])(?::([1-9][0-9]{0,4}))?$",
    )
    .expect("a constant pattern is valid")
});

/// True when the text is exactly the origin of a relay (`isRelayOrigin`). Anything else, including a
/// host in capitals, is false.
pub fn is_relay_origin(text: &str) -> bool {
    let Some(captures) = ORIGIN.captures(text) else {
        return false;
    };
    let scheme = &captures[1];
    let host = &captures[2];
    let port = captures.get(3).map(|port| port.as_str());
    if port.is_some_and(|port| port.parse::<u32>().map_or(true, |number| number > 65_535)) {
        return false;
    }
    if scheme == "https" {
        return port != Some("443");
    }
    LOOPBACK_HOSTS.contains(&host) && port.is_some_and(|port| port != "80")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_https_origin_has_no_default_port_and_no_path() {
        assert!(is_relay_origin("https://sync.trajectonomics.com"));
        assert!(is_relay_origin("https://relay.example.org:8443"));
        assert!(!is_relay_origin("https://sync.trajectonomics.com:443"));
        assert!(!is_relay_origin("https://sync.trajectonomics.com/"));
        assert!(!is_relay_origin("https://sync.trajectonomics.com/path"));
        assert!(!is_relay_origin("https://user@sync.trajectonomics.com"));
    }

    #[test]
    fn an_http_origin_is_a_loopback_host_with_an_explicit_port_other_than_80() {
        assert!(is_relay_origin("http://127.0.0.1:8787"));
        assert!(is_relay_origin("http://localhost:3000"));
        assert!(is_relay_origin("http://[::1]:8080"));
        assert!(!is_relay_origin("http://localhost"));
        assert!(!is_relay_origin("http://localhost:80"));
        assert!(!is_relay_origin("http://relay.example.org:8080"));
    }

    #[test]
    fn capitals_zero_ports_and_large_ports_are_refused() {
        assert!(!is_relay_origin("https://Sync.example.org"));
        assert!(!is_relay_origin("https://sync.example.org:0"));
        assert!(!is_relay_origin("https://sync.example.org:65536"));
        assert!(!is_relay_origin("https://sync.example.org:0443"));
        assert!(!is_relay_origin("ftp://sync.example.org"));
        assert!(!is_relay_origin(""));
    }
}
