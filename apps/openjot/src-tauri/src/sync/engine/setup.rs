//! The setup operations (OpenJot ADR 0024, decision 7; root ADR 0003, decisions 5, 6 and 9; root ADR 0008,
//! decision 6; openretire ADR 0095 §2). They are pure: randomness comes from `env`, and nothing leaves except
//! as the values the caller stores or sends. [`turn_on`] makes an account's keys and its personal space, and
//! [`resume_turn_on`] makes them again when the keys reached the relay and the space did not.
//! [`unlock_with_password`] and [`unlock_with_recovery`] open a key bundle a device fetched, and [`join`]
//! brings a phone into a space that already exists. The password policy (length, zxcvbn) is not checked here:
//! the adapter checks it before it calls [`turn_on`].
//!
//! A new wrap is opened before it is returned, and a key that does not open is never returned (root ADR 0008,
//! decision 6). A failure is a fixed code with no data, a [`SetupError`].

use std::collections::BTreeMap;
use std::fmt;

use serde_json::Value;
use zeroize::Zeroizing;

use super::Env;
use super::convert::to_serde;
use super::keyring::{EpochKeys, Keyring};
use super::state::{BundleState, EngineState, StateParts};
use super::steps::keep_verified_envelopes;
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::{BundleExpectation, KeyBundle, sign_key_bundle, verify_key_bundle};
use crate::sync::core::bytes::{Random, draw_bytes, equal_bytes, from_hex, to_hex};
use crate::sync::core::clock::{ParsedClock, format_clock};
use crate::sync::core::envelope::{key_commit, open_envelope, seal_envelope};
use crate::sync::core::errors::{SyncError, SyncErrorCode};
use crate::sync::core::identity::{
    Identity, make_account_root_key, make_identity, open_identity, seal_identity,
};
use crate::sync::core::jcs::{JsonObject, JsonValue, object};
use crate::sync::core::log_entry::{
    GENESIS_PREV_HASH, LogEntry, UnsignedEntry, sign_entry, unsigned_json,
};
use crate::sync::core::log_envelopes::{Envelope, envelopes_hash};
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::log_state::PublicKeys;
use crate::sync::core::password_wrap::{unwrap_ark_with_password, wrap_ark_with_password};
use crate::sync::core::record::SPACE_ID_BYTES;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::recovery_key::{decode_recovery_key, encode_recovery_key};
use crate::sync::core::wraps::{Wrap, unwrap_ark_with_recovery_key, wrap_ark_with_recovery_key};

/// The version of a new account's first bundle (ADR 0003, decision 5).
const FIRST_VERSION: i64 = 1;
/// The first epoch of a space (ADR 0004, decision 2).
const FIRST_EPOCH: i64 = 1;
const KEY_BYTES: usize = 32;
/// The recovery key is 32 random bytes, written as 56 characters (ADR 0003, decision 6).
const RECOVERY_KEY_BYTES: usize = 32;
/// The device id: 8 random bytes, which the clock carries as its device part.
const DEVICE_BYTES: usize = 8;

const WRAP_SELF_CHECK: &str = "wrap-self-check-failed";
const PASSWORD_WRONG: &str = "password-wrong";
const RECOVERY_WRONG: &str = "recovery-wrong";
const KEYS_CORRUPT: &str = "keys-corrupt";
const BAD_LOG: &str = "bad-log";
const SPACE_NOT_YOURS: &str = "space-not-yours";
const UNKNOWN_EPOCH: &str = "unknown-epoch";
const ENVELOPE_NOT_FOR_ACCOUNT: &str = "envelope-not-for-account";
const BAD_STATE: &str = "bad-state";

/// Why a setup operation stopped: a fixed code with no data, as `Output::Problem` names one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SetupError {
    pub code: &'static str,
}

/// The result of a setup operation.
pub type SetupResult<T> = Result<T, SetupError>;

/// What turning Sync on makes (ADR 0024, decision 7). The adapter stores the ARK in the platform's key store,
/// shows the recovery key once, sends the bundle to `PUT /v1/me/keys` and the space to `POST /v1/spaces`, and
/// keeps the state and the keyring.
pub struct TurnOn {
    /// The account root key. It never leaves the device in the clear.
    pub ark: Zeroizing<Vec<u8>>,
    /// The recovery key as the person writes it down: 14 groups of four Crockford characters. It is wiped when the
    /// value is dropped, like the other secrets here.
    pub recovery_key: Zeroizing<String>,
    /// The signed key bundle, the body of `PUT /v1/me/keys`.
    pub bundle: Value,
    /// The body of `POST /v1/spaces`: the signed genesis entry and its envelopes.
    pub space: Value,
    /// The device's state, with the space's log and no records yet. `first_pull` is false, since the device
    /// creates the space.
    pub state: EngineState,
    /// The device's keys: the identity and epoch 1's keys.
    pub keyring: Keyring,
}

/// An opened key bundle: the account root key, the identity keys inside it, and the version of the bundle. Its
/// `Debug` prints no key.
pub struct Unlocked {
    pub ark: Zeroizing<Vec<u8>>,
    pub identity: Identity,
    pub bundle_version: i64,
}

impl fmt::Debug for Unlocked {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Unlocked")
            .field("bundle_version", &self.bundle_version)
            .finish_non_exhaustive()
    }
}

/// A phone joined to an existing space: its state and its keyring.
pub struct Joined {
    pub state: EngineState,
    pub keyring: Keyring,
}

/// Turns Sync on for an account (ADR 0024, decision 7). It makes the account root key, the identity keys, the
/// version-1 bundle with a password wrap and a recovery wrap, the recovery key, a random space id, epoch 1's
/// space key and index key, the signed genesis entry with the key commitment, and the envelope that seals
/// epoch 1 to the account. Before it returns, it opens each new wrap and the identity it seals, and checks the
/// bundle under the identity key (root ADR 0008, decision 6).
pub fn turn_on(account_id: &str, password: &str, env: &mut Env<'_>) -> SetupResult<TurnOn> {
    let random: &mut dyn Random = &mut *env.random;
    let ark = make_account_root_key(random).map_err(sync_problem)?;
    let identity = make_identity(random).map_err(sync_problem)?;
    build_turn_on(&ark, &identity, account_id, password, FIRST_VERSION, random)
}

/// Finishes a turn-on whose keys the relay took and whose space it did not (`docs/sync-adapter.md`, "A partial turn-on").
/// It reuses the account root key and the identity that `unlocked` opened, and makes a new recovery key (the first was never
/// shown to the person), a new space and its genesis, and a bundle one version newer than the one unlocked. The adapter puts
/// that bundle, then makes the space.
pub fn resume_turn_on(
    unlocked: &Unlocked,
    account_id: &str,
    password: &str,
    env: &mut Env<'_>,
) -> SetupResult<TurnOn> {
    let random: &mut dyn Random = &mut *env.random;
    build_turn_on(
        &unlocked.ark,
        &unlocked.identity,
        account_id,
        password,
        unlocked.bundle_version + 1,
        random,
    )
}

/// The keys, the bundle, the space and the state of a turn-on, from an account root key and an identity. [`turn_on`] and
/// [`resume_turn_on`] share it, so a new account and a resumed one have the same shapes. Every new wrap is opened before it
/// is returned.
fn build_turn_on(
    ark: &[u8],
    identity: &Identity,
    account_id: &str,
    password: &str,
    version: i64,
    random: &mut dyn Random,
) -> SetupResult<TurnOn> {
    let recovery_key =
        Zeroizing::new(draw_bytes(random, RECOVERY_KEY_BYTES).map_err(sync_problem)?);
    let password_wrap =
        wrap_ark_with_password(ark, password, account_id, None, random).map_err(sync_problem)?;
    let recovery_wrap =
        wrap_ark_with_recovery_key(ark, &recovery_key, random).map_err(sync_problem)?;
    let encrypted_identity = seal_identity(ark, identity, random).map_err(sync_problem)?;
    let bundle = KeyBundle {
        version,
        account_id: account_id.to_string(),
        x25519_public: to_hex(&identity.x25519_public),
        ed25519_public: to_hex(&identity.ed25519_public),
        encrypted_identity,
        wraps: vec![Wrap::Password(password_wrap), Wrap::Recovery(recovery_wrap)],
    };
    let signed = sign_key_bundle(&bundle, &identity.ed25519_seed).map_err(sync_problem)?;
    let recovery_text = encode_recovery_key(&recovery_key).map_err(sync_problem)?;
    check_new_wraps(
        &signed,
        ark,
        identity,
        password,
        account_id,
        &recovery_key,
        &recovery_text,
        version,
    )?;

    let space_id = draw_bytes(random, SPACE_ID_BYTES).map_err(sync_problem)?;
    let space_key = Zeroizing::new(draw_bytes(random, KEY_BYTES).map_err(sync_problem)?);
    let index_key = Zeroizing::new(draw_bytes(random, KEY_BYTES).map_err(sync_problem)?);
    let commit =
        key_commit(&space_id, FIRST_EPOCH, &space_key, &index_key).map_err(sync_problem)?;
    let sealed = seal_envelope(
        &identity.x25519_public,
        account_id,
        &space_id,
        FIRST_EPOCH,
        &space_key,
        &index_key,
        random,
    )
    .map_err(sync_problem)?;
    let envelopes = vec![Envelope {
        recipient: account_id.to_string(),
        epoch: FIRST_EPOCH,
        sealed,
    }];
    let genesis = sign_entry(
        UnsignedEntry {
            space_id: to_hex(&space_id),
            n: 0,
            prev_hash: GENESIS_PREV_HASH.to_string(),
            author: account_id.to_string(),
            kind: Kind::Genesis,
            body: genesis_body(account_id, identity),
            epoch: FIRST_EPOCH,
            key_commit: Some(to_hex(&commit)),
            envelopes_hash: Some(to_hex(&envelopes_hash(&envelopes).map_err(sync_problem)?)),
        },
        &identity.ed25519_seed,
    )
    .map_err(sync_problem)?;
    let device = device_id(random)?;
    let clock = format_clock(&ParsedClock {
        ms: 0,
        counter: 0,
        device: device.clone(),
    })
    .map_err(sync_problem)?;
    let space_body = object(vec![
        ("entry", entry_json(&genesis)),
        (
            "envelopes",
            JsonValue::Array(envelopes.iter().map(envelope_json).collect()),
        ),
    ]);

    let mut own = BTreeMap::new();
    own.insert(FIRST_EPOCH, to_base64url(&envelopes[0].sealed));
    let mut written = BTreeMap::new();
    written.insert(genesis.n, envelopes.clone());
    let state = EngineState::from_parts(StateParts {
        me: account_id.to_string(),
        space_id: to_hex(&space_id),
        // Held in the form a JSON round trip gives (keys sorted), so a saved state reads back equal.
        log: vec![from_serde(&to_serde(&entry_json(&genesis)))],
        remembered: None,
        records: Vec::new(),
        clock,
        highest_seq: 0,
        first_pull: false,
        bundle: Some(BundleState {
            account_id: account_id.to_string(),
            trusted_signing_key: identity.ed25519_public.clone(),
            last_seen_version: version,
        }),
        envelopes: own,
        written_envelopes: written,
        device_id: Some(device),
        ..StateParts::default()
    })
    .map_err(state_problem)?;

    let mut keyring = Keyring::of_identity(identity);
    keyring.set_epoch(
        FIRST_EPOCH,
        EpochKeys {
            space_key,
            index_key,
        },
    );
    Ok(TurnOn {
        ark: Zeroizing::new(ark.to_vec()),
        recovery_key: Zeroizing::new(recovery_text),
        bundle: to_serde(&signed),
        space: to_serde(&space_body),
        state,
        keyring,
    })
}

/// Opens a key bundle with the sync password, then verifies it under the identity it holds. A new phone has no
/// earlier bundle to compare with, so the bundle is trusted on first use, with the lowest version. The wrap is
/// opened with its clamped Argon2id parameters, never the unclamped function. A password that does not open the
/// wrap is `password-wrong`.
pub fn unlock_with_password(
    bundle_json: &str,
    password: &str,
    account_id: &str,
) -> SetupResult<Unlocked> {
    let bundle = parse_bundle(bundle_json)?;
    let wrap = wrap_json(&bundle, "password").ok_or(SetupError { code: KEYS_CORRUPT })?;
    let ark = unwrap_ark_with_password(wrap, password, account_id).map_err(|error| SetupError {
        code: match error.code {
            SyncErrorCode::AuthenticationFailed => PASSWORD_WRONG,
            _ => KEYS_CORRUPT,
        },
    })?;
    open_and_trust(&bundle, ark, account_id)
}

/// Opens a key bundle with the recovery key the person wrote down, then verifies it as
/// [`unlock_with_password`] does. Text that is not a recovery key, and a key that does not open, are both
/// `recovery-wrong`.
pub fn unlock_with_recovery(
    bundle_json: &str,
    recovery_text: &str,
    account_id: &str,
) -> SetupResult<Unlocked> {
    let bundle = parse_bundle(bundle_json)?;
    let wrap = wrap_json(&bundle, "recovery").ok_or(SetupError { code: KEYS_CORRUPT })?;
    let recovery_key = decode_recovery_key(recovery_text).map_err(|_| SetupError {
        code: RECOVERY_WRONG,
    })?;
    let ark = unwrap_ark_with_recovery_key(wrap, &recovery_key).map_err(|error| SetupError {
        code: match error.code {
            SyncErrorCode::AuthenticationFailed => RECOVERY_WRONG,
            _ => KEYS_CORRUPT,
        },
    })?;
    open_and_trust(&bundle, ark, account_id)
}

/// Opens a key bundle with the account root key the keystore holds, then verifies it as [`unlock_with_password`] does.
/// This is how a phone that already has Sync opens its keys at start (`docs/sync-adapter.md`, "Keys"): the password and the
/// recovery key are not asked again. An ARK that does not open the bundle is `keys-corrupt`.
pub fn unlock_with_ark(bundle_json: &str, ark: &[u8], account_id: &str) -> SetupResult<Unlocked> {
    let bundle = parse_bundle(bundle_json)?;
    open_and_trust(&bundle, Zeroizing::new(ark.to_vec()), account_id)
}

/// Brings a phone into a space that already exists, using the identity it unlocked (ADR 0024, decision 7). The
/// log is replayed. The space must be this account's own: its owner is the account, and its one member is the
/// account under the unlocked identity's keys (rule 1), so a log a relay substitutes is `space-not-yours`. Each
/// envelope addressed to the account is opened against its epoch's commitment, and the keys it holds go into the
/// keyring. The phone gets its own device id from `env`, and its first pull is marked as one, so it holds nothing
/// back.
pub fn join(
    unlocked: &Unlocked,
    account_id: &str,
    log: &[JsonValue],
    envelopes: &[Envelope],
    env: &mut Env<'_>,
) -> SetupResult<Joined> {
    let space_id = log
        .first()
        .and_then(|entry| text_member(entry, "space_id"))
        .ok_or(SetupError { code: BAD_LOG })?
        .to_string();
    let space = from_hex(&space_id).map_err(|_| SetupError { code: BAD_LOG })?;
    if space.len() != SPACE_ID_BYTES {
        return Err(SetupError { code: BAD_LOG });
    }
    let replayed = replay_log(
        log,
        &ReplayOptions {
            space_id: space_id.clone(),
            remembered: None,
        },
    )
    .map_err(|_| SetupError { code: BAD_LOG })?;
    let ours = PublicKeys {
        x25519: to_hex(&unlocked.identity.x25519_public),
        ed25519: to_hex(&unlocked.identity.ed25519_public),
    };
    let own = replayed.owner == account_id
        && !replayed.members.is_empty()
        && replayed
            .members
            .iter()
            .all(|member| member.account_id == account_id && member.public_keys == ours);
    if !own {
        return Err(SetupError {
            code: SPACE_NOT_YOURS,
        });
    }
    let mut keyring = Keyring::of_identity(&unlocked.identity);
    let mut own = BTreeMap::new();
    for envelope in envelopes {
        if envelope.recipient != account_id {
            return Err(SetupError {
                code: ENVELOPE_NOT_FOR_ACCOUNT,
            });
        }
        let commitment = replayed
            .commitments
            .iter()
            .find(|item| item.epoch == envelope.epoch)
            .ok_or(SetupError {
                code: UNKNOWN_EPOCH,
            })?;
        let expected = from_hex(&commitment.key_commit).map_err(sync_problem)?;
        let opened = open_envelope(
            unlocked.identity.x25519_private.as_slice(),
            account_id,
            &space,
            envelope.epoch,
            &envelope.sealed,
            &expected,
        )
        .map_err(sync_problem)?;
        keyring.set_epoch(
            envelope.epoch,
            EpochKeys {
                space_key: opened.space_key,
                index_key: opened.index_key,
            },
        );
        own.insert(envelope.epoch, to_base64url(&envelope.sealed));
    }
    let device = device_id(&mut *env.random)?;
    let clock = format_clock(&ParsedClock {
        ms: 0,
        counter: 0,
        device: device.clone(),
    })
    .map_err(sync_problem)?;
    let mut state = EngineState::from_parts(StateParts {
        me: account_id.to_string(),
        space_id,
        log: log.to_vec(),
        remembered: None,
        records: Vec::new(),
        clock,
        highest_seq: 0,
        first_pull: true,
        bundle: Some(BundleState {
            account_id: account_id.to_string(),
            trusted_signing_key: unlocked.identity.ed25519_public.clone(),
            last_seen_version: unlocked.bundle_version,
        }),
        envelopes: own,
        device_id: Some(device),
        ..StateParts::default()
    })
    .map_err(state_problem)?;
    // An entry whose envelope is the one this account holds for its epoch keeps that envelope, so the phone can append
    // it again after a relay restore (F3a).
    keep_verified_envelopes(&mut state);
    Ok(Joined { state, keyring })
}

/// Opens the identity inside an unlocked ARK and verifies the bundle under the key the identity holds (ADR 0095
/// §2, "trust on join"). The bundle's X25519 key must be the one the identity holds too.
fn open_and_trust(
    bundle: &JsonValue,
    ark: Zeroizing<Vec<u8>>,
    account_id: &str,
) -> SetupResult<Unlocked> {
    let corrupt = SetupError { code: KEYS_CORRUPT };
    let encrypted = text_member(bundle, "encryptedIdentity").ok_or(corrupt)?;
    let identity = open_identity(&ark, encrypted).map_err(|_| corrupt)?;
    let x25519 = bundle
        .get("publicKeys")
        .and_then(|keys| text_member(keys, "x25519"))
        .ok_or(corrupt)?;
    if x25519 != to_hex(&identity.x25519_public) {
        return Err(corrupt);
    }
    let version = match bundle.get("version") {
        Some(JsonValue::Int(version)) => *version,
        _ => return Err(corrupt),
    };
    let verifies = verify_key_bundle(
        bundle,
        &BundleExpectation {
            trusted_signing_key: &identity.ed25519_public,
            account_id,
            last_seen_version: 0,
        },
    )
    .map_err(|_| corrupt)?;
    if !verifies {
        return Err(corrupt);
    }
    Ok(Unlocked {
        ark,
        identity,
        bundle_version: version,
    })
}

/// Opens what a new bundle carries, as the relay will serve it, and checks each part against the values it was
/// made from (root ADR 0008, decision 6): the password wrap and the recovery wrap each give back the ARK, the
/// sealed identity opens under it to the identity, the recovery text is the recovery key, and the bundle verifies
/// under the identity's key. Any mismatch is `wrap-self-check-failed`.
fn check_new_wraps(
    signed: &JsonValue,
    ark: &[u8],
    identity: &Identity,
    password: &str,
    account_id: &str,
    recovery_key: &[u8],
    recovery_text: &str,
    version: i64,
) -> SetupResult<()> {
    let failed = SetupError {
        code: WRAP_SELF_CHECK,
    };
    let password_wrap = wrap_json(signed, "password").ok_or(failed)?;
    let recovery_wrap = wrap_json(signed, "recovery").ok_or(failed)?;
    let via_password =
        unwrap_ark_with_password(password_wrap, password, account_id).map_err(|_| failed)?;
    let via_recovery =
        unwrap_ark_with_recovery_key(recovery_wrap, recovery_key).map_err(|_| failed)?;
    let encrypted = text_member(signed, "encryptedIdentity").ok_or(failed)?;
    let opened = open_identity(ark, encrypted).map_err(|_| failed)?;
    let typed = decode_recovery_key(recovery_text).map_err(|_| failed)?;
    let holds = equal_bytes(&via_password, ark)
        && equal_bytes(&via_recovery, ark)
        && equal_bytes(&typed, recovery_key)
        && equal_bytes(
            opened.x25519_private.as_slice(),
            identity.x25519_private.as_slice(),
        )
        && equal_bytes(
            opened.ed25519_seed.as_slice(),
            identity.ed25519_seed.as_slice(),
        );
    if !holds {
        return Err(failed);
    }
    let verifies = verify_key_bundle(
        signed,
        &BundleExpectation {
            trusted_signing_key: &identity.ed25519_public,
            account_id,
            last_seen_version: version,
        },
    )
    .map_err(|_| failed)?;
    if verifies { Ok(()) } else { Err(failed) }
}

/// The wrap of one kind in a bundle, as JSON, or `None` when the bundle holds none.
fn wrap_json<'a>(bundle: &'a JsonValue, kind: &str) -> Option<&'a JsonValue> {
    let JsonValue::Array(wraps) = bundle.get("wraps")? else {
        return None;
    };
    wraps
        .iter()
        .find(|wrap| wrap.get("kind") == Some(&JsonValue::Str(kind.to_string())))
}

/// A string member of a JSON object, or `None` when it is missing or not text.
fn text_member<'a>(value: &'a JsonValue, name: &str) -> Option<&'a str> {
    match value.get(name)? {
        JsonValue::Str(text) => Some(text.as_str()),
        _ => None,
    }
}

/// A bundle as the relay serves it, parsed into the JSON the engine verifies. Text that is not JSON is a bundle
/// that cannot be used.
fn parse_bundle(text: &str) -> SetupResult<JsonValue> {
    let value: Value = serde_json::from_str(text).map_err(|_| SetupError { code: KEYS_CORRUPT })?;
    Ok(from_serde(&value))
}

/// The genesis entry's body: the account and its two public identity keys (ADR 0004, decision 2).
fn genesis_body(account_id: &str, identity: &Identity) -> JsonObject {
    vec![
        (
            "account_id".to_string(),
            JsonValue::Str(account_id.to_string()),
        ),
        (
            "public_keys".to_string(),
            object(vec![
                ("x25519", JsonValue::Str(to_hex(&identity.x25519_public))),
                ("ed25519", JsonValue::Str(to_hex(&identity.ed25519_public))),
            ]),
        ),
    ]
}

/// A signed membership entry as the relay sends and receives it: its fields and its hex signature.
pub fn entry_json(entry: &LogEntry) -> JsonValue {
    let mut members = match unsigned_json(&entry.unsigned) {
        JsonValue::Object(members) => members,
        _ => Vec::new(),
    };
    members.push((
        "signature".to_string(),
        JsonValue::Str(entry.signature.clone()),
    ));
    JsonValue::Object(members)
}

/// An envelope as `POST /v1/spaces` and the membership log send it: the recipient, the epoch, and the sealed
/// bytes in base64url.
fn envelope_json(envelope: &Envelope) -> JsonValue {
    object(vec![
        ("recipient", JsonValue::Str(envelope.recipient.clone())),
        ("epoch", JsonValue::Int(envelope.epoch)),
        ("sealed", JsonValue::Str(to_base64url(&envelope.sealed))),
    ])
}

/// A new device id: 8 random bytes as 16 lowercase hex digits, the device part of the device's clock.
fn device_id(random: &mut dyn Random) -> SetupResult<String> {
    Ok(to_hex(
        &draw_bytes(random, DEVICE_BYTES).map_err(sync_problem)?,
    ))
}

fn sync_problem(error: SyncError) -> SetupError {
    SetupError {
        code: error.code.as_str(),
    }
}

fn state_problem(_: String) -> SetupError {
    SetupError { code: BAD_STATE }
}
