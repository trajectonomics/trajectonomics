//! Key envelopes and key commitments (ported from `packages/sync-core/src/envelope.ts`; ADR 0003,
//! decisions 3 and 9; ADR 0004). An epoch's space key and index key are sealed to a member's
//! X25519 public key with HPKE. The membership log signs the epoch's key commitment, and a
//! recipient checks the opened keys against it, so a relay that swaps in another epoch's keys is
//! caught.

use zeroize::Zeroizing;

use super::bytes::{Random, concat, equal_bytes, expect_length, length_prefixed, u32be, utf8};
use super::errors::{SyncError, SyncErrorCode};
use super::hpke::{hpke_open, hpke_seal};
use super::labels::{ENVELOPE, KEY_COMMIT};
use super::record::SPACE_ID_BYTES;
use super::suite::{KEY_BYTES, sha256};

/// The HPKE `info` of an envelope: envelope label ‖ space id ‖ epoch (u32 big-endian) ‖
/// u16-prefixed recipient id.
pub fn envelope_info(
    space_id: &[u8],
    epoch: i64,
    recipient_id: &str,
) -> Result<Vec<u8>, SyncError> {
    expect_length("space id", space_id, SPACE_ID_BYTES)?;
    Ok(concat(&[
        &utf8(ENVELOPE),
        space_id,
        &u32be(epoch)?,
        &length_prefixed(recipient_id)?,
    ]))
}

/// An epoch's key commitment: SHA-256(key commit label ‖ space id ‖ epoch ‖ space key ‖ index
/// key). A membership entry signs it (ADR 0004).
pub fn key_commit(
    space_id: &[u8],
    epoch: i64,
    space_key: &[u8],
    index_key: &[u8],
) -> Result<Vec<u8>, SyncError> {
    expect_length("space id", space_id, SPACE_ID_BYTES)?;
    expect_length("space key", space_key, KEY_BYTES)?;
    expect_length("index key", index_key, KEY_BYTES)?;
    // The concatenation holds both keys, so it is wiped when dropped.
    let message = Zeroizing::new(concat(&[
        &utf8(KEY_COMMIT),
        space_id,
        &u32be(epoch)?,
        space_key,
        index_key,
    ]));
    Ok(sha256(&message))
}

/// Seals an epoch's space key and index key to a member's X25519 public key. The plaintext is the
/// space key followed by the index key, and the result is `suite ‖ enc ‖ ciphertext`.
pub fn seal_envelope(
    recipient_public_key: &[u8],
    recipient_id: &str,
    space_id: &[u8],
    epoch: i64,
    space_key: &[u8],
    index_key: &[u8],
    random: &mut dyn Random,
) -> Result<Vec<u8>, SyncError> {
    expect_length("space key", space_key, KEY_BYTES)?;
    expect_length("index key", index_key, KEY_BYTES)?;
    let info = envelope_info(space_id, epoch, recipient_id)?;
    let keys = Zeroizing::new(concat(&[space_key, index_key]));
    hpke_seal(recipient_public_key, &info, &keys, random)
}

/// The space key and index key of an epoch, once opened.
#[derive(Debug)]
pub struct OpenedEnvelope {
    pub space_key: Zeroizing<Vec<u8>>,
    pub index_key: Zeroizing<Vec<u8>>,
}

/// Opens an envelope and checks the keys against the commitment the membership log signed for the
/// epoch. A key that does not match returns `commitment-mismatch`.
pub fn open_envelope(
    recipient_private_key: &[u8],
    recipient_id: &str,
    space_id: &[u8],
    epoch: i64,
    envelope: &[u8],
    expected_commit: &[u8],
) -> Result<OpenedEnvelope, SyncError> {
    let info = envelope_info(space_id, epoch, recipient_id)?;
    let plaintext = Zeroizing::new(hpke_open(recipient_private_key, &info, envelope)?);
    let plaintext = expect_length("envelope plaintext", &plaintext, KEY_BYTES * 2)?;
    let (space_key, index_key) = plaintext.split_at(KEY_BYTES);
    let commitment = key_commit(space_id, epoch, space_key, index_key)?;
    if !equal_bytes(&commitment, expected_commit) {
        return Err(SyncError::new(
            SyncErrorCode::CommitmentMismatch,
            "the envelope's keys do not match the epoch's commitment",
        ));
    }
    Ok(OpenedEnvelope {
        space_key: Zeroizing::new(space_key.to_vec()),
        index_key: Zeroizing::new(index_key.to_vec()),
    })
}

#[cfg(test)]
mod tests {
    use super::super::bytes::{FixedRandom, to_hex};
    use super::super::ed25519::x25519_public_key;
    use super::*;

    fn keys() -> (Vec<u8>, Vec<u8>) {
        (vec![0x0a; 32], vec![0x0b; 32])
    }

    #[test]
    fn info_is_envelope_label_space_id_epoch_and_u16_prefixed_recipient() {
        let info = envelope_info(&[7u8; 16], 2, "alice").unwrap();
        let mut expected = utf8(ENVELOPE);
        expected.extend_from_slice(&[7u8; 16]);
        expected.extend_from_slice(&[0, 0, 0, 2]);
        expected.extend_from_slice(&[0, 5]);
        expected.extend_from_slice(b"alice");
        assert_eq!(info, expected);
        assert_eq!(
            envelope_info(&[7u8; 15], 2, "alice").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            envelope_info(&[7u8; 16], -2, "alice").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_commitment_is_sha256_over_the_label_space_epoch_and_both_keys() {
        let (space_key, index_key) = keys();
        let commit = key_commit(&[7u8; 16], 2, &space_key, &index_key).unwrap();
        let expected = sha256(&concat(&[
            &utf8(KEY_COMMIT),
            &[7u8; 16],
            &[0, 0, 0, 2],
            &space_key,
            &index_key,
        ]));
        assert_eq!(commit, expected);
        assert_eq!(commit.len(), 32);
    }

    #[test]
    fn the_commitment_refuses_a_space_id_key_or_index_of_the_wrong_length() {
        let (space_key, index_key) = keys();
        assert_eq!(
            key_commit(&[7u8; 15], 2, &space_key, &index_key)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            key_commit(&[7u8; 16], 2, &[0u8; 31], &index_key)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            key_commit(&[7u8; 16], 2, &space_key, &[0u8; 31])
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn an_envelope_opens_to_the_keys_its_commitment_covers() {
        let recipient = [0x21u8; 32];
        let public = x25519_public_key(&recipient).unwrap();
        let (space_key, index_key) = keys();
        let mut random = FixedRandom::new(&[0x33u8; 32]);
        let envelope = seal_envelope(
            &public,
            "alice",
            &[7u8; 16],
            2,
            &space_key,
            &index_key,
            &mut random,
        )
        .unwrap();
        let commit = key_commit(&[7u8; 16], 2, &space_key, &index_key).unwrap();
        let opened = open_envelope(&recipient, "alice", &[7u8; 16], 2, &envelope, &commit).unwrap();
        assert_eq!(*opened.space_key, space_key);
        assert_eq!(*opened.index_key, index_key);
        assert!(to_hex(&envelope).starts_with("01"));
    }

    #[test]
    fn keys_that_do_not_match_the_commitment_are_refused() {
        let recipient = [0x21u8; 32];
        let public = x25519_public_key(&recipient).unwrap();
        let (space_key, index_key) = keys();
        let mut random = FixedRandom::new(&[0x33u8; 32]);
        let envelope = seal_envelope(
            &public,
            "alice",
            &[7u8; 16],
            2,
            &space_key,
            &index_key,
            &mut random,
        )
        .unwrap();
        let wrong_commit = [0u8; 32];
        assert_eq!(
            open_envelope(&recipient, "alice", &[7u8; 16], 2, &envelope, &wrong_commit)
                .unwrap_err()
                .code,
            SyncErrorCode::CommitmentMismatch
        );
        let short_commit = [0u8; 31];
        assert_eq!(
            open_envelope(&recipient, "alice", &[7u8; 16], 2, &envelope, &short_commit)
                .unwrap_err()
                .code,
            SyncErrorCode::CommitmentMismatch
        );
    }

    #[test]
    fn an_envelope_fails_to_open_for_another_recipient_id_or_epoch() {
        let recipient = [0x21u8; 32];
        let public = x25519_public_key(&recipient).unwrap();
        let (space_key, index_key) = keys();
        let mut random = FixedRandom::new(&[0x33u8; 32]);
        let envelope = seal_envelope(
            &public,
            "alice",
            &[7u8; 16],
            2,
            &space_key,
            &index_key,
            &mut random,
        )
        .unwrap();
        let commit = key_commit(&[7u8; 16], 2, &space_key, &index_key).unwrap();
        let other_key = [0x22u8; 32];
        assert_eq!(
            open_envelope(&other_key, "alice", &[7u8; 16], 2, &envelope, &commit)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
        assert_eq!(
            open_envelope(&recipient, "bob", &[7u8; 16], 2, &envelope, &commit)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
        assert_eq!(
            open_envelope(&recipient, "alice", &[7u8; 16], 3, &envelope, &commit)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn sealing_refuses_keys_of_the_wrong_length() {
        let public = x25519_public_key(&[0x21u8; 32]).unwrap();
        let mut random = FixedRandom::new(&[0x33u8; 32]);
        assert_eq!(
            seal_envelope(
                &public,
                "a",
                &[7u8; 16],
                2,
                &[0u8; 31],
                &[0u8; 32],
                &mut random
            )
            .unwrap_err()
            .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            seal_envelope(
                &public,
                "a",
                &[7u8; 16],
                2,
                &[0u8; 32],
                &[0u8; 31],
                &mut random
            )
            .unwrap_err()
            .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn opening_refuses_a_plaintext_that_is_not_two_keys() {
        let recipient = [0x21u8; 32];
        let public = x25519_public_key(&recipient).unwrap();
        let info = envelope_info(&[7u8; 16], 2, "alice").unwrap();
        let mut random = FixedRandom::new(&[0x33u8; 32]);
        let one_key = hpke_seal(&public, &info, &[0x0a; 32], &mut random).unwrap();
        let commit = [0u8; 32];
        assert_eq!(
            open_envelope(&recipient, "alice", &[7u8; 16], 2, &one_key, &commit)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }
}
