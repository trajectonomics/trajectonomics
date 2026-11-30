use url::Url;

/// What the window may do with a URL it is asked to load.
#[derive(Debug, PartialEq, Eq)]
pub enum Navigation {
    Allow,
    OpenExternally,
    Block,
}

/// The window's own origins are allowed, the one loopback origin the ready line named is allowed,
/// every other web URL goes to the system browser, and every other scheme is blocked.
pub fn decide(url: &Url, loopback: Option<&Url>, windows: bool) -> Navigation {
    if url.scheme() == "tauri" {
        return if url.host_str() == Some("localhost") {
            Navigation::Allow
        } else {
            Navigation::Block
        };
    }

    if url.scheme() == "http" {
        if windows && url.host_str() == Some("tauri.localhost") && url.port().is_none() {
            return Navigation::Allow;
        }
        if let Some(expected) = loopback
            && expected.scheme() == "http"
            && expected.host_str() == Some("127.0.0.1")
            && url.host_str() == Some("127.0.0.1")
            && url.port_or_known_default() == expected.port_or_known_default()
        {
            return Navigation::Allow;
        }
        return Navigation::OpenExternally;
    }

    if url.scheme() == "https" {
        return Navigation::OpenExternally;
    }

    Navigation::Block
}

#[cfg(test)]
mod tests {
    use super::{Navigation, decide};
    use url::Url;

    fn url(text: &str) -> Url {
        Url::parse(text).unwrap()
    }

    fn loopback() -> Url {
        url("http://127.0.0.1:41234/")
    }

    #[test]
    fn the_tauri_origin_is_allowed_with_any_path() {
        assert_eq!(
            decide(&url("tauri://localhost"), None, false),
            Navigation::Allow
        );
        assert_eq!(
            decide(&url("tauri://localhost/index.html"), None, true),
            Navigation::Allow
        );
    }

    #[test]
    fn another_tauri_host_is_blocked() {
        assert_eq!(
            decide(&url("tauri://other/index.html"), None, false),
            Navigation::Block
        );
    }

    #[test]
    fn the_windows_app_origin_is_allowed_only_on_windows() {
        assert_eq!(
            decide(&url("http://tauri.localhost/"), None, true),
            Navigation::Allow
        );
        assert_eq!(
            decide(&url("http://tauri.localhost/"), None, false),
            Navigation::OpenExternally
        );
    }

    #[test]
    fn an_explicit_port_on_the_windows_app_origin_opens_externally() {
        assert_eq!(
            decide(&url("http://tauri.localhost:9999/"), None, false),
            Navigation::OpenExternally
        );
        assert_eq!(
            decide(&url("http://tauri.localhost:9999/"), None, true),
            Navigation::OpenExternally
        );
    }

    #[test]
    fn the_exact_loopback_origin_is_allowed() {
        assert_eq!(
            decide(&url("http://127.0.0.1:41234/"), Some(&loopback()), false),
            Navigation::Allow
        );
        assert_eq!(
            decide(
                &url("http://127.0.0.1:41234/report/?x=1"),
                Some(&loopback()),
                true
            ),
            Navigation::Allow
        );
    }

    #[test]
    fn a_different_loopback_port_opens_externally() {
        assert_eq!(
            decide(&url("http://127.0.0.1:9999/"), Some(&loopback()), false),
            Navigation::OpenExternally
        );
    }

    #[test]
    fn localhost_is_not_the_loopback_ip() {
        assert_eq!(
            decide(&url("http://localhost:41234/"), Some(&loopback()), false),
            Navigation::OpenExternally
        );
    }

    #[test]
    fn other_web_urls_open_externally() {
        assert_eq!(
            decide(&url("https://trajectonomics.com/"), None, false),
            Navigation::OpenExternally
        );
        assert_eq!(
            decide(&url("http://example.com/"), Some(&loopback()), true),
            Navigation::OpenExternally
        );
    }

    #[test]
    fn every_other_scheme_is_blocked() {
        for text in [
            "data:text/html,hello",
            "blob:http://127.0.0.1:41234/uuid",
            "javascript:alert(1)",
            "file:///etc/passwd",
        ] {
            assert_eq!(
                decide(&url(text), Some(&loopback()), false),
                Navigation::Block,
                "{text}"
            );
        }
    }

    #[test]
    fn no_loopback_yet_means_any_http_url_opens_externally() {
        assert_eq!(
            decide(&url("http://127.0.0.1:41234/"), None, false),
            Navigation::OpenExternally
        );
    }
}
