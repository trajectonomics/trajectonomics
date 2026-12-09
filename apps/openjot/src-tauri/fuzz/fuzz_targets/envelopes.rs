//! Fuzzes a log append's envelopes on a wire-log-append vector's inputs, `{"entry", "envelopes"}`.
//! It runs `validate_log_append`, and on success `envelopes_valid` and `envelopes_hash` on the envelopes
//! it accepted, then `open_envelope` on each sealed value with a fixed private key that no vector seals
//! to. Properties: nothing panics or hangs, and every envelope fails to open under that key, because it
//! fails authentication. An `Ok` from `open_envelope` is a finding.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::envelope::open_envelope;
use moojot_lib::sync::core::log_envelopes::{envelopes_hash, envelopes_valid};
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
    let Ok(request) = validate_log_append(&value) else {
        return;
    };
    let envelopes = &request.envelopes;
    let _ = envelopes_valid(envelopes);
    let _ = envelopes_hash(envelopes);
    for envelope in envelopes {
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
