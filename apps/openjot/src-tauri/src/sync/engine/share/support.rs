//! Test helpers for the sharing operations: fixed accounts and identities, a fixed clock, the code a refusal gives, and the
//! entries and envelopes a posted body carries. Every randomness comes from a seeded source, so a test's outputs are fixed.

use serde_json::Value;

use super::ShareResult;
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::clock::{ParsedClock, format_clock};
use crate::sync::core::identity::{Identity, make_identity};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::log_state::PublicKeys;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::Env;
use crate::sync::engine::exchange_tests::SeededRandom;

/// The instant the tests run at, in milliseconds.
pub const NOW: u64 = 1_800_000_000_000;

/// The account that owns the spaces the tests make.
pub const ANA: &str = "acc-ana";
/// An invitee who joins as a writer.
pub const BO: &str = "acc-bo";
/// An invitee who joins as a reader.
pub const CY: &str = "acc-cy";

/// The relay every test device uses: the default one, which a link does not name.
pub const RELAY: &str = "https://sync.trajectonomics.com";

/// An account's identity, drawn from a source with the given seed.
pub fn identity(seed: u64) -> Identity {
    make_identity(&mut SeededRandom::new(seed)).expect("a seeded identity")
}

/// The public keys of an identity, as the wire and the log carry them.
pub fn public_keys(identity: &Identity) -> PublicKeys {
    PublicKeys {
        x25519: to_hex(&identity.x25519_public),
        ed25519: to_hex(&identity.ed25519_public),
    }
}

/// A clock in the format a state keeps, for records the tests put into a state.
pub fn clock() -> String {
    format_clock(&ParsedClock {
        ms: 1,
        counter: 0,
        device: "00000000000000aa".to_string(),
    })
    .expect("a fixed clock")
}

/// An environment at [`NOW`], drawing from `rng`.
pub fn env(rng: &mut SeededRandom) -> Env<'_> {
    Env {
        now_ms: NOW,
        random: rng,
    }
}

/// The code an operation's refusal gives. Panics when the operation succeeded, so a test that expects a refusal says so.
pub fn refusal<T>(result: ShareResult<T>) -> &'static str {
    match result {
        Ok(_) => panic!("expected a refusal, but the operation succeeded"),
        Err(error) => error.code,
    }
}

/// Writes a created space's records into its state, as the adapter writes them into the space once they are local records.
/// An operation that reads a `sync.space` record (`invite`) sees the kind only after this.
pub fn hold_records(created: &mut super::create_space::CreatedSpace) {
    for record in &created.records {
        created.state.put_record(record.to_record_state(&clock()));
    }
}

/// The envelopes a posted body carries for one recipient, as the log keeps them.
pub fn envelopes_for(body: &Value, recipient: &str) -> Vec<Envelope> {
    body["envelopes"]
        .as_array()
        .expect("envelopes")
        .iter()
        .filter(|item| item["recipient"] == recipient)
        .map(|item| Envelope {
            recipient: recipient.to_string(),
            epoch: item["epoch"].as_i64().expect("an epoch"),
            sealed: from_base64url(item["sealed"].as_str().expect("sealed"))
                .expect("base64url sealed bytes"),
        })
        .collect()
}

/// The entry a posted body carries, as a log entry in the form the replay reads.
pub fn entry_of(body: &Value) -> JsonValue {
    from_serde(&body["entry"])
}
