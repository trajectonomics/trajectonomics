//! Seals one epoch's keys to one member (ported from `packages/sync-core/src/log-seal.ts`; ADR 0003,
//! decision 3, and ADR 0010, decision 5). The envelopes of a membership entry are made here, and the members
//! come in UTF-8 order of account id, the order the random bytes are drawn in.

use std::collections::BTreeMap;

use zeroize::Zeroizing;

use super::bytes::{Random, from_hex};
use super::envelope::seal_envelope;
use super::errors::SyncError;
use super::log_envelopes::Envelope;
use super::log_state::Member;
use super::order::compare_utf8;

/// The keys one epoch uses: its space key, and the index key the space keeps for its life (ADR 0003). `Debug`
/// never prints them.
#[derive(Clone)]
pub struct EpochKeys {
    pub space_key: Zeroizing<Vec<u8>>,
    pub index_key: Zeroizing<Vec<u8>>,
}

impl std::fmt::Debug for EpochKeys {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("EpochKeys { .. }")
    }
}

/// A recipient of an envelope: its account id, and its X25519 public key as lowercase hex.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Recipient {
    pub account_id: String,
    pub x25519: String,
}

/// Seals one epoch's keys to a recipient: one envelope, drawing the 32 bytes HPKE needs (`sealTo`, ADR 0003,
/// decision 3). A recipient key that is not hex is `invalid-input`.
pub fn seal_to(
    random: &mut dyn Random,
    space_id: &[u8],
    epoch: i64,
    keys: &EpochKeys,
    recipient: &Recipient,
) -> Result<Envelope, SyncError> {
    let recipient_key = from_hex(&recipient.x25519)?;
    let sealed = seal_envelope(
        &recipient_key,
        &recipient.account_id,
        space_id,
        epoch,
        &keys.space_key,
        &keys.index_key,
        random,
    )?;
    Ok(Envelope {
        recipient: recipient.account_id.clone(),
        epoch,
        sealed,
    })
}

/// The members in UTF-8 order of account id, which is the order the envelopes are drawn in (`byAccount`,
/// ADR 0010, decision 5).
pub fn by_account(members: &[Member]) -> Vec<Member> {
    let mut sorted = members.to_vec();
    sorted.sort_by(|a, b| compare_utf8(&a.account_id, &b.account_id));
    sorted
}

/// The epochs `1..=last` with their keys, in ascending order, or `None` when one of them is not held
/// (`heldEpochs`).
pub fn held_epochs(held: &BTreeMap<i64, EpochKeys>, last: i64) -> Option<Vec<(i64, EpochKeys)>> {
    let mut out = Vec::new();
    for epoch in 1..=last {
        out.push((epoch, held.get(&epoch)?.clone()));
    }
    Some(out)
}
