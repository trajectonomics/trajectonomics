//! Lists a space's members for its members screen (ADR 0004, decision 5 and the consequences). Each member's role comes from
//! the log, its name from its `sync.card` record in the device's state, and its safety code from its public keys. The list
//! is ordered by account id in UTF-8 order, and each row says whether it is the account asking.

use super::{CARD_TYPE, ShareError, ShareResult, sync_failure};
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::from_hex;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_rules::Role;
use crate::sync::core::log_state::Member;
use crate::sync::core::order::compare_utf8;
use crate::sync::engine::state::EngineState;

/// One member as the members screen shows it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MemberView {
    /// The member's account id.
    pub account_id: String,
    /// The member's role at the log's head.
    pub role: Role,
    /// The member's name from its card, or `None` when the device holds no card for it yet.
    pub name: Option<String>,
    /// The member's safety code, which the person compares with what the member reads out.
    pub safety_code: String,
    /// True for the account that asks.
    pub you: bool,
}

/// Lists the members of the space `state` describes, for `account_id` (`members`). A member whose public keys do not
/// read as keys is `space-untrusted`, though the replayed log has already checked them.
pub fn members(state: &EngineState, account_id: &str) -> ShareResult<Vec<MemberView>> {
    let mut members: Vec<&Member> = state.log_state.members.iter().collect();
    members.sort_by(|left, right| compare_utf8(&left.account_id, &right.account_id));
    members
        .into_iter()
        .map(|member| {
            let x25519 = from_hex(&member.public_keys.x25519)
                .map_err(|_| ShareError::new("space-untrusted"))?;
            let ed25519 = from_hex(&member.public_keys.ed25519)
                .map_err(|_| ShareError::new("space-untrusted"))?;
            Ok(MemberView {
                account_id: member.account_id.clone(),
                role: member.role,
                name: card_name(state, &member.account_id),
                safety_code: safety_code(&x25519, &ed25519).map_err(sync_failure)?,
                you: member.account_id == account_id,
            })
        })
        .collect()
}

/// The name on a member's `sync.card` record, when the device holds one with a text name.
fn card_name(state: &EngineState, account_id: &str) -> Option<String> {
    let record = state.record(CARD_TYPE, account_id)?;
    match record.fields.get("name") {
        Some((JsonValue::Str(name), _)) => Some(name.clone()),
        _ => None,
    }
}
