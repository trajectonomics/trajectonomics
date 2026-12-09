use std::sync::Mutex;

use rusqlite::Connection;
use serde_json::Value;

use super::*;
use crate::sync::adapter::driver::{code_of, read_whole_log};
use crate::sync::adapter::relay::Failure;
use crate::sync::adapter::relay_invites::InviteRelay;
use crate::sync::adapter::store;
use crate::sync::adapter::{OsRandom, Session, now_ms};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bytes::from_hex;
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::admit::admit as share_admit;
use crate::sync::engine::share::check_requests::{RequestVerdict, check_requests};
use crate::sync::engine::share::invite::invite as share_invite;
use crate::sync::engine::share::{History, ShareRecord};
use crate::sync::engine::{Env, Input, step};

/// Invites someone to a space (`sync_invite`): the invite is registered on the relay and its `sync.invite` record is
/// written into the personal space, which is where the inviter's device later trusts the role and history from
/// (ADR 0010, decisions 3 and 6). The record is pushed by the next run.
pub async fn invite_member<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    role: Option<String>,
    history: Option<String>,
) -> Result<InviteReply, &'static str> {
    let role = match role.as_deref() {
        None => None,
        Some(text) => Some(InviteRole::parse(text).ok_or(BAD_ROLE)?),
    };
    let history = match history.as_deref() {
        None => None,
        Some(text) => Some(History::parse(text).ok_or(BAD_HISTORY)?),
    };
    let invitation = {
        let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        share_invite(
            &space.state,
            &space.keyring,
            &session.account_id.clone(),
            role,
            history,
            &session.origin.clone(),
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    let created = relay
        .create_invite(space_id, &invitation.body)
        .await
        .map_err(|failure| code_of(&failure))?;
    let role_text = share_text(&invitation.record, "role").ok_or(BAD_RECORD)?;
    let history_text = share_text(&invitation.record, "history").ok_or(BAD_RECORD)?;
    let personal = session.personal_space.clone();
    write_share_records(db, session, &personal, &[invitation.record], now_ms())?;
    Ok(InviteReply {
        link: invitation.link,
        invite_id: invitation.invite_id,
        role: role_text,
        history: history_text,
        expires_at: created.body.expires_at,
    })
}

/// The verdicts on the open invites' join requests, as views (`sync_requests`): for each space where this account is
/// owner or admin, the relay's listing is checked against the personal space's own `sync.invite` records, and a
/// request whose MAC or card fails (`cleared`) is deleted on the relay so the invite can take another.
pub async fn requests<R: InviteRelay>(
    session: &mut Session,
    relay: &R,
) -> Result<Vec<RequestView>, &'static str> {
    let account = session.account_id.clone();
    let personal_id = session.personal_space.clone();
    let space_ids: Vec<String> = session
        .spaces
        .iter()
        .filter(|(id, space)| **id != personal_id && space.state.administers(&account))
        .map(|(id, _)| id.clone())
        .collect();
    let mut views = Vec::new();
    for space_id in space_ids {
        let listing = relay
            .list_invites(&space_id)
            .await
            .map_err(|failure| code_of(&failure))?
            .body;
        let verdicts = {
            let personal = session
                .space(&personal_id)
                .ok_or(SPACE_UNKNOWN)?
                .state
                .clone();
            check_requests(&personal, &listing, now_ms())
        };
        for verdict in verdicts {
            match verdict {
                RequestVerdict::Ready(ready) => views.push(RequestView {
                    invite_id: ready.invite_id,
                    space_id: ready.space_id,
                    status: "ready",
                    account_id: Some(ready.account_id),
                    name: Some(ready.name),
                    safety_code: Some(ready.safety_code),
                    role: Some(ready.role.as_str().to_string()),
                    history: Some(ready.history.as_str().to_string()),
                }),
                RequestVerdict::Unknown { invite_id } => views.push(RequestView {
                    invite_id,
                    space_id: space_id.clone(),
                    status: "unknown",
                    account_id: None,
                    name: None,
                    safety_code: None,
                    role: None,
                    history: None,
                }),
                RequestVerdict::Expired { invite_id } => views.push(RequestView {
                    invite_id,
                    space_id: space_id.clone(),
                    status: "expired",
                    account_id: None,
                    name: None,
                    safety_code: None,
                    role: None,
                    history: None,
                }),
                RequestVerdict::Cleared { invite_id } => {
                    // A request the relay will not clear is skipped; listing the rest goes on.
                    if relay.delete_join(&space_id, &invite_id).await.is_err() {
                        continue;
                    }
                    views.push(RequestView {
                        invite_id,
                        space_id: space_id.clone(),
                        status: "cleared",
                        account_id: None,
                        name: None,
                        safety_code: None,
                        role: None,
                        history: None,
                    });
                }
            }
        }
    }
    Ok(views)
}

/// The space an invite record in the personal space names, or `invite-missing` when this device holds no readable
/// record for the invite (or it is a tombstone).
fn invite_space(session: &Session, invite_id: &str) -> Result<String, &'static str> {
    let record = session
        .personal()
        .and_then(|space| space.state.record("sync.invite", invite_id))
        .ok_or(INVITE_MISSING)?;
    record_text(record, "space_id")
        .map(str::to_string)
        .ok_or(INVITE_MISSING)
}

/// Opens this account's own envelope of the epoch an `add` started, and adopts the appended entry into the space's
/// state. `share::admit` only writes the entry; the author's keyring learns the new epoch from the envelope the
/// entry sealed to it, against the entry's own key commitment. Without this the admitting phone could never read
/// the new member's records under the new epoch. The state is saved with the envelope it kept, as `accept` keeps
/// its own.
fn open_own_epoch_and_adopt(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    body: &Value,
) -> Result<(), &'static str> {
    let account = session.account_id.clone();
    let saved = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        let entry = body.get("entry").ok_or(BAD_RECORD)?;
        if let (Some(epoch), Some(commit)) = (
            entry.get("epoch").and_then(Value::as_i64),
            entry.get("key_commit").and_then(Value::as_str),
        ) {
            let expected = from_hex(commit).map_err(|error| error.code.as_str())?;
            let space_bytes = space.state.space_bytes();
            if let Some(envelopes) = body.get("envelopes").and_then(Value::as_array) {
                for envelope in envelopes {
                    if envelope.get("recipient").and_then(Value::as_str) != Some(account.as_str())
                        || envelope.get("epoch").and_then(Value::as_i64) != Some(epoch)
                    {
                        continue;
                    }
                    let sealed_text = envelope
                        .get("sealed")
                        .and_then(Value::as_str)
                        .ok_or(BAD_RECORD)?;
                    let sealed = from_base64url(sealed_text).ok_or(BAD_RECORD)?;
                    let opened = open_envelope(
                        space.keyring.x25519_private(),
                        &account,
                        &space_bytes,
                        epoch,
                        &sealed,
                        &expected,
                    )
                    .map_err(|error| error.code.as_str())?;
                    space.keyring.set_epoch(
                        epoch,
                        crate::sync::engine::EpochKeys {
                            space_key: opened.space_key,
                            index_key: opened.index_key,
                        },
                    );
                    space.state.envelopes.insert(epoch, sealed_text.to_string());
                }
            }
        }
        let mut entries: Vec<Value> = space.state.log.iter().map(to_serde).collect();
        entries.push(entry.clone());
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        step(
            &mut space.state,
            &mut space.keyring,
            Input::Log {
                entries: Value::Array(entries),
            },
            &mut env,
        );
        serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?
    };
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
    store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
    tx.commit().map_err(|_| STORE_FAILED)
}

/// The space's own records this phone holds — its `sync.space` and every `sync.card`, tombstones aside — as share
/// records with the same values, sorted by type then id. A `from-now` admit rewrites them under the new epoch (see
/// `admit`), so the new member can read the space's name and the other members' names (ADR 0004, decision 4).
fn rewritten_records(session: &Session, space_id: &str) -> Result<Vec<ShareRecord>, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    let mut records: Vec<ShareRecord> = Vec::new();
    for record in &space.state.records {
        if record.record_type != "sync.space" && record.record_type != "sync.card" {
            continue;
        }
        if is_deleted_record(record) {
            continue;
        }
        let values: Vec<(String, JsonValue)> = record
            .fields
            .iter()
            .filter(|(name, _)| name.as_str() != "deleted")
            .map(|(name, (value, _))| (name.clone(), value.clone()))
            .collect();
        records.push(
            ShareRecord::new(&record.record_type, &record.id, values)
                .map_err(|error| error.code)?,
        );
    }
    records.sort_by(|a, b| a.record_type.cmp(&b.record_type).then(a.id.cmp(&b.id)));
    Ok(records)
}

/// Admits a checked join request (`sync_admit`): the requests are re-listed and re-checked as `sync_requests` does,
/// the `add` entry is appended (on a `409` the log is re-read and the entry written once more over the fresh head),
/// the new member's `sync.card` goes into the space, the `sync.invite` record is deleted, and the invite is deleted
/// on the relay (a `404` there is fine: an `add` already dropped it). With `history: from-now` the `add` starts a
/// new epoch the new member alone of the newcomers holds, so the space's own records this phone holds (its
/// `sync.space` and every `sync.card`) are rewritten with the same values at fresh ticks in the same batch as the
/// new member's card: sealed under the new epoch, the new member can read the space's name and the others' names.
pub async fn admit<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    invite_id: &str,
    code: &str,
) -> Result<AdmitReply, &'static str> {
    let space_id = invite_space(session, invite_id)?;
    let account = session.account_id.clone();
    let personal_id = session.personal_space.clone();
    let listing = relay
        .list_invites(&space_id)
        .await
        .map_err(|failure| code_of(&failure))?
        .body;
    let verdicts = {
        let personal = session
            .space(&personal_id)
            .ok_or(SPACE_UNKNOWN)?
            .state
            .clone();
        check_requests(&personal, &listing, now_ms())
    };
    let ready = verdicts
        .iter()
        .find_map(|verdict| match verdict {
            RequestVerdict::Ready(ready) if ready.invite_id == invite_id => Some(ready.clone()),
            _ => None,
        })
        .ok_or_else(|| {
            if verdicts.iter().any(|verdict| {
                matches!(verdict, RequestVerdict::Expired { invite_id: id } if id == invite_id)
            }) {
                INVITE_EXPIRED
            } else {
                INVITE_MISSING
            }
        })?;
    // The relay answers a `409` naming `not-head` on a log append as `Refused("not-head")` (`relay.rs`'s mapping
    // outside a push), which is the retry's cue: adopt the relay's log, then write the entry again over its head.
    // Any other refusal, `relay-refused` included, is not retried.
    let mut admission = None;
    for attempt in 0..2 {
        let made = {
            let space = session.space(&space_id).ok_or(SPACE_UNKNOWN)?;
            let mut random = OsRandom;
            let mut env = Env {
                now_ms: now_ms(),
                random: &mut random,
            };
            share_admit(
                &space.state,
                &space.keyring,
                &account,
                &ready,
                code,
                &mut env,
            )
            .map_err(|error| error.code)?
        };
        match relay.append_log(&space_id, &made.body).await {
            Ok(_) => {
                admission = Some(made);
                break;
            }
            Err(Failure::Refused("not-head")) if attempt == 0 => {
                let whole = read_whole_log(relay, &space_id)
                    .await
                    .map_err(|failure| code_of(&failure))?;
                adopt_whole_log(db, session, &space_id, &whole)?;
            }
            Err(failure) => return Err(code_of(&failure)),
        }
    }
    let admission = admission.ok_or(STORE_FAILED)?;
    open_own_epoch_and_adopt(db, session, &space_id, &admission.body)?;
    let mut batch: Vec<ShareRecord> = Vec::new();
    if ready.history.as_str() == "from-now" {
        batch.extend(rewritten_records(session, &space_id)?);
    }
    batch.push(admission.card);
    write_share_records(db, session, &space_id, &batch, now_ms())?;
    delete_share_record(
        db,
        session,
        &personal_id,
        "sync.invite",
        invite_id,
        now_ms(),
    )?;
    match relay.delete_invite(&space_id, invite_id).await {
        Ok(_) | Err(Failure::Refused("invite-missing")) => {}
        Err(failure) => return Err(code_of(&failure)),
    }
    Ok(AdmitReply {
        space_id,
        invite_id: invite_id.to_string(),
        account_id: ready.account_id,
    })
}

/// Declines or cancels an invite (`sync_decline`): the invite is deleted on the relay and its `sync.invite` record
/// is deleted here. An invite the relay no longer holds (`invite-missing`) is still declined locally.
pub async fn decline<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    invite_id: &str,
) -> Result<DeclineReply, &'static str> {
    let space_id = invite_space(session, invite_id)?;
    match relay.delete_invite(&space_id, invite_id).await {
        Ok(_) | Err(Failure::Refused("invite-missing")) => {}
        Err(failure) => return Err(code_of(&failure)),
    }
    let personal = session.personal_space.clone();
    delete_share_record(db, session, &personal, "sync.invite", invite_id, now_ms())?;
    Ok(DeclineReply {
        invite_id: invite_id.to_string(),
        space_id,
        deleted: true,
    })
}
