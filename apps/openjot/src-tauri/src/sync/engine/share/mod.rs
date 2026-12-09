//! The sharing operations of a space (OpenJot ADR 0024, decision 1; root ADR 0010, decisions 2 to 7): the pure
//! functions a device runs to make a household or summary space, invite a member, send and check a join request,
//! admit a member, accept an invitation and list the members. Each operation is in its own file. Like `setup.rs`,
//! they do no I/O and read no clock (time comes in through `Env::now_ms`), draw randomness only through
//! `Env::random`, and refuse with a fixed code and no data ([`ShareError`]). A value from a relay or a link is hostile,
//! so none of them panics on one. The relay's invite routes are in `adapter/relay_invites.rs`, and the Tauri commands
//! that call these operations come in the next pull request.

pub mod accept;
pub mod admit;
pub mod check_requests;
pub mod create_space;
pub mod depart;
pub mod entry;
pub mod invite;
pub mod join_request;
pub mod members;
pub mod new_space;
pub mod resign;

#[cfg(test)]
mod accept_tests;
#[cfg(test)]
mod create_tests;
#[cfg(test)]
mod invite_tests;
#[cfg(test)]
mod member_tests;
#[cfg(test)]
mod resign_tests;
#[cfg(test)]
mod request_tests;
#[cfg(test)]
mod round_tests;
#[cfg(test)]
mod support;

use std::collections::BTreeMap;
use std::fmt;

use zeroize::Zeroizing;

use super::setup::SetupError;
use crate::sync::core::errors::SyncError;
use crate::sync::core::jcs::{JsonObject, JsonValue, object};
use crate::sync::core::log_seal::EpochKeys as LogSealKeys;
use crate::sync::core::merge::RecordState;
use crate::sync::core::share_records::validate_share_record;
use crate::sync::core::wire_join::JoinRequest;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::state::EngineState;

/// The record types a space shares, and the fixed ids the sharing records use (ADR 0010, decision 6).
const SPACE_TYPE: &str = "sync.space";
const SPACE_ID: &str = "space";
const CARD_TYPE: &str = "sync.card";
const INVITE_TYPE: &str = "sync.invite";

/// Why a sharing operation stopped: a fixed code with no data, as `SetupError` gives one (ADR 0024, decision 1).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShareError {
    pub code: &'static str,
}

impl ShareError {
    fn new(code: &'static str) -> Self {
        Self { code }
    }
}

/// What a sharing operation returns: its value, or the code that refused it.
pub type ShareResult<T> = Result<T, ShareError>;

impl From<SetupError> for ShareError {
    fn from(error: SetupError) -> Self {
        Self::new(error.code)
    }
}

impl From<ShareError> for SetupError {
    fn from(error: ShareError) -> Self {
        Self { code: error.code }
    }
}

/// A `SyncError` as the refusal it gives: its fixed code, never its message.
fn sync_failure(error: SyncError) -> ShareError {
    ShareError::new(error.code.as_str())
}

/// How a space's invitees are told what they may do with it: the history an add brings in (ADR 0004, decision 2).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum History {
    /// Every epoch so far, so the new member sees the space's past.
    All,
    /// Only what is written from now on.
    FromNow,
}

impl History {
    /// The history's spelling in a record and in an `add` body.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::FromNow => "from-now",
        }
    }

    /// The history a spelling names, or `None` for any other text.
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "all" => Some(Self::All),
            "from-now" => Some(Self::FromNow),
            _ => None,
        }
    }
}

/// A sharing record an operation writes: its type, its id and its values (ADR 0010, decision 6). It has passed
/// `validate_share_record`, so the adapter writes it as it is.
#[derive(Clone, PartialEq)]
pub struct ShareRecord {
    pub record_type: String,
    pub id: String,
    pub values: JsonObject,
}

impl fmt::Debug for ShareRecord {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ShareRecord")
            .field("record_type", &self.record_type)
            .field("id", &self.id)
            .finish_non_exhaustive()
    }
}

impl ShareRecord {
    /// A record of `record_type` and `id` with `values`, or `bad-record` when the sharing rules refuse it.
    pub fn new(record_type: &str, id: &str, values: JsonObject) -> ShareResult<Self> {
        validate_share_record(record_type, id, &JsonValue::Object(values.clone()))
            .map_err(|_| ShareError::new("bad-record"))?;
        Ok(Self {
            record_type: record_type.to_string(),
            id: id.to_string(),
            values,
        })
    }

    /// The record as a state keeps it: each value at one clock, the clock of the write that stored it.
    pub fn to_record_state(&self, clock: &str) -> RecordState {
        RecordState {
            record_type: self.record_type.clone(),
            id: self.id.clone(),
            fields: self
                .values
                .iter()
                .map(|(name, value)| (name.clone(), (value.clone(), clock.to_string())))
                .collect(),
        }
    }
}

/// The space kind a state names, from its `sync.space` record. A space with no such record is `space-unknown`:
/// the only reader is `invite`, which must not guess a kind (or invite into the personal space, which has none).
/// A record with any other kind is refused (ADR 0010, decision 6).
fn kind_of(state: &EngineState) -> ShareResult<&'static str> {
    let Some(record) = state.record(SPACE_TYPE, SPACE_ID) else {
        return Err(ShareError::new("space-unknown"));
    };
    match record.fields.get("kind") {
        Some((JsonValue::Str(text), _)) => kind_name(text).ok_or(ShareError::new("bad-kind")),
        _ => Err(ShareError::new("bad-kind")),
    }
}

/// A space kind's spelling as a static name, or `None` for any other text.
fn kind_name(text: &str) -> Option<&'static str> {
    match text {
        "household" => Some("household"),
        "summary" => Some("summary"),
        _ => None,
    }
}

/// True when a typed safety code names the same digits as the expected one. Only the digits count, so the spaces the
/// code is written with are ignored (ADR 0004, decision 5). The typed text may hold nothing else: any character that
/// is neither an ASCII digit nor white space never matches.
fn code_matches(typed: &str, expected: &str) -> bool {
    if !typed
        .chars()
        .all(|c| c.is_ascii_digit() || c.is_whitespace())
    {
        return false;
    }
    let digits = |text: &str| {
        text.chars()
            .filter(char::is_ascii_digit)
            .collect::<String>()
    };
    let expected = digits(expected);
    !expected.is_empty() && digits(typed) == expected
}

/// The epoch keys a keyring holds, by epoch number, in the form the log author takes.
fn author_keys(keyring: &Keyring) -> BTreeMap<i64, LogSealKeys> {
    keyring
        .epochs()
        .into_iter()
        .filter_map(|epoch| {
            let keys = keyring.epoch(epoch)?;
            let keys = LogSealKeys {
                space_key: Zeroizing::new(keys.space_key.to_vec()),
                index_key: Zeroizing::new(keys.index_key.to_vec()),
            };
            Some((epoch, keys))
        })
        .collect()
}

/// A join request as its wire body, `{account_id, public_keys, mac, card}` (ADR 0010, decision 3).
fn request_json(request: &JoinRequest) -> JsonValue {
    object(vec![
        ("account_id", JsonValue::Str(request.account_id.clone())),
        (
            "public_keys",
            object(vec![
                ("x25519", JsonValue::Str(request.public_keys.x25519.clone())),
                (
                    "ed25519",
                    JsonValue::Str(request.public_keys.ed25519.clone()),
                ),
            ]),
        ),
        ("mac", JsonValue::Str(request.mac.clone())),
        ("card", JsonValue::Str(request.card.clone())),
    ])
}

#[cfg(test)]
mod tests {
    use super::code_matches;

    #[test]
    fn a_typed_code_of_digits_and_white_space_only_can_match() {
        assert!(code_matches("1234 5678", "12345678"));
        assert!(!code_matches("1234x5678", "12345678"));
        assert!(!code_matches("12ab34", "1234"));
    }
}
