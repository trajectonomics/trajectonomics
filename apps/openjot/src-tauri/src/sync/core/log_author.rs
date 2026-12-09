//! Writes the next membership entry of a log (ported from `packages/sync-core/src/log-author.ts`; ADR 0010,
//! decision 5). The draft's rules run first, so a refused draft draws no random bytes. The entry is then
//! signed, and it runs through the replay's own one-entry check before it is returned, so an entry the log
//! would refuse is refused here with the log's own code. A `key-change` is refused with `forbidden` and draws
//! nothing: writing one needs the identity-key rotation that ADR 0010 defers (decision 9).

use std::collections::BTreeMap;
use std::fmt;

use zeroize::Zeroizing;

use super::bytes::{Random, from_hex, to_hex};
use super::envelope::key_commit;
use super::errors::SyncError;
use super::jcs::{JsonObject, JsonValue};
use super::log_author_seal::{Held, Sealed, held_for, seal_all};
use super::log_body::{body_text, member};
use super::log_draft::check_draft;
use super::log_entry::{LogEntry, UnsignedEntry, sign_entry, unsigned_json};
use super::log_envelopes::{Envelope, envelopes_hash};
use super::log_replay::apply_entry;
use super::log_rules::Kind;
use super::log_seal::EpochKeys;
use super::log_state::{Draft, LogState, Plan, ReplayProblem, member_of};

/// Who writes an entry: the account id that signs it, and the Ed25519 seed of its identity key. The seed is wiped
/// when the value is dropped, and its `Debug` never prints it.
#[derive(Clone)]
pub struct Author {
    pub account_id: String,
    pub signing_seed: Zeroizing<Vec<u8>>,
}

impl fmt::Debug for Author {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Author")
            .field("account_id", &self.account_id)
            .finish_non_exhaustive()
    }
}

/// What an author is asked to write: the state it extends, the author, the kind and body, the epoch keys the
/// author holds (by epoch number) and the random source its draws come from (`AuthorInput`).
pub struct AuthorInput<'a> {
    pub state: &'a LogState,
    pub author: &'a Author,
    pub kind: Kind,
    pub body: &'a JsonObject,
    pub epoch_keys: &'a BTreeMap<i64, EpochKeys>,
    pub random: &'a mut dyn Random,
}

/// A written entry, its envelopes, and the epoch it starts with its keys when it starts one.
#[derive(Debug)]
pub struct Written {
    pub entry: LogEntry,
    pub envelopes: Vec<Envelope>,
    pub new_epoch: Option<(i64, EpochKeys)>,
}

/// Why an entry is not written: a code the replay gives it, or the author lacks an epoch's keys.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuthorProblem {
    Replay(ReplayProblem),
    MissingEpochKey,
}

impl AuthorProblem {
    /// The problem's TypeScript spelling, which the vectors record as `problem`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Replay(problem) => problem.as_str(),
            Self::MissingEpochKey => "missing-epoch-key",
        }
    }
}

/// The outcome of writing an entry: the written entry, or the problem that refuses it.
#[derive(Debug)]
pub enum Authored {
    Written(Written),
    Refused(AuthorProblem),
}

/// Writes the next membership entry of `state` (`authorEntry`, ADR 0010, decision 5). See the module
/// documentation for the order of the checks and the draws. `Err` is a `SyncError` from the author's own
/// inputs (a seed of the wrong length, say), which the TypeScript throws too.
pub fn author_entry(input: AuthorInput<'_>) -> Result<Authored, SyncError> {
    let AuthorInput {
        state,
        author,
        kind,
        body,
        epoch_keys,
        random,
    } = input;
    let draft = Draft {
        author: author.account_id.as_str(),
        kind,
        body,
    };
    let plan = match check_draft(state, &draft) {
        Ok(plan) => plan,
        Err(problem) => return Ok(Authored::Refused(AuthorProblem::Replay(problem))),
    };
    let adds = kind == Kind::Add && is_history_all(body);
    let rotates = kind == Kind::KeyChange;
    let epoch = if plan.starts_epoch {
        state.epoch + 1
    } else {
        state.epoch
    };
    // Only an entry that seals needs keys: one that starts an epoch, an add with history all, or a
    // key-change (ADR 0012, decision 5).
    let sealed = if plan.starts_epoch || adds || rotates {
        let held = if rotates {
            key_change_held(epoch_keys, state, body)
        } else {
            held_for(epoch_keys, state, adds)
        };
        let Some(held) = held else {
            return Ok(Authored::Refused(AuthorProblem::MissingEpochKey));
        };
        seal_all(random, state, &plan, kind, body, &held, epoch)?
    } else {
        Sealed {
            envelopes: Vec::new(),
            new_epoch: None,
        }
    };
    let unsigned = unsigned_for(state, author, kind, body, epoch, &plan, &sealed)?;
    let entry = sign_entry(unsigned, &author.signing_seed)?;
    if let Err(problem) = apply_entry(Some(state), &entry_json(&entry), &state.space_id) {
        return Ok(Authored::Refused(AuthorProblem::Replay(problem)));
    }
    Ok(Authored::Written(Written {
        entry,
        envelopes: sealed.envelopes,
        new_epoch: sealed.new_epoch,
    }))
}

/// The unsigned entry: its chain position, its author and body, and the commitment and envelope hash it needs
/// (`unsignedFor`).
fn unsigned_for(
    state: &LogState,
    author: &Author,
    kind: Kind,
    body: &JsonObject,
    epoch: i64,
    plan: &Plan,
    sealed: &Sealed,
) -> Result<UnsignedEntry, SyncError> {
    let commitment = match &sealed.new_epoch {
        None => None,
        Some((_, keys)) => {
            let space_id = from_hex(&state.space_id)?;
            let commit = key_commit(&space_id, epoch, &keys.space_key, &keys.index_key)?;
            Some(to_hex(&commit))
        }
    };
    let envelopes = if plan.envelopes {
        Some(to_hex(&envelopes_hash(&sealed.envelopes)?))
    } else {
        None
    };
    Ok(UnsignedEntry {
        space_id: state.space_id.clone(),
        n: state.n + 1,
        prev_hash: state.head.clone(),
        author: author.account_id.clone(),
        kind,
        body: body.clone(),
        epoch,
        key_commit: commitment,
        envelopes_hash: envelopes,
    })
}

/// A signed entry as its JSON, the form [`apply_entry`] reads: its fields and its signature (`asJson`).
pub fn entry_json(entry: &LogEntry) -> JsonValue {
    let mut members = match unsigned_json(&entry.unsigned) {
        JsonValue::Object(members) => members,
        _ => Vec::new(),
    };
    members.push((
        "signature".to_string(),
        JsonValue::Str(entry.signature.clone()),
    ));
    JsonValue::Object(members)
}

/// True when a body's history is `all`.
/// The epochs a `key-change` re-seals (ADR 0012, decision 5): from the target's `from_epoch` to the current
/// epoch, the ones the author holds, in ascending order. The current epoch's keys must be held; an earlier
/// epoch the author lacks is skipped (`keyChangeHeld`).
fn key_change_held(
    epoch_keys: &BTreeMap<i64, EpochKeys>,
    state: &LogState,
    body: &JsonObject,
) -> Option<Held> {
    let target = member_of(state, body_text(body, "account_id"))?;
    let current = epoch_keys.get(&state.epoch)?.clone();
    let past = (target.from_epoch..state.epoch)
        .filter_map(|epoch| epoch_keys.get(&epoch).map(|keys| (epoch, keys.clone())))
        .collect();
    Some(Held { current, past })
}

/// True when a body's history is `all`, which seals every earlier epoch to the new member.
fn is_history_all(body: &JsonObject) -> bool {
    matches!(member(body, "history"), Some(JsonValue::Str(text)) if text == "all")
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::super::jcs::object;
    use super::*;

    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";

    /// A log with no members, so no author of it is a member.
    fn empty_log() -> LogState {
        LogState {
            space_id: SPACE.to_string(),
            owner: "acc-ana".to_string(),
            epoch: 1,
            n: 0,
            head: "00".repeat(32),
            members: Vec::new(),
            commitments: Vec::new(),
            rotation_pending: Vec::new(),
        }
    }

    #[test]
    fn a_key_change_by_a_non_member_is_refused_and_draws_no_random_bytes() {
        let author = Author {
            account_id: "acc-ana".to_string(),
            signing_seed: Zeroizing::new(vec![7; 32]),
        };
        let body: JsonObject = vec![
            ("account_id".to_string(), JsonValue::Str("acc-cy".to_string())),
            (
                "public_keys".to_string(),
                object(vec![
                    ("x25519", JsonValue::Str("00".repeat(32))),
                    ("ed25519", JsonValue::Str("11".repeat(32))),
                ]),
            ),
        ];
        let epoch_keys = BTreeMap::new();
        let mut random = FixedRandom::new(&[9; 64]);
        let authored = author_entry(AuthorInput {
            state: &empty_log(),
            author: &author,
            kind: Kind::KeyChange,
            body: &body,
            epoch_keys: &epoch_keys,
            random: &mut random,
        })
        .expect("a refused draft is not an error");
        assert!(matches!(
            authored,
            Authored::Refused(AuthorProblem::Replay(ReplayProblem::UnknownAuthor))
        ));
        assert_eq!(
            random.remaining(),
            64,
            "a refused draft draws no random bytes"
        );
    }
}
