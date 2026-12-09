//! Replays a space's membership log from genesis (ported from `packages/sync-core/src/log-replay.ts`;
//! ADR 0004, decisions 2 and 3). Every entry must belong to the space, chain to the head before it, be
//! signed by its author's current key, be allowed by its author's role, and carry the epoch, the
//! commitment and the envelope hash its kind requires. The log comes from a relay, so every check
//! returns a problem, never a panic.

use super::bytes::to_hex;
use super::jcs::{JsonValue, is_integer, is_safe_integer, js_number};
use super::log_body::body_is_valid;
use super::log_entry::{GENESIS_PREV_HASH, LogEntry, entry_hash};
use super::log_plan::{plan_entry, plan_genesis};
use super::log_rules::Kind;
use super::log_shape::entry_shape;
use super::log_state::{Commitment, LogState, Plan, ReplayProblem};

/// What a device remembers of its space: the head it last saw, at entry number `n` (ADR 0004,
/// decision 3).
#[derive(Clone, Debug, PartialEq)]
pub struct Remembered {
    pub n: f64,
    pub head: String,
}

/// The space every entry must belong to, and the head a device remembers, when it has one.
#[derive(Clone, Debug, PartialEq)]
pub struct ReplayOptions {
    pub space_id: String,
    pub remembered: Option<Remembered>,
}

/// The first entry that breaks a log, and why. `at` is that entry's `n`, or its position when `n` is
/// not a safe integer; the empty log has no entry, so `at` is -1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReplayFailure {
    pub at: f64,
    pub problem: ReplayProblem,
}

/// Replays a log, giving the state it leaves, or the first failure.
pub fn replay_log(
    entries: &[JsonValue],
    options: &ReplayOptions,
) -> Result<LogState, ReplayFailure> {
    if entries.is_empty() {
        return Err(ReplayFailure {
            at: -1.0,
            problem: ReplayProblem::NoGenesis,
        });
    }
    let mut state: Option<LogState> = None;
    for (index, raw) in entries.iter().enumerate() {
        match apply_entry(state.as_ref(), raw, &options.space_id) {
            Ok(next) => state = Some(next),
            Err(problem) => {
                return Err(ReplayFailure {
                    at: position_of(raw, index),
                    problem,
                });
            }
        }
    }
    if let Some(remembered) = &options.remembered {
        if !holds(entries, remembered) {
            return Err(ReplayFailure {
                at: remembered.n,
                problem: ReplayProblem::Forked,
            });
        }
    }
    state.ok_or(ReplayFailure {
        at: -1.0,
        problem: ReplayProblem::NoGenesis,
    })
}

/// What one entry's checks leave: the state after it, or the problem that refuses it (TypeScript `StepResult`).
pub type StepResult = Result<LogState, ReplayProblem>;

/// One entry's checks against the state before it, which [`replay_log`] runs for each entry in turn (ADR
/// 0004, decisions 2 and 3): the shape, the space, the link to the head before it (`state` is `None` only
/// for the genesis entry), the body, the author's role and signature, and the epoch, `key_commit` and
/// `envelopes_hash` the kind requires. ADR 0010, decision 5 has `author_entry` run each entry it writes
/// through this function before it returns the entry.
pub fn apply_entry(state: Option<&LogState>, raw: &JsonValue, space_id: &str) -> StepResult {
    let entry = entry_shape(raw).ok_or(ReplayProblem::BadShape)?;
    if entry.space_id != space_id {
        return Err(ReplayProblem::WrongSpace);
    }
    link_problem(state, &entry)?;
    if !body_is_valid(entry.kind, &entry.body) {
        return Err(ReplayProblem::BadBody);
    }
    let plan = match state {
        None => plan_genesis(&entry)?,
        Some(state) => plan_entry(state, &entry)?,
    };
    finish(plan, &entry)
}

/// The number and the previous hash an entry must have, given the state before it.
fn link_problem(state: Option<&LogState>, entry: &LogEntry) -> Result<(), ReplayProblem> {
    match state {
        None => {
            if entry.kind != Kind::Genesis {
                return Err(ReplayProblem::NoGenesis);
            }
            if entry.n != 0 {
                return Err(ReplayProblem::BadN);
            }
            if entry.prev_hash != GENESIS_PREV_HASH {
                return Err(ReplayProblem::BadPrevHash);
            }
            Ok(())
        }
        Some(state) => {
            if entry.n != state.n + 1 {
                return Err(ReplayProblem::BadN);
            }
            if entry.prev_hash != state.head {
                return Err(ReplayProblem::BadPrevHash);
            }
            Ok(())
        }
    }
}

/// The epoch, commitment and envelope checks, then the state with this entry's head. A new epoch
/// clears the leavers.
fn finish(plan: Plan, entry: &LogEntry) -> Result<LogState, ReplayProblem> {
    let epoch = plan.state.epoch + i64::from(plan.starts_epoch);
    if entry.epoch != epoch {
        return Err(ReplayProblem::BadEpoch);
    }
    if entry.key_commit.is_some() != plan.starts_epoch {
        return Err(ReplayProblem::BadKeyCommit);
    }
    if entry.envelopes_hash.is_some() != plan.envelopes {
        return Err(ReplayProblem::BadEnvelopesHash);
    }
    let mut commitments = plan.state.commitments.clone();
    if let Some(key_commit) = &entry.key_commit {
        commitments.push(Commitment {
            epoch,
            key_commit: key_commit.clone(),
        });
    }
    let rotation_pending = if plan.starts_epoch {
        Vec::new()
    } else {
        plan.state.rotation_pending.clone()
    };
    let head = entry_hash(entry).map_err(|_| ReplayProblem::BadShape)?;
    Ok(LogState {
        epoch,
        n: entry.n,
        head: to_hex(&head),
        commitments,
        rotation_pending,
        ..plan.state
    })
}

/// True when the log holds the remembered head at its entry number.
fn holds(entries: &[JsonValue], remembered: &Remembered) -> bool {
    let Some(index) = index_of(remembered.n, entries.len()) else {
        return false;
    };
    let Some(entry) = entries.get(index).and_then(entry_shape) else {
        return false;
    };
    match entry_hash(&entry) {
        Ok(hash) => to_hex(&hash) == remembered.head,
        Err(_) => false,
    }
}

/// The position an entry number names: a non-negative integer below `len`, else `None`. This is
/// `entries[n]` for a number, where a fraction or a negative number names no entry.
fn index_of(n: f64, len: usize) -> Option<usize> {
    if !is_integer(n) || n < 0.0 {
        return None;
    }
    let index = n as usize;
    (index < len).then_some(index)
}

/// The number an entry is reported at: its `n` when that is a safe integer, else its position.
fn position_of(raw: &JsonValue, index: usize) -> f64 {
    raw.get("n")
        .and_then(js_number)
        .filter(|n| is_safe_integer(*n))
        .unwrap_or(index as f64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_empty_log_has_no_genesis_at_minus_one() {
        let options = ReplayOptions {
            space_id: "d2".to_string(),
            remembered: None,
        };
        assert_eq!(
            replay_log(&[], &options),
            Err(ReplayFailure {
                at: -1.0,
                problem: ReplayProblem::NoGenesis
            })
        );
    }

    #[test]
    fn an_entry_number_names_an_entry_only_when_it_is_a_whole_position() {
        assert_eq!(index_of(0.0, 2), Some(0));
        assert_eq!(index_of(-0.0, 2), Some(0));
        assert_eq!(index_of(1.0, 2), Some(1));
        assert_eq!(index_of(2.0, 2), None);
        assert_eq!(index_of(1.5, 2), None);
        assert_eq!(index_of(-1.0, 2), None);
        assert_eq!(index_of(1e300, 2), None);
        assert_eq!(index_of(f64::NAN, 2), None);
    }

    #[test]
    fn a_failure_is_reported_at_the_entry_number_or_its_position() {
        let entry_with_n = |n: JsonValue| {
            JsonValue::Object(vec![
                ("n".to_string(), n),
                ("kind".to_string(), JsonValue::Str("merge".to_string())),
            ])
        };
        assert_eq!(position_of(&entry_with_n(JsonValue::Int(5)), 0), 5.0);
        assert_eq!(position_of(&entry_with_n(JsonValue::Float(1.5)), 3), 3.0);
        assert_eq!(position_of(&entry_with_n(JsonValue::Float(1e16)), 2), 2.0);
        assert_eq!(position_of(&JsonValue::Null, 4), 4.0);
    }
}
