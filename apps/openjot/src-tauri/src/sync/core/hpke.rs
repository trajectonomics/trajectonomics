//! HPKE base mode (RFC 9180) to a recipient's X25519 public key, with `info` bound in (ported from
//! `packages/sync-core/src/hpke.ts`; ADR 0003, decisions 2 and 3). The suite is DHKEM(X25519,
//! HKDF-SHA256), HKDF-SHA256 and ChaCha20-Poly1305, from the `hpke` crate.
//!
//! The ephemeral key pair comes from `DeriveKeyPair` (RFC 9180 §7.1.3) over 32 bytes the caller
//! draws. The crate's `gen_keypair` asks its random source for exactly one private-key-sized block
//! and derives the key from it, so a one-shot source that yields the caller's bytes makes it
//! deterministic, and the core reads no entropy of its own.

use ::hpke::aead::ChaCha20Poly1305;
use ::hpke::kdf::HkdfSha256;
use ::hpke::kem::X25519HkdfSha256;
use ::hpke::{Deserializable, OpModeR, OpModeS, Serializable, setup_receiver, setup_sender};
use rand_core::{CryptoRng, RngCore};
use x25519_dalek::{PublicKey, StaticSecret};
use zeroize::Zeroizing;

use super::bytes::{Random, concat, draw_bytes, expect_length};
use super::errors::{SyncError, SyncErrorCode};
use super::suite::{SUITE_1, TAG_BYTES, X25519_BYTES, check_framing};

/// The fixed probe scalar. X25519 clamps it, so the product with a point is all zero only when the
/// point has low order.
const PROBE_SCALAR: [u8; X25519_BYTES] = [9; X25519_BYTES];

/// The KEM of this suite.
type Kem = X25519HkdfSha256;

/// HPKE base mode to a recipient's X25519 public key, with `info` bound in. The output is
/// `suite ‖ enc ‖ ciphertext-and-tag`. A low-order recipient key is refused, because its shared
/// secret would be all zero.
pub fn hpke_seal(
    recipient_public_key: &[u8],
    info: &[u8],
    plaintext: &[u8],
    random: &mut dyn Random,
) -> Result<Vec<u8>, SyncError> {
    let recipient_public_key =
        expect_length("recipient public key", recipient_public_key, X25519_BYTES)?;
    if is_low_order(recipient_public_key) {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "recipient public key is a low-order point",
        ));
    }
    let ephemeral_seed = draw_bytes(random, X25519_BYTES)?;
    let recipient =
        <Kem as ::hpke::Kem>::PublicKey::from_bytes(recipient_public_key).map_err(|_| {
            SyncError::new(
                SyncErrorCode::InvalidInput,
                "recipient public key is not valid",
            )
        })?;
    let mut one_shot = OneShot::new(ephemeral_seed);
    let (enc, mut context) = setup_sender::<ChaCha20Poly1305, HkdfSha256, Kem, _>(
        &OpModeS::Base,
        &recipient,
        info,
        &mut one_shot,
    )
    .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "HPKE setup failed"))?;
    if one_shot.overrun() {
        return Err(SyncError::new(
            SyncErrorCode::RandomLength,
            "HPKE asked for more random bytes than the 32 it was given",
        ));
    }
    let ciphertext = context
        .seal(plaintext, &[])
        .map_err(|_| SyncError::new(SyncErrorCode::InvalidInput, "HPKE seal failed"))?;
    let enc = enc.to_bytes();
    Ok(concat(&[&[SUITE_1], &enc, &ciphertext]))
}

/// Opens a value made by [`hpke_seal`] with the recipient's X25519 private key and the same
/// `info`. A wrong key, a wrong `info`, a low-order `enc` or any tampering returns
/// `authentication-failed`, as the TypeScript `hpkeOpen` does.
pub fn hpke_open(
    recipient_private_key: &[u8],
    info: &[u8],
    sealed: &[u8],
) -> Result<Vec<u8>, SyncError> {
    let recipient_private_key =
        expect_length("recipient private key", recipient_private_key, X25519_BYTES)?;
    check_framing(sealed, X25519_BYTES + TAG_BYTES)?;
    let (enc, ciphertext) = sealed
        .get(1..)
        .and_then(|body| body.split_at_checked(X25519_BYTES))
        .ok_or_else(|| {
            SyncError::new(
                SyncErrorCode::CiphertextTooShort,
                "sealed value is shorter than its framing",
            )
        })?;
    let recipient_key = <Kem as ::hpke::Kem>::PrivateKey::from_bytes(recipient_private_key)
        .map_err(|_| {
            SyncError::new(
                SyncErrorCode::InvalidInput,
                "recipient private key is not valid",
            )
        })?;
    let not_opened = || {
        SyncError::new(
            SyncErrorCode::AuthenticationFailed,
            "HPKE value did not open",
        )
    };
    let encapped = <Kem as ::hpke::Kem>::EncappedKey::from_bytes(enc).map_err(|_| not_opened())?;
    let mut context = setup_receiver::<ChaCha20Poly1305, HkdfSha256, Kem>(
        &OpModeR::Base,
        &recipient_key,
        &encapped,
        info,
    )
    .map_err(|_| not_opened())?;
    context.open(ciphertext, &[]).map_err(|_| not_opened())
}

/// True only when the X25519 shared secret with the probe scalar is all zero, which needs a
/// low-order point. A key that is not 32 bytes counts as low-order, so it is refused too.
fn is_low_order(public_key: &[u8]) -> bool {
    let Ok(public_key) = <[u8; X25519_BYTES]>::try_from(public_key) else {
        return true;
    };
    let secret = StaticSecret::from(PROBE_SCALAR);
    !secret
        .diffie_hellman(&PublicKey::from(public_key))
        .was_contributory()
}

/// A random source that yields exactly one block, the caller's 32 bytes. Any other request is
/// recorded as an overrun and answered with zeros; the caller turns the overrun into
/// `random-length`, so the zeros never become a key.
struct OneShot {
    block: Zeroizing<Vec<u8>>,
    served: bool,
    overrun: bool,
}

impl OneShot {
    fn new(block: Vec<u8>) -> Self {
        Self {
            block: Zeroizing::new(block),
            served: false,
            overrun: false,
        }
    }

    fn overrun(&self) -> bool {
        self.overrun
    }
}

impl RngCore for OneShot {
    fn next_u32(&mut self) -> u32 {
        let mut bytes = [0u8; 4];
        self.fill_bytes(&mut bytes);
        u32::from_le_bytes(bytes)
    }

    fn next_u64(&mut self) -> u64 {
        let mut bytes = [0u8; 8];
        self.fill_bytes(&mut bytes);
        u64::from_le_bytes(bytes)
    }

    fn fill_bytes(&mut self, dest: &mut [u8]) {
        if !self.served && dest.len() == self.block.len() {
            dest.copy_from_slice(&self.block);
            self.served = true;
        } else {
            self.overrun = true;
            dest.fill(0);
        }
    }

    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), rand_core::Error> {
        self.fill_bytes(dest);
        Ok(())
    }
}

impl CryptoRng for OneShot {}

#[cfg(test)]
mod tests {
    use super::super::bytes::{FixedRandom, from_hex, to_hex};
    use super::*;

    // RFC 9180 Appendix A.2.1: mode 0 (base), DHKEM(X25519, HKDF-SHA256), HKDF-SHA256 and
    // ChaCha20-Poly1305. The values are copied from packages/sync-core/src/hpke-rfc9180.test.ts.
    const INFO: &str = "4f6465206f6e2061204772656369616e2055726e";
    const IKM_E: &str = "909a9b35d3dc4713a5e72a4da274b55d3d3821a37e5d099e74a647db583a904b";
    const PK_RM: &str = "4310ee97d88cc1f088a5576c77ab0cf5c3ac797f3d95139c6c84b5429c59662a";
    const SK_RM: &str = "8057991eef8f1f1af18f4a9491d16a1ce333f695d4db8e38da75975c4478e0fb";
    const ENC: &str = "1afa08d3dec047a643885163f1180476fa7ddb54c6a8029ea33f95796bf2ac4a";
    const PLAINTEXT: &str = "4265617574792069732074727574682c20747275746820626561757479";
    const AAD: &str = "436f756e742d30";
    const CIPHERTEXT: &str = "1c5250d8034ec2b784ba2cfd69dbdb8af406cfe3ff938e131f0def8c8b60b4db21993c62ce81883d2dd1b51a28";

    fn hex(text: &str) -> Vec<u8> {
        from_hex(text).unwrap()
    }

    #[test]
    fn the_ephemeral_key_derived_from_ikm_e_gives_the_rfc_enc() {
        let mut random = FixedRandom::new(&hex(IKM_E));
        let sealed = hpke_seal(&hex(PK_RM), &hex(INFO), &hex(PLAINTEXT), &mut random).unwrap();
        assert_eq!(sealed[0], SUITE_1);
        assert_eq!(to_hex(&sealed[1..33]), ENC);
        assert_eq!(random.remaining(), 0);
    }

    #[test]
    fn the_rfc_first_ciphertext_opens_to_its_plaintext_with_the_rfc_aad() {
        let recipient = <Kem as ::hpke::Kem>::PrivateKey::from_bytes(&hex(SK_RM)).unwrap();
        let encapped = <Kem as ::hpke::Kem>::EncappedKey::from_bytes(&hex(ENC)).unwrap();
        let mut context = setup_receiver::<ChaCha20Poly1305, HkdfSha256, Kem>(
            &OpModeR::Base,
            &recipient,
            &encapped,
            &hex(INFO),
        )
        .unwrap();
        let opened = context.open(&hex(CIPHERTEXT), &hex(AAD)).unwrap();
        assert_eq!(to_hex(&opened), PLAINTEXT);
    }

    #[test]
    fn the_core_seal_opens_with_the_same_info_and_refuses_another() {
        let secret = [0x42u8; 32];
        let public = super::super::ed25519::x25519_public_key(&secret).unwrap();
        let mut random = FixedRandom::new(&[0x17u8; 32]);
        let sealed = hpke_seal(&public, b"info", b"plaintext", &mut random).unwrap();
        assert_eq!(hpke_open(&secret, b"info", &sealed).unwrap(), b"plaintext");
        assert_eq!(
            hpke_open(&secret, b"other", &sealed).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        let other = [0x43u8; 32];
        assert_eq!(
            hpke_open(&other, b"info", &sealed).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn a_flipped_byte_fails_to_open() {
        let secret = [0x42u8; 32];
        let public = super::super::ed25519::x25519_public_key(&secret).unwrap();
        let mut random = FixedRandom::new(&[0x17u8; 32]);
        let mut sealed = hpke_seal(&public, b"info", b"plaintext", &mut random).unwrap();
        *sealed.last_mut().unwrap() ^= 1;
        assert_eq!(
            hpke_open(&secret, b"info", &sealed).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn refuses_bad_lengths_an_unknown_suite_and_a_short_value() {
        let mut random = FixedRandom::new(&[0x17u8; 32]);
        assert_eq!(
            hpke_seal(&[0u8; 31], b"", b"", &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            hpke_open(&[0u8; 31], b"", &[1u8; 49]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            hpke_open(&[0x42u8; 32], b"", &[1u8; 48]).unwrap_err().code,
            SyncErrorCode::CiphertextTooShort
        );
        let mut unknown = vec![2u8];
        unknown.extend_from_slice(&[0u8; 48]);
        assert_eq!(
            hpke_open(&[0x42u8; 32], b"", &unknown).unwrap_err().code,
            SyncErrorCode::UnsupportedSuite
        );
    }

    #[test]
    fn seal_draws_a_short_random_source_as_random_length() {
        let mut short = FixedRandom::new(&[0u8; 8]);
        let public = super::super::ed25519::x25519_public_key(&[0x42u8; 32]).unwrap();
        assert_eq!(
            hpke_seal(&public, b"", b"", &mut short).unwrap_err().code,
            SyncErrorCode::RandomLength
        );
    }

    #[test]
    fn refuses_a_low_order_recipient_public_key() {
        let mut random = FixedRandom::new(&[0x17u8; 32]);
        assert_eq!(
            hpke_seal(&[0u8; 32], b"", b"", &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert!(is_low_order(&[0u8; 32]));
        assert!(is_low_order(&[0u8; 31]));
        assert!(!is_low_order(&hex(PK_RM)));
    }

    #[test]
    fn one_shot_serves_its_block_once_and_records_any_other_request() {
        let mut once = OneShot::new(vec![5u8; 32]);
        let mut block = [0u8; 32];
        once.fill_bytes(&mut block);
        assert_eq!(block, [5u8; 32]);
        assert!(!once.overrun());
        let mut again = [0u8; 32];
        once.fill_bytes(&mut again);
        assert!(once.overrun());
        assert_eq!(again, [0u8; 32]);
        let mut wrong_size = OneShot::new(vec![5u8; 32]);
        let mut small = [9u8; 16];
        wrong_size.fill_bytes(&mut small);
        assert!(wrong_size.overrun());
        assert_eq!(small, [0u8; 16]);
        assert!(
            OneShot::new(vec![1u8; 32])
                .try_fill_bytes(&mut [0u8; 4])
                .is_ok()
        );
        // Only the 32-byte block is served; a word-sized request is an overrun, answered with zeros.
        let mut words = OneShot::new(vec![1u8; 32]);
        assert_eq!(words.next_u32(), 0);
        assert!(words.overrun());
        let mut longs = OneShot::new(vec![2u8; 32]);
        assert_eq!(longs.next_u64(), 0);
        assert!(longs.overrun());
    }
}
