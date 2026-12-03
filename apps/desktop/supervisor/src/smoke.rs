/// The Dashboard's root layout writes `<title>{heading} · OpenRetire</title>` on every page.
/// A loading page must never match: there has to be a non-empty heading before the suffix.
pub fn is_dashboard_title(title: &str) -> bool {
    const SUFFIX: &str = " · OpenRetire";
    title
        .strip_suffix(SUFFIX)
        .is_some_and(|heading| !heading.is_empty())
}

#[cfg(test)]
mod tests {
    use super::is_dashboard_title;

    #[test]
    fn a_dashboard_page_title_matches() {
        assert!(is_dashboard_title("Net worth · OpenRetire"));
        assert!(is_dashboard_title("Page not found · OpenRetire"));
    }

    #[test]
    fn a_loading_page_title_does_not_match() {
        assert!(!is_dashboard_title("Opening OpenRetire"));
        assert!(!is_dashboard_title("OpenRetire"));
        assert!(!is_dashboard_title(" · OpenRetire"));
        assert!(!is_dashboard_title("Net worth · OpenRetire "));
    }
}
