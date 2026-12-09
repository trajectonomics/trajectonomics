//! Creates a household or a summary space (ADR 0010, decisions 6 and 7; root ADR 0004, decision 6): the space's genesis
//! through [`new_space`], the `sync.space` and creator's `sync.card` records that name it, and the personal `sync.joined`
//! record that confirms it. A kind, a name or a card name the rules refuse draws no random bytes.

use serde_json::Value;

use super::new_space::new_space;
use super::{ShareError, ShareRecord, ShareResult, sync_failure};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::identity::Identity;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_entry::entry_hash;
use crate::sync::core::share_name::{is_share_name, normalize_share_name};
use crate::sync::core::share_summary::PLAN_SUMMARY;
use crate::sync::engine::Env;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::FIRST_EPOCH;
use crate::sync::engine::state::EngineState;

/// The summaries a summary space holds when the caller names none: the net-worth plan (ADR 0010, decision 6).
pub const DEFAULT_SUMMARIES: [&str; 1] = [PLAN_SUMMARY];

/// A space the account has just made: its id and the body that creates it on the relay, the device's state and keys
/// for it, the records that name it inside it, and the `sync.joined` record for the account's personal space.
pub struct CreatedSpace {
    /// The space id, as 32 lowercase hex characters.
    pub space_id: String,
    /// The body of `POST /v1/spaces`.
    pub body: Value,
    /// The device's state for the space, with its genesis and no records.
    pub state: EngineState,
    /// The device's keys for the space: the identity and epoch 1's keys.
    pub keyring: Keyring,
    /// The `sync.space` and `sync.card` records the space holds, to write into it.
    pub records: Vec<ShareRecord>,
    /// The `sync.joined` record the personal space holds, which confirms the space.
    pub joined: ShareRecord,
}

/// Creates a `household` or `summary` space that `account_id` owns (`createSpace`). `name` names the space and `my_name`
/// is the account's card in it; both are normalised and must pass the name rule (`bad-name`). A summary space holds
/// `summaries`, or [`DEFAULT_SUMMARIES`] when none are named; a household holds no summaries and ignores any named.
/// An unknown kind is `bad-kind`. Every refusal comes before the first random draw.
pub fn create_space(
    account_id: &str,
    identity: &Identity,
    kind: &str,
    name: &str,
    my_name: &str,
    summaries: Option<&[&str]>,
    env: &mut Env<'_>,
) -> ShareResult<CreatedSpace> {
    let kind = match kind {
        "household" => "household",
        "summary" => "summary",
        _ => return Err(ShareError::new("bad-kind")),
    };
    let name = normalize_share_name(name);
    let my_name = normalize_share_name(my_name);
    if !is_share_name(&name) || !is_share_name(&my_name) {
        return Err(ShareError::new("bad-name"));
    }
    let summary_names: Vec<JsonValue> = match (kind, summaries) {
        ("summary", Some(named)) => named
            .iter()
            .map(|summary| JsonValue::Str(summary.to_string()))
            .collect(),
        ("summary", None) => DEFAULT_SUMMARIES
            .iter()
            .map(|summary| JsonValue::Str(summary.to_string()))
            .collect(),
        _ => Vec::new(),
    };

    let space = new_space(account_id, identity, env)?;
    let mut space_values = vec![
        ("name".to_string(), JsonValue::Str(name)),
        ("kind".to_string(), JsonValue::Str(kind.to_string())),
    ];
    if kind == "summary" {
        space_values.push(("summaries".to_string(), JsonValue::Array(summary_names)));
    }
    let space_record = ShareRecord::new("sync.space", "space", space_values)?;
    let card = ShareRecord::new(
        "sync.card",
        account_id,
        vec![("name".to_string(), JsonValue::Str(my_name))],
    )?;
    let genesis_hash = entry_hash(&space.genesis).map_err(sync_failure)?;
    let joined = ShareRecord::new(
        "sync.joined",
        &space.space_id,
        vec![
            (
                "genesis".to_string(),
                JsonValue::Str(to_base64url(&genesis_hash)),
            ),
            (
                "inviter".to_string(),
                JsonValue::Str(account_id.to_string()),
            ),
            ("kind".to_string(), JsonValue::Str(kind.to_string())),
        ],
    )?;
    let mut keyring = Keyring::of_identity(identity);
    keyring.set_epoch(FIRST_EPOCH, space.keys);
    Ok(CreatedSpace {
        space_id: space.space_id,
        body: space.body,
        state: space.state,
        keyring,
        records: vec![space_record, card],
        joined,
    })
}
