//! The envelopes a membership entry carries (ported from `packages/sync-core/src/log-author-seal.ts`; ADR 0010,
//! decision 5). The draws happen in a fixed order: the new space key first when the entry starts an epoch, then
//! one 32-byte draw per envelope, the recipients in UTF-8 order of account id and each recipient's epochs in
//! ascending order. The vectors pin the bytes, so the TypeScript and the Rust writers agree.

use std::collections::BTreeMap;

use zeroize::Zeroizing;

use super::bytes::{Random, draw_bytes, from_hex};
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonObject, JsonValue};
use super::log_body::{body_keys_of, body_text, member};
use super::log_envelopes::Envelope;
use super::log_rules::Kind;
use super::log_seal::{EpochKeys, Recipient, by_account, held_epochs, seal_to};
use super::log_state::{LogState, Plan, member_of};

/// The length of a space key, a 32-byte draw (ADR 0003).
const KEY_BYTES: usize = 32;

/// The keys an entry seals with: the current epoch's, and for `add` with history all, every earlier epoch's.
#[derive(Clone, Debug)]
pub struct Held {
    pub current: EpochKeys,
    pub past: Vec<(i64, EpochKeys)>,
}

/// An entry's envelopes, and the epoch it starts with its keys when it starts one.
#[derive(Debug)]
pub struct Sealed {
    pub envelopes: Vec<Envelope>,
    pub new_epoch: Option<(i64, EpochKeys)>,
}

/// The keys held for an entry, or `None` when the current epoch's keys (or a past epoch's, for `add` with
/// history all) are not held (`heldFor`).
pub fn held_for(
    epoch_keys: &BTreeMap<i64, EpochKeys>,
    state: &LogState,
    adds: bool,
) -> Option<Held> {
    let current = epoch_keys.get(&state.epoch)?.clone();
    let past = if adds {
        held_epochs(epoch_keys, state.epoch)?
    } else {
        Vec::new()
    };
    Some(Held { current, past })
}

/// The envelopes an entry carries, drawn in the order ADR 0010, decision 5 fixes (`sealAll`).
pub fn seal_all(
    random: &mut dyn Random,
    state: &LogState,
    plan: &Plan,
    kind: Kind,
    body: &JsonObject,
    held: &Held,
    epoch: i64,
) -> Result<Sealed, SyncError> {
    let space_id = from_hex(&state.space_id)?;
    if plan.starts_epoch {
        let keys = EpochKeys {
            space_key: Zeroizing::new(draw_bytes(random, KEY_BYTES)?),
            index_key: held.current.index_key.clone(),
        };
        let mut envelopes = Vec::new();
        for member in by_account(&plan.state.members) {
            let recipient = Recipient {
                account_id: member.account_id.clone(),
                x25519: member.public_keys.x25519.clone(),
            };
            envelopes.push(seal_to(random, &space_id, epoch, &keys, &recipient)?);
        }
        return Ok(Sealed {
            envelopes,
            new_epoch: Some((epoch, keys)),
        });
    }
    if kind == Kind::KeyChange {
        // ADR 0012, decision 5: the epochs from the target's from_epoch to the current one, ascending, to its
        // new X25519 key. The plan's state holds the new keys.
        let target = member_of(&plan.state, body_text(body, "account_id")).ok_or_else(|| {
            SyncError::new(
                SyncErrorCode::InvalidInput,
                "a key-change names a member of its plan's state",
            )
        })?;
        let recipient = Recipient {
            account_id: target.account_id.clone(),
            x25519: target.public_keys.x25519.clone(),
        };
        let mut envelopes = Vec::new();
        for (past_epoch, past_keys) in &held.past {
            envelopes.push(seal_to(
                random,
                &space_id,
                *past_epoch,
                past_keys,
                &recipient,
            )?);
        }
        envelopes.push(seal_to(
            random,
            &space_id,
            epoch,
            &held.current,
            &recipient,
        )?);
        return Ok(Sealed {
            envelopes,
            new_epoch: None,
        });
    }
    if kind != Kind::Add || !is_history_all(body) {
        return Ok(Sealed {
            envelopes: Vec::new(),
            new_epoch: None,
        });
    }
    let keys = body_keys_of(body).ok_or_else(|| {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "an add's body holds its public keys",
        )
    })?;
    let recipient = Recipient {
        account_id: body_text(body, "account_id").to_string(),
        x25519: keys.x25519,
    };
    let mut envelopes = Vec::new();
    for (past_epoch, past_keys) in &held.past {
        envelopes.push(seal_to(
            random,
            &space_id,
            *past_epoch,
            past_keys,
            &recipient,
        )?);
    }
    Ok(Sealed {
        envelopes,
        new_epoch: None,
    })
}

/// True when a body's history is `all`, which seals every earlier epoch to the new member.
fn is_history_all(body: &JsonObject) -> bool {
    matches!(member(body, "history"), Some(JsonValue::Str(text)) if text == "all")
}
