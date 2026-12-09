use std::sync::Mutex;

use rusqlite::Connection;

use super::*;
use crate::sync::adapter::Session;
use crate::sync::clock::FLOOR_CLOCK_SQL;

use crate::sync::adapter::driver::{Stop, read_whole_log, stop_of};
use crate::sync::adapter::keys::identity_of;
use crate::sync::adapter::relay::{Failure, RelayPort};
use crate::sync::adapter::store;
use crate::sync::adapter::{OsRandom, SyncedSpace, now_ms};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_body::body_text;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::{PublicKeys, member_of};
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::accept::accept as share_accept;
use crate::sync::engine::share::join_request::PendingJoin;
use crate::sync::engine::{EngineState, Env, Keyring, step};

fn store_failed() -> Stop {
    Stop::Problem("store-failed".to_string())
}


/// Moves the ledger to `to` (ADR 0010, decision 7): in one database transaction the stored `ledger_space` and then
/// the session's name the new space. Nothing is copied from the old space's engine state: the new space's state is
/// the one `create_space` or `accept` made, which holds no ledger records, and the next run's `local-records` hands
/// the mapper's records to it, so it takes them all as dirty and its pull merges the household's records by clock.
pub fn switch_ledger(
    db: &Mutex<Connection>,
    session: &mut Session,
    to: &str,
) -> Result<(), &'static str> {
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        let changed = tx
            .execute(
                "UPDATE sync_engine SET ledger_space = ?1 WHERE id = 1",
                rusqlite::params![to],
            )
            .map_err(|_| STORE_FAILED)?;
        if changed != 1 {
            return Err(STORE_FAILED);
        }
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    session.ledger_space = to.to_string();
    Ok(())
}

/// True when the ledger is empty: no row of `sync_rows` carries a clock other than the floor (`FLOOR_CLOCK_SQL`), and
/// no field clock does either, so only seeded rows count as empty (ADR 0010, decision 7: OpenJot joins a household
/// only with an empty ledger).
pub fn ledger_is_empty(conn: &Connection) -> Result<bool, String> {
    let sql = format!(
        "SELECT EXISTS (
            SELECT 1 FROM sync_rows
             WHERE base_hlc <> {FLOOR_CLOCK_SQL}
                OR (deleted_hlc IS NOT NULL AND deleted_hlc <> {FLOOR_CLOCK_SQL})
            UNION ALL
            SELECT 1 FROM sync_field_clocks WHERE hlc <> {FLOOR_CLOCK_SQL})"
    );
    let carries: i64 = conn
        .query_row(&sql, [], |row| row.get(0))
        .map_err(|e| format!("read the ledger clocks: {e}"))?;
    Ok(carries == 0)
}

/// Follows the personal space's `sync.ledger` pointer when it names another space (another phone of this
/// account moved the ledger, ADR 0010, decision 7). With a `sync_spaces` row for it, the ledger switches there.
/// Without one, the space is treated like a join this account was added to: its log is read and this account's
/// envelopes opened through `share::accept`'s checks with the pointer's genesis, the inviter being the author of
/// the `add` naming this account (the code those checks compare is the inviter's own, read from the log: the
/// person already confirmed on the phone that wrote the pointer). If the checks pass, the row is kept and the
/// ledger switches; if they refuse, the ledger stays and the refusal is `space-untrusted`, which the caller
/// turns into the `ledger-space-unreadable` warning. Gives whether the ledger switched.
pub(crate) async fn follow_pointer<R: RelayPort>(
    db: &Mutex<Connection>,
    relay: &R,
    session: &mut Session,
) -> Result<bool, Stop> {
    let personal_id = session.personal_space.clone();
    let Some(record) = session
        .space(&personal_id)
        .and_then(|space| space.state.record("sync.ledger", "ledger"))
        .cloned()
    else {
        return Ok(false);
    };
    if is_deleted_record(&record) {
        return Ok(false);
    }
    let text = |field: &str| match record.fields.get(field) {
        Some((JsonValue::Str(text), _)) => Some(text.clone()),
        _ => None,
    };
    let (Some(space_id), Some(genesis)) = (text("space_id"), text("genesis")) else {
        return Ok(false);
    };
    if space_id == session.ledger_space {
        return Ok(false);
    }
    if session.spaces.contains_key(&space_id) {
        switch_ledger(db, session, &space_id)
            .map_err(|_| store_failed())?;
        return Ok(true);
    }
    if space_id == personal_id {
        return Ok(false);
    }
    let untrusted = || Stop::Problem("space-untrusted".to_string());
    let whole = match read_whole_log(relay, &space_id).await {
        Ok(whole) => whole,
        Err(Failure::Unreachable) => return Err(stop_of(Failure::Unreachable)),
        Err(_) => return Err(untrusted()),
    };
    let account = session.account_id.clone();
    let replayed = replay_log(
        &whole.entries,
        &ReplayOptions {
            space_id: space_id.clone(),
            remembered: None,
        },
    )
    .map_err(|_| untrusted())?;
    let identity = session
        .personal()
        .and_then(|space| identity_of(&space.keyring))
        .ok_or_else(untrusted)?;
    let envelopes: Vec<crate::sync::core::log_envelopes::Envelope> = whole
        .envelopes
        .iter()
        .filter(|envelope| envelope.recipient == account)
        .map(|envelope| crate::sync::core::log_envelopes::Envelope {
            recipient: envelope.recipient.clone(),
            epoch: envelope.epoch,
            sealed: envelope.sealed.clone(),
        })
        .collect();
    // An account an `add` brought in goes through `share::accept` itself. The account that created the space
    // has no such `add` — its genesis is its entry — and `accept` refuses it for exactly that, so that case
    // repeats accept's checks here: the pointer's genesis hashes the log's first entry, the replay holds this
    // account under its own keys vouched by itself, and every epoch's envelope opens. Nothing is kept unless
    // all of it checks.
    let (state, keyring) = match latest_add_author(&whole.entries, &account) {
        Some(inviter) => {
            let inviter_member =
                member_of(&replayed, &inviter).ok_or_else(untrusted)?;
            let code = safety_code(
                &from_hex(&inviter_member.public_keys.x25519).map_err(|_| untrusted())?,
                &from_hex(&inviter_member.public_keys.ed25519).map_err(|_| untrusted())?,
            )
            .map_err(|_| untrusted())?;
            let join = PendingJoin {
                space_id: space_id.clone(),
                invite_id: String::new(),
                genesis,
                inviter,
                requested_at: 0,
            };
            let accepted = {
                let mut random = OsRandom;
                let mut env = Env {
                    now_ms: now_ms(),
                    random: &mut random,
                };
                share_accept(
                    &whole.entries,
                    &envelopes,
                    &join,
                    &identity,
                    &account,
                    &code,
                    None,
                    &mut env,
                )
                .map_err(|_| untrusted())?
            };
            (accepted.state, accepted.keyring)
        }
        None => {
            let genesis_entry = whole
                .entries
                .first()
                .and_then(entry_shape)
                .ok_or_else(untrusted)?;
            if genesis_entry.author != account {
                return Err(untrusted());
            }
            let hash = crate::sync::core::log_entry::entry_hash(&genesis_entry)
                .map_err(|_| untrusted())?;
            if to_base64url(&hash) != genesis {
                return Err(untrusted());
            }
            let member = member_of(&replayed, &account).ok_or_else(untrusted)?;
            let ours = PublicKeys {
                x25519: to_hex(&identity.x25519_public),
                ed25519: to_hex(&identity.ed25519_public),
            };
            if member.public_keys != ours || member.vouched_by != account {
                return Err(untrusted());
            }
            let space_bytes = from_hex(&space_id).map_err(|_| untrusted())?;
            let mut keyring = Keyring::of_identity(&identity);
            let mut own: std::collections::BTreeMap<i64, String> =
                std::collections::BTreeMap::new();
            for envelope in &envelopes {
                let commitment = replayed
                    .commitments
                    .iter()
                    .find(|item| item.epoch == envelope.epoch)
                    .ok_or_else(untrusted)?;
                let expected =
                    from_hex(&commitment.key_commit).map_err(|_| untrusted())?;
                let opened = crate::sync::core::envelope::open_envelope(
                    keyring.x25519_private(),
                    &account,
                    &space_bytes,
                    envelope.epoch,
                    &envelope.sealed,
                    &expected,
                )
                .map_err(|_| untrusted())?;
                keyring.set_epoch(
                    envelope.epoch,
                    crate::sync::engine::EpochKeys {
                        space_key: opened.space_key,
                        index_key: opened.index_key,
                    },
                );
                own.insert(envelope.epoch, to_base64url(&envelope.sealed));
            }
            if (1..=replayed.epoch).any(|epoch| keyring.epoch(epoch).is_none()) {
                return Err(untrusted());
            }
            let mut random = OsRandom;
            let device_bytes = crate::sync::core::bytes::Random::bytes(&mut random, 8);
            if device_bytes.len() != 8 {
                return Err(untrusted());
            }
            let device = to_hex(&device_bytes);
            let clock = crate::sync::core::clock::format_clock(
                &crate::sync::core::clock::ParsedClock {
                    ms: 0,
                    counter: 0,
                    device: device.clone(),
                },
            )
            .map_err(|_| untrusted())?;
            let mut state = EngineState::from_parts(crate::sync::engine::StateParts {
                me: account.clone(),
                space_id: space_id.clone(),
                log: whole.entries.clone(),
                remembered: None,
                records: Vec::new(),
                clock,
                highest_seq: 0,
                first_pull: true,
                bundle: None,
                envelopes: own,
                device_id: Some(device),
                ..crate::sync::engine::StateParts::default()
            })
            .map_err(|_| untrusted())?;
            // Adopting the log through the engine keeps this account's verified envelopes, as `accept` does.
            {
                let mut env = Env {
                    now_ms: now_ms(),
                    random: &mut random,
                };
                let entries =
                    serde_json::Value::Array(whole.entries.iter().map(to_serde).collect());
                step(&mut state, &mut keyring, Input::Log { entries }, &mut env);
            }
            (state, keyring)
        }
    };
    {
        let saved = serde_json::to_string(&state).map_err(|_| store_failed())?;
        let conn = db.lock().map_err(|_| store_failed())?;
        store::put_space(
            &conn,
            &store::SpaceRow {
                space_id: space_id.clone(),
                kind: "household".to_string(),
                engine_json: Some(saved),
            },
        )
        .map_err(|_| store_failed())?;
    }
    session.spaces.insert(
        space_id.clone(),
        SyncedSpace { state, keyring },
    );
    switch_ledger(db, session, &space_id)
        .map_err(|_| store_failed())?;
    Ok(true)
}

/// The author of the latest `add` entry naming `account_id`: who vouched this account into the space, as the log
/// itself tells it. `None` when no `add` names the account (a genesis member, or not a member).
pub(crate) fn latest_add_author(entries: &[JsonValue], account_id: &str) -> Option<String> {
    entries.iter().rev().find_map(|raw| {
        let entry = entry_shape(raw)?;
        if entry.kind == Kind::Add && body_text(&entry.body, "account_id") == account_id {
            Some(entry.author.clone())
        } else {
            None
        }
    })
}
