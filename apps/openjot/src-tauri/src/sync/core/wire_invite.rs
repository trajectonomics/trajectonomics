//! The invite messages of the relay's space routes (ported from `packages/sync-core/src/wire-invite.ts`;
//! ADR 0010, decision 4): the body that registers an invite, the listing of a space's open invites and
//! the join status. Each validator returns its answer or the first field it refuses, and never panics on
//! a hostile reply, since a client runs it on whatever a relay sends.

use super::jcs::{JsonValue, text_of};
use super::wire_fields::{WireCode, WireResult, fail, member, record_with};
use super::wire_invite_fields::{
    INVITES_PER_SPACE, InviteRole, account_field, hex_field, positive_field, role_field,
};
use super::wire_join::{PENDING_REQUEST_KEYS, PendingRequest, request_of};

/// A `POST /v1/spaces/{id}/invites` body (ADR 0010, decision 4).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InviteCreate {
    pub invite_id: String,
    pub role: InviteRole,
    pub expires_at: i64,
}

/// One open invite of a space, as `GET /v1/spaces/{id}/invites` lists it (ADR 0010, decision 4).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InviteListing {
    pub invite_id: String,
    pub role: InviteRole,
    pub expires_at: i64,
    pub created_by: String,
    pub request: Option<PendingRequest>,
}

/// The four fields of a listed invite (`listingOf`).
const LISTING_KEYS: [&str; 5] = ["invite_id", "role", "expires_at", "created_by", "request"];

/// Checks a `POST …/invites` body: exactly `invite_id`, `role` and `expires_at` (`validateInviteCreate`).
pub fn validate_invite_create(body: Option<&JsonValue>) -> WireResult<InviteCreate> {
    let record = record_with(body, &["invite_id", "role", "expires_at"], &[], "invite")?;
    let invite_id = hex_field(member(record, "invite_id"), 16, "invite_id")?;
    let role = role_field(member(record, "role"))?;
    let expires_at = positive_field(member(record, "expires_at"), "expires_at")?;
    Ok(InviteCreate {
        invite_id,
        role,
        expires_at,
    })
}

/// Checks a `GET …/invites` body: at most 20 invites, each with its id, role, expiry, creator and either
/// no request or a join request with its `received_at` (`validateInvitesResponse`).
pub fn validate_invites_response(body: Option<&JsonValue>) -> WireResult<Vec<InviteListing>> {
    let record = record_with(body, &["invites"], &[], "invites")?;
    let Some(JsonValue::Array(list)) = member(record, "invites") else {
        return Err(fail(WireCode::BadField, "invites"));
    };
    if list.len() > INVITES_PER_SPACE {
        return Err(fail(WireCode::TooManyInvites, "invites"));
    }
    list.iter().map(listing_of).collect()
}

/// Checks a `GET …/invites/{invite_id}/join` body: exactly `{status: "pending"}` (`validateJoinStatus`).
pub fn validate_join_status(body: Option<&JsonValue>) -> WireResult<()> {
    let record = record_with(body, &["status"], &[], "status")?;
    match member(record, "status")
        .and_then(text_of)
        .and_then(|text| text.as_str())
    {
        Some("pending") => Ok(()),
        _ => Err(fail(WireCode::BadField, "status")),
    }
}

/// One listed invite, each field checked in the order the TypeScript checks them (`listingOf`).
fn listing_of(item: &JsonValue) -> WireResult<InviteListing> {
    let record = record_with(Some(item), &LISTING_KEYS, &[], "invite")?;
    let invite_id = hex_field(member(record, "invite_id"), 16, "invite_id")?;
    let role = role_field(member(record, "role"))?;
    let expires_at = positive_field(member(record, "expires_at"), "expires_at")?;
    let created_by = account_field(member(record, "created_by"), "created_by")?;
    let request = request_slot(member(record, "request"))?;
    Ok(InviteListing {
        invite_id,
        role,
        expires_at,
        created_by,
        request,
    })
}

/// A listed request is `null`, or a join request with a positive `received_at` (`requestSlot`).
fn request_slot(value: Option<&JsonValue>) -> WireResult<Option<PendingRequest>> {
    if value == Some(&JsonValue::Null) {
        return Ok(None);
    }
    let record = record_with(value, &PENDING_REQUEST_KEYS, &[], "request")?;
    let request = request_of(record)?;
    let received_at = positive_field(member(record, "received_at"), "received_at")?;
    Ok(Some(PendingRequest {
        request,
        received_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn create_body(invite_id: &str, role: &str, expires_at: i64) -> JsonValue {
        object(vec![
            ("invite_id", JsonValue::Str(invite_id.to_string())),
            ("role", JsonValue::Str(role.to_string())),
            ("expires_at", JsonValue::Int(expires_at)),
        ])
    }

    #[test]
    fn an_invite_create_has_exactly_three_fields_and_a_known_role() {
        let body = create_body(&"2e".repeat(16), "writer", 1_800_000_000_000);
        let invite = validate_invite_create(Some(&body)).unwrap();
        assert_eq!(invite.role, InviteRole::Writer);
        assert_eq!(invite.expires_at, 1_800_000_000_000);
        assert_eq!(
            validate_invite_create(Some(&create_body(&"2e".repeat(16), "emergency", 1))),
            Err(fail(WireCode::BadField, "role"))
        );
        assert_eq!(
            validate_invite_create(Some(&create_body(&"2e".repeat(16), "writer", 0))),
            Err(fail(WireCode::BadInteger, "expires_at"))
        );
    }

    #[test]
    fn a_listing_of_more_than_twenty_invites_is_too_many() {
        let one = object(vec![]);
        let listing = JsonValue::Array(vec![one; 21]);
        let body = object(vec![("invites", listing)]);
        assert_eq!(
            validate_invites_response(Some(&body)),
            Err(fail(WireCode::TooManyInvites, "invites"))
        );
    }

    #[test]
    fn a_listed_request_is_null_or_a_request_with_a_received_time() {
        let entry = |request: JsonValue| {
            object(vec![
                ("invite_id", JsonValue::Str("2e".repeat(16))),
                ("role", JsonValue::Str("reader".to_string())),
                ("expires_at", JsonValue::Int(9)),
                ("created_by", JsonValue::Str("acc-ana".to_string())),
                ("request", request),
            ])
        };
        let listed = validate_invites_response(Some(&object(vec![(
            "invites",
            JsonValue::Array(vec![entry(JsonValue::Null)]),
        )])))
        .unwrap();
        assert_eq!(listed.len(), 1);
        assert!(listed[0].request.is_none());
        assert_eq!(listed[0].role, InviteRole::Reader);
        let not_a_request = object(vec![(
            "invites",
            JsonValue::Array(vec![entry(JsonValue::Int(1))]),
        )]);
        assert_eq!(
            validate_invites_response(Some(&not_a_request)),
            Err(fail(WireCode::NotAnObject, "request"))
        );
    }

    #[test]
    fn a_join_status_is_exactly_pending() {
        let pending = object(vec![("status", JsonValue::Str("pending".to_string()))]);
        assert_eq!(validate_join_status(Some(&pending)), Ok(()));
        let other = object(vec![("status", JsonValue::Str("accepted".to_string()))]);
        assert_eq!(
            validate_join_status(Some(&other)),
            Err(fail(WireCode::BadField, "status"))
        );
    }
}
