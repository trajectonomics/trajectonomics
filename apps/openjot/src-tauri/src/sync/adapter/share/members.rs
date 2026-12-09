//! Removing a member from a space (`sync_remove`; ADR 0010, decision 5; cli ADR 0095, section 10, D16):
//! preflight from the stored state, one sync, the `remove` entry, then one more sync so the re-sign it
//! owes runs as a duty in the same command. The dry run writes no entry and pushes no re-sign: it runs
//! one sync, then scans and classifies what the re-sign would vouch for, with the member as the only
//! target at the next entry number and the current highest seq as cutoff.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;

use super::entry::{Append, append_entry};
use super::resign::{ResignSummary, scan};
use super::*;
use crate::sync::adapter::Session;
use crate::sync::adapter::commands::{run_inside, run_sync};
use crate::sync::adapter::relay::RelayPort;
use crate::sync::core::jcs::{JsonObject, JsonValue};
use crate::sync::core::log_draft::check_draft;
use crate::sync::core::log_rules::Kind;
use crate::sync::core::log_state::{Draft, LogState, member_of};
use crate::sync::core::order::compare_utf8;
use crate::sync::engine::share::entry::entry_code;
use crate::sync::engine::share::resign::{Round, Verdict, classify, former_keys, select};

/// What removing a member answers, by whether it ran dry: the entry posted and the re-sign it owed, or
/// the dry run's scanned records. Serialized untagged, so each shape is exactly its fields.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum RemoveOutcome {
    Real(RemoveReply),
    Dry(RemoveDryReply),
}

/// What a remove answers: the entry it posted, and the re-sign that entry owed (`null` when the second
/// run did not finish it).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveReply {
    pub space_id: String,
    pub account_id: String,
    pub name: Option<String>,
    pub n: i64,
    pub epoch: i64,
    pub resign: Option<ResignSummary>,
}

/// What a dry-run remove answers: the records the re-sign would vouch for, by type then id, with the
/// skipped and unreadable counts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveDryReply {
    pub space_id: String,
    pub account_id: String,
    pub dry_run: bool,
    pub records: Vec<DryRecord>,
    pub skipped: usize,
    pub unreadable: usize,
}

/// One record a dry run would vouch for.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct DryRecord {
    #[serde(rename = "type")]
    pub record_type: String,
    pub id: String,
    pub deleted: bool,
}

fn always(_state: &LogState) -> bool {
    true
}

/// The remove preflight, from the stored state: the space is held, it is not the personal space, the
/// target is not this account (which leaves instead), and the target is listed. Gives the target's
/// card name when this phone holds it.
fn preflight(
    session: &Session,
    space_id: &str,
    account_id: &str,
) -> Result<Option<String>, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    if space_id == session.personal_space {
        return Err(PERSONAL_SPACE);
    }
    if account_id == session.account_id {
        return Err(REMOVE_SELF);
    }
    if member_of(&space.state.log_state, account_id).is_none() {
        return Err(MEMBER_UNKNOWN);
    }
    Ok(space
        .state
        .record("sync.card", account_id)
        .and_then(|record| record_text(record, "name"))
        .map(str::to_string))
}

/// Removes `account_id` from a space (`sync_remove`): preflight, one sync, the `remove` entry, then one
/// more sync so its owed re-sign runs as a duty; the reply's `resign` is that run's report entry for
/// this space and entry (`null` when the second run left it owed). With `dry_run`, one sync and the
/// scan/classify only: nothing is posted and no re-sign is pushed.
pub async fn remove<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    account_id: &str,
    dry_run: bool,
) -> Result<RemoveOutcome, &'static str> {
    let name = preflight(session, space_id, account_id)?;
    if dry_run {
        return dry_run_remove(db, copies, session, relay, space_id, account_id).await;
    }
    run_inside(db, copies, session, relay).await?;
    let body: JsonObject = vec![(
        "account_id".to_string(),
        JsonValue::Str(account_id.to_string()),
    )];
    let appended =
        match append_entry(db, session, relay, space_id, Kind::Remove, &body, always).await? {
            Append::Done(appended) => appended,
            // `wanted` is always true for a remove, so nothing is ever skipped.
            Append::Skipped => return Err(STORE_FAILED),
        };
    // The second run's problem does not fail the command (the entry stands); a lost run does.
    let outcome = run_sync(db, copies, session, relay).await;
    if outcome.lost {
        return Err(STORE_FAILED);
    }
    let resign = session
        .report
        .resigned
        .iter()
        .find(|done| done.space_id == space_id && done.entry == appended.n)
        .map(|done| ResignSummary {
            entry: done.entry,
            resigned: done.resigned,
            skipped: done.skipped,
            unreadable: done.unreadable,
        });
    Ok(RemoveOutcome::Real(RemoveReply {
        space_id: space_id.to_string(),
        account_id: account_id.to_string(),
        name,
        n: appended.n,
        epoch: appended.epoch,
        resign,
    }))
}

/// The dry run (D16): one sync, then the scan and classify a re-sign for this member would run, with
/// targets `[account_id]`, `n` the next entry number and cutoff the highest seq. Writes no entry and
/// pushes no re-sign. A draft the log would refuse (a role that may not remove the member) refuses
/// here too, as the real run does.
async fn dry_run_remove<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    account_id: &str,
) -> Result<RemoveOutcome, &'static str> {
    run_inside(db, copies, session, relay).await?;
    let body: JsonObject = vec![(
        "account_id".to_string(),
        JsonValue::Str(account_id.to_string()),
    )];
    let (records, skipped, unreadable) = {
        let synced = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
        if let Err(problem) = check_draft(
            &synced.state.log_state,
            &Draft {
                author: &session.account_id,
                kind: Kind::Remove,
                body: &body,
            },
        ) {
            return Err(entry_code(problem.as_str()));
        }
        let n = synced.state.log_state.n + 1;
        let cutoff = synced.state.highest_seq;
        let round = Round {
            n,
            targets: vec![account_id.to_string()],
            former_keys: former_keys(
                &synced.state.log,
                &synced.state.space_id,
                &[account_id.to_string()],
            ),
        };
        let scanned = scan(relay, space_id).await?;
        let selected = select(
            &scanned.into_values().collect::<Vec<_>>(),
            &[account_id.to_string()],
            cutoff,
        );
        let mut records: Vec<DryRecord> = Vec::new();
        let mut skipped = 0usize;
        let mut unreadable = 0usize;
        for change in &selected {
            match classify(&synced.state, &synced.keyring, &round, change) {
                Verdict::Ready(plain) => {
                    let deleted = plain
                        .fields
                        .iter()
                        .find(|(field, _)| field == "deleted")
                        .is_some_and(|(_, value)| {
                            matches!(value, JsonValue::Array(pair) if pair.first() == Some(&JsonValue::Bool(true)))
                        });
                    records.push(DryRecord {
                        record_type: plain.r#type.clone(),
                        id: plain.id.clone(),
                        deleted,
                    });
                }
                Verdict::Skipped => skipped += 1,
                Verdict::Unreadable => unreadable += 1,
            }
        }
        records.sort_by(|a, b| {
            compare_utf8(&a.record_type, &b.record_type).then_with(|| compare_utf8(&a.id, &b.id))
        });
        (records, skipped, unreadable)
    };
    Ok(RemoveOutcome::Dry(RemoveDryReply {
        space_id: space_id.to_string(),
        account_id: account_id.to_string(),
        dry_run: true,
        records,
        skipped,
        unreadable,
    }))
}
