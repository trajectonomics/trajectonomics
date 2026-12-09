//! Fuzzes a log append's envelopes on a wire-log-append vector's inputs, `{"entry", "envelopes"}`.
//! `validate_log_append` refuses any envelope that no longer matches the entry's `envelopes_hash`, so a
//! mutated envelope never gets past it. This target therefore also reads the `envelopes` array on its own:
//! each item with a text `recipient`, an integer `epoch` and a base64url `sealed` of any length. It runs
//! `envelopes_valid` and `envelopes_hash` on that list, and `open_envelope` on each item with a fixed
//! private key that no vector seals to. Properties: nothing panics or hangs, and no envelope opens under
//! that key. An `Ok` from `open_envelope` is a finding.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::base64url::from_base64url;
use moojot_lib::sync::core::envelope::open_envelope;
use moojot_lib::sync::core::jcs::JsonValue;
use moojot_lib::sync::core::log_envelopes::{Envelope, envelopes_hash, envelopes_valid};
use moojot_lib::sync::core::wire_log::validate_log_append;

/// A recipient private key that no committed envelope is sealed to.
const RECIPIENT_PRIVATE_KEY: [u8; 32] = [0x42; 32];
/// A space id that no committed envelope names.
const SPACE_ID: [u8; 16] = [0x11; 16];
/// A key commitment that no committed envelope carries.
const EXPECTED_COMMIT: [u8; 32] = [0x33; 32];

fuzz_target!(|data: &[u8]| {
    let Ok(value) = read_relay_json(data) else {
        return;
    };
    let _ = validate_log_append(&value);
    let Some(JsonValue::Array(items)) = value.get("envelopes") else {
        return;
    };
    let envelopes: Vec<Envelope> = items.iter().filter_map(envelope_of).collect();
    let _ = envelopes_valid(&envelopes);
    let _ = envelopes_hash(&envelopes);
    for envelope in &envelopes {
        let opened = open_envelope(
            &RECIPIENT_PRIVATE_KEY,
            &envelope.recipient,
            &SPACE_ID,
            envelope.epoch,
            &envelope.sealed,
            &EXPECTED_COMMIT,
        );
        assert!(
            opened.is_err(),
            "an envelope opened under a key it was not sealed to"
        );
    }
});

/// One item of the `envelopes` array, read without the wire's length or hash checks, or `None` when it
/// has no text recipient, integer epoch and base64url `sealed`.
fn envelope_of(item: &JsonValue) -> Option<Envelope> {
    let Some(JsonValue::Str(recipient)) = item.get("recipient") else {
        return None;
    };
    let Some(JsonValue::Int(epoch)) = item.get("epoch") else {
        return None;
    };
    let Some(JsonValue::Str(sealed)) = item.get("sealed") else {
        return None;
    };
    Some(Envelope {
        recipient: recipient.clone(),
        epoch: *epoch,
        sealed: from_base64url(sealed)?,
    })
}
