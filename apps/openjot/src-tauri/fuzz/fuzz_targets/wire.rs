//! Fuzzes the five wire validators a relay body meets: `validate_push`, `validate_pull`,
//! `validate_pull_response`, `validate_log_append` and `validate_deletion`. Each runs on the body that
//! `read_relay_json` reads. Property: none of them panics or hangs on any input; each one returns an
//! accept or a refusal.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::wire_deletion::validate_deletion;
use moojot_lib::sync::core::wire_log::validate_log_append;
use moojot_lib::sync::core::wire_pull::validate_pull;
use moojot_lib::sync::core::wire_pull_response::validate_pull_response;
use moojot_lib::sync::core::wire_push::validate_push;

fuzz_target!(|data: &[u8]| {
    let Ok(value) = read_relay_json(data) else {
        return;
    };
    let _ = validate_push(&value);
    let _ = validate_pull(&value);
    let _ = validate_pull_response(&value);
    let _ = validate_log_append(&value);
    let _ = validate_deletion(&value);
});
