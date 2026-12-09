//! Removing a member from a space (`sync_remove`; ADR 0010, decision 5; cli ADR 0095, section 10, D16):
//! preflight from the stored state, one sync, the `remove` entry, then one more sync so the re-sign it
//! owes runs as a duty in the same command. The dry run writes no entry and pushes no re-sign: it runs
//! one sync, then scans and classifies what the re-sign would vouch for, with the member as the only
//! target at the next entry number and the current highest seq as cutoff.
//!
//! Leaving a space (`sync_leave`; cli ADR 0095, section 11) is the member's own side of the same story: one sync, the `leave`
//! entry, the detach (which moves the ledger home when the space held it), and one more sync for the personal space.
//!
//! Changing a member's role (`sync_set_role`; cli ADR 0095, section 11a) takes the same shape: one sync, the `set-role` entry,
//! then one more sync, so a re-sign that a demotion owes runs as a duty in the same command.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;

use super::detach::detach_space;
use super::entry::{Append, append_entry};
use super::resign::{ResignSummary, scan};
use super::*;
use crate::sync::adapter::Session;
use crate::sync::adapter::commands::{run_inside, run_sync};
use crate::sync::adapter::relay::RelayPort;
use crate::sync::adapter::store;
use crate::sync::core::jcs::{JsonObject, JsonValue};
use crate::sync::core::log_draft::check_draft;
use crate::sync::core::log_rules::{Kind, Role};
use crate::sync::core::log_state::{Draft, LogState, member_of, vouched_by_owner};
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

/// What leaving a space answers (`sync_leave`): the space, its kind, the number of the `leave` entry (the space's log head when this
/// account had already been removed, so no entry was posted), and whether the ledger moved home with the leave.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaveReply {
    pub space_id: String,
    pub kind: String,
    pub n: i64,
    pub ledger_moved: bool,
}

/// What the leave preflight reads from the stored state.
struct LeaveCheck {
    kind: String,
    ledger_moved: bool,
    /// The space's log head before leaving: the number a reply gives when no `leave` entry is posted.
    n: i64,
}

/// The leave preflight (cli ADR 0095, section 11), from the stored state: the space is held, it is not the personal space, this
/// account is a member, and this account is not the owner, who may not leave.
fn leave_preflight(
    db: &Mutex<Connection>,
    session: &Session,
    space_id: &str,
) -> Result<LeaveCheck, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    if space_id == session.personal_space {
        return Err(PERSONAL_SPACE);
    }
    let member = member_of(&space.state.log_state, &session.account_id).ok_or(NOT_A_MEMBER)?;
    if member.role == Role::Owner {
        return Err(OWNER_CANNOT_LEAVE);
    }
    let kind = {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::load_space(&conn, space_id)
            .map_err(|_| STORE_FAILED)?
            .ok_or(SPACE_UNKNOWN)?
            .kind
    };
    Ok(LeaveCheck {
        kind,
        ledger_moved: session.ledger_space == space_id,
        n: space.state.log_state.n,
    })
}

/// Leaves a space (`sync_leave`; cli ADR 0095, section 11): the preflight from the stored state; one sync, so this account's last
/// edits go out while it still can; the `leave` entry; the detach, which moves the ledger home when the space held it; and one more
/// sync, so the personal space's tombstones and moved rows go out too. An account removed meanwhile still detaches (the detach is
/// idempotent), and a space the sync above already detached is not detached again.
pub async fn leave<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
) -> Result<LeaveReply, &'static str> {
    let checked = leave_preflight(db, session, space_id)?;
    run_inside(db, copies, session, relay).await?;
    let n = if session.space(space_id).is_none() {
        // The run above already saw our removal and detached the space.
        checked.n
    } else {
        let me = session.account_id.clone();
        let body: JsonObject = Vec::new();
        let wanted = move |state: &LogState| {
            member_of(state, &me).is_some_and(|member| member.role != Role::Owner)
        };
        match append_entry(db, session, relay, space_id, Kind::Leave, &body, wanted).await {
            Ok(Append::Done(appended)) => appended.n,
            Ok(Append::Skipped) => {
                // The refreshed log no longer wants a leave from this account: it was removed, or it owns the space now.
                let owner = session
                    .space(space_id)
                    .and_then(|space| member_of(&space.state.log_state, &session.account_id))
                    .is_some_and(|member| member.role == Role::Owner);
                if owner {
                    return Err(OWNER_CANNOT_LEAVE);
                }
                checked.n
            }
            // The draft found no member for this account: it was removed meanwhile.
            Err(code) if code == MEMBER_UNKNOWN || code == NOT_A_MEMBER => checked.n,
            Err(code) => return Err(code),
        }
    };
    // The run above detaches the space when the log showed this account removed, so the space may already be gone.
    if session.space(space_id).is_some() {
        detach_space(db, session, space_id, "left")?;
    }
    let outcome = run_sync(db, copies, session, relay).await;
    if outcome.lost {
        return Err(STORE_FAILED);
    }
    Ok(LeaveReply {
        space_id: space_id.to_string(),
        kind: checked.kind,
        n,
        ledger_moved: checked.ledger_moved,
    })
}

/// What setting a member's role answers (`sync_set_role`): the member, its old and new roles, the `set-role` entry the change
/// posted, whether that entry starts a new epoch, and the re-sign it owed (`null` when it owed none).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetRoleReply {
    pub space_id: String,
    pub account_id: String,
    pub from: String,
    pub to: String,
    pub n: i64,
    pub new_epoch: bool,
    pub resign: Option<ResignSummary>,
}

/// The roles `sync_set_role` may grant (ADR 0004, decision 2): never `owner`, and not `emergency` yet.
fn settable_role(text: &str) -> Result<Role, &'static str> {
    match Role::parse(text) {
        Some(role @ (Role::Admin | Role::Writer | Role::Reader)) => Ok(role),
        _ => Err(BAD_ROLE),
    }
}

/// The body of a `set-role` entry: the member and the role it is set to.
fn role_body(account_id: &str, role: Role) -> JsonObject {
    vec![
        (
            "account_id".to_string(),
            JsonValue::Str(account_id.to_string()),
        ),
        ("role".to_string(), JsonValue::Str(role.as_str().to_string())),
    ]
}

/// The set-role preflight, from the stored state, in the CLI's order (`member-role.ts`): the space is held, it is not the personal
/// space, the target is not this account, the target is a member, it does not already have the role, a promotion to admin is one
/// the owner vouched for, and the log's own draft check refuses nothing. Gives the member's current role.
fn role_preflight(
    session: &Session,
    space_id: &str,
    account_id: &str,
    role: Role,
) -> Result<Role, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    if space_id == session.personal_space {
        return Err(PERSONAL_SPACE);
    }
    if account_id == session.account_id {
        return Err(SELF_ROLE);
    }
    let state = &space.state.log_state;
    let member = member_of(state, account_id).ok_or(MEMBER_UNKNOWN)?;
    if member.role == role {
        return Err(SAME_ROLE);
    }
    if role == Role::Admin && !vouched_by_owner(state, member) {
        return Err(KEYS_NOT_VOUCHED);
    }
    let body = role_body(account_id, role);
    if let Err(problem) = check_draft(
        state,
        &Draft {
            author: &session.account_id,
            kind: Kind::SetRole,
            body: &body,
        },
    ) {
        return Err(entry_code(problem.as_str()));
    }
    Ok(member.role)
}

/// Changes a member's role in a space (`sync_set_role`; cli ADR 0095, section 11a): the role must be one a member may be set to,
/// the preflight runs from the stored state, one sync, the `set-role` entry through `append_entry`, then one more sync so a re-sign a
/// demotion owes runs as a duty in the same command. The entry is skipped when the refreshed log no longer wants it (the member was
/// removed, or already has the role). The re-sign is the run's report for this entry (`null` when the change owed none); when the
/// second run does not report it, the summary is zero and the re-sign stays owed for the next run.
pub async fn set_role<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    account_id: &str,
    role: &str,
) -> Result<SetRoleReply, &'static str> {
    let granted = settable_role(role)?;
    let from = role_preflight(session, space_id, account_id, granted)?;
    run_inside(db, copies, session, relay).await?;
    let target = account_id.to_string();
    let wanted = move |state: &LogState| {
        member_of(state, &target).is_some_and(|member| member.role != granted)
    };
    let body = role_body(account_id, granted);
    let appended =
        match append_entry(db, session, relay, space_id, Kind::SetRole, &body, wanted).await? {
            Append::Done(appended) => appended,
            Append::Skipped => {
                let still_member = session
                    .space(space_id)
                    .and_then(|space| member_of(&space.state.log_state, account_id))
                    .is_some();
                return Err(if still_member { SAME_ROLE } else { MEMBER_UNKNOWN });
            }
        };
    // The second run's problem does not fail the command (the entry stands); a lost run does.
    let outcome = run_sync(db, copies, session, relay).await;
    if outcome.lost {
        return Err(STORE_FAILED);
    }
    let resign = if appended.targets.is_empty() {
        None
    } else {
        let done = session
            .report
            .resigned
            .iter()
            .find(|done| done.space_id == space_id && done.entry == appended.n);
        Some(match done {
            Some(done) => ResignSummary {
                entry: done.entry,
                resigned: done.resigned,
                skipped: done.skipped,
                unreadable: done.unreadable,
            },
            None => ResignSummary {
                entry: appended.n,
                resigned: 0,
                skipped: 0,
                unreadable: 0,
            },
        })
    };
    Ok(SetRoleReply {
        space_id: space_id.to_string(),
        account_id: account_id.to_string(),
        from: from.as_str().to_string(),
        to: granted.as_str().to_string(),
        n: appended.n,
        new_epoch: appended.starts_epoch,
        resign,
    })
}
