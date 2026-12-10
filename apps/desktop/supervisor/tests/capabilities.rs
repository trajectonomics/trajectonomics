//! The feedback window is the only window that may reach the feedback commands.

use std::path::PathBuf;

use serde_json::Value;

/// The two commands the bundled feedback page may call.
const FEEDBACK_COMMANDS: [&str; 2] = ["allow-send-feedback", "allow-feedback-context"];

/// The one command the bundled loading page may call.
const RETRY_COMMAND: &str = "allow-retry-start";

fn capabilities_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/capabilities")
}

fn capabilities() -> Vec<(String, Value)> {
    let mut found = Vec::new();
    for entry in std::fs::read_dir(capabilities_dir()).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().and_then(|extension| extension.to_str()) != Some("json") {
            continue;
        }
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        let text = std::fs::read_to_string(&path).unwrap();
        found.push((name, serde_json::from_str(&text).unwrap()));
    }
    assert!(!found.is_empty(), "no capability files were found");
    found
}

fn strings(value: &Value, key: &str) -> Vec<String> {
    value
        .get(key)
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|item| item.as_str().unwrap().to_owned())
                .collect()
        })
        .unwrap_or_default()
}

#[test]
fn only_the_feedback_capability_grants_the_feedback_commands() {
    for (name, capability) in capabilities() {
        for permission in strings(&capability, "permissions") {
            if FEEDBACK_COMMANDS.contains(&permission.as_str()) {
                assert_eq!(
                    name, "feedback.json",
                    "{permission} is granted by {name}, not only by the feedback window"
                );
            }
        }
    }
}

#[test]
fn the_feedback_capability_belongs_to_the_feedback_window_alone() {
    let feedback = capabilities()
        .into_iter()
        .find(|(name, _)| name == "feedback.json")
        .map(|(_, capability)| capability)
        .expect("feedback.json is missing");
    assert_eq!(strings(&feedback, "windows"), ["feedback"]);
    let permissions = strings(&feedback, "permissions");
    for command in FEEDBACK_COMMANDS {
        assert!(
            permissions.iter().any(|permission| permission == command),
            "feedback.json does not grant {command}"
        );
    }
}

#[test]
fn the_main_window_keeps_only_core_default() {
    let main = capabilities()
        .into_iter()
        .find(|(name, _)| name == "default.json")
        .map(|(_, capability)| capability)
        .expect("default.json is missing");
    assert_eq!(strings(&main, "windows"), ["main"]);
    assert_eq!(strings(&main, "permissions"), ["core:default"]);
}

#[test]
fn only_the_loading_capability_grants_the_retry_command() {
    for (name, capability) in capabilities() {
        for permission in strings(&capability, "permissions") {
            if permission == RETRY_COMMAND {
                assert_eq!(
                    name, "loading.json",
                    "{permission} is granted by {name}, not only by the loading page"
                );
            }
        }
    }
}

#[test]
fn the_loading_capability_belongs_to_the_main_window_without_a_remote_origin() {
    let loading = capabilities()
        .into_iter()
        .find(|(name, _)| name == "loading.json")
        .map(|(_, capability)| capability)
        .expect("loading.json is missing");
    assert_eq!(strings(&loading, "windows"), ["main"]);
    assert!(
        strings(&loading, "permissions")
            .iter()
            .any(|permission| permission == RETRY_COMMAND),
        "loading.json does not grant {RETRY_COMMAND}"
    );
    // No remote origin: the loopback Dashboard page in this same window is remote, so it
    // cannot call the retry command even though the window label matches.
    assert!(
        loading.get("remote").is_none(),
        "loading.json names a remote origin"
    );
}

#[test]
fn no_capability_is_loosened_to_a_remote_origin() {
    for (name, capability) in capabilities() {
        assert!(
            capability.get("remote").is_none(),
            "{name} names a remote origin"
        );
    }
}
