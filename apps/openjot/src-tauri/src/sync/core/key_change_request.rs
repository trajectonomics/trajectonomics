//! The non-owned space key-change request (ported from `packages/sync-core/src/key-change-request.ts`;
//! ADR 0012, decision 5). A member whose identity keys rotated proves the new keys to the space's owner or
//! admin with a signature under the new Ed25519 key. No bundle wraps or encrypted identity are sent.

use super::bytes::{concat, expect_length, length_prefixed, utf8};
use super::ed25519::{ed25519_public_key, sign, verify};
use super::errors::SyncError;
use super::invite_link::refuse;
use super::jcs::JsText;
use super::labels::KEY_CHANGE_REQUEST;
use super::log_entry::hex_text_of_length;

/// A member's new public identity keys, as raw bytes: X25519, then Ed25519.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewPublicKeys {
    pub x25519: Vec<u8>,
    pub ed25519: Vec<u8>,
}

/// The bytes a key-change request signs (`keyChangeRequestMessage`, ADR 0012, decision 5): the request
/// label, the 16-byte space id, the account id (u16be length-prefixed), then the new X25519 and Ed25519
/// keys.
pub fn key_change_request_message(
    space_id: &str,
    account_id: &str,
    public_keys: &NewPublicKeys,
) -> Result<Vec<u8>, SyncError> {
    let space = hex_text_of_length(JsText::Text(space_id), 16)
        .ok_or_else(|| refuse("a space id is 32 lowercase hex characters"))?;
    expect_length("X25519 public key", &public_keys.x25519, 32)?;
    expect_length("Ed25519 public key", &public_keys.ed25519, 32)?;
    Ok(concat(&[
        &utf8(KEY_CHANGE_REQUEST),
        &space,
        &length_prefixed(account_id)?,
        &public_keys.x25519,
        &public_keys.ed25519,
    ]))
}

/// Signs a key-change request with the member's new Ed25519 seed. The request's Ed25519 key must be the
/// seed's public key, or the call is `invalid-input` (`signKeyChangeRequest`).
pub fn sign_key_change_request(
    ed25519_seed: &[u8],
    space_id: &str,
    account_id: &str,
    public_keys: &NewPublicKeys,
) -> Result<Vec<u8>, SyncError> {
    if ed25519_public_key(ed25519_seed)? != public_keys.ed25519 {
        return Err(refuse(
            "the request's Ed25519 key must be the seed's public key",
        ));
    }
    let message = key_change_request_message(space_id, account_id, public_keys)?;
    sign(ed25519_seed, &message)
}

/// True only when the strict Ed25519 signature verifies under `public_keys.ed25519` over the request
/// bytes. A malformed input is one more rejection, so this returns `false`, never an error
/// (`verifyKeyChangeRequest`).
pub fn verify_key_change_request(
    space_id: &str,
    account_id: &str,
    public_keys: &NewPublicKeys,
    signature: &[u8],
) -> bool {
    match key_change_request_message(space_id, account_id, public_keys) {
        Ok(message) => verify(&public_keys.ed25519, &message, signature),
        Err(_) => false,
    }
}
