//! Whether a change is valid at the device's head (ported from `packages/sync-core/src/validity.ts`; ADR
//! 0004, decision 3). A change is valid only when its author holds a writing role at the current
//! state, and the caller verified the signature under that author's current key.

use super::bytes::from_hex;
use super::change::LOG_HEAD_BYTES;
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::JsText;
use super::log_entry::hex_text_of_length;
use super::log_rules::can_write;
use super::log_state::{LogState, member_of};

/// A change as a device reads it: its author, the log head it names, and whether its signature verified.
#[derive(Clone, Debug, PartialEq)]
pub struct ChangeClaim {
    pub author: String,
    pub log_head: String,
    pub verified: bool,
}

/// The verdict on a change: whether it is valid, and any warnings. A head the device has never seen
/// is a warning only.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Validity {
    pub valid: bool,
    pub warnings: Vec<&'static str>,
}

/// The Ed25519 key a member signs with at the state's head, or `None` for a non-member.
pub fn current_key_of(state: &LogState, author: &str) -> Option<Vec<u8>> {
    member_of(state, author).and_then(|member| from_hex(&member.public_keys.ed25519).ok())
}

/// A change is valid only when its author holds a writing role at the device's current head and the
/// caller verified the signature under that author's current key. The head the change names is never
/// enough on its own: a removed member's old key still verifies, so the role test runs against the
/// current state. Malformed log heads are `invalid-input`, since they are not a change to judge at all.
pub fn check_change(
    claim: &ChangeClaim,
    state: &LogState,
    known_heads: &[String],
) -> Result<Validity, SyncError> {
    if hex_text_of_length(JsText::Text(&claim.log_head), LOG_HEAD_BYTES).is_none() {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "a log head is 32 bytes of hex",
        ));
    }
    let writer = member_of(state, &claim.author).is_some_and(|member| can_write(member.role));
    let valid = claim.verified && writer;
    let warnings = if known_heads.contains(&claim.log_head) {
        Vec::new()
    } else {
        vec!["unknown-head"]
    };
    Ok(Validity { valid, warnings })
}

#[cfg(test)]
mod tests {
    use super::super::log_rules::Role;
    use super::super::log_state::{Member, PublicKeys};
    use super::*;

    fn state() -> LogState {
        LogState {
            space_id: "d2".repeat(16),
            owner: "acc-ana".to_string(),
            epoch: 1,
            n: 0,
            head: "00".repeat(32),
            members: vec![Member {
                account_id: "acc-ana".to_string(),
                role: Role::Owner,
                public_keys: PublicKeys {
                    x25519: "00".repeat(32),
                    ed25519: "11".repeat(32),
                },
                vouched_by: "acc-ana".to_string(),
                from_epoch: 1,
            }],
            commitments: Vec::new(),
            rotation_pending: Vec::new(),
        }
    }

    fn claim(author: &str, verified: bool) -> ChangeClaim {
        ChangeClaim {
            author: author.to_string(),
            log_head: "ab".repeat(32),
            verified,
        }
    }

    #[test]
    fn a_verified_writer_at_the_head_is_valid_with_no_warning_for_a_known_head() {
        let known = vec!["ab".repeat(32)];
        let verdict = check_change(&claim("acc-ana", true), &state(), &known).unwrap();
        assert_eq!(
            verdict,
            Validity {
                valid: true,
                warnings: vec![]
            }
        );
    }

    #[test]
    fn an_unverified_or_non_member_change_is_invalid_and_an_unseen_head_warns() {
        let verdict = check_change(&claim("acc-ana", false), &state(), &[]).unwrap();
        assert_eq!(
            verdict,
            Validity {
                valid: false,
                warnings: vec!["unknown-head"]
            }
        );
        let stranger = check_change(&claim("acc-bo", true), &state(), &[]).unwrap();
        assert!(!stranger.valid);
    }

    #[test]
    fn a_reader_cannot_write_even_when_verified() {
        let mut reader = state();
        reader.members[0].role = Role::Reader;
        let verdict = check_change(&claim("acc-ana", true), &reader, &[]).unwrap();
        assert!(!verdict.valid);
    }

    #[test]
    fn a_malformed_head_is_invalid_input() {
        let mut bad = claim("acc-ana", true);
        bad.log_head = "ab".to_string();
        assert_eq!(
            check_change(&bad, &state(), &[]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_current_key_is_the_members_ed25519_key() {
        assert_eq!(current_key_of(&state(), "acc-ana"), Some(vec![0x11; 32]));
        assert_eq!(current_key_of(&state(), "acc-bo"), None);
    }
}
