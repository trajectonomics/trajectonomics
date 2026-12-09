//! Makes a space's first state (OpenJot ADR 0024, decision 7; root ADR 0004, decision 2): a random space id, epoch 1's
//! space key and index key, the signed genesis entry with the envelope that seals epoch 1 to the account, and the state
//! a device keeps for the space. An account's personal space ([`setup::turn_on`](super::super::setup::turn_on)) and every
//! household or summary space ([`create_space`](super::create_space::create_space)) are made here, so `turn_on` and
//! `create_space` share one code path. Its draws come in the order the vectors pin through `turn_on`.

use std::collections::BTreeMap;

use serde_json::Value;
use zeroize::Zeroizing;

use super::{ShareError, ShareResult, sync_failure};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::{Random, draw_bytes, to_hex};
use crate::sync::core::clock::{ParsedClock, format_clock};
use crate::sync::core::envelope::{key_commit, seal_envelope};
use crate::sync::core::identity::Identity;
use crate::sync::core::jcs::{JsonValue, object};
use crate::sync::core::log_entry::{GENESIS_PREV_HASH, LogEntry, UnsignedEntry, sign_entry};
use crate::sync::core::log_envelopes::{Envelope, envelopes_hash};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::record::SPACE_ID_BYTES;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::keyring::EpochKeys;
use crate::sync::engine::setup::{
    FIRST_EPOCH, KEY_BYTES, device_id, entry_json, envelope_json, genesis_body,
};
use crate::sync::engine::state::{EngineState, StateParts};

/// What a new space is made of: its id, its signed genesis entry, the body `POST /v1/spaces` sends, the state a device
/// keeps for it, and epoch 1's keys.
pub struct NewSpace {
    /// The space id: 16 random bytes, as 32 lowercase hex characters.
    pub space_id: String,
    /// The signed genesis entry, the first entry of the space's log.
    pub genesis: LogEntry,
    /// The body of `POST /v1/spaces`: the genesis entry and its envelopes.
    pub body: Value,
    /// The device's state for the space: the log of its genesis, no records, and `first_pull` false, since the device
    /// creates the space. Its `bundle` is left unset, because only an account's personal space keeps one.
    pub state: EngineState,
    /// Epoch 1's space key and index key.
    pub keys: EpochKeys,
}

/// Makes a space whose only member and owner is `account_id`, under its `identity` (`newSpace`). The draws come in a fixed
/// order: the space id (16 bytes), the space key and the index key (32 each), the envelope's randomness, then the device id
/// (8 bytes). A refusal of the random source is `random-length`.
pub fn new_space(
    account_id: &str,
    identity: &Identity,
    env: &mut Env<'_>,
) -> ShareResult<NewSpace> {
    let random: &mut dyn Random = &mut *env.random;
    let space_id = draw_bytes(random, SPACE_ID_BYTES).map_err(sync_failure)?;
    let space_key = Zeroizing::new(draw_bytes(random, KEY_BYTES).map_err(sync_failure)?);
    let index_key = Zeroizing::new(draw_bytes(random, KEY_BYTES).map_err(sync_failure)?);
    let commit =
        key_commit(&space_id, FIRST_EPOCH, &space_key, &index_key).map_err(sync_failure)?;
    let sealed = seal_envelope(
        &identity.x25519_public,
        account_id,
        &space_id,
        FIRST_EPOCH,
        &space_key,
        &index_key,
        random,
    )
    .map_err(sync_failure)?;
    let envelopes = vec![Envelope {
        recipient: account_id.to_string(),
        epoch: FIRST_EPOCH,
        sealed,
    }];
    let space_hex = to_hex(&space_id);
    let genesis = sign_entry(
        UnsignedEntry {
            space_id: space_hex.clone(),
            n: 0,
            prev_hash: GENESIS_PREV_HASH.to_string(),
            author: account_id.to_string(),
            kind: Kind::Genesis,
            body: genesis_body(account_id, identity),
            epoch: FIRST_EPOCH,
            key_commit: Some(to_hex(&commit)),
            envelopes_hash: Some(to_hex(&envelopes_hash(&envelopes).map_err(sync_failure)?)),
        },
        &identity.ed25519_seed,
    )
    .map_err(sync_failure)?;
    let device = device_id(random)?;
    let clock = format_clock(&ParsedClock {
        ms: 0,
        counter: 0,
        device: device.clone(),
    })
    .map_err(sync_failure)?;
    let body = object(vec![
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
        space_id: space_hex.clone(),
        // Held in the form a JSON round trip gives (keys sorted), so a saved state reads back equal.
        log: vec![from_serde(&to_serde(&entry_json(&genesis)))],
        remembered: None,
        records: Vec::new(),
        clock,
        highest_seq: 0,
        first_pull: false,
        bundle: None,
        envelopes: own,
        written_envelopes: written,
        device_id: Some(device),
        ..StateParts::default()
    })
    .map_err(|_| ShareError::new("bad-state"))?;

    Ok(NewSpace {
        space_id: space_hex,
        genesis,
        body: to_serde(&body),
        state,
        keys: EpochKeys {
            space_key,
            index_key,
        },
    })
}
