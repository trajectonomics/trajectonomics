use std::sync::Mutex;

use rusqlite::Connection;
use tauri::State;

use super::*;
use crate::db::DbState;
use crate::sync::adapter::SyncService;
use crate::sync::adapter::relay::{HttpRelay, RelayPort};
use crate::sync::adapter::relay_invites::InviteRelay;

/// `sync_space_create` through the relay `relay_of` builds.
pub(crate) async fn create_space_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    kind: String,
    name: String,
    my_name: String,
    summaries: Option<Vec<String>>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<CreateReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    create_space(db, session, &relay, &kind, &name, &my_name, summaries).await
}

/// `sync_invite` through the relay `relay_of` builds.
pub(crate) async fn invite_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    role: Option<String>,
    history: Option<String>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<InviteReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    invite_member(db, session, &relay, &space_id, role, history).await
}

/// `sync_join_space` through the relay `relay_of` builds.
pub(crate) async fn join_space_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    link: String,
    my_name: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<JoinReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    join_space(db, session, &relay, &link, &my_name).await
}

/// `sync_requests` through the relay `relay_of` builds.
pub(crate) async fn requests_command<R: InviteRelay>(
    _db: &Mutex<Connection>,
    service: &SyncService,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<Vec<RequestView>, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    requests(session, &relay).await
}

/// `sync_admit` through the relay `relay_of` builds.
pub(crate) async fn admit_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    invite_id: String,
    code: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<AdmitReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    admit(db, session, &relay, &invite_id, &code).await
}

/// `sync_decline` through the relay `relay_of` builds.
pub(crate) async fn decline_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    invite_id: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<DeclineReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    decline(db, session, &relay, &invite_id).await
}

/// `sync_accept` through the relay `relay_of` builds.
pub(crate) async fn accept_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    code: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<AcceptReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    accept(db, session, &relay, &space_id, &code).await
}

/// `sync_remove` through the relay `relay_of` builds. A run inside the remove that lost its state
/// settles the slot (the session is dropped, as a lost `sync_now` drops it) before the error goes back.
pub(crate) async fn remove_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    account_id: String,
    dry_run: bool,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<RemoveOutcome, &'static str> {
    let mut slot = service.session.lock().await;
    let result = {
        let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
        let relay = relay_of(
            &session.origin,
            session.token.as_ref().map(|token| token.as_str()),
        )?;
        remove(
            db,
            service.copies.as_deref(),
            session,
            &relay,
            &space_id,
            &account_id,
            dry_run,
        )
        .await
    };
    if result == Err(STORE_FAILED)
        && let Ok(mut lost) = service.lost.lock()
    {
        crate::sync::adapter::commands::settle_run(&mut slot, &mut lost, true);
    }
    result
}

/// `sync_leave` through the relay `relay_of` builds. A run inside the leave that lost its state settles the slot, as
/// `remove_command` does.
pub(crate) async fn leave_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<LeaveReply, &'static str> {
    let mut slot = service.session.lock().await;
    let result = {
        let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
        let relay = relay_of(
            &session.origin,
            session.token.as_ref().map(|token| token.as_str()),
        )?;
        leave(db, service.copies.as_deref(), session, &relay, &space_id).await
    };
    if result == Err(STORE_FAILED)
        && let Ok(mut lost) = service.lost.lock()
    {
        crate::sync::adapter::commands::settle_run(&mut slot, &mut lost, true);
    }
    result
}

/// `sync_set_role` through the relay `relay_of` builds: changes a member's role, and settles the lost-run flag like the others.
pub(crate) async fn set_role_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    account_id: String,
    role: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<SetRoleReply, &'static str> {
    let mut slot = service.session.lock().await;
    let result = {
        let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
        let relay = relay_of(
            &session.origin,
            session.token.as_ref().map(|token| token.as_str()),
        )?;
        set_role(
            db,
            service.copies.as_deref(),
            session,
            &relay,
            &space_id,
            &account_id,
            &role,
        )
        .await
    };
    if result == Err(STORE_FAILED)
        && let Ok(mut lost) = service.lost.lock()
    {
        crate::sync::adapter::commands::settle_run(&mut slot, &mut lost, true);
    }
    result
}

/// `sync_summaries` through the relay `relay_of` builds.
pub(crate) async fn summaries_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    summaries: Vec<String>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<SummariesReply, &'static str> {
    let mut slot = service.session.lock().await;
    let result = {
        let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
        let relay = relay_of(
            &session.origin,
            session.token.as_ref().map(|token| token.as_str()),
        )?;
        set_summaries(
            db,
            service.copies.as_deref(),
            session,
            &relay,
            &space_id,
            summaries,
        )
        .await
    };
    if result == Err(STORE_FAILED)
        && let Ok(mut lost) = service.lost.lock()
    {
        crate::sync::adapter::commands::settle_run(&mut slot, &mut lost, true);
    }
    result
}

/// `sync_shared` with no relay call: the summary spaces this account reads, from the session.
pub(crate) async fn shared_command(
    service: &SyncService,
) -> Result<Vec<SharedSpaceView>, &'static str> {
    let slot = service.session.lock().await;
    let session = slot.as_ref().ok_or(NO_SYNC_ACCOUNT)?;
    Ok(shared_spaces(session))
}

fn str_error(code: &'static str) -> String {
    code.to_string()
}

/// Creates a household or summary space (`sync_space_create`).
#[tauri::command]
pub async fn sync_space_create(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    kind: String,
    name: String,
    my_name: String,
    summaries: Option<Vec<String>>,
) -> Result<CreateReply, String> {
    create_space_command(
        &db.0,
        &service,
        kind,
        name,
        my_name,
        summaries,
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// Lists every space the phone knows (`sync_spaces`).
#[tauri::command]
pub async fn sync_spaces(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Vec<SpaceView>, String> {
    let slot = service.session.lock().await;
    spaces_list(&db.0, slot.as_ref()).map_err(str_error)
}

/// Invites someone to a space (`sync_invite`).
#[tauri::command]
pub async fn sync_invite(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    role: Option<String>,
    history: Option<String>,
) -> Result<InviteReply, String> {
    invite_command(&db.0, &service, space_id, role, history, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Sends a join request for the invite a link names (`sync_join_space`).
#[tauri::command]
pub async fn sync_join_space(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    link: String,
    my_name: String,
) -> Result<JoinReply, String> {
    join_space_command(&db.0, &service, link, my_name, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Checks the open invites' join requests (`sync_requests`).
#[tauri::command]
pub async fn sync_requests(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Vec<RequestView>, String> {
    requests_command(&db.0, &service, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Admits a checked join request (`sync_admit`).
#[tauri::command]
pub async fn sync_admit(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    invite_id: String,
    code: String,
) -> Result<AdmitReply, String> {
    admit_command(&db.0, &service, invite_id, code, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Declines or cancels an invite (`sync_decline`).
#[tauri::command]
pub async fn sync_decline(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    invite_id: String,
) -> Result<DeclineReply, String> {
    decline_command(&db.0, &service, invite_id, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Accepts a join the person confirmed (`sync_accept`).
#[tauri::command]
pub async fn sync_accept(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    code: String,
) -> Result<AcceptReply, String> {
    accept_command(&db.0, &service, space_id, code, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Removes a member from a space, re-signing their records (`sync_remove`).
#[tauri::command]
pub async fn sync_remove(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    account_id: String,
    dry_run: Option<bool>,
) -> Result<RemoveOutcome, String> {
    remove_command(
        &db.0,
        &service,
        space_id,
        account_id,
        dry_run.unwrap_or(false),
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// Leaves a space this account belongs to, detaching it from this phone (`sync_leave`).
#[tauri::command]
pub async fn sync_leave(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
) -> Result<LeaveReply, String> {
    leave_command(&db.0, &service, space_id, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Changes a member's role in a space (`sync_set_role`): `admin`, `writer` or `reader`.
#[tauri::command]
pub async fn sync_set_role(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    account_id: String,
    role: String,
) -> Result<SetRoleReply, String> {
    set_role_command(
        &db.0,
        &service,
        space_id,
        account_id,
        role,
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// The members of a space (`sync_members`).
#[tauri::command]
pub async fn sync_members(
    _db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
) -> Result<Vec<MemberView>, String> {
    let slot = service.session.lock().await;
    let session = slot.as_ref().ok_or_else(|| str_error(NO_SYNC_ACCOUNT))?;
    members(session, &space_id).map_err(str_error)
}

/// Switches the summary types a summary space shares on and off (`sync_summaries`).
#[tauri::command]
pub async fn sync_summaries(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    summaries: Vec<String>,
) -> Result<SummariesReply, String> {
    summaries_command(&db.0, &service, space_id, summaries, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// The summary spaces shared with this account (`sync_shared`), read from the session with no relay call.
#[tauri::command]
pub async fn sync_shared(
    service: State<'_, SyncService>,
) -> Result<Vec<SharedSpaceView>, String> {
    shared_command(&service).await.map_err(str_error)
}
