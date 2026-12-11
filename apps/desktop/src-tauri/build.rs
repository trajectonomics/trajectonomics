fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "send_feedback",
            "feedback_context",
            "retry_start",
        ]),
    ))
    .expect("could not run tauri-build");
}
