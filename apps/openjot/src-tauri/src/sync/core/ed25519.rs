//! Ed25519 signing, strict verification and X25519 public keys (ported from
//! `packages/sync-core/src/ed25519.ts`; ADR 0003, decision 3). Verification is at least as strict
//! as `ed25519-dalek`'s `verify_strict` (RFC 8032 §5.1.7). That check leaves two things open, so
//! this module adds them: a public key whose encoding is not canonical is refused, and so is a
//! small-order public key or R. A non-canonical S is refused by `verify_strict` itself.

use curve25519_dalek::edwards::CompressedEdwardsY;
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use x25519_dalek::{PublicKey, StaticSecret};

use super::bytes::fixed;
use super::errors::SyncError;
use super::suite::{ED25519_PUBLIC_BYTES, ED25519_SEED_BYTES, X25519_BYTES};

/// Signs `message` with the identity signing key given by its 32-byte seed. Ed25519 is
/// deterministic, so the same seed and message always give the same signature.
pub fn sign(seed: &[u8], message: &[u8]) -> Result<Vec<u8>, SyncError> {
    let seed: [u8; ED25519_SEED_BYTES] = fixed("Ed25519 seed", seed)?;
    Ok(SigningKey::from_bytes(&seed)
        .sign(message)
        .to_bytes()
        .to_vec())
}

/// Strict Ed25519 verification. It returns `false` rather than failing, so a relay's bad input is
/// one more rejected signature. It refuses a wrong-length key or signature, a non-canonical S, a
/// public key whose encoding is not canonical, a small-order public key or R, a non-canonical R,
/// and a signature whose R is not the cofactorless `[S]B − [k]A`. That last check refuses a
/// mixed-order R, which the cofactored equation would accept.
pub fn verify(public_key: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let Ok(public_key) = <[u8; ED25519_PUBLIC_BYTES]>::try_from(public_key) else {
        return false;
    };
    let Ok(signature) = Signature::from_slice(signature) else {
        return false;
    };
    let r_bytes = *signature.r_bytes();
    let Some(public_point) = CompressedEdwardsY(public_key).decompress() else {
        return false;
    };
    if public_point.compress().to_bytes() != public_key {
        return false;
    }
    let Some(r_point) = CompressedEdwardsY(r_bytes).decompress() else {
        return false;
    };
    if r_point.compress().to_bytes() != r_bytes {
        return false;
    }
    if public_point.is_small_order() || r_point.is_small_order() {
        return false;
    }
    match VerifyingKey::from_bytes(&public_key) {
        Ok(key) => key.verify_strict(message, &signature).is_ok(),
        Err(_) => false,
    }
}

/// The Ed25519 public key of a 32-byte seed.
pub fn ed25519_public_key(seed: &[u8]) -> Result<Vec<u8>, SyncError> {
    let seed: [u8; ED25519_SEED_BYTES] = fixed("Ed25519 seed", seed)?;
    Ok(SigningKey::from_bytes(&seed)
        .verifying_key()
        .to_bytes()
        .to_vec())
}

/// The X25519 public key of a 32-byte private key. The scalar is clamped as RFC 7748 says.
pub fn x25519_public_key(private_key: &[u8]) -> Result<Vec<u8>, SyncError> {
    let private_key: [u8; X25519_BYTES] = fixed("X25519 private key", private_key)?;
    Ok(PublicKey::from(&StaticSecret::from(private_key))
        .as_bytes()
        .to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::core::bytes::{from_hex, to_hex};
    use crate::sync::core::errors::SyncErrorCode;

    const RFC8032_TEST1_PUBLIC: &str =
        "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
    const RFC8032_TEST1_SIGNATURE: &str = concat!(
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555",
        "fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
    );

    #[test]
    fn reproduces_rfc_8032_test_1_and_verifies_it() {
        let seed =
            from_hex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60").unwrap();
        let signature = sign(&seed, b"").unwrap();
        assert_eq!(to_hex(&signature), RFC8032_TEST1_SIGNATURE);
        let public = from_hex(RFC8032_TEST1_PUBLIC).unwrap();
        assert_eq!(ed25519_public_key(&seed).unwrap(), public);
        assert!(verify(&public, b"", &signature));
    }

    #[test]
    fn rejects_a_signature_over_a_different_message() {
        let public = from_hex(RFC8032_TEST1_PUBLIC).unwrap();
        let signature = from_hex(RFC8032_TEST1_SIGNATURE).unwrap();
        assert!(!verify(&public, b"x", &signature));
    }

    #[test]
    fn rejects_a_wrong_length_public_key_or_signature_without_failing() {
        let public = from_hex(RFC8032_TEST1_PUBLIC).unwrap();
        let signature = from_hex(RFC8032_TEST1_SIGNATURE).unwrap();
        assert!(!verify(&public[..31], b"", &signature));
        assert!(!verify(&public, b"", &signature[..63]));
    }

    #[test]
    fn rejects_a_non_canonical_s_of_s_plus_l() {
        // S + L for the RFC 8032 test 1 signature: the same point, a non-canonical scalar.
        let public = from_hex(RFC8032_TEST1_PUBLIC).unwrap();
        let mut signature = from_hex(RFC8032_TEST1_SIGNATURE).unwrap();
        let order =
            from_hex("edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010").unwrap();
        let mut carry = 0u16;
        for (index, byte) in order.iter().enumerate() {
            let sum = u16::from(signature[32 + index]) + u16::from(*byte) + carry;
            signature[32 + index] = (sum & 0xff) as u8;
            carry = sum >> 8;
        }
        assert!(!verify(&public, b"", &signature));
    }

    #[test]
    fn rejects_a_small_order_public_key_and_a_small_order_r() {
        // The identity point as A and R with S = 0: ZIP-215 accepts it, strict verification does not.
        let mut identity = [0u8; 32];
        identity[0] = 1;
        let mut signature = [0u8; 64];
        signature[..32].copy_from_slice(&identity);
        assert!(!verify(&identity, b"00", &signature));
    }

    #[test]
    fn rejects_a_non_canonical_public_key_encoding() {
        let signature = from_hex(RFC8032_TEST1_SIGNATURE).unwrap();
        assert!(!verify(&[0xff; 32], b"", &signature));
    }

    #[test]
    fn x25519_public_key_of_rfc_7748_alice_section_6_1() {
        let private =
            from_hex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a").unwrap();
        assert_eq!(
            to_hex(&x25519_public_key(&private).unwrap()),
            "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a"
        );
    }

    #[test]
    fn refuses_seeds_and_private_keys_of_the_wrong_length() {
        assert_eq!(
            sign(&[0u8; 31], b"").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            ed25519_public_key(&[0u8; 33]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            x25519_public_key(&[0u8; 31]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }
}
