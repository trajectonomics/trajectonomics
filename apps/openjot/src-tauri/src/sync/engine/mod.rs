//! The sync engine (OpenJot ADR 0024, decision 1; root ADR 0008, decision 2): one function,
//! `step(state, keys, input, env) → outputs`, with no I/O. The network, the storage and the clock stay
//! outside it. Time comes in as `env.now_ms`, and randomness through `env.random`.
//!
//! This is the pull side: a pull page, a membership log, a deletion notice, an envelope, a key bundle,
//! the relay's warnings and a local edit. Its verdicts are the reference device's
//! (`packages/sync-core/scripts/vectors/scenario-device.ts`), step for step. The push side (holds
//! approved or denied, quarantine release, generations, setup) adds variants to [`Input`] and [`Output`]
//! and reads the same state.
//!
//! The engine never panics on relay input. A hostile step gets a verdict, not an error.

mod convert;
pub mod end_state;
pub mod keyring;
pub mod state;

mod pull;
mod steps;

#[cfg(any(test, feature = "sync-harness"))]
pub mod harness;

#[cfg(test)]
mod scenarios;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub use end_state::{EndState, end_state};
pub use keyring::{EpochKeys, Keyring};
pub use state::{BundleState, Candidate, ChangeKind, EngineState, StateParts};

use crate::sync::core::bytes::Random;

/// One thing the relay, the person or the clock does, in the order a device meets it. Its JSON form
/// names the step with `step`. Payloads are kept as JSON, so a malformed one reaches the engine and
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
}

/// What a step reports. The outputs of a step are its verdicts, in order, and PR 4 adds the requests a
/// device sends. The JSON form carries a `kind` tag, and a verdict's fields are those the scenario
/// vectors write: `verdict`, and `seq` and `problem` when they apply.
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

    fn verdict(verdict: VerdictKind, seq: Option<i64>, problem: Option<&str>) -> Self {
        Self::Verdict {
            verdict,
            seq,
            problem: problem.map(str::to_string),
        }
    }

    /// The change a verdict is about, when it names one. A verdict on a whole step names none.
    pub fn seq(&self) -> Option<i64> {
        match self {
            Self::Verdict { seq, .. } => *seq,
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
    }
}
