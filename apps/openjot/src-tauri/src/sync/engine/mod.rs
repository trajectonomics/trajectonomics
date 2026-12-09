//! The sync engine (OpenJot ADR 0024, decision 1; root ADR 0008, decision 2): one function,
//! `step(state, keys, input, env) → outputs`, with no I/O. The network, the storage and the clock stay
//! outside it. Time comes in as `env.now_ms`, and randomness through `env.random`.
//!
//! The pull side is a pull page, a membership log, a deletion notice, an envelope, a key bundle, the
//! relay's warnings and a local edit. Its verdicts are the reference device's
//! (`packages/sync-core/scripts/vectors/scenario-device.ts`), step for step. The push side adds the
//! records the mapper hands over (`local-records`), one batch of dirty records to send (`prepare-push`),
//! and the relay's answers (`push-accepted`, `push-stale`). It also reports what a settled sync applied
//! (`apply`), and asks the adapter for the requests a device sends (`request`). The decisions on a held
//! sync (`approve`, `deny`), the recheck of quarantined and waiting changes, a new storage generation and the
//! device comparison are inputs too. The setup operations (turning Sync on, unlocking, joining) are in
//! [`setup`], outside `step`.
//!
//! The engine never panics on relay input. A hostile step gets a verdict, not an error.

pub(crate) mod convert;
pub mod end_state;
pub mod keyring;
pub mod setup;
pub mod share;
pub mod state;

mod compare;
mod decide;
mod generation;
mod pull;
mod push;
mod recheck;
mod steps;

#[cfg(any(test, feature = "sync-harness"))]
pub mod harness;

#[cfg(test)]
mod exchange_tests;
#[cfg(test)]
mod generation_tests;
#[cfg(test)]
mod hold_tests;
#[cfg(test)]
mod refusal_tests;
#[cfg(test)]
mod scenarios;
#[cfg(test)]
pub(crate) mod test_relay;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub use end_state::{EndState, end_state};
pub use keyring::{EpochKeys, IdentityKeys, Keyring};
use state::EnvelopeWire;
pub use state::{
    BundleState, Candidate, ChangeKind, EngineState, InFlight, PushMark, RecordKey, RecordWire,
    StateParts,
};

use crate::sync::core::bytes::Random;
use crate::sync::core::record::encrypt_record;

/// One thing the relay, the person, the mapper or the clock does, in the order a device meets it. Its JSON
/// form names the step with `step`. Payloads are kept as JSON, so a malformed one reaches the engine and
/// gets a verdict.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "step", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Input {
    /// A page of the relay's changes, with its cursor and whether more follow.
    Pull {
        #[serde(default)]
        response: Value,
    },
    /// The membership log the relay offers.
    Log {
        #[serde(default)]
        entries: Value,
    },
    /// A deletion notice, which removes the space's records when the owner signed it over the head.
    Deletion {
        #[serde(default)]
        notice: Value,
    },
    /// The envelope that carries an epoch's keys to this device.
    Envelope {
        #[serde(default)]
        epoch: Value,
        #[serde(default)]
        envelope: Value,
    },
    /// A key bundle the relay serves.
    Bundle {
        #[serde(default)]
        bundle: Value,
    },
    /// The relay says it is unavailable. The device keeps its records.
    Unavailable,
    /// The relay says the space was deleted. Only a deletion notice from the owner removes records.
    SpaceDeleted,
    /// A local edit: the person sets one field of a record.
    Edit {
        #[serde(rename = "type")]
        record_type: String,
        id: String,
        field: String,
        #[serde(default)]
        value: Value,
    },
    /// The full records the mapper reads from the database, each with its clocks. A record the device lacks
    /// is added, a changed one is merged with the device's copy and marked dirty, and an unchanged one is
    /// left alone.
    LocalRecords {
        #[serde(default)]
        records: Vec<RecordWire>,
    },
    /// Build at most one push batch from the records that need pushing.
    PreparePush,
    /// The relay took the batch: one seq for each change, in order.
    PushAccepted {
        #[serde(default)]
        seqs: Vec<i64>,
    },
    /// The relay refused the batch as stale (`409`), naming the blind ids (base64url) it refused.
    PushStale {
        #[serde(default)]
        stale: Vec<String>,
    },
    /// The adapter's push failed in transport: the batch is dropped, and every dirty mark stays for the next prepare.
    PushAbort,
    /// The adapter asks for a sync: a pull from the device's cursor.
    SyncNow,
    /// The person approves the held changes: each is applied, in seq order.
    Approve,
    /// The person denies the held changes: the device pushes its own versions of their records again.
    Deny,
    /// Releases the quarantined changes whose clocks are within a day now, and checks the waiting changes again.
    Recheck,
    /// The device comparison (root ADR 0008, decision 6). The adapter sends it after a settled pull that
    /// follows the device's last push.
    Compare,
    /// The storage generation a relay response named in its `Sync-Generation` header, or none.
    Generation {
        #[serde(default)]
        generation: Option<String>,
    },
}

/// What a step reports, in order. A verdict says what happened to one change or to the step. The other
/// outputs are what the adapter must do: send a request to the relay, write the records a sync applied, or
/// report a fixed problem code (never data). The JSON form carries a `kind` tag, and a verdict's fields are
/// those the scenario vectors write: `verdict`, and `seq` and `problem` when they apply.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Output {
    Verdict {
        verdict: VerdictKind,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seq: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        problem: Option<String>,
    },
    /// A request the adapter sends to the relay, or a hint for it to send one.
    Request { request: Request },
    /// A fixed code with no data: the step stopped, or the relay answered something the device cannot use.
    Problem { code: String },
    /// The records a settled sync changed, each once, in seq order, with the merged clocks, for the adapter
    /// to write into the database.
    Apply { records: Vec<RecordWire> },
    /// A device comparison that ran: how many other devices agree with this one (counts only, no data), or the
    /// reason it could not run.
    Compared {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        matched: Option<usize>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        skipped: Option<String>,
    },
    /// A local record the engine would not take. It changes nothing, and the other records of its batch still apply.
    LocalRefused {
        record_type: String,
        id: String,
        problem: String,
    },
}

/// The four verdicts a scenario step can have.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VerdictKind {
    Applied,
    Refused,
    Held,
    Warned,
}

/// A request the adapter makes of the relay (or a hint that it should ask the engine for a batch).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "request", rename_all = "kebab-case")]
pub enum Request {
    /// Pull the relay's changes after `cursor`, one page at a time.
    Pull { cursor: i64 },
    /// Send this body to `POST /v1/spaces/{id}/push`.
    Push { body: Value },
    /// Records are waiting to be pushed: send `prepare-push` when the adapter is ready.
    PushReady,
    /// Append this membership entry, with the envelopes that travel with it, to `POST /v1/spaces/{id}/log`.
    AppendLog {
        entry: Value,
        envelopes: Vec<EnvelopeWire>,
    },
    /// Fetch the whole membership log, every page from its first entry, and send it back as a `log` input. The relay
    /// reads its `after` query as "entries with `n > after`", so the adapter always reads from the start: a request
    /// that named a cursor would skip entries.
    FetchLog,
}

impl Output {
    pub fn applied(seq: Option<i64>) -> Self {
        Self::verdict(VerdictKind::Applied, seq, None)
    }

    pub fn held(seq: i64) -> Self {
        Self::verdict(VerdictKind::Held, Some(seq), None)
    }

    pub fn refused(seq: Option<i64>, problem: &str) -> Self {
        Self::verdict(VerdictKind::Refused, seq, Some(problem))
    }

    pub fn warned(problem: &str) -> Self {
        Self::verdict(VerdictKind::Warned, None, Some(problem))
    }

    pub fn request(request: Request) -> Self {
        Self::Request { request }
    }

    pub fn problem(code: &str) -> Self {
        Self::Problem {
            code: code.to_string(),
        }
    }

    fn verdict(verdict: VerdictKind, seq: Option<i64>, problem: Option<&str>) -> Self {
        Self::Verdict {
            verdict,
            seq,
            problem: problem.map(str::to_string),
        }
    }

    /// The change a verdict is about, when it names one. A verdict on a whole step names none, and so does
    /// every output that is not a verdict.
    pub fn seq(&self) -> Option<i64> {
        match self {
            Self::Verdict { seq, .. } => *seq,
            Self::Request { .. }
            | Self::Problem { .. }
            | Self::Apply { .. }
            | Self::Compared { .. }
            | Self::LocalRefused { .. } => None,
        }
    }
}

/// What a step reads besides its state: the time, and the random source. The engine reads the clock
/// only through `now_ms`, so a run is reproducible from its inputs.
pub struct Env<'a> {
    pub now_ms: u64,
    pub random: &'a mut dyn Random,
}

/// Runs one input against the device's state and keys, and returns the outputs. The state and the keys
/// are changed in place. The function never fails: a hostile input gets a verdict.
pub fn step(
    state: &mut EngineState,
    keys: &mut Keyring,
    input: Input,
    env: &mut Env<'_>,
) -> Vec<Output> {
    if state.deleted {
        return deleted_outputs(input);
    }
    match input {
        Input::Pull { response } => pull::pull(state, keys, &response, env.now_ms),
        Input::Log { entries } => steps::adopt_log(state, &entries),
        Input::Deletion { notice } => vec![steps::deletion(state, &notice)],
        Input::Envelope { epoch, envelope } => {
            vec![steps::envelope(state, keys, &epoch, &envelope)]
        }
        Input::Bundle { bundle } => vec![steps::bundle(state, &bundle)],
        Input::Unavailable => vec![Output::warned("unavailable")],
        Input::SpaceDeleted => vec![Output::warned("space-deleted")],
        Input::Edit {
            record_type,
            id,
            field,
            value,
        } => vec![steps::edit(
            state,
            env.now_ms,
            &record_type,
            &id,
            &field,
            &value,
        )],
        Input::LocalRecords { records } => steps::local_records(state, env.now_ms, &records),
        Input::PreparePush => push::prepare(state, keys, env, &encrypt_record),
        Input::PushAccepted { seqs } => push::accepted(state, keys, &seqs),
        Input::PushStale { stale } => push::stale(state, &stale),
        Input::PushAbort => push::abort(state),
        Input::SyncNow => vec![Output::request(Request::Pull {
            cursor: state.highest_seq,
        })],
        Input::Approve => decide::approve(state, env.now_ms),
        Input::Deny => decide::deny(state, env.now_ms),
        Input::Recheck => recheck::recheck(state, keys, env.now_ms),
        Input::Compare => compare::compare(state, env.now_ms),
        Input::Generation { generation } => generation::generation(state, generation.as_deref()),
    }
}

/// After the owner's notice, every relay input is warned `space-deleted` and changes nothing, a local
/// edit is refused, the mapper's records are each refused `space-deleted`, and every other client input
/// (prepare-push, approve, deny, recheck, compare, sync-now, push-abort) gives no output at all.
fn deleted_outputs(input: Input) -> Vec<Output> {
    match input {
        Input::Edit { .. } => vec![Output::refused(None, "space-deleted")],
        Input::LocalRecords { records } => records
            .iter()
            .map(|record| Output::LocalRefused {
                record_type: record.record_type.clone(),
                id: record.id.clone(),
                problem: "space-deleted".to_string(),
            })
            .collect(),
        Input::PreparePush
        | Input::PushAbort
        | Input::SyncNow
        | Input::Approve
        | Input::Deny
        | Input::Recheck
        | Input::Compare => Vec::new(),
        Input::Pull { .. }
        | Input::Log { .. }
        | Input::Deletion { .. }
        | Input::Envelope { .. }
        | Input::Bundle { .. }
        | Input::Unavailable
        | Input::SpaceDeleted
        | Input::PushAccepted { .. }
        | Input::PushStale { .. }
        | Input::Generation { .. } => vec![Output::warned("space-deleted")],
    }
}
