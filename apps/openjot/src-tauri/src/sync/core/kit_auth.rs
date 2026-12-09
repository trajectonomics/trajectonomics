//! The kit sign-in key and challenge (ported from `packages/sync-core/src/kit-auth.ts`; ADR 0012,
//! decisions 3 and 4). A printed emergency kit proves itself to the relay with an Ed25519 signature
//! made from a key derived from the kit key, so a holder of a kit can sign in without the owner's keys.

use zeroize::Zeroizing;

use super::bytes::{concat, expect_length, length_prefixed, utf8};
use super::ed25519::{ed25519_public_key, sign, verify};
use super::errors::SyncError;
use super::labels::KIT_AUTH;
use super::suite::hkdf_sha256;

/// The challenge nonce is 32 random bytes (ADR 0012, decision 4).
const NONCE_BYTES: usize = 32;

/// The Ed25519 sign-in key of a printed kit: the seed is secret and wiped when dropped (ADR 0012,
/// decision 3).
pub struct KitAuthKey {
    pub seed: Zeroizing<Vec<u8>>,
    pub public_key: Vec<u8>,
}

/// The kit sign-in key of a kit key: the seed is HKDF-SHA256 of the kit key with an empty salt and the
/// kit-auth label, and the public key is its Ed25519 public key (`deriveKitAuthKey`).
pub fn derive_kit_auth_key(kit_key: &[u8]) -> Result<KitAuthKey, SyncError> {
    expect_length("kit key", kit_key, 32)?;
    let seed = hkdf_sha256(kit_key, &[], &utf8(KIT_AUTH), 32)?;
    let public_key = ed25519_public_key(&seed)?;
    Ok(KitAuthKey { seed, public_key })
}

/// The bytes a kit challenge signs (`kitChallengeMessage`, ADR 0012, decision 4): the kit-auth label,
/// then the owner, kit id, holder and challenge id, each u16be length-prefixed, then the 32-byte nonce.
pub fn kit_challenge_message(
    owner: &str,
    kit_id: &str,
    holder: &str,
    challenge_id: &str,
    nonce: &[u8],
) -> Result<Vec<u8>, SyncError> {
    expect_length("challenge nonce", nonce, NONCE_BYTES)?;
    Ok(concat(&[
        &utf8(KIT_AUTH),
        &length_prefixed(owner)?,
        &length_prefixed(kit_id)?,
        &length_prefixed(holder)?,
        &length_prefixed(challenge_id)?,
        nonce,
    ]))
}

/// The 64-byte signature of a kit challenge, made from the kit key (`signKitChallenge`).
pub fn sign_kit_challenge(
    kit_key: &[u8],
    owner: &str,
    kit_id: &str,
    holder: &str,
    challenge_id: &str,
    nonce: &[u8],
) -> Result<Vec<u8>, SyncError> {
    let key = derive_kit_auth_key(kit_key)?;
    let message = kit_challenge_message(owner, kit_id, holder, challenge_id, nonce)?;
    sign(&key.seed, &message)
}

/// True only when the strict Ed25519 signature verifies under the kit's sign-in public key over the
/// challenge bytes. A malformed field is one more rejection, so this returns `false`, never an error
/// (`verifyKitChallenge`).
pub fn verify_kit_challenge(
    public_key: &[u8],
    owner: &str,
    kit_id: &str,
    holder: &str,
    challenge_id: &str,
    nonce: &[u8],
    signature: &[u8],
) -> bool {
    match kit_challenge_message(owner, kit_id, holder, challenge_id, nonce) {
        Ok(message) => verify(public_key, &message, signature),
        Err(_) => false,
    }
}
