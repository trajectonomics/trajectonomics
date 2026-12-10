//! The bundled loading page carries the one-sentence next step, the detail behind Details,
//! a real install link and a retry that reaches the one retry command.

use std::path::PathBuf;

fn desktop_file(path: &str) -> String {
    let full = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join(path);
    std::fs::read_to_string(&full).unwrap_or_else(|error| panic!("{}: {error}", full.display()))
}

#[test]
fn the_loading_page_has_a_link_details_and_a_retry_button() {
    let html = desktop_file("ui/index.html");
    assert!(
        html.contains("<a id=\"error-link\" href=\"https://trajectonomics.com/docs\">"),
        "the install link is a real anchor"
    );
    assert!(
        html.contains("<details id=\"error-detail\""),
        "the detail sits behind Details"
    );
    assert!(html.contains("<button id=\"retry\" type=\"button\">Try again</button>"));
    assert!(html.contains("<script src=\"index.js\"></script>"));
}

#[test]
fn the_loading_copy_names_no_duplicated_engine() {
    let html = desktop_file("ui/index.html");
    assert!(
        !html.contains("OpenRetire is starting openretire"),
        "the duplicated name and lowercase engine are gone"
    );
    assert!(html.contains("Starting on this machine."));
}

#[test]
fn every_element_the_script_touches_exists_in_the_page() {
    let html = desktop_file("ui/index.html");
    let js = desktop_file("ui/index.js");
    for id in [
        "status",
        "error",
        "error-next",
        "error-link-row",
        "error-link",
        "error-detail",
        "error-detail-text",
        "retry",
    ] {
        assert!(
            html.contains(&format!("id=\"{id}\"")),
            "the page has no #{id}"
        );
        assert!(
            js.contains(&format!("\"{id}\"")),
            "the script never touches #{id}, so its line is dead"
        );
    }
}

#[test]
fn the_script_retries_through_the_one_granted_command() {
    let js = desktop_file("ui/index.js");
    assert!(
        js.contains("invoke(\"retry_start\""),
        "Try again invokes retry_start"
    );
    let build = desktop_file("src-tauri/build.rs");
    assert!(
        build.contains("\"retry_start\""),
        "build.rs does not register retry_start"
    );
    let main = desktop_file("src-tauri/src/main.rs");
    assert!(
        main.contains("retry_start"),
        "main.rs does not handle retry_start"
    );
}

#[test]
fn the_detail_is_written_as_text_never_as_html() {
    let js = desktop_file("ui/index.js");
    assert!(js.contains("detailText.textContent = payload.detail"));
    assert!(
        !js.contains("innerHTML"),
        "the raw failure must not become markup"
    );
}
