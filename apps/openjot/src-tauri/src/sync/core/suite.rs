//! The primitives of suite 1 (ported from `packages/sync-core/src/suite.ts`; ADR 0003, decision 2):
//! XChaCha20-Poly1305 with a random 24-byte nonce, SHA-256, HMAC-SHA256 and HKDF-SHA256, all from
//! one RustCrypto generation (digest 0.10). Every ciphertext and wrap starts with the suite byte.

use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use super::bytes::{Random, concat, draw_bytes, expect_length};
use super::errors::{SyncError, SyncErrorCode};

/// The only suite this code writes. Every ciphertext and wrap starts with this byte.
pub const SUITE_1: u8 = 0x01;
/// XChaCha20-Poly1305 nonce length.
pub const NONCE_BYTES: usize = 24;
/// Poly1305 tag length, appended to every AEAD output.
pub const TAG_BYTES: usize = 16;
/// Symmetric key length.
pub const KEY_BYTES: usize = 32;
/// X25519 public and private key length, and the HPKE `enc` length for DHKEM(X25519).
pub const X25519_BYTES: usize = 32;
/// Ed25519 seed length.
pub const ED25519_SEED_BYTES: usize = 32;
/// Ed25519 public key length.
pub const ED25519_PUBLIC_BYTES: usize = 32;
/// Ed25519 signature length.
pub const ED25519_SIGNATURE_BYTES: usize = 64;

/// Encrypts `plaintext` under a 32-byte key. The output is `suite ‖ nonce ‖ ciphertext-and-tag`.
/// The nonce is drawn from `random`, so a fixed source gives fixed output.
pub fn seal(
    key: &[u8],
    plaintext: &[u8],
    aad: &[u8],
    random: &mut dyn Random,
) -> Result<Vec<u8>, SyncError> {
    let key = expect_length("key", key, KEY_BYTES)?;
    let nonce = draw_bytes(random, NONCE_BYTES)?;
    let ciphertext = cipher(key)?
        .encrypt(
            &nonce_of(&nonce)?,
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "plaintext cannot be sealed"))?;
    Ok(concat(&[&[SUITE_1], &nonce, &ciphertext]))
}

/// Decrypts a value made by [`seal`]. It returns `unsupported-suite` for a suite byte this code
/// does not know, and `authentication-failed` for a wrong key, a wrong AAD or any tampering.
pub fn open(key: &[u8], sealed: &[u8], aad: &[u8]) -> Result<Vec<u8>, SyncError> {
    let key = expect_length("key", key, KEY_BYTES)?;
    check_framing(sealed, NONCE_BYTES + TAG_BYTES)?;
    let (nonce, ciphertext) = sealed
        .get(1..)
        .and_then(|body| body.split_at_checked(NONCE_BYTES))
        .ok_or_else(|| {
            SyncError::new(
                SyncErrorCode::CiphertextTooShort,
                "sealed value is shorter than its framing",
            )
        })?;
    cipher(key)?
        .decrypt(
            &nonce_of(nonce)?,
            Payload {
                msg: ciphertext,
                aad,
            },
        )
        .map_err(|_| {
            SyncError::new(
                SyncErrorCode::AuthenticationFailed,
                "ciphertext did not authenticate",
            )
        })
}

/// Throws `ciphertext-too-short` unless a sealed value has at least `minimum_body_length` bytes
/// after its suite byte, and `unsupported-suite` unless that byte is [`SUITE_1`] (`checkFraming`).
pub fn check_framing(sealed: &[u8], minimum_body_length: usize) -> Result<(), SyncError> {
    if sealed.len() < 1 + minimum_body_length {
        return Err(SyncError::new(
            SyncErrorCode::CiphertextTooShort,
            "sealed value is shorter than its framing",
        ));
    }
    if sealed.first() != Some(&SUITE_1) {
        return Err(SyncError::new(
            SyncErrorCode::UnsupportedSuite,
            "unknown suite byte",
        ));
    }
    Ok(())
}

/// SHA-256 of a byte string.
pub fn sha256(data: &[u8]) -> Vec<u8> {
    Sha256::digest(data).to_vec()
}

/// HMAC-SHA256 of `data` under `key`. A key of any length is accepted.
pub fn hmac_sha256(key: &[u8], data: &[u8]) -> Result<Vec<u8>, SyncError> {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(key)
        .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "an HMAC key cannot be used"))?;
    mac.update(data);
    Ok(mac.finalize().into_bytes().to_vec())
}

/// HKDF-SHA256 (RFC 5869). An empty `salt` is the same as no salt, which is how the ADR's labelled
/// derivations use it: HMAC pads both to one block with zeros.
pub fn hkdf_sha256(
    ikm: &[u8],
    salt: &[u8],
    info: &[u8],
    length: usize,
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    let hk = Hkdf::<Sha256>::new(Some(salt), ikm);
    let mut okm = Zeroizing::new(vec![0u8; length]);
    hk.expand(info, &mut okm).map_err(|_| {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "HKDF output length is too large",
        )
    })?;
    Ok(okm)
}

fn cipher(key: &[u8]) -> Result<XChaCha20Poly1305, SyncError> {
    XChaCha20Poly1305::new_from_slice(key)
        .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "key must be 32 bytes"))
}

fn nonce_of(bytes: &[u8]) -> Result<XNonce, SyncError> {
    let array = <[u8; NONCE_BYTES]>::try_from(bytes).map_err(|_| {
        SyncError::new(
            SyncErrorCode::CiphertextTooShort,
            "a nonce must be 24 bytes",
        )
    })?;
    Ok(XNonce::from(array))
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::*;

    #[test]
    fn seal_output_is_suite_nonce_then_ciphertext_and_opens_with_the_same_key_and_aad() {
        let key = [7u8; 32];
        let mut random = FixedRandom::new(&[3u8; 24]);
        let sealed = seal(&key, b"hello", b"aad", &mut random).unwrap();
        assert_eq!(sealed[0], SUITE_1);
        assert_eq!(&sealed[1..25], &[3u8; 24]);
        assert_eq!(sealed.len(), 1 + NONCE_BYTES + 5 + TAG_BYTES);
        assert_eq!(open(&key, &sealed, b"aad").unwrap(), b"hello");
    }

    #[test]
    fn seal_refuses_a_key_of_the_wrong_length_and_a_short_random_source() {
        let mut random = FixedRandom::new(&[0u8; 24]);
        assert_eq!(
            seal(&[0u8; 31], b"x", b"", &mut random).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        let mut short = FixedRandom::new(&[0u8; 5]);
        assert_eq!(
            seal(&[0u8; 32], b"x", b"", &mut short).unwrap_err().code,
            SyncErrorCode::RandomLength
        );
    }

    #[test]
    fn open_fails_authentication_on_a_wrong_key_a_wrong_aad_or_a_flipped_byte() {
        let key = [1u8; 32];
        let mut random = FixedRandom::new(&[2u8; 24]);
        let sealed = seal(&key, b"secret", b"aad", &mut random).unwrap();
        let wrong_key = [9u8; 32];
        assert_eq!(
            open(&wrong_key, &sealed, b"aad").unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        assert_eq!(
            open(&key, &sealed, b"other").unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        let mut flipped = sealed.clone();
        *flipped.last_mut().unwrap() ^= 1;
        assert_eq!(
            open(&key, &flipped, b"aad").unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn open_refuses_an_unknown_suite_byte_and_a_value_shorter_than_its_framing() {
        let key = [1u8; 32];
        let mut random = FixedRandom::new(&[2u8; 24]);
        let mut sealed = seal(&key, b"", b"", &mut random).unwrap();
        sealed[0] = 2;
        assert_eq!(
            open(&key, &sealed, b"").unwrap_err().code,
            SyncErrorCode::UnsupportedSuite
        );
        assert_eq!(
            open(&key, &[1u8; 40], b"").unwrap_err().code,
            SyncErrorCode::CiphertextTooShort
        );
        assert_eq!(
            open(&key, &[], b"").unwrap_err().code,
            SyncErrorCode::CiphertextTooShort
        );
        assert_eq!(
            open(&[0u8; 3], &[1u8; 64], b"").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn check_framing_accepts_the_minimum_body_and_names_each_failure() {
        assert!(check_framing(&[SUITE_1, 0, 0], 2).is_ok());
        assert_eq!(
            check_framing(&[SUITE_1, 0], 2).unwrap_err().code,
            SyncErrorCode::CiphertextTooShort
        );
        assert_eq!(
            check_framing(&[0x02, 0, 0], 2).unwrap_err().code,
            SyncErrorCode::UnsupportedSuite
        );
    }

    #[test]
    fn sha256_of_abc_is_the_fips_180_4_digest() {
        assert_eq!(
            crate::sync::core::bytes::to_hex(&sha256(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn hmac_sha256_of_rfc_4231_test_case_1() {
        let mac = hmac_sha256(&[0x0b; 20], b"Hi There").unwrap();
        assert_eq!(
            crate::sync::core::bytes::to_hex(&mac),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
    }

    #[test]
    fn hkdf_sha256_of_rfc_5869_test_case_1() {
        let ikm = [0x0b; 22];
        let salt: Vec<u8> = (0x00..=0x0c).collect();
        let info: Vec<u8> = (0xf0..=0xf9).collect();
        let okm = hkdf_sha256(&ikm, &salt, &info, 42).unwrap();
        assert_eq!(
            crate::sync::core::bytes::to_hex(&okm),
            "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865"
        );
    }

    #[test]
    fn an_empty_salt_is_accepted_and_differs_from_a_non_empty_one() {
        let without = hkdf_sha256(b"ikm", &[], b"info", 32).unwrap();
        let with = hkdf_sha256(b"ikm", b"salt", b"info", 32).unwrap();
        assert_ne!(without, with);
        assert_eq!(without.len(), 32);
    }

    #[test]
    fn hkdf_refuses_an_output_longer_than_255_blocks() {
        assert_eq!(
            hkdf_sha256(b"ikm", &[], b"", 255 * 32 + 1)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }
}
