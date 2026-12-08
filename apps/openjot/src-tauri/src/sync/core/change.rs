//! Change signatures (ported from `packages/sync-core/src/change.ts`; ADR 0003, decisions 3 and 4).
//! A change is signed by its author's identity key over its label, space, author, epoch, log
//! head, blind id, the SHA-256 of its ciphertext, and its cause. A verifier names the cause it
//! checks, so a signature made without one fails once a cause is added.

use super::bytes::{concat, expect_length, length_prefixed, u32be, utf8};
use super::ed25519::{sign, verify};
use super::errors::SyncError;
use super::labels::CHANGE;
use super::record::{BLIND_ID_BYTES, SPACE_ID_BYTES};
use super::suite::sha256;

/// The length of a log head: the SHA-256 of a membership log entry.
pub const LOG_HEAD_BYTES: usize = 32;

/// Why a change was made: a membership log entry by its number, or a restore (ADR 0004).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause {
    /// A log entry number, which must fit in a u32.
    Entry(i64),
    /// A restore of the person's own records, as the restore operation writes them.
    Restore,
}

/// The signed fields of a change, borrowed from the caller. `cause` is `None` for a change with no
/// cause, which is a different signature from one with any cause.
#[derive(Clone, Copy, Debug)]
pub struct ChangeFields<'a> {
    pub space_id: &'a [u8],
    pub author: &'a str,
    pub epoch: i64,
    pub log_head: &'a [u8],
    pub blind_id: &'a [u8],
    pub ciphertext: &'a [u8],
    pub cause: Option<Cause>,
}

/// The bytes a change signature covers: the change label ‖ space id ‖ u16-prefixed author ‖ epoch ‖
/// log head ‖ blind id ‖ SHA-256(ciphertext) ‖ cause. The cause is one tag byte: `0x00` for none,
/// `0x02` for `restore`, and `0x01` then `u32be(n)` for a log entry number `n`.
pub fn change_message(input: &ChangeFields<'_>) -> Result<Vec<u8>, SyncError> {
    expect_length("space id", input.space_id, SPACE_ID_BYTES)?;
    expect_length("log head", input.log_head, LOG_HEAD_BYTES)?;
    expect_length("blind id", input.blind_id, BLIND_ID_BYTES)?;
    Ok(concat(&[
        &utf8(CHANGE),
        input.space_id,
        &length_prefixed(input.author)?,
        &u32be(input.epoch)?,
        input.log_head,
        input.blind_id,
        &sha256(input.ciphertext),
        &cause_bytes(input.cause)?,
    ]))
}

fn cause_bytes(cause: Option<Cause>) -> Result<Vec<u8>, SyncError> {
    match cause {
        None => Ok(vec![0x00]),
        Some(Cause::Restore) => Ok(vec![0x02]),
        Some(Cause::Entry(number)) => Ok(concat(&[&[0x01], &u32be(number)?])),
    }
}

/// Signs a change with the author's Ed25519 identity seed.
pub fn sign_change(seed: &[u8], fields: &ChangeFields<'_>) -> Result<Vec<u8>, SyncError> {
    sign(seed, &change_message(fields)?)
}

/// Verifies a change signature with strict Ed25519.
pub fn verify_change(
    public_key: &[u8],
    signature: &[u8],
    fields: &ChangeFields<'_>,
) -> Result<bool, SyncError> {
    Ok(verify(public_key, &change_message(fields)?, signature))
}

#[cfg(test)]
mod tests {
    use super::super::ed25519::ed25519_public_key;
    use super::super::errors::SyncErrorCode;
    use super::*;

    fn fields<'a>(
        space: &'a [u8],
        head: &'a [u8],
        blind: &'a [u8],
        ciphertext: &'a [u8],
        cause: Option<Cause>,
    ) -> ChangeFields<'a> {
        ChangeFields {
            space_id: space,
            author: "acc-ana",
            epoch: 2,
            log_head: head,
            blind_id: blind,
            ciphertext,
            cause,
        }
    }

    #[test]
    fn the_signed_bytes_are_label_space_author_epoch_head_blind_digest_and_cause() {
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        let message = change_message(&fields(&space, &head, &blind, &ciphertext, None)).unwrap();
        let mut expected = utf8(CHANGE);
        expected.extend_from_slice(&space);
        expected.extend_from_slice(&[0, 7]);
        expected.extend_from_slice(b"acc-ana");
        expected.extend_from_slice(&[0, 0, 0, 2]);
        expected.extend_from_slice(&head);
        expected.extend_from_slice(&blind);
        expected.extend_from_slice(&sha256(&ciphertext));
        expected.push(0x00);
        assert_eq!(message, expected);
    }

    #[test]
    fn the_cause_is_one_tag_byte_then_u32be_for_a_log_entry_number() {
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        let tail = |cause| {
            let message =
                change_message(&fields(&space, &head, &blind, &ciphertext, cause)).unwrap();
            message[message.len() - 5..].to_vec()
        };
        assert_eq!(
            tail(Some(Cause::Entry(0x0102_0304))),
            vec![0x01, 1, 2, 3, 4]
        );
        let restore = change_message(&fields(
            &space,
            &head,
            &blind,
            &ciphertext,
            Some(Cause::Restore),
        ))
        .unwrap();
        assert_eq!(restore.last(), Some(&0x02));
        let last = tail(Some(Cause::Entry(0xffff_ffff)));
        assert_eq!(last, vec![0x01, 0xff, 0xff, 0xff, 0xff]);
        let no_cause = change_message(&fields(&space, &head, &blind, &ciphertext, None)).unwrap();
        assert_eq!(no_cause.last(), Some(&0x00));
    }

    #[test]
    fn a_cause_that_is_not_an_integer_in_range_is_refused_as_invalid_input() {
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        for number in [-1, 0x1_0000_0000] {
            let refused = change_message(&fields(
                &space,
                &head,
                &blind,
                &ciphertext,
                Some(Cause::Entry(number)),
            ));
            assert_eq!(refused.unwrap_err().code, SyncErrorCode::InvalidInput);
        }
    }

    #[test]
    fn a_signature_covers_the_cause_so_one_made_without_it_fails_once_a_cause_is_added() {
        let seed = [0x11u8; 32];
        let public = ed25519_public_key(&seed).unwrap();
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        let signature =
            sign_change(&seed, &fields(&space, &head, &blind, &ciphertext, None)).unwrap();
        assert!(
            verify_change(
                &public,
                &signature,
                &fields(&space, &head, &blind, &ciphertext, None)
            )
            .unwrap()
        );
        assert!(
            !verify_change(
                &public,
                &signature,
                &fields(&space, &head, &blind, &ciphertext, Some(Cause::Restore))
            )
            .unwrap()
        );
    }

    #[test]
    fn a_signature_verifies_and_a_change_to_any_covered_field_does_not() {
        let seed = [0x12u8; 32];
        let public = ed25519_public_key(&seed).unwrap();
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        let base = fields(&space, &head, &blind, &ciphertext, Some(Cause::Entry(4)));
        let signature = sign_change(&seed, &base).unwrap();
        assert!(verify_change(&public, &signature, &base).unwrap());
        let other_ciphertext = b"cu".to_vec();
        let changed_epoch = ChangeFields { epoch: 3, ..base };
        let changed_author = ChangeFields {
            author: "acc-bo",
            ..base
        };
        let changed_ciphertext = ChangeFields {
            ciphertext: &other_ciphertext,
            ..base
        };
        for changed in [changed_epoch, changed_author, changed_ciphertext] {
            assert!(!verify_change(&public, &signature, &changed).unwrap());
        }
    }

    #[test]
    fn refuses_a_log_head_space_id_or_blind_id_of_the_wrong_length() {
        let (space, head, blind, ciphertext) = ([1u8; 16], [2u8; 32], [3u8; 16], b"ct".to_vec());
        let short_space = [1u8; 15];
        let short_head = [2u8; 31];
        let short_blind = [3u8; 15];
        for bad in [
            fields(&short_space, &head, &blind, &ciphertext, None),
            fields(&space, &short_head, &blind, &ciphertext, None),
            fields(&space, &head, &short_blind, &ciphertext, None),
        ] {
            assert_eq!(
                change_message(&bad).unwrap_err().code,
                SyncErrorCode::InvalidInput
            );
        }
    }
}
