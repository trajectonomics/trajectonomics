//! Makes an invitation to a space (ADR 0004, decision 5; ADR 0010, decisions 1 to 4): a 32-byte secret, the invite id it
//! registers, the `sync.invite` record the inviter keeps in its personal space, the body of `POST …/invites`, and the link
//! that carries the secret in its fragment. Only an owner or an admin may invite, only the owner may invite an admin, and a
//! summary space invites readers alone.

use serde_json::Value;
use zeroize::Zeroizing;

use super::{History, ShareError, ShareRecord, ShareResult, kind_of, sync_failure};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::invite_binding::{invite_id_of, make_invite_secret};
use crate::sync::core::invite_link::format_invite_link;
use crate::sync::core::jcs::{JsonValue, object};
use crate::sync::core::log_entry::entry_hash;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::state::EngineState;

/// How long an invite lasts: seven days, in milliseconds (ADR 0010, decision 4).
pub const INVITE_LIFETIME_MS: i64 = 7 * 24 * 60 * 60 * 1000;

/// An invitation the inviter has made: the secret (wiped when dropped), its invite id, the record the inviter keeps for it,
/// the body that registers it on the relay, and the link that carries the secret to the invitee.
pub struct Invitation {
    pub secret: Zeroizing<Vec<u8>>,
    /// The invite id, as 32 lowercase hex characters.
    pub invite_id: String,
    /// The `sync.invite` record for the inviter's personal space, whose id is `invite_id`.
    pub record: ShareRecord,
    /// The body of `POST /v1/spaces/{id}/invites`: `{invite_id, role, expires_at}`.
    pub body: Value,
    /// The link: `https://trajectonomics.com/join#s=…&g=…&a=…&k=…`, with `&r=` only for a relay that is not the default.
    pub link: String,
}

/// Invites someone to the space `state` describes, as `account_id` (`invite`). The role defaults to `writer` for a
/// household and to `reader` for a summary space. The history defaults to `all` when `keyring` holds every epoch's keys,
/// and to `from-now` otherwise; asking for `all` without them is `missing-epoch-key`. The invite lasts seven days from
/// `env.now_ms`. `relay_origin` is the inviter's relay, which the link names only when it is not the default.
pub fn invite(
    state: &EngineState,
    keyring: &Keyring,
    account_id: &str,
    role: Option<InviteRole>,
    history: Option<History>,
    relay_origin: &str,
    env: &mut Env<'_>,
) -> ShareResult<Invitation> {
    if !state.administers(account_id) {
        return Err(ShareError::new("not-allowed"));
    }
    let kind = kind_of(state)?;
    let owner = state.log_state.owner == account_id;
    let role = role.unwrap_or(if kind == "summary" {
        InviteRole::Reader
    } else {
        InviteRole::Writer
    });
    if role == InviteRole::Admin && !owner {
        return Err(ShareError::new("not-allowed"));
    }
    if kind == "summary" && role != InviteRole::Reader {
        return Err(ShareError::new("not-allowed"));
    }
    let every_epoch = (1..=state.log_state.epoch).all(|epoch| keyring.epoch(epoch).is_some());
    let history = match history {
        Some(History::All) if !every_epoch => {
            return Err(ShareError::new("missing-epoch-key"));
        }
        Some(history) => history,
        None if every_epoch => History::All,
        None => History::FromNow,
    };

    let secret = Zeroizing::new(make_invite_secret(&mut *env.random).map_err(sync_failure)?);
    let invite_id = to_hex(&invite_id_of(&secret).map_err(sync_failure)?);
    let expires_at = i64::try_from(env.now_ms)
        .ok()
        .and_then(|now| now.checked_add(INVITE_LIFETIME_MS))
        .ok_or(ShareError::new("bad-time"))?;
    let record = ShareRecord::new(
        "sync.invite",
        &invite_id,
        vec![
            (
                "space_id".to_string(),
                JsonValue::Str(state.space_id.clone()),
            ),
            ("secret".to_string(), JsonValue::Str(to_base64url(&secret))),
            (
                "role".to_string(),
                JsonValue::Str(role.as_str().to_string()),
            ),
            (
                "history".to_string(),
                JsonValue::Str(history.as_str().to_string()),
            ),
            ("expires_at".to_string(), JsonValue::Int(expires_at)),
        ],
    )?;
    let body = object(vec![
        ("invite_id", JsonValue::Str(invite_id.clone())),
        ("role", JsonValue::Str(role.as_str().to_string())),
        ("expires_at", JsonValue::Int(expires_at)),
    ]);
    let genesis = state
        .log
        .first()
        .and_then(entry_shape)
        .ok_or(ShareError::new("bad-state"))?;
    let genesis_hash = entry_hash(&genesis).map_err(sync_failure)?;
    let link = format_invite_link(
        &state.space_id,
        &genesis_hash,
        account_id,
        &secret,
        Some(relay_origin),
    )
    .map_err(sync_failure)?;
    Ok(Invitation {
        secret,
        invite_id,
        record,
        body: to_serde(&body),
        link,
    })
}
