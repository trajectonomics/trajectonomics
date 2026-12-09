//! Fuzzes the one JSON reader for relay bytes (`read_relay_json`, root ADR 0011) and the canonical form
//! (`canonicalize`). Property: when a text reads and canonicalises, its canonical text reads back and
//! canonicalises to the same text, because JCS is idempotent. No input may panic or hang.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::jcs::canonicalize;

fuzz_target!(|data: &[u8]| {
    let Ok(value) = read_relay_json(data) else {
        return;
    };
    let Ok(text) = canonicalize(&value) else {
        return;
    };
    let reread = read_relay_json(text.as_bytes()).expect("a canonical text reads back");
    let again = canonicalize(&reread).expect("a re-read value canonicalises");
    assert_eq!(again, text, "JCS is idempotent");
});
