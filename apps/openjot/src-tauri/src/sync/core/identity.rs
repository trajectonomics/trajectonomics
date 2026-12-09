//! The account root key (ARK) and the identity keys (ported from
//! `packages/sync-core/src/identity.ts`; ADR 0003, decisions 1 and 5). The ARK is 32 random bytes
//! made on the first device. The identity keys are an X25519 pair to receive and an Ed25519 pair to
//! sign, and their private halves are stored encrypted under the ARK.

use zeroize::Zeroizing;

use super::bytes::{Random, concat, draw_bytes, expect_length, from_lower_hex, to_hex, utf8};
use super::ed25519::{ed25519_public_key, x25519_public_key};
use super::errors::SyncError;
use super::labels::IDENTITY;
use super::suite::{ED25519_SEED_BYTES, X25519_BYTES, open, seal};

/// The length of the account root key.
pub const ARK_BYTES: usize = 32;

/// The identity keys. Their public halves are how other people share with the account.
#[derive(Clone, Debug)]
pub struct Identity {
    pub x25519_private: Zeroizing<Vec<u8>>,
    pub x25519_public: Vec<u8>,
    pub ed25519_seed: Zeroizing<Vec<u8>>,
    pub ed25519_public: Vec<u8>,
}

/// Makes a fresh account root key from 32 random bytes.
pub fn make_account_root_key(random: &mut dyn Random) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    Ok(Zeroizing::new(draw_bytes(random, ARK_BYTES)?))
}

/// Makes a fresh identity from 32 random bytes per private key.
pub fn make_identity(random: &mut dyn Random) -> Result<Identity, SyncError> {
    let x25519_private = Zeroizing::new(draw_bytes(random, X25519_BYTES)?);
    let ed25519_seed = Zeroizing::new(draw_bytes(random, ED25519_SEED_BYTES)?);
    Ok(Identity {
        x25519_public: x25519_public_key(&x25519_private)?,
        ed25519_public: ed25519_public_key(&ed25519_seed)?,
        x25519_private,
        ed25519_seed,
    })
}

/// Encrypts the identity's private keys under the ARK, with the identity label as AAD. The result
/// is the hexadecimal of `suite ‖ nonce ‖ ciphertext`.
pub fn seal_identity(
    ark: &[u8],
    identity: &Identity,
    random: &mut dyn Random,
) -> Result<String, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    let plaintext = Zeroizing::new(concat(&[&identity.x25519_private, &identity.ed25519_seed]));
    let sealed = seal(ark, &plaintext, &utf8(IDENTITY), random)?;
    Ok(to_hex(&sealed))
}

/// Opens the identity's private keys under the ARK and derives their public halves.
pub fn open_identity(ark: &[u8], encrypted_identity: &str) -> Result<Identity, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    let sealed = from_lower_hex(encrypted_identity)?;
    let plaintext = Zeroizing::new(open(ark, &sealed, &utf8(IDENTITY))?);
    let plaintext = expect_length(
        "identity keys",
        &plaintext,
        X25519_BYTES + ED25519_SEED_BYTES,
    )?;
    let (x25519_private, ed25519_seed) = plaintext.split_at(X25519_BYTES);
    Ok(Identity {
        x25519_public: x25519_public_key(x25519_private)?,
        ed25519_public: ed25519_public_key(ed25519_seed)?,
        x25519_private: Zeroizing::new(x25519_private.to_vec()),
        ed25519_seed: Zeroizing::new(ed25519_seed.to_vec()),
    })
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::super::errors::SyncErrorCode;
    use super::*;

    #[test]
    fn the_root_key_is_32_bytes_and_an_identity_has_public_halves_from_its_private_halves() {
        let mut random = FixedRandom::new(&[0x41u8; 96]);
        assert_eq!(make_account_root_key(&mut random).unwrap().len(), ARK_BYTES);
        let identity = make_identity(&mut random).unwrap();
        assert_eq!(identity.x25519_private.len(), 32);
        assert_eq!(
            identity.x25519_public,
            x25519_public_key(&identity.x25519_private).unwrap()
        );
        assert_eq!(
            identity.ed25519_public,
            ed25519_public_key(&identity.ed25519_seed).unwrap()
        );
        assert_eq!(random.remaining(), 0);
    }

    #[test]
    fn the_identity_opens_under_the_ark_and_refuses_a_wrong_ark_a_bad_length_and_a_bad_payload() {
        let ark = [0x51u8; 32];
        let mut random = FixedRandom::new(&[0x52u8; 200]);
        let identity = make_identity(&mut random).unwrap();
        let sealed = seal_identity(&ark, &identity, &mut random).unwrap();
        let opened = open_identity(&ark, &sealed).unwrap();
        assert_eq!(opened.x25519_private, identity.x25519_private);
        assert_eq!(opened.ed25519_public, identity.ed25519_public);
        assert_eq!(
            open_identity(&[0x53u8; 32], &sealed).unwrap_err().code,
            SyncErrorCode::AuthenticationFailed
        );
        // Hex from a relay is lowercase only (root ADR 0011, decision 4): the same bytes in uppercase are refused.
        assert_eq!(
            open_identity(&ark, &sealed.to_uppercase()).unwrap_err().code,
            SyncErrorCode::BadCharacter
        );
        assert_eq!(
            open_identity(&[0x51u8; 31], &sealed).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            open_identity(&ark, "zz").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        let mut short_payload = FixedRandom::new(&[0x52u8; 24]);
        let short = seal(&ark, &[0u8; 10], &utf8(IDENTITY), &mut short_payload).unwrap();
        assert_eq!(
            open_identity(&ark, &to_hex(&short)).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn sealing_refuses_an_ark_of_the_wrong_length_and_a_short_random_source() {
        let mut random = FixedRandom::new(&[0x52u8; 200]);
        let identity = make_identity(&mut random).unwrap();
        assert_eq!(
            seal_identity(&[0u8; 31], &identity, &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        let mut short = FixedRandom::new(&[0u8; 4]);
        assert_eq!(
            make_identity(&mut short).unwrap_err().code,
            SyncErrorCode::RandomLength
        );
        assert_eq!(
            make_account_root_key(&mut FixedRandom::new(&[0u8; 4]))
                .unwrap_err()
                .code,
            SyncErrorCode::RandomLength
        );
    }
}
