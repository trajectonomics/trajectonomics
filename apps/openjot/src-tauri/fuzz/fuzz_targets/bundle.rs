//! Fuzzes the signed key bundle check (`verify_key_bundle`, ADR 0003, decision 5) on a bundle-verify
//! vector's inputs: `{"signed", "trustedSigningKey", "accountId", "lastSeenVersion"}`. The trusted key is
//! hexadecimal, and `lastSeenVersion` an integer; any other shape returns early. Property: no input
//! panics or hangs in `verify_key_bundle`.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::bundle::{BundleExpectation, verify_key_bundle};
use moojot_lib::sync::core::bytes::from_hex;
use moojot_lib::sync::core::jcs::JsonValue;

fuzz_target!(|data: &[u8]| {
    let Ok(JsonValue::Object(members)) = read_relay_json(data) else {
        return;
    };
    let Some(signed) = member(&members, "signed") else {
        return;
    };
    let Some(JsonValue::Str(trusted_hex)) = member(&members, "trustedSigningKey") else {
        return;
    };
    let Some(JsonValue::Str(account_id)) = member(&members, "accountId") else {
        return;
    };
    let Some(JsonValue::Int(last_seen_version)) = member(&members, "lastSeenVersion") else {
        return;
    };
    let Ok(trusted_signing_key) = from_hex(trusted_hex) else {
        return;
    };
    let expected = BundleExpectation {
        trusted_signing_key: &trusted_signing_key,
        account_id: account_id.as_str(),
        last_seen_version: *last_seen_version,
    };
    let _ = verify_key_bundle(signed, &expected);
});

/// The value of a member of an object, or `None` when the key is missing.
fn member<'a>(members: &'a [(String, JsonValue)], key: &str) -> Option<&'a JsonValue> {
    members
        .iter()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value)
}
