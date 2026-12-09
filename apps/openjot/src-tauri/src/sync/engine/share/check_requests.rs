//! Checks the join requests of a space's open invites, as the inviter's device does (ADR 0010, decisions 3 and 6). The device
//! trusts only its own `sync.invite` record: the invite's secret, space, role, history and expiry come from that record, never
//! from the relay, so a relay cannot raise the role an invite grants. A request that fails its MAC or card is `cleared`, and
//! the adapter deletes it so the invite can take another.

use zeroize::Zeroizing;

use super::{History, INVITE_TYPE, request_json};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::invite::{JoinCheck, check_join_request};
use crate::sync::core::invite_binding::INVITE_SECRET_BYTES;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_state::PublicKeys;
use crate::sync::core::merge::RecordState;
use crate::sync::core::share_fields::is_hex_text;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::PendingRequest;
use crate::sync::engine::state::EngineState;

/// What the inviter's device makes of one invite's request.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RequestVerdict {
    /// The request checks. The name and safety code are the invitee's; the role and history are the record's.
    Ready(ReadyRequest),
    /// The device holds no readable record for the invite, so it cannot check the request.
    Unknown { invite_id: String },
    /// The invite's own expiry has passed by the device's clock, so the request is refused.
    Expired { invite_id: String },
    /// The request's MAC or card does not check. The adapter clears it, and the invite stays open for another request.
    Cleared { invite_id: String },
}

/// A checked join request the inviter may admit.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReadyRequest {
    /// The invite the request is for, as 32 lowercase hex characters.
    pub invite_id: String,
    /// The space the invite names, as 32 lowercase hex characters.
    pub space_id: String,
    /// The role the record grants.
    pub role: InviteRole,
    /// The history the record grants.
    pub history: History,
    /// The invitee's name, from the card the MAC covers.
    pub name: String,
    /// The invitee's safety code: the code the invitee reads out, which the inviter types to admit it.
    pub safety_code: String,
    /// The invitee's account id.
    pub account_id: String,
    /// The invitee's public keys.
    pub public_keys: PublicKeys,
}

/// Checks each open invite's request, in the order the relay lists them. An invite with no request is passed over.
/// `personal` is the state of the inviter's personal space, which holds its `sync.invite` records. A record whose
/// `expires_at` is at or before `now_ms` is expired.
pub fn check_requests(
    personal: &EngineState,
    listing: &[InviteListing],
    now_ms: u64,
) -> Vec<RequestVerdict> {
    let now = i64::try_from(now_ms).unwrap_or(i64::MAX);
    listing
        .iter()
        .filter_map(|item| {
            let pending = item.request.as_ref()?;
            Some(check_one(personal, &item.invite_id, pending, now))
        })
        .collect()
}

/// The verdict on one invite's request, against the device's own record for the invite.
fn check_one(
    personal: &EngineState,
    invite_id: &str,
    pending: &PendingRequest,
    now: i64,
) -> RequestVerdict {
    let Some(record) = personal
        .record(INVITE_TYPE, invite_id)
        .and_then(InviteRecord::read)
    else {
        return RequestVerdict::Unknown {
            invite_id: invite_id.to_string(),
        };
    };
    if now >= record.expires_at {
        return RequestVerdict::Expired {
            invite_id: invite_id.to_string(),
        };
    }
    match check_join_request(
        &record.secret,
        &record.space_id,
        Some(&request_json(&pending.request)),
    ) {
        Ok(JoinCheck::Verified {
            account_id,
            public_keys,
            name,
            safety_code,
        }) => RequestVerdict::Ready(ReadyRequest {
            invite_id: invite_id.to_string(),
            space_id: record.space_id,
            role: record.role,
            history: record.history,
            name,
            safety_code,
            account_id,
            public_keys,
        }),
        Ok(JoinCheck::Refused(_)) => RequestVerdict::Cleared {
            invite_id: invite_id.to_string(),
        },
        Err(_) => RequestVerdict::Unknown {
            invite_id: invite_id.to_string(),
        },
    }
}

/// An invite's record as the device keeps it, read field by field. A field of the wrong shape makes the record unreadable.
struct InviteRecord {
    secret: Zeroizing<Vec<u8>>,
    space_id: String,
    role: InviteRole,
    history: History,
    expires_at: i64,
}

impl InviteRecord {
    fn read(record: &RecordState) -> Option<Self> {
        let secret = from_base64url(text_field(record, "secret")?)?;
        if secret.len() != INVITE_SECRET_BYTES {
            return None;
        }
        let space_id = text_field(record, "space_id")?;
        if !is_hex_text(space_id, 16) {
            return None;
        }
        let role = InviteRole::parse(text_field(record, "role")?)?;
        let history = History::parse(text_field(record, "history")?)?;
        let expires_at = match record.fields.get("expires_at") {
            Some((JsonValue::Int(at), _)) => *at,
            _ => return None,
        };
        Some(Self {
            secret: Zeroizing::new(secret),
            space_id: space_id.to_string(),
            role,
            history,
            expires_at,
        })
    }
}

/// The text a record holds in one field, or `None` when the field is missing or not text.
fn text_field<'a>(record: &'a RecordState, name: &str) -> Option<&'a str> {
    match record.fields.get(name) {
        Some((JsonValue::Str(text), _)) => Some(text.as_str()),
        _ => None,
    }
}
