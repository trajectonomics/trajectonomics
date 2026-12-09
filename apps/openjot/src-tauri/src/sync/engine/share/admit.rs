//! Admits a checked join request: the inviter types the invitee's safety code, and the device writes the `add` entry that
//! brings the invitee in, with the envelopes that carry the space's keys to it (ADR 0004, decisions 2 and 5; ADR 0010,
//! decision 5). The entry is written by `author_entry`, so a refusal of the log is the log's own code.

use serde_json::Value;
use zeroize::Zeroizing;

use super::check_requests::ReadyRequest;
use super::{ShareError, ShareRecord, ShareResult, author_keys, code_matches, sync_failure};

use crate::sync::core::jcs::{JsonObject, JsonValue, object};
use crate::sync::core::log_author::{Author, AuthorInput, Authored, author_entry};
use crate::sync::core::log_rules::Kind;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::{entry_json, envelope_json};
use crate::sync::engine::state::EngineState;

/// What an admission writes: the `POST …/log` body, the new member's `sync.card` for the space, and the invite whose
/// `sync.invite` record the inviter now deletes.
pub struct Admission {
    /// The body of `POST /v1/spaces/{id}/log`: the signed `add` entry and its envelopes.
    pub body: Value,
    /// The new member's `sync.card` record, with the name the card checked.
    pub card: ShareRecord,
    /// The id of the `sync.invite` record to delete, as 32 lowercase hex characters.
    pub invite_id: String,
}

/// Admits `request` into the space `state` describes, as `account_id` with `keyring` (`admit`). `code` is the code the
/// person typed, which must name the same digits as the request's safety code (`code-mismatch`), and the request must be for
/// this space (`space-mismatch`). The `add` carries the role and history the request's record gave. A refusal of the entry
/// passes through as the log's code. Nothing is written until the code matches.
pub fn admit(
    state: &EngineState,
    keyring: &Keyring,
    account_id: &str,
    request: &ReadyRequest,
    code: &str,
    env: &mut Env<'_>,
) -> ShareResult<Admission> {
    if !code_matches(code, &request.safety_code) {
        return Err(ShareError::new("code-mismatch"));
    }
    if request.space_id != state.space_id {
        return Err(ShareError::new("space-mismatch"));
    }
    let signing_seed = Zeroizing::new(
        keyring
            .signing_seed()
            .ok_or(ShareError::new("not-set-up"))?
            .to_vec(),
    );
    let author = Author {
        account_id: account_id.to_string(),
        signing_seed,
    };
    let body: JsonObject = vec![
        (
            "account_id".to_string(),
            JsonValue::Str(request.account_id.clone()),
        ),
        (
            "history".to_string(),
            JsonValue::Str(request.history.as_str().to_string()),
        ),
        (
            "public_keys".to_string(),
            object(vec![
                ("x25519", JsonValue::Str(request.public_keys.x25519.clone())),
                (
                    "ed25519",
                    JsonValue::Str(request.public_keys.ed25519.clone()),
                ),
            ]),
        ),
        (
            "role".to_string(),
            JsonValue::Str(request.role.as_str().to_string()),
        ),
    ];
    let epoch_keys = author_keys(keyring);
    let authored = author_entry(AuthorInput {
        state: &state.log_state,
        author: &author,
        kind: Kind::Add,
        body: &body,
        epoch_keys: &epoch_keys,
        random: &mut *env.random,
    })
    .map_err(sync_failure)?;
    let written = match authored {
        Authored::Written(written) => written,
        Authored::Refused(problem) => return Err(ShareError::new(problem.as_str())),
    };
    let envelopes = JsonValue::Array(written.envelopes.iter().map(envelope_json).collect());
    let posted = object(vec![
        ("entry", entry_json(&written.entry)),
        ("envelopes", envelopes),
    ]);
    let card = ShareRecord::new(
        "sync.card",
        &request.account_id,
        vec![("name".to_string(), JsonValue::Str(request.name.clone()))],
    )?;
    Ok(Admission {
        body: to_serde(&posted),
        card,
        invite_id: request.invite_id.clone(),
    })
}
