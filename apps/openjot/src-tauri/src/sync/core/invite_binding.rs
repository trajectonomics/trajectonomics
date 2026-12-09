//! The bytes an invite and a join request are built from (ported from
//! `packages/sync-core/src/invite-binding.ts`; ADR 0010, decisions 1 and 3): the invite secret and its id,
//! the binding a join request is bound to, the MAC and the card's key and AAD.

use hmac::{Hmac, Mac};
use sha2::Sha256;
use zeroize::Zeroizing;

use super::bytes::{Random, concat, draw_bytes, expect_length, from_hex, length_prefixed, utf8};
use super::errors::{SyncError, SyncErrorCode};
use super::labels::{INVITE_CARD, INVITE_ID, INVITE_MAC};
use super::log_state::PublicKeys;
use super::suite::{SUITE_1, hkdf_sha256, hmac_sha256, sha256};
use super::wire_invite_fields::INVITE_CARD_BYTES;

/// The invite secret's length: 32 random bytes, kept out of the relay (ADR 0010, decision 1).
pub const INVITE_SECRET_BYTES: usize = 32;

/// The invite id's length: the first 16 bytes of SHA-256 over the invite id label and the secret.
pub const INVITE_ID_BYTES: usize = 16;

/// The most bytes a sealed card may take (ADR 0010, decision 3).
pub const CARD_MAX_BYTES: usize = INVITE_CARD_BYTES;

/// The length of a derived key (HKDF output) and of an X25519 or Ed25519 public key.
const KEY_BYTES: usize = 32;

/// A fresh invite secret, drawn from the caller's randomness (`makeInviteSecret`, ADR 0010, decision 1).
pub fn make_invite_secret(random: &mut dyn Random) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    draw_bytes(random, INVITE_SECRET_BYTES).map(Zeroizing::new)
}

/// The invite id a secret registers: SHA-256 over the invite id label and the secret, first 16 bytes
/// (`inviteIdOf`, ADR 0010, decision 1).
pub fn invite_id_of(secret: &[u8]) -> Result<Vec<u8>, SyncError> {
    expect_length("invite secret", secret, INVITE_SECRET_BYTES)?;
    let label = utf8(INVITE_ID);
    let digest = sha256(&Zeroizing::new(concat(&[label.as_slice(), secret])));
    Ok(digest[..INVITE_ID_BYTES].to_vec())
}

/// The bytes a join request's MAC and card are bound to (`joinBinding`, ADR 0010, decision 3): the space id,
/// the invite id, the account id (u16-prefixed), then the X25519 and Ed25519 public keys.
pub fn join_binding(
    space_id: &str,
    invite_id: &[u8],
    account_id: &str,
    public_keys: &PublicKeys,
) -> Result<Vec<u8>, SyncError> {
    let space_bytes = from_hex(space_id)?;
    let space = expect_length("space id", &space_bytes, 16)?;
    let invite = expect_length("invite id", invite_id, INVITE_ID_BYTES)?;
    let account = length_prefixed(account_id)?;
    let x25519_bytes = from_hex(&public_keys.x25519)?;
    let x25519 = expect_length("X25519 public key", &x25519_bytes, KEY_BYTES)?;
    let ed25519_bytes = from_hex(&public_keys.ed25519)?;
    let ed25519 = expect_length("Ed25519 public key", &ed25519_bytes, KEY_BYTES)?;
    Ok(concat(&[
        space,
        invite,
        account.as_slice(),
        x25519,
        ed25519,
    ]))
}

/// The MAC key of a secret: HKDF over the invite mac label (`macOf`, ADR 0010, decision 3).
fn mac_key_of(secret: &[u8]) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    hkdf_sha256(secret, &[], INVITE_MAC.as_bytes(), KEY_BYTES)
}

/// The MAC of a join request's binding, keyed by the secret (`macOf`, ADR 0010, decision 3).
pub fn mac_of(secret: &[u8], binding: &[u8]) -> Result<Vec<u8>, SyncError> {
    let key = mac_key_of(secret)?;
    hmac_sha256(&key, binding)
}

/// True when `tag` is the MAC of `binding` under the secret. The comparison is constant-time, as the
/// check of a join request requires (ADR 0010, decision 3): it is `macOf` compared with `hmac`'s
/// `verify_slice` instead of a byte equality.
pub fn mac_verifies(secret: &[u8], binding: &[u8], tag: &[u8]) -> Result<bool, SyncError> {
    let key = mac_key_of(secret)?;
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(&key)
        .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "an HMAC key cannot be used"))?;
    mac.update(binding);
    Ok(mac.verify_slice(tag).is_ok())
}

/// The card key of a secret: HKDF over the invite card label (`cardKeyOf`, ADR 0010, decision 3).
pub fn card_key_of(secret: &[u8]) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    hkdf_sha256(secret, &[], INVITE_CARD.as_bytes(), KEY_BYTES)
}

/// The card's AAD: the suite byte, the card label, then the binding, so a card is tied to its request
/// (`cardAad`, ADR 0010, decision 3).
pub fn card_aad(binding: &[u8]) -> Vec<u8> {
    concat(&[&[SUITE_1][..], INVITE_CARD.as_bytes(), binding])
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET_HEX: &str = "c67097c215087584c26984b0ec99e79a3c177fc01c84b664a29a87e91864e849";
    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";

    fn keys() -> PublicKeys {
        PublicKeys {
            x25519: "28301a687219629ddcf8fbc6003eac3113b26a5b5512f2e9a41954236f376962".to_string(),
            ed25519: "c23ba039dfecb7cb615567d4d9d978fd31d38d76601c83e483d3289af775fad3".to_string(),
        }
    }

    #[test]
    fn the_invite_id_is_the_first_sixteen_bytes_of_the_labelled_hash() {
        let secret = from_hex(SECRET_HEX).unwrap();
        assert_eq!(
            to_hex_text(&invite_id_of(&secret).unwrap()),
            "2efcb529686e58b11842b98d43758cfd"
        );
    }

    #[test]
    fn an_invite_id_needs_a_32_byte_secret() {
        assert_eq!(
            invite_id_of(&[0u8; 31]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_binding_is_space_invite_then_the_account_and_the_keys() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let invite = invite_id_of(&secret).unwrap();
        let binding = join_binding(SPACE, &invite, "acc-bo", &keys()).unwrap();
        // 16 + 16 + (2 + 6) + 32 + 32 bytes.
        assert_eq!(binding.len(), 16 + 16 + 8 + 64);
        assert_eq!(&binding[..16], &from_hex(SPACE).unwrap()[..]);
        assert_eq!(&binding[32..34], &[0, 6]);
        assert_eq!(&binding[34..40], b"acc-bo");
    }

    #[test]
    fn a_binding_refuses_a_space_id_that_is_not_hex() {
        let invite = [0u8; 16];
        assert_eq!(
            join_binding("zz", &invite, "acc-bo", &keys())
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_mac_verifies_only_under_the_right_secret_and_binding() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let invite = invite_id_of(&secret).unwrap();
        let binding = join_binding(SPACE, &invite, "acc-bo", &keys()).unwrap();
        let tag = mac_of(&secret, &binding).unwrap();
        assert!(mac_verifies(&secret, &binding, &tag).unwrap());
        assert!(!mac_verifies(&secret, &binding, &tag[1..]).unwrap());
        let mut wrong = tag.clone();
        wrong[0] ^= 1;
        assert!(!mac_verifies(&secret, &binding, &wrong).unwrap());
        let other_binding = join_binding(SPACE, &invite, "acc-cy", &keys()).unwrap();
        assert!(!mac_verifies(&secret, &other_binding, &tag).unwrap());
    }

    #[test]
    fn the_card_aad_starts_with_the_suite_byte_then_the_label() {
        let aad = card_aad(&[9, 9]);
        assert_eq!(aad[0], SUITE_1);
        assert_eq!(&aad[1..1 + INVITE_CARD.len()], INVITE_CARD.as_bytes());
        assert_eq!(&aad[aad.len() - 2..], &[9, 9]);
    }

    fn to_hex_text(bytes: &[u8]) -> String {
        super::super::bytes::to_hex(bytes)
    }
}
