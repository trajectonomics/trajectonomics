//! Sends a join request for an invite (ADR 0010, decisions 2 and 3; ADR 0004, decision 5). The invitee reads the link,
//! refuses one that names another relay (nothing is sent), and makes the request the inviter's device checks: the card
//! and the MAC come from `make_join_request`. The safety code it returns is the one the person reads out to the inviter.

use serde_json::Value;

use super::{ShareError, ShareResult, request_json, sync_failure};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::invite::make_join_request;
use crate::sync::core::invite_binding::invite_id_of;
use crate::sync::core::invite_link::{DEFAULT_RELAY, parse_invite_link};
use crate::sync::core::log_state::PublicKeys;
use crate::sync::core::share_name::{is_share_name, normalize_share_name};
use crate::sync::core::wire_join::JoinRequest;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;

/// A join the invitee has sent, with what it must have to finish the join.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingJoin {
    /// The space's id, as 32 lowercase hex characters.
    pub space_id: String,
    /// The invite the request is for, as 32 lowercase hex characters.
    pub invite_id: String,
    /// The base64url of the space's genesis entry hash, which the link names as `g`.
    pub genesis: String,
    /// The account whose `add` should bring this account in, which the link names as `a`.
    pub inviter: String,
    /// When the request was sent, in milliseconds.
    pub requested_at: i64,
}

/// A join request, ready to send, with the invitee's safety code and what it must remember.
#[derive(Clone, Debug)]
pub struct JoinStart {
    /// The request as the relay takes it.
    pub request: JoinRequest,
    /// The body of `POST /v1/spaces/{id}/invites/{invite_id}/join`.
    pub body: Value,
    /// The invitee's own safety code, which it reads out to the inviter.
    pub safety_code: String,
    /// The join to remember until it is accepted or abandoned.
    pub join: PendingJoin,
}

/// Makes a join request for the invite `link` names, as `account_id` with `public_keys` (`joinRequest`). The link's
/// relay, or the default relay when it names none, must equal `device_origin`; otherwise the request is `relay-mismatch`,
/// and nothing is made or sent. A name the rules refuse is `bad-name`, and a link that does not parse is `link-invalid`.
pub fn join_request(
    link: &str,
    device_origin: &str,
    account_id: &str,
    public_keys: &PublicKeys,
    my_name: &str,
    env: &mut Env<'_>,
) -> ShareResult<JoinStart> {
    let parsed = parse_invite_link(link).map_err(|_| ShareError::new("link-invalid"))?;
    let relay = parsed.relay.as_deref().unwrap_or(DEFAULT_RELAY);
    if relay != device_origin {
        return Err(ShareError::new("relay-mismatch"));
    }
    let name = normalize_share_name(my_name);
    if !is_share_name(&name) {
        return Err(ShareError::new("bad-name"));
    }
    let requested_at = i64::try_from(env.now_ms).map_err(|_| ShareError::new("bad-time"))?;
    let request = make_join_request(
        &parsed.secret,
        &parsed.space_id,
        account_id,
        public_keys,
        &name,
        &mut *env.random,
    )
    .map_err(sync_failure)?;
    let x25519 = from_hex(&public_keys.x25519).map_err(sync_failure)?;
    let ed25519 = from_hex(&public_keys.ed25519).map_err(sync_failure)?;
    let invite_id = invite_id_of(&parsed.secret).map_err(sync_failure)?;
    Ok(JoinStart {
        body: to_serde(&request_json(&request)),
        safety_code: safety_code(&x25519, &ed25519).map_err(sync_failure)?,
        join: PendingJoin {
            space_id: parsed.space_id,
            invite_id: to_hex(&invite_id),
            genesis: to_base64url(&parsed.genesis_hash),
            inviter: parsed.inviter,
            requested_at,
        },
        request,
    })
}
