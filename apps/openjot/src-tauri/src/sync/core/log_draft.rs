//! Checks a draft against the state it would extend, with no signature (ported from
//! `packages/sync-core/src/log-draft.ts`; ADR 0010, decision 5). It runs the body check and the kind's rule that
//! a replay runs for the entry the draft would become, so a draft refused here is refused by the log with the
//! same code. `key-change` is checked like every other kind here: `author_entry` is what refuses to write one.

use super::log_body::body_is_valid;
use super::log_plan::plan_draft;
use super::log_state::{Draft, LogState, Outcome, ReplayProblem};

/// A draft's verdict: the plan it would make, or the code a replay gives the entry it would sign
/// (`checkDraft`). The body is checked first, so a malformed body is `bad-body` whatever its kind.
pub fn check_draft(state: &LogState, draft: &Draft<'_>) -> Outcome {
    if !body_is_valid(draft.kind, draft.body) {
        return Err(ReplayProblem::BadBody);
    }
    plan_draft(state, draft)
}
