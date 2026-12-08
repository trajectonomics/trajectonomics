//! The owner's signed notice that deletes a space (ported from `packages/sync-core/src/deletion.ts`;
//! ADR 0004, decision 10). The notice signs the space delete label, the space id and the log's head.

use super::bytes::{concat, expect_length, from_hex, to_hex, utf8};
use super::change::LOG_HEAD_BYTES;
use super::ed25519::{sign, verify};
use super::errors::SyncError;
use super::jcs::{JsText, JsonValue};
use super::labels::SPACE_DELETE;
use super::log_entry::{hex_of_length, hex_text_of_length};
use super::log_replay::{ReplayOptions, replay_log};
use super::log_state::{LogState, ReplayProblem, member_of};
use super::record::SPACE_ID_BYTES;
use super::suite::ED25519_SIGNATURE_BYTES;

/// The owner's signed notice that deletes a space. Every field is lowercase hex, like a membership entry.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DeletionNotice {
    pub space_id: String,
    pub log_head: String,
    pub signature: String,
}

/// Why a deletion notice is refused. The codes are stable and the shared vectors pin them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DeletionProblem {
    BadNotice,
    WrongSpace,
    LogInvalid,
    StaleHead,
    BadSignature,
}

impl DeletionProblem {
    /// The code the shared vectors and the TypeScript port use.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BadNotice => "bad-notice",
            Self::WrongSpace => "wrong-space",
            Self::LogInvalid => "log-invalid",
            Self::StaleHead => "stale-head",
            Self::BadSignature => "bad-signature",
        }
    }
}

/// The space's state when the notice holds, or why it does not. `replay` is set when the log itself fails.
#[derive(Clone, Debug)]
pub enum DeletionCheck {
    Accepted(LogState),
    Refused {
        problem: DeletionProblem,
        replay: Option<ReplayProblem>,
    },
}

/// The bytes a deletion notice signature covers: the space delete label, the space id, then the log
/// head (ADR 0003's label table). A wrong length is `invalid-input`.
pub fn deletion_message(space_id: &[u8], log_head: &[u8]) -> Result<Vec<u8>, SyncError> {
    expect_length("space id", space_id, SPACE_ID_BYTES)?;
    expect_length("log head", log_head, LOG_HEAD_BYTES)?;
    Ok(concat(&[&utf8(SPACE_DELETE), space_id, log_head]))
}

/// Signs a deletion notice with the owner's Ed25519 identity seed.
pub fn sign_deletion_notice(
    space_id: &[u8],
    log_head: &[u8],
    ed25519_seed: &[u8],
) -> Result<DeletionNotice, SyncError> {
    let message = deletion_message(space_id, log_head)?;
    let signature = sign(ed25519_seed, &message)?;
    Ok(DeletionNotice {
        space_id: to_hex(space_id),
        log_head: to_hex(log_head),
        signature: to_hex(&signature),
    })
}

/// Strict Ed25519 verification of a notice under a public key. A malformed notice is `false`, never a failure.
pub fn verify_deletion_notice(notice: &DeletionNotice, public_key: &[u8]) -> bool {
    let space_id = hex_text_of_length(JsText::Text(&notice.space_id), SPACE_ID_BYTES);
    let log_head = hex_text_of_length(JsText::Text(&notice.log_head), LOG_HEAD_BYTES);
    let signature = hex_text_of_length(JsText::Text(&notice.signature), ED25519_SIGNATURE_BYTES);
    match (space_id, log_head, signature) {
        (Some(space_id), Some(log_head), Some(signature)) => deletion_message(&space_id, &log_head)
            .is_ok_and(|message| verify(public_key, &message, &signature)),
        _ => false,
    }
}

/// Checks a deletion notice against its space's log (ADR 0004, decision 10). The log must replay for
/// the space from the head the device remembers. The notice must name the log's last entry and be
/// signed by the owner that log leaves at that head, so a notice over an earlier head, or from an owner
/// who has since transferred the space, is refused. `entries` is `None` when the log is not an array.
pub fn check_deletion_notice(
    notice: &JsonValue,
    entries: Option<&[JsonValue]>,
    options: &ReplayOptions,
) -> DeletionCheck {
    let refused = |problem, replay| DeletionCheck::Refused { problem, replay };
    let Some(notice) = notice_of(notice) else {
        return refused(DeletionProblem::BadNotice, None);
    };
    if notice.space_id != options.space_id {
        return refused(DeletionProblem::WrongSpace, None);
    }
    let Some(entries) = entries else {
        return refused(DeletionProblem::LogInvalid, Some(ReplayProblem::BadShape));
    };
    let state = match replay_log(entries, options) {
        Ok(state) => state,
        Err(failure) => return refused(DeletionProblem::LogInvalid, Some(failure.problem)),
    };
    if notice.log_head != state.head {
        return refused(DeletionProblem::StaleHead, None);
    }
    let signed = member_of(&state, &state.owner)
        .and_then(|owner| from_hex(&owner.public_keys.ed25519).ok())
        .is_some_and(|public_key| verify_deletion_notice(&notice, &public_key));
    if signed {
        DeletionCheck::Accepted(state)
    } else {
        refused(DeletionProblem::BadSignature, None)
    }
}

/// A notice is an object with exactly its three fields, each lowercase hex of the right length.
fn notice_of(value: &JsonValue) -> Option<DeletionNotice> {
    let JsonValue::Object(members) = value else {
        return None;
    };
    let mut keys: Vec<&str> = members.iter().map(|(key, _)| key.as_str()).collect();
    keys.sort_unstable();
    if keys != ["log_head", "signature", "space_id"] {
        return None;
    }
    Some(DeletionNotice {
        space_id: hex_field(value, "space_id", SPACE_ID_BYTES)?,
        log_head: hex_field(value, "log_head", LOG_HEAD_BYTES)?,
        signature: hex_field(value, "signature", ED25519_SIGNATURE_BYTES)?,
    })
}

/// The string at `key` when it is lowercase hex of `length` bytes.
fn hex_field(value: &JsonValue, key: &str, length: usize) -> Option<String> {
    let field = value.get(key)?;
    hex_of_length(Some(field), length)?;
    match field {
        JsonValue::Str(text) => Some(text.clone()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::super::ed25519::ed25519_public_key;
    use super::super::errors::SyncErrorCode;
    use super::super::jcs::object;
    use super::*;

    const SPACE: [u8; 16] = [0x11; 16];
    const HEAD: [u8; 32] = [0x22; 32];
    const SEED: [u8; 32] = [0x33; 32];

    fn notice_json(notice: &DeletionNotice) -> JsonValue {
        object(vec![
            ("space_id", JsonValue::Str(notice.space_id.clone())),
            ("log_head", JsonValue::Str(notice.log_head.clone())),
            ("signature", JsonValue::Str(notice.signature.clone())),
        ])
    }

    fn options(space_id: &[u8]) -> ReplayOptions {
        ReplayOptions {
            space_id: to_hex(space_id),
            remembered: None,
        }
    }

    #[test]
    fn the_message_is_the_label_then_the_space_then_the_head() {
        let message = deletion_message(&SPACE, &HEAD).unwrap();
        let label = SPACE_DELETE.as_bytes();
        assert_eq!(&message[..label.len()], label);
        assert_eq!(&message[label.len()..label.len() + 16], &SPACE);
        assert_eq!(&message[label.len() + 16..], &HEAD);
        assert_eq!(message.len(), label.len() + 16 + 32);
    }

    #[test]
    fn a_wrong_length_space_or_head_is_invalid_input() {
        let short = deletion_message(&SPACE[..15], &HEAD).unwrap_err();
        assert_eq!(short.code, SyncErrorCode::InvalidInput);
        let long = deletion_message(&SPACE, &[0; 33]).unwrap_err();
        assert_eq!(long.code, SyncErrorCode::InvalidInput);
    }

    #[test]
    fn a_signed_notice_verifies_and_a_changed_head_does_not() {
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        let public_key = ed25519_public_key(&SEED).unwrap();
        assert!(verify_deletion_notice(&notice, &public_key));
        let moved = DeletionNotice {
            log_head: to_hex(&[0x23; 32]),
            ..notice.clone()
        };
        assert!(!verify_deletion_notice(&moved, &public_key));
    }

    #[test]
    fn a_malformed_notice_verifies_false_rather_than_failing() {
        let public_key = ed25519_public_key(&SEED).unwrap();
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        // Digits have no case, so the upper-case space id spells letters.
        let upper = DeletionNotice {
            space_id: "AB".repeat(16),
            ..notice.clone()
        };
        assert!(!verify_deletion_notice(&upper, &public_key));
        let short = DeletionNotice {
            signature: "00".to_string(),
            ..notice
        };
        assert!(!verify_deletion_notice(&short, &public_key));
    }

    #[test]
    fn a_notice_with_an_extra_or_missing_field_is_a_bad_notice() {
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        let with_extra = match notice_json(&notice) {
            JsonValue::Object(mut members) => {
                members.push(("extra".to_string(), JsonValue::Int(1)));
                JsonValue::Object(members)
            }
            other => other,
        };
        let check = check_deletion_notice(&with_extra, Some(&[]), &options(&SPACE));
        assert!(matches!(
            check,
            DeletionCheck::Refused {
                problem: DeletionProblem::BadNotice,
                replay: None
            }
        ));
        let missing = object(vec![("space_id", JsonValue::Str(notice.space_id.clone()))]);
        let check = check_deletion_notice(&missing, Some(&[]), &options(&SPACE));
        assert!(matches!(
            check,
            DeletionCheck::Refused {
                problem: DeletionProblem::BadNotice,
                replay: None
            }
        ));
    }

    #[test]
    fn a_notice_for_another_space_is_a_wrong_space() {
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        let check = check_deletion_notice(&notice_json(&notice), Some(&[]), &options(&[0x44; 16]));
        assert!(matches!(
            check,
            DeletionCheck::Refused {
                problem: DeletionProblem::WrongSpace,
                replay: None
            }
        ));
    }

    #[test]
    fn a_log_that_is_not_an_array_is_log_invalid_with_a_bad_shape() {
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        let check = check_deletion_notice(&notice_json(&notice), None, &options(&SPACE));
        assert!(matches!(
            check,
            DeletionCheck::Refused {
                problem: DeletionProblem::LogInvalid,
                replay: Some(ReplayProblem::BadShape)
            }
        ));
    }

    #[test]
    fn an_empty_log_does_not_replay_so_the_notice_is_log_invalid() {
        let notice = sign_deletion_notice(&SPACE, &HEAD, &SEED).unwrap();
        let check = check_deletion_notice(&notice_json(&notice), Some(&[]), &options(&SPACE));
        assert!(matches!(
            check,
            DeletionCheck::Refused {
                problem: DeletionProblem::LogInvalid,
                replay: Some(_)
            }
        ));
    }

    #[test]
    fn the_problem_codes_are_the_ones_the_vectors_pin() {
        assert_eq!(DeletionProblem::BadNotice.as_str(), "bad-notice");
        assert_eq!(DeletionProblem::WrongSpace.as_str(), "wrong-space");
        assert_eq!(DeletionProblem::LogInvalid.as_str(), "log-invalid");
        assert_eq!(DeletionProblem::StaleHead.as_str(), "stale-head");
        assert_eq!(DeletionProblem::BadSignature.as_str(), "bad-signature");
    }
}
