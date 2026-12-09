//! Accepts an invitation once its `add` has been admitted (ADR 0010, decision 2; ADR 0004, decision 5). The invitee's device
//! trusts a space only when three things hold: the log replays from its genesis, its genesis is the hash the link named as
//! `g`, and the `add` that names this account with these keys was written by the link's inviter `a`. The inviter's safety
//! code, read from the log's current keys, must then match the code the person typed. The envelopes addressed to the
//! account are opened here, each against its epoch's commitment.

use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::clock::{ParsedClock, format_clock};
use crate::sync::core::identity::Identity;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_body::{body_text, member};
use crate::sync::core::log_entry::entry_hash;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_rules::{Kind, Role, can_write};
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::{LogState, Member, PublicKeys, member_of};
use crate::sync::core::record::SPACE_ID_BYTES;
use crate::sync::engine::Env;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::{device_id, open_envelopes};
use crate::sync::engine::state::{EngineState, StateParts};
use crate::sync::engine::steps::keep_verified_envelopes;

use super::join_request::PendingJoin;
use super::{ShareError, ShareRecord, ShareResult, code_matches, kind_name, sync_failure};

/// The result of accepting an invitation: the `sync.joined` record for the personal space, the role the account got and
/// whether that role writes, and the space's state and keys for the device to keep.
pub struct Accepted {
    /// The `sync.joined` record the personal space holds, whose kind is the space's `sync.space` kind, or `household`
    /// when the caller passes none.
    pub joined: ShareRecord,
    /// The role the account holds in the space.
    pub role: Role,
    /// Whether that role may write records.
    pub writes: bool,
    /// The device's state for the space, with its log and its envelopes, and `first_pull` set, so it holds nothing back.
    pub state: EngineState,
    /// The device's keys for the space: the identity and every epoch the account's envelopes opened.
    pub keyring: Keyring,
}

/// Accepts the join `join` sent, over `log` and the envelopes addressed to `account_id` (`accept`). `code` is the inviter's
/// safety code as the person typed it. `kind` is the space's kind from its `sync.space` record, when the device has one; the
/// caller passes `None` for a space whose record has not arrived, which is a `household`. `env` supplies the device id the
/// space's clock uses, as `join` does.
///
/// A log the device cannot trust is `space-untrusted`, as is an inviter who no longer holds a place in it. A code
/// that does not match the inviter's current key is `code-mismatch`. An envelope that does not open is the envelope's
/// own code. Keys the latest `add` for this account did not give are `missing-epoch-key`.
pub fn accept(
    log: &[JsonValue],
    envelopes: &[Envelope],
    join: &PendingJoin,
    identity: &Identity,
    account_id: &str,
    code: &str,
    kind: Option<&str>,
    env: &mut Env<'_>,
) -> ShareResult<Accepted> {
    let untrusted = ShareError::new("space-untrusted");
    let kind = match kind {
        None => "household",
        Some(text) => kind_name(text).ok_or(ShareError::new("bad-kind"))?,
    };
    let space = from_hex(&join.space_id).map_err(|_| untrusted)?;
    if space.len() != SPACE_ID_BYTES {
        return Err(untrusted);
    }
    let replayed = replay_log(
        log,
        &ReplayOptions {
            space_id: join.space_id.clone(),
            remembered: None,
        },
    )
    .map_err(|_| untrusted)?;
    if !genesis_is(log, &join.genesis) {
        return Err(untrusted);
    }
    let ours = PublicKeys {
        x25519: to_hex(&identity.x25519_public),
        ed25519: to_hex(&identity.ed25519_public),
    };
    let member = member_of(&replayed, account_id).ok_or(untrusted)?;
    if member.public_keys != ours || member.vouched_by != join.inviter {
        return Err(untrusted);
    }
    let role = member.role;
    let expected = inviter_code(&replayed, &join.inviter)?;
    if !code_matches(code, &expected) {
        return Err(ShareError::new("code-mismatch"));
    }

    let mut keyring = Keyring::of_identity(identity);
    let own = open_envelopes(
        &mut keyring,
        account_id,
        &space,
        &replayed.commitments,
        envelopes,
    )?;
    // The latest `add` for this account gives every epoch from its first to the head's (ADR 0010, decision 5):
    // a hostile relay withholding an envelope must not leave a joined space the device cannot read.
    let first = first_epoch_for(log, account_id, &replayed).ok_or(untrusted)?;
    if (first..=replayed.epoch).any(|epoch| keyring.epoch(epoch).is_none()) {
        return Err(ShareError::new("missing-epoch-key"));
    }
    let device = device_id(&mut *env.random)?;
    let clock = format_clock(&ParsedClock {
        ms: 0,
        counter: 0,
        device: device.clone(),
    })
    .map_err(sync_failure)?;
    let mut state = EngineState::from_parts(StateParts {
        me: account_id.to_string(),
        space_id: join.space_id.clone(),
        log: log.to_vec(),
        remembered: None,
        records: Vec::new(),
        clock,
        highest_seq: 0,
        first_pull: true,
        bundle: None,
        envelopes: own,
        device_id: Some(device),
        ..StateParts::default()
    })
    .map_err(|_| ShareError::new("bad-state"))?;
    // An entry whose envelope is this account's own keeps that envelope, so the phone can append it again (F3a).
    keep_verified_envelopes(&mut state);

    let joined = ShareRecord::new(
        "sync.joined",
        &join.space_id,
        vec![
            ("genesis".to_string(), JsonValue::Str(join.genesis.clone())),
            ("inviter".to_string(), JsonValue::Str(join.inviter.clone())),
            ("kind".to_string(), JsonValue::Str(kind.to_string())),
        ],
    )?;
    Ok(Accepted {
        joined,
        role,
        writes: can_write(role),
        state,
        keyring,
    })
}

/// True when the log's first entry hashes to the genesis the link named (base64url, as `sync.joined` holds it).
fn genesis_is(log: &[JsonValue], genesis: &str) -> bool {
    log.first()
        .and_then(entry_shape)
        .and_then(|entry| entry_hash(&entry).ok())
        .is_some_and(|hash| to_base64url(&hash) == genesis)
}

/// The first epoch the latest `add` naming `account_id` gives it: 1 for a `history: "all"` add, otherwise the epoch
/// that add started (the replayed epoch just after it). `None` when no `add` names the account.
fn first_epoch_for(log: &[JsonValue], account_id: &str, replayed: &LogState) -> Option<i64> {
    let (index, history_all) = log.iter().enumerate().rev().find_map(|(index, raw)| {
        let entry = entry_shape(raw)?;
        if entry.kind != Kind::Add || body_text(&entry.body, "account_id") != account_id {
            return None;
        }
        let history_all =
            matches!(member(&entry.body, "history"), Some(JsonValue::Str(text)) if text == "all");
        Some((index, history_all))
    })?;
    if history_all {
        return Some(1);
    }
    replay_log(
        &log[..=index],
        &ReplayOptions {
            space_id: replayed.space_id.clone(),
            remembered: None,
        },
    )
    .ok()
    .map(|state| state.epoch)
}

/// The safety code of the inviter as the log's current keys give it. An inviter who is no longer a member makes the
/// space untrusted: the log that vouches for this account no longer vouches for its inviter.
fn inviter_code(replayed: &LogState, inviter: &str) -> ShareResult<String> {
    let member: &Member = member_of(replayed, inviter).ok_or(ShareError::new("space-untrusted"))?;
    let x25519 = from_hex(&member.public_keys.x25519).map_err(sync_failure)?;
    let ed25519 = from_hex(&member.public_keys.ed25519).map_err(sync_failure)?;
    safety_code(&x25519, &ed25519).map_err(sync_failure)
}
