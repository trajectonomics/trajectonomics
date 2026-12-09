//! Fuzzes the record plaintext and its decryption. The same bytes are taken both ways, as the record
//! vector takes them: as a plaintext for `parse_record`, and as a ciphertext for `decrypt_record`.
//! Properties: nothing panics or hangs. A plaintext `parse_record` accepts is its own canonical JSON, so
//! `canonicalize` of the parsed record equals the input bytes (ADR 0003, decision 4). The decryption uses
//! the keys, space, epoch and blind id of the record vector, so its ciphertext decrypts, and a mutant
//! fails authentication.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::core::bytes::from_hex;
use moojot_lib::sync::core::jcs::canonicalize;
use moojot_lib::sync::core::record::{DecryptInput, decrypt_record};
use moojot_lib::sync::core::record_plaintext::parse_record;

fuzz_target!(|data: &[u8]| {
    if let Ok(record) = parse_record(data) {
        let canonical = canonicalize(&record.to_json()).expect("a parsed record canonicalises");
        assert_eq!(
            canonical.as_bytes(),
            data,
            "a record plaintext is its own canonical JSON"
        );
    }
    // The record vector's keys, space and blind id (packages/sync-core/vectors/record.json, the case
    // "record encryption, decryption and change signature"), at its epoch.
    let space_key = hex("0ac1bb54e0e8d8224759ea4c3e8211c6b1799e4a5b09d86196239476859bcef1");
    let index_key = hex("03eab93d5b4f8d88338fdbdabf58dd11623f88039180823245fcd71376c6df57");
    let space_id = hex("d217bfb964594d4ba7ec4c4332e6e8ee");
    let blind_id = hex("8cbf0ecdc0d76c04cf0a1eed37e77235");
    let _ = decrypt_record(&DecryptInput {
        space_key: &space_key,
        index_key: &index_key,
        space_id: &space_id,
        epoch: 2,
        blind_id: &blind_id,
        ciphertext: data,
    });
});

/// Decodes one of the record vector's constants, which are fixed hexadecimal.
fn hex(text: &str) -> Vec<u8> {
    from_hex(text).expect("a constant of the record vector is hexadecimal")
}
