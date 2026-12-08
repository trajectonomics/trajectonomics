//! Record keys, blind ids, and record encryption (ported from `packages/sync-core/src/record.ts`;
//! ADR 0003, decision 4). A record's plaintext is the JCS of `{v, type, id, fields, device}`. Its
//! key is HKDF of the epoch's space key, its AAD binds it to its space, epoch and slot, and its
//! slot is an HMAC of its type and id under the index key.

use zeroize::Zeroizing;

use super::bytes::{Random, concat, equal_bytes, expect_length, u32be, utf8};
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonObject, canonicalize};
use super::labels::RECORD;
use super::record_plaintext::{RecordPlaintext, parse_record};
use super::suite::{SUITE_1, hkdf_sha256, hmac_sha256, open, seal};

/// Length of a space id, which is raw bytes (ADR 0003, decision 4).
pub const SPACE_ID_BYTES: usize = 16;
/// Length of a blind id: the first 16 bytes of the HMAC.
pub const BLIND_ID_BYTES: usize = 16;
const KEY_BYTES: usize = 32;

/// The record key of an epoch: HKDF(space key, info = the record label).
pub fn record_key(space_key: &[u8]) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    expect_length("space key", space_key, KEY_BYTES)?;
    hkdf_sha256(space_key, &[], &utf8(RECORD), KEY_BYTES)
}

/// The blind id of a record: the first 16 bytes of HMAC-SHA256(index key, type ‖ 0x00 ‖ id). A
/// type that contains the 0x00 separator is refused, or two records could share one blind id.
pub fn blind_id(index_key: &[u8], record_type: &str, id: &str) -> Result<Vec<u8>, SyncError> {
    expect_length("index key", index_key, KEY_BYTES)?;
    if record_type.contains('\u{0}') {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "a record type can't contain a NUL byte",
        ));
    }
    let mac = hmac_sha256(
        index_key,
        &concat(&[record_type.as_bytes(), &[0u8], id.as_bytes()]),
    )?;
    Ok(mac.iter().take(BLIND_ID_BYTES).copied().collect())
}

/// The AAD of a record: suite ‖ space id ‖ epoch (u32 big-endian) ‖ blind id.
pub fn record_aad(space_id: &[u8], epoch: i64, blind: &[u8]) -> Result<Vec<u8>, SyncError> {
    expect_length("space id", space_id, SPACE_ID_BYTES)?;
    expect_length("blind id", blind, BLIND_ID_BYTES)?;
    Ok(concat(&[&[SUITE_1], space_id, &u32be(epoch)?, blind]))
}

/// The fields of a record to encrypt, borrowed from the caller.
/// No `Debug`: it borrows the space key and index key, and a log line must never print them.
#[derive(Clone, Copy)]
pub struct RecordInput<'a> {
    pub space_key: &'a [u8],
    pub index_key: &'a [u8],
    pub space_id: &'a [u8],
    pub epoch: i64,
    pub record_type: &'a str,
    pub id: &'a str,
    pub fields: &'a JsonObject,
    pub device: &'a str,
}

/// An encrypted record: its blind id, and the stored ciphertext `suite ‖ nonce ‖ AEAD output`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EncryptedRecord {
    pub blind_id: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

/// Encrypts a record. The steps and their order follow `encryptRecord`, so the first failure
/// reported is the same one the TypeScript code reports.
pub fn encrypt_record(
    input: &RecordInput<'_>,
    random: &mut dyn Random,
) -> Result<EncryptedRecord, SyncError> {
    let blind = blind_id(input.index_key, input.record_type, input.id)?;
    let key = record_key(input.space_key)?;
    let plaintext = RecordPlaintext {
        r#type: input.record_type.to_string(),
        id: input.id.to_string(),
        fields: input.fields.clone(),
        device: input.device.to_string(),
    };
    let encoded = canonicalize(&plaintext.to_json())?;
    let aad = record_aad(input.space_id, input.epoch, &blind)?;
    let ciphertext = seal(&key, encoded.as_bytes(), &aad, random)?;
    Ok(EncryptedRecord {
        blind_id: blind,
        ciphertext,
    })
}

/// The stored parts of a record that decryption reads.
/// No `Debug`, for the same reason as [`RecordInput`].
#[derive(Clone, Copy)]
pub struct DecryptInput<'a> {
    pub space_key: &'a [u8],
    pub index_key: &'a [u8],
    pub space_id: &'a [u8],
    pub epoch: i64,
    pub blind_id: &'a [u8],
    pub ciphertext: &'a [u8],
}

/// Decrypts a record. `authentication-failed` means the space, epoch, blind id or ciphertext
/// changed. `blind-id-mismatch` means the plaintext's type and id do not reproduce the blind id
/// the record is stored under.
pub fn decrypt_record(input: &DecryptInput<'_>) -> Result<RecordPlaintext, SyncError> {
    expect_length("blind id", input.blind_id, BLIND_ID_BYTES)?;
    let key = record_key(input.space_key)?;
    let aad = record_aad(input.space_id, input.epoch, input.blind_id)?;
    let plaintext = open(&key, input.ciphertext, &aad)?;
    let record = parse_record(&plaintext)?;
    let expected = blind_id(input.index_key, &record.r#type, &record.id)?;
    if !equal_bytes(&expected, input.blind_id) {
        return Err(SyncError::new(
            SyncErrorCode::BlindIdMismatch,
            "the record's type and id do not match its blind id",
        ));
    }
    Ok(record)
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::super::jcs::JsonValue;
    use super::*;

    fn key(byte: u8) -> Vec<u8> {
        vec![byte; 32]
    }

    fn fields() -> JsonObject {
        vec![("count".to_string(), JsonValue::Int(3))]
    }

    fn encrypt(record_type: &str, id: &str, epoch: i64) -> Result<EncryptedRecord, SyncError> {
        let space_key = key(1);
        let index_key = key(2);
        let space_id = [7u8; 16];
        let members = fields();
        let mut random = FixedRandom::new(&[3u8; 24]);
        encrypt_record(
            &RecordInput {
                space_key: &space_key,
                index_key: &index_key,
                space_id: &space_id,
                epoch,
                record_type,
                id,
                fields: &members,
                device: "dev-1",
            },
            &mut random,
        )
    }

    #[test]
    fn the_record_key_is_32_bytes_differs_from_the_space_key_and_checks_its_length() {
        let space = key(1);
        let derived = record_key(&space).unwrap();
        assert_eq!(derived.len(), 32);
        assert_ne!(derived.as_slice(), space.as_slice());
        assert_eq!(
            record_key(&[1u8; 31]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_blind_id_is_16_bytes_and_deterministic() {
        let index = key(2);
        let first = blind_id(&index, "account", "acct-cash").unwrap();
        assert_eq!(first.len(), 16);
        assert_eq!(first, blind_id(&index, "account", "acct-cash").unwrap());
        assert_ne!(first, blind_id(&index, "account", "acct-bank").unwrap());
    }

    #[test]
    fn the_separator_keeps_ab_c_and_a_bc_apart() {
        let index = key(2);
        assert_ne!(
            blind_id(&index, "ab", "c").unwrap(),
            blind_id(&index, "a", "bc").unwrap()
        );
    }

    #[test]
    fn refuses_a_type_with_a_nul_byte_and_an_index_key_of_the_wrong_length() {
        assert_eq!(
            blind_id(&key(2), "a\u{0}b", "c").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            blind_id(&[2u8; 31], "a", "b").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_aad_is_suite_space_id_epoch_and_blind_id() {
        let aad = record_aad(&[7u8; 16], 2, &[9u8; 16]).unwrap();
        assert_eq!(aad[0], SUITE_1);
        assert_eq!(&aad[1..17], &[7u8; 16]);
        assert_eq!(&aad[17..21], &[0, 0, 0, 2]);
        assert_eq!(&aad[21..], &[9u8; 16]);
        assert_eq!(
            record_aad(&[7u8; 15], 2, &[9u8; 16]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            record_aad(&[7u8; 16], 2, &[9u8; 15]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            record_aad(&[7u8; 16], -1, &[9u8; 16]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn encryption_round_trips_the_type_id_fields_and_device() {
        let space_key = key(1);
        let index_key = key(2);
        let space_id = [7u8; 16];
        let record = encrypt("account", "acct-cash", 2).unwrap();
        let decrypted = decrypt_record(&DecryptInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch: 2,
            blind_id: &record.blind_id,
            ciphertext: &record.ciphertext,
        })
        .unwrap();
        assert_eq!(decrypted.r#type, "account");
        assert_eq!(decrypted.id, "acct-cash");
        assert_eq!(decrypted.device, "dev-1");
        assert_eq!(decrypted.fields, fields());
    }

    #[test]
    fn decryption_refuses_a_wrong_space_key_space_epoch_or_moved_blind_id() {
        let record = encrypt("account", "acct-cash", 2).unwrap();
        let index_key = key(2);
        let space_id = [7u8; 16];
        let space_key = key(1);
        let base = DecryptInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch: 2,
            blind_id: &record.blind_id,
            ciphertext: &record.ciphertext,
        };
        let other_key = key(5);
        let wrong_key = DecryptInput {
            space_key: &other_key,
            ..base
        };
        assert_eq!(
            decrypt_record(&wrong_key).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        let other_space = [8u8; 16];
        let wrong_space = DecryptInput {
            space_id: &other_space,
            ..base
        };
        assert_eq!(
            decrypt_record(&wrong_space).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        let wrong_epoch = DecryptInput { epoch: 3, ..base };
        assert_eq!(
            decrypt_record(&wrong_epoch).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        let other_blind = [0u8; 16];
        let moved = DecryptInput {
            blind_id: &other_blind,
            ..base
        };
        assert_eq!(
            decrypt_record(&moved).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn decryption_refuses_a_wrong_index_key_because_the_blind_id_no_longer_reproduces() {
        let record = encrypt("account", "acct-cash", 2).unwrap();
        let space_id = [7u8; 16];
        let wrong_index = key(9);
        let space_key = key(1);
        let input = DecryptInput {
            space_key: &space_key,
            index_key: &wrong_index,
            space_id: &space_id,
            epoch: 2,
            blind_id: &record.blind_id,
            ciphertext: &record.ciphertext,
        };
        assert_eq!(
            decrypt_record(&input).unwrap_err().code,
            SyncErrorCode::BlindIdMismatch
        );
    }

    #[test]
    fn decryption_refuses_a_record_whose_type_and_id_do_not_reproduce_its_blind_id() {
        // Encrypt a record under the slot of another id: AEAD passes, the slot check does not.
        let space_key = key(1);
        let index_key = key(2);
        let space_id = [7u8; 16];
        let members = fields();
        let other_slot = blind_id(&index_key, "account", "acct-other").unwrap();
        let encoded = canonicalize(
            &RecordPlaintext {
                r#type: "account".to_string(),
                id: "acct-cash".to_string(),
                fields: members,
                device: "dev-1".to_string(),
            }
            .to_json(),
        )
        .unwrap();
        let aad = record_aad(&space_id, 2, &other_slot).unwrap();
        let ciphertext = seal(
            &record_key(&space_key).unwrap(),
            encoded.as_bytes(),
            &aad,
            &mut FixedRandom::new(&[4u8; 24]),
        )
        .unwrap();
        let input = DecryptInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch: 2,
            blind_id: &other_slot,
            ciphertext: &ciphertext,
        };
        assert_eq!(
            decrypt_record(&input).unwrap_err().code,
            SyncErrorCode::BlindIdMismatch
        );
    }

    #[test]
    fn decryption_refuses_plaintext_that_is_not_a_record_and_a_blind_id_of_the_wrong_length() {
        let space_key = key(1);
        let index_key = key(2);
        let space_id = [7u8; 16];
        let slot = blind_id(&index_key, "account", "acct-cash").unwrap();
        let aad = record_aad(&space_id, 2, &slot).unwrap();
        let not_a_record = seal(
            &record_key(&space_key).unwrap(),
            b"{\"v\":1}",
            &aad,
            &mut FixedRandom::new(&[4u8; 24]),
        )
        .unwrap();
        let input = DecryptInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch: 2,
            blind_id: &slot,
            ciphertext: &not_a_record,
        };
        assert_eq!(
            decrypt_record(&input).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
        let short = DecryptInput {
            blind_id: &[0u8; 15],
            ..input
        };
        assert_eq!(
            decrypt_record(&short).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn encryption_refuses_a_float_in_the_fields_as_invalid_json_value() {
        let space_key = key(1);
        let index_key = key(2);
        let space_id = [7u8; 16];
        let members = vec![("ratio".to_string(), JsonValue::Float(0.5))];
        let input = RecordInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch: 2,
            record_type: "account",
            id: "acct-cash",
            fields: &members,
            device: "dev-1",
        };
        assert_eq!(
            encrypt_record(&input, &mut FixedRandom::new(&[4u8; 24]))
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidJsonValue
        );
        // Canonicalisation runs before the nonce is drawn, so an empty random source is never read.
        let mut empty = FixedRandom::new(&[]);
        assert_eq!(
            encrypt_record(&input, &mut empty).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
        assert_eq!(empty.remaining(), 0);
    }
}
