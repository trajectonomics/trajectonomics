//! The device's secret keys (OpenJot ADR 0024, decision 1): the account's identity keys, which sign this
//! device's changes and open its envelopes, and for each epoch it has opened, the space key and the index
//! key. Every secret byte is in a `Zeroizing` buffer. The type has no `Serialize` and a `Debug` that prints
//! no key, so no state, log line or output can carry one by accident. Only the harness and the tests read
//! or write its JSON form, behind `sync-harness`.

use std::collections::BTreeMap;
use std::fmt;

use zeroize::Zeroizing;

use crate::sync::core::identity::Identity;

/// One epoch's keys: the space key and the index key, opened from the epoch's envelope.
pub struct EpochKeys {
    pub space_key: Zeroizing<Vec<u8>>,
    pub index_key: Zeroizing<Vec<u8>>,
}

/// The account's identity keys as the engine uses them: the Ed25519 seed, which signs this device's changes,
/// and the public halves of both identity keys, which are not secret. It has no `Debug`, so the seed cannot
/// be printed.
pub struct IdentityKeys {
    pub ed25519_seed: Zeroizing<Vec<u8>>,
    pub ed25519_public: Vec<u8>,
    pub x25519_public: Vec<u8>,
}

/// The device's secrets. Kept beside the state, never inside it.
pub struct Keyring {
    x25519_private: Zeroizing<Vec<u8>>,
    identity: Option<IdentityKeys>,
    epochs: BTreeMap<i64, EpochKeys>,
}

impl Keyring {
    /// A keyring holding only the device's X25519 private key, before any envelope is opened and without
    /// the signing seed. A step that needs to sign refuses it (`not-set-up`).
    pub fn new(x25519_private: Vec<u8>) -> Self {
        Self {
            x25519_private: Zeroizing::new(x25519_private),
            identity: None,
            epochs: BTreeMap::new(),
        }
    }

    /// A keyring holding the account's identity: the X25519 private key, which opens envelopes addressed to
    /// the account, and the Ed25519 seed, which signs this device's changes. The identity is copied, so the
    /// caller keeps its own.
    pub fn of_identity(identity: &Identity) -> Self {
        Self {
            x25519_private: Zeroizing::new(identity.x25519_private.to_vec()),
            identity: Some(IdentityKeys {
                ed25519_seed: Zeroizing::new(identity.ed25519_seed.to_vec()),
                ed25519_public: identity.ed25519_public.clone(),
                x25519_public: identity.x25519_public.clone(),
            }),
            epochs: BTreeMap::new(),
        }
    }

    /// The device's X25519 private key, which opens an envelope addressed to the device.
    pub fn x25519_private(&self) -> &[u8] {
        self.x25519_private.as_slice()
    }

    /// The Ed25519 seed that signs this device's changes, when the keyring holds the identity.
    pub fn signing_seed(&self) -> Option<&[u8]> {
        self.identity
            .as_ref()
            .map(|keys| keys.ed25519_seed.as_slice())
    }

    /// The account's identity public keys, as (X25519, Ed25519), when the keyring holds the identity.
    pub fn identity_public(&self) -> Option<(&[u8], &[u8])> {
        self.identity.as_ref().map(|keys| {
            (
                keys.x25519_public.as_slice(),
                keys.ed25519_public.as_slice(),
            )
        })
    }

    /// The keys of `epoch`, when the device has opened them.
    pub fn epoch(&self, epoch: i64) -> Option<&EpochKeys> {
        self.epochs.get(&epoch)
    }

    /// Stores an epoch's keys, replacing any the device held for it.
    pub fn set_epoch(&mut self, epoch: i64, keys: EpochKeys) {
        self.epochs.insert(epoch, keys);
    }

    /// The epochs the device holds keys for, in ascending order.
    pub fn epochs(&self) -> Vec<i64> {
        self.epochs.keys().copied().collect()
    }
}

impl fmt::Debug for EpochKeys {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("EpochKeys").finish_non_exhaustive()
    }
}

impl fmt::Debug for Keyring {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Keyring")
            .field("epochs", &self.epochs())
            .finish_non_exhaustive()
    }
}

#[cfg(any(test, feature = "sync-harness"))]
mod json {
    use serde_json::{Value, json};
    use zeroize::Zeroizing;

    use super::{EpochKeys, IdentityKeys, Keyring};
    use crate::sync::core::bytes::{from_hex, to_hex};

    /// The keyring's JSON form, `{x25519, keys: [{epoch, spaceKey, indexKey}], identity?}`, the form a
    /// scenario's `start` already uses for its keys. `identity`, when present, holds `ed25519Seed`,
    /// `ed25519Public` and `x25519Public`. It carries secrets, so only the test and harness builds have it.
    impl Keyring {
        pub fn from_json(value: &Value) -> Result<Self, String> {
            let mut keyring = Keyring::new(hex_field(value, "x25519", 32)?);
            if let Some(identity) = value.get("identity").filter(|item| !item.is_null()) {
                keyring.identity = Some(IdentityKeys {
                    ed25519_seed: Zeroizing::new(hex_field(identity, "ed25519Seed", 32)?),
                    ed25519_public: hex_field(identity, "ed25519Public", 32)?,
                    x25519_public: hex_field(identity, "x25519Public", 32)?,
                });
            }
            let keys = value
                .get("keys")
                .and_then(Value::as_array)
                .ok_or_else(|| "the keyring's keys are not an array".to_string())?;
            for item in keys {
                let epoch = item
                    .get("epoch")
                    .and_then(Value::as_i64)
                    .ok_or_else(|| "a key's epoch is not a whole number".to_string())?;
                keyring.set_epoch(
                    epoch,
                    EpochKeys {
                        space_key: Zeroizing::new(hex_field(item, "spaceKey", 32)?),
                        index_key: Zeroizing::new(hex_field(item, "indexKey", 32)?),
                    },
                );
            }
            Ok(keyring)
        }

        pub fn to_json(&self) -> Value {
            let keys: Vec<Value> = self
                .epochs
                .iter()
                .map(|(epoch, keys)| {
                    json!({
                        "epoch": epoch,
                        "spaceKey": to_hex(&keys.space_key),
                        "indexKey": to_hex(&keys.index_key),
                    })
                })
                .collect();
            let mut value = json!({ "x25519": to_hex(&self.x25519_private), "keys": keys });
            if let Some(identity) = &self.identity {
                value["identity"] = json!({
                    "ed25519Seed": to_hex(&identity.ed25519_seed),
                    "ed25519Public": to_hex(&identity.ed25519_public),
                    "x25519Public": to_hex(&identity.x25519_public),
                });
            }
            value
        }
    }

    /// A hex field of exactly `length` bytes.
    fn hex_field(value: &Value, name: &str, length: usize) -> Result<Vec<u8>, String> {
        let text = value
            .get(name)
            .and_then(Value::as_str)
            .ok_or_else(|| format!("`{name}` is not hex text"))?;
        let bytes = from_hex(text).map_err(|error| format!("`{name}`: {}", error.message))?;
        if bytes.len() != length {
            return Err(format!("`{name}` is {} bytes, not {length}", bytes.len()));
        }
        Ok(bytes)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn a_keyring_round_trips_through_its_json_form_and_hides_its_keys_in_debug() {
            let value = json!({
                "x25519": "11".repeat(32),
                "keys": [{ "epoch": 1, "spaceKey": "22".repeat(32), "indexKey": "33".repeat(32) }],
            });
            let keyring = Keyring::from_json(&value).unwrap();
            assert_eq!(keyring.to_json(), value);
            assert_eq!(keyring.epochs(), vec![1]);
            assert!(keyring.signing_seed().is_none());
            let shown = format!("{keyring:?}");
            assert!(!shown.contains("22"), "{shown}");
            assert!(!shown.contains("11"), "{shown}");
        }

        #[test]
        fn an_identity_round_trips_through_the_json_form_and_is_never_printed() {
            let value = json!({
                "x25519": "11".repeat(32),
                "keys": [],
                "identity": {
                    "ed25519Seed": "44".repeat(32),
                    "ed25519Public": "55".repeat(32),
                    "x25519Public": "66".repeat(32),
                },
            });
            let keyring = Keyring::from_json(&value).unwrap();
            assert_eq!(keyring.to_json(), value);
            assert_eq!(keyring.signing_seed(), Some(vec![0x44u8; 32].as_slice()));
            let (x25519, ed25519) = keyring.identity_public().unwrap();
            assert_eq!(x25519, vec![0x66u8; 32].as_slice());
            assert_eq!(ed25519, vec![0x55u8; 32].as_slice());
            let shown = format!("{keyring:?}");
            assert!(!shown.contains("44"), "{shown}");
        }

        #[test]
        fn a_key_of_the_wrong_length_is_refused() {
            let short = json!({ "x25519": "11".repeat(31), "keys": [] });
            assert!(Keyring::from_json(&short).is_err());
            let not_hex = json!({ "x25519": "zz", "keys": [] });
            assert!(Keyring::from_json(&not_hex).is_err());
        }
    }
}
