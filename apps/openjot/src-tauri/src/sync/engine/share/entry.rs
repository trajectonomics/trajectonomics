//! Drafts the next membership entry of a space: a `remove`, a `set-role`, a `leave` or a `rotate` the
//! device is about to write (ADR 0010, decision 5). The entry is written by `author_entry`, which runs the
//! draft check first, so a refused draft draws no random bytes and is refused with the log's own code,
//! mapped where the sharing operations name a different one. The draft also names who must re-sign after
//! it (`resign_targets`, ADR 0004, decision 3), for the caller to record as owed.

use serde_json::Value;
use zeroize::Zeroizing;

use super::{author_keys, sync_failure};
use crate::sync::core::jcs::{JsonObject, object};
use crate::sync::core::log_author::{Author, AuthorInput, Authored, author_entry};
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::log_resign::resign_targets;
use crate::sync::core::log_rules::Kind;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::{entry_json, envelope_json};
use crate::sync::engine::state::EngineState;

/// A drafted entry: the body for `POST …/log`, its place in the log, and the members whose records the
/// writer must re-sign after it.
pub struct Drafted {
    /// The body of `POST /v1/spaces/{id}/log`: the signed entry and its envelopes.
    pub body: Value,
    /// The entry's `n` in the log.
    pub n: i64,
    /// The epoch the entry is signed at.
    pub epoch: i64,
    /// True when the entry starts a new epoch.
    pub starts_epoch: bool,
    /// The members whose records must be re-signed after this entry, each once, in UTF-8 order.
    pub targets: Vec<String>,
    /// The envelopes the entry carries.
    pub envelopes: Vec<Envelope>,
}

/// The code a refused draft gives: `forbidden` (the author may not do this) is `not-allowed`, a target
/// or author the log does not know is `member-unknown`, and every other code is the log's own, as
/// `admit` passes it through.
pub fn entry_code(code: &'static str) -> &'static str {
    match code {
        "forbidden" => "not-allowed",
        "bad-target" | "unknown-author" => "member-unknown",
        other => other,
    }
}

/// Drafts one membership entry of `kind` with `body` for the space `state` describes, as `me` with
/// `keyring` (`draft_entry`). Nothing is made when the author holds no signing key of its own
/// (`not-set-up`) or the log refuses the draft, with [`entry_code`]'s mapping.
pub fn draft_entry(
    state: &EngineState,
    keyring: &Keyring,
    me: &str,
    kind: Kind,
    body: &JsonObject,
    env: &mut Env<'_>,
) -> Result<Drafted, &'static str> {
    let signing_seed = Zeroizing::new(keyring.signing_seed().ok_or("not-set-up")?.to_vec());
    let author = Author {
        account_id: me.to_string(),
        signing_seed,
    };
    let epoch_keys = author_keys(keyring);
    let authored = author_entry(AuthorInput {
        state: &state.log_state,
        author: &author,
        kind,
        body,
        epoch_keys: &epoch_keys,
        random: &mut *env.random,
    })
    .map_err(|error| sync_failure(error).code)?;
    let written = match authored {
        Authored::Written(written) => written,
        Authored::Refused(problem) => return Err(entry_code(problem.as_str())),
    };
    let targets = resign_targets(&state.log_state, &written.entry);
    let starts_epoch = written.entry.unsigned.key_commit.is_some();
    let n = written.entry.unsigned.n;
    let epoch = written.entry.unsigned.epoch;
    let envelopes_json = crate::sync::core::jcs::JsonValue::Array(
        written
            .envelopes
            .iter()
            .map(envelope_json)
            .collect::<Vec<_>>(),
    );
    let posted = object(vec![
        ("entry", entry_json(&written.entry)),
        ("envelopes", envelopes_json),
    ]);
    Ok(Drafted {
        body: to_serde(&posted),
        n,
        epoch,
        starts_epoch,
        targets,
        envelopes: written.envelopes,
    })
}
