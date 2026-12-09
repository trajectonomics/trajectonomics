//! The secrets in memory, and the keystore blob's format (`docs/sync-adapter.md`, "Keys"). The blob holds what SQLite
//! must not: the account root key (ARK) and the relay's token. The app seals it in the platform's key store (PR 6), and
//! hands it back to `sync_unlock` at every start. Its text is base64url, and every secret in it is `Zeroizing`.

use serde::{Deserialize, Deserializer};
use zeroize::Zeroizing;

use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::from_hex;
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::identity::Identity;
use crate::sync::engine::keyring::EpochKeys;
use crate::sync::engine::{EngineState, Keyring};

/// The blob's version. A blob of another version is not read.
pub const BLOB_VERSION: i64 = 1;
const ARK_BYTES: usize = 32;
/// The fixed code a blob or a stored key that cannot be read gives.
pub const KEYS_UNREADABLE: &str = "keys-unreadable";

/// The secrets the keystore holds for one phone.
pub struct Blob {
    /// The account root key, which opens the stored key bundle.
    pub ark: Zeroizing<Vec<u8>>,
    /// The relay's bearer token, when the relay asks for one.
    pub token: Option<Zeroizing<String>>,
    /// This phone's device id. A copy restored from another phone holds a different one in its database.
    pub device_id: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BlobWire {
    v: i64,
    #[serde(deserialize_with = "secret_text")]
    ark: Zeroizing<String>,
    #[serde(default, deserialize_with = "optional_secret_text")]
    token: Option<Zeroizing<String>>,
    device_id: String,
}

/// A secret's text, wrapped as it is read: `Zeroizing` has no `Deserialize` of its own without zeroize's `serde` feature,
/// which the crate does not enable. The plain `String` exists only inside this call.
fn secret_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Zeroizing<String>, D::Error> {
    String::deserialize(deserializer).map(Zeroizing::new)
}

/// [`secret_text`] for a field that may be `null`.
fn optional_secret_text<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Zeroizing<String>>, D::Error> {
    Option::<String>::deserialize(deserializer).map(|text| text.map(Zeroizing::new))
}

impl Blob {
    /// The blob as base64url text: its JSON `{"v", "ark", "token", "device_id"}`.
    pub fn to_text(&self) -> Zeroizing<String> {
        let ark = Zeroizing::new(to_base64url(&self.ark));
        let token = match &self.token {
            Some(token) => Zeroizing::new(
                serde_json::to_string(token.as_str()).unwrap_or_else(|_| "null".to_string()),
            ),
            None => Zeroizing::new("null".to_string()),
        };
        let json = Zeroizing::new(format!(
            "{{\"v\":{BLOB_VERSION},\"ark\":\"{}\",\"token\":{},\"device_id\":\"{}\"}}",
            ark.as_str(),
            token.as_str(),
            self.device_id
        ));
        Zeroizing::new(to_base64url(json.as_bytes()))
    }

    /// Reads a blob's text. Anything that is not a blob of this version, with a 32-byte ARK and a device id of 16
    /// lowercase hex digits, is `keys-unreadable`.
    pub fn from_text(text: &str) -> Result<Self, &'static str> {
        let bytes = Zeroizing::new(from_base64url(text).ok_or(KEYS_UNREADABLE)?);
        let wire: BlobWire = serde_json::from_slice(&bytes).map_err(|_| KEYS_UNREADABLE)?;
        if wire.v != BLOB_VERSION || !is_device_id(&wire.device_id) {
            return Err(KEYS_UNREADABLE);
        }
        let ark = from_base64url(&wire.ark)
            .filter(|ark| ark.len() == ARK_BYTES)
            .ok_or(KEYS_UNREADABLE)?;
        Ok(Blob {
            ark: Zeroizing::new(ark),
            token: wire.token.filter(|token| !token.is_empty()),
            device_id: wire.device_id,
        })
    }
}

/// True for a device id: 8 random bytes as 16 lowercase hex digits.
pub fn is_device_id(text: &str) -> bool {
    text.len() == 16
        && text
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

/// The account identity a keyring holds, rebuilt for the sharing operations that take one (`share::create_space`,
/// `share::accept`): the X25519 private key and the identity's public halves and signing seed, which the keyring
/// already keeps. `None` when the keyring holds no identity (a keyring made only to open envelopes).
pub fn identity_of(keyring: &Keyring) -> Option<Identity> {
    let (x25519_public, ed25519_public) = keyring.identity_public()?;
    Some(Identity {
        x25519_private: Zeroizing::new(keyring.x25519_private().to_vec()),
        x25519_public: x25519_public.to_vec(),
        ed25519_seed: Zeroizing::new(keyring.signing_seed()?.to_vec()),
        ed25519_public: ed25519_public.to_vec(),
    })
}

/// Rebuilds the keyring of a phone whose state was saved: the identity's keys, and each epoch's keys, opened from the
/// envelope the state keeps for it against the commitment the log signed. Nothing else is stored, so nothing else is read.
pub fn rebuild_keyring(identity: &Identity, state: &EngineState) -> Result<Keyring, &'static str> {
    let mut keyring = Keyring::of_identity(identity);
    let space = state.space_bytes();
    for (epoch, text) in &state.envelopes {
        let sealed = from_base64url(text).ok_or(KEYS_UNREADABLE)?;
        let commitment = state
            .log_state
            .commitments
            .iter()
            .find(|item| item.epoch == *epoch)
            .ok_or(KEYS_UNREADABLE)?;
        let expected = from_hex(&commitment.key_commit).map_err(|_| KEYS_UNREADABLE)?;
        let opened = open_envelope(
            identity.x25519_private.as_slice(),
            &state.me,
            &space,
            *epoch,
            &sealed,
            &expected,
        )
        .map_err(|_| KEYS_UNREADABLE)?;
        keyring.set_epoch(
            *epoch,
            EpochKeys {
                space_key: opened.space_key,
                index_key: opened.index_key,
            },
        );
    }
    Ok(keyring)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_blob_round_trips_through_its_text_and_keeps_its_token_and_device() {
        let blob = Blob {
            ark: Zeroizing::new(vec![7u8; 32]),
            token: Some(Zeroizing::new("tok_relay".to_string())),
            device_id: "0123456789abcdef".to_string(),
        };
        let text = blob.to_text();
        let back = Blob::from_text(&text).unwrap();
        assert_eq!(back.ark.as_slice(), &[7u8; 32][..]);
        assert_eq!(back.token.as_deref().map(String::as_str), Some("tok_relay"));
        assert_eq!(back.device_id, "0123456789abcdef");
    }

    #[test]
    fn a_blob_without_a_token_reads_back_without_one() {
        let blob = Blob {
            ark: Zeroizing::new(vec![1u8; 32]),
            token: None,
            device_id: "fedcba9876543210".to_string(),
        };
        assert!(Blob::from_text(&blob.to_text()).unwrap().token.is_none());
    }

    #[test]
    fn a_blob_that_is_not_a_blob_of_this_version_is_refused_with_a_fixed_code() {
        assert_eq!(Blob::from_text("!!!").err(), Some(KEYS_UNREADABLE));
        let wrong_version =
            to_base64url(br#"{"v":2,"ark":"AAAA","token":null,"device_id":"0123456789abcdef"}"#);
        assert_eq!(Blob::from_text(&wrong_version).err(), Some(KEYS_UNREADABLE));
        let short_ark =
            to_base64url(br#"{"v":1,"ark":"AAAA","token":null,"device_id":"0123456789abcdef"}"#);
        assert_eq!(Blob::from_text(&short_ark).err(), Some(KEYS_UNREADABLE));
    }

    #[test]
    fn a_device_id_is_sixteen_lowercase_hex_digits() {
        assert!(is_device_id("0123456789abcdef"));
        assert!(!is_device_id("0123456789ABCDEF"));
        assert!(!is_device_id("0123"));
    }
}
