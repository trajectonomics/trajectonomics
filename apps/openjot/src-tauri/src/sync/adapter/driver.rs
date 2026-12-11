//! One sync run (`docs/sync-adapter.md`, "One sync run"). The driver owns the order of the steps and answers what the engine
//! asks for. It runs the engine on the in-memory state, and after every step it saves the state and writes what the step
//! settled in one `IMMEDIATE` transaction. A failed commit reloads the state the database holds and stops the run with
//! `store-failed`, so a crash never leaves the cursor ahead of the rows it covers. When the state cannot be read back either,
//! the run reports that its session must be dropped. No database lock is held across a relay call. Each space the session
//! holds has its own engine state and keys; the run syncs them in turn, and only the ledger space's records reach the mapper.

use std::collections::{BTreeSet, VecDeque};
use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, Transaction, TransactionBehavior, params};
use serde_json::{Value, json};

use crate::sync::adapter::copy;
use crate::sync::adapter::keys::identity_of;
use crate::sync::adapter::relay::{Failure, LogEnvelope, PULL_LIMIT, RelayPort, Reply};
use crate::sync::adapter::share::detach::{demoted_ledger_home, detach_space, tombstoned_spaces};
use crate::sync::adapter::share::ledger::latest_add_author;
use crate::sync::adapter::store::{self, JoinRow};
use crate::sync::adapter::{OsRandom, RunReport, Session, now_ms};
use crate::sync::clock::{self, CLOCK_SQL};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_state::member_of;
use crate::sync::core::merge::RecordState;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::accept::accept as share_accept;
use crate::sync::engine::share::depart::{departure_of, writes_in};
use crate::sync::engine::share::join_request::PendingJoin;
use crate::sync::engine::state::EnvelopeWire;
use crate::sync::engine::{EngineState, Env, Input, Keyring, Output, RecordWire, Request, step};
use crate::sync::mapper::{self, side};
use crate::sync::tables::SYNCED;

/// The most stale (`409`) replies one run takes. The fourth ends the push, and the next run sends again.
pub const MAX_STALE_ROUNDS: u32 = 3;
/// The most pull requests one run sends. A relay that keeps sending pages ends the run quietly, and the next run continues
/// from the cursor the engine holds.
pub const MAX_PULL_PAGES: u32 = 200;
/// The most pages the pending-join scans may read in one run, separate from the passes' `MAX_PULL_PAGES`: a scan that
/// spent the shared budget could end a run at its first pull before any space synced. When it is spent, scanning stops
/// and the joins not yet looked at wait for the next run; the passes keep their full budget.
pub const MAX_SCAN_PAGES: u32 = 20;
/// The refusal a scan aborted on `MAX_SCAN_PAGES` carries inside the driver only. It is never a run's problem or a
/// reply's code: the scan it aborted simply did not finish, so no join is dropped or stored for it.
const SCAN_BUDGET_SPENT: &str = "scan-budget";
/// The most storage-generation changes one run follows. The next one ends the run with `generation-loop`.
pub const MAX_GENERATION_RESTARTS: u32 = 3;
/// The most membership entries a whole-log read takes. Past it, the read is refused as `log-too-large`.
pub const MAX_LOG_ENTRIES: usize = 10_000;
/// The fixed problem a run gives when the relay still lacks the log's entries after the one round of appends a run allows.
pub const LOG_BEHIND: &str = "relay-log-behind";
/// The fixed problem a run gives when the storage generation keeps changing under it.
pub const GENERATION_LOOP: &str = "generation-loop";
/// The fixed problem a whole-log read gives past `MAX_LOG_ENTRIES`.
pub const LOG_TOO_LARGE: &str = "log-too-large";
/// The fixed problem a run gives when a pull page's cursor does not match the changes it carried. The engine
/// refuses the page as `bad-cursor` (a verdict); the driver stops the run with this code, so the refusal is
/// shown instead of swallowed, and no next page is asked for.
pub const BAD_CURSOR: &str = "bad-cursor";
const STORE_FAILED: &str = "store-failed";

/// Why a run ended early. A problem is a fixed code the status shows; `Quiet` ends a run with nothing to report.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Stop {
    Problem(String),
    Quiet,
}

/// A record to flag under Needs review, with its reason code.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Flag {
    pub record_type: String,
    pub id: String,
    pub reason: String,
}

/// A whole membership log, read from its first entry.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WholeLog {
    pub entries: Vec<JsonValue>,
    pub envelopes: Vec<LogEnvelope>,
    pub notice: Option<JsonValue>,
    pub generation: Option<String>,
}

/// Reads every page of a space's membership log, from its first entry. Each page asks for the entries past the last one
/// read; a page that does not move on is refused, and so is a log past `MAX_LOG_ENTRIES`.
pub async fn read_whole_log<R: RelayPort>(relay: &R, space: &str) -> Result<WholeLog, Failure> {
    let mut used = 0;
    let mut total = 0;
    let mut budget = ScanBudget::new(&mut used, &mut total, u32::MAX);
    read_whole_log_counted(relay, space, &mut budget).await
}

/// The pages one caller may still read, counting each page taken against its own limit and against a run's total.
/// The pending-join scans share one of these with `MAX_SCAN_PAGES`, so their pages stay bounded however many joins
/// wait, without spending the passes' budget; the total still counts them, for the run's reporting.
pub(crate) struct ScanBudget<'a> {
    used: &'a mut u32,
    total: &'a mut u32,
    limit: u32,
}

impl<'a> ScanBudget<'a> {
    pub(crate) fn new(used: &'a mut u32, total: &'a mut u32, limit: u32) -> Self {
        ScanBudget { used, total, limit }
    }

    /// True once the limit is spent, so no further page is taken.
    pub(crate) fn spent(&self) -> bool {
        *self.used >= self.limit
    }

    /// Takes one page: refused with `SCAN_BUDGET_SPENT` once the limit is spent, before any relay call is made.
    fn take(&mut self) -> Result<(), Failure> {
        if self.spent() {
            return Err(Failure::Refused(SCAN_BUDGET_SPENT));
        }
        *self.used += 1;
        *self.total += 1;
        Ok(())
    }
}

/// Reads a whole log as `read_whole_log`, taking every page from `budget`. A budget spent partway refuses with
/// `SCAN_BUDGET_SPENT` and gives no log, so the caller can tell an unfinished scan from one that found nothing.
pub(crate) async fn read_whole_log_counted<R: RelayPort>(
    relay: &R,
    space: &str,
    budget: &mut ScanBudget<'_>,
) -> Result<WholeLog, Failure> {
    let mut whole = WholeLog::default();
    let mut after: Option<i64> = None;
    loop {
        budget.take()?;
        let Reply {
            body: page,
            generation,
        } = relay.read_log(space, after).await?;
        whole.generation = generation.or(whole.generation);
        let last = page.entries.last().and_then(|entry| match entry.get("n") {
            Some(JsonValue::Int(n)) => Some(*n),
            _ => None,
        });
        whole.entries.extend(page.entries);
        if whole.entries.len() > MAX_LOG_ENTRIES {
            return Err(Failure::Refused(LOG_TOO_LARGE));
        }
        whole.envelopes.extend(page.envelopes);
        if page.notice.is_some() {
            whole.notice = page.notice;
        }
        if !page.more {
            return Ok(whole);
        }
        match last {
            Some(n) if after.is_none_or(|from| n > from) => after = Some(n),
            _ => return Err(Failure::Refused("relay-bad-reply")),
        }
    }
}

/// The fixed code a failed relay call gives. A relay's own text is never used. A 409 that is not a push's answer is a
/// reply the protocol does not allow, so it is `relay-bad-reply` here.
pub fn code_of(failure: &Failure) -> &'static str {
    match failure {
        Failure::Unauthorized => "relay-unauthorized",
        Failure::SpaceMissing => "space-missing",
        Failure::SpaceDeleted => "space-deleted",
        Failure::Unreachable => "relay-unreachable",
        Failure::Stale(_) => "relay-bad-reply",
        Failure::Rejected { .. } => "relay-refused",
        // `not-head` is a retry cue that admit and the entry append read from the `Failure` itself; as a
        // run's problem it stays `relay-refused`, which a ledger pass tolerates as before.
        Failure::Refused("not-head") => "relay-refused",
        Failure::Refused(code) => code,
    }
}

/// Pulls a space's changes into a state that is not a run's — the accepted state of `sync_accept`, or a pending
/// join's ephemeral one — until the engine asks for no more pages, and gives the records the pulls settled, in seq
/// order. A failed pull ends the walk quietly: the caller decides what an incomplete read means (a kind not yet
/// readable, a card name left `null`). Up to `MAX_PULL_PAGES` pages, as a run sends.
pub(crate) async fn pull_settled<R: RelayPort>(
    relay: &R,
    space: &str,
    state: &mut EngineState,
    keyring: &mut Keyring,
    random: &mut OsRandom,
) -> Vec<RecordState> {
    let mut used = 0;
    let mut total = 0;
    let mut budget = ScanBudget::new(&mut used, &mut total, u32::MAX);
    pull_settled_counted(relay, space, state, keyring, random, &mut budget).await
}

/// Pulls a space's changes as `pull_settled`, taking every pull page from `budget` (the pending-join scans'
/// own budget, as `read_whole_log_counted`). A budget spent partway gives the records settled so far.
pub(crate) async fn pull_settled_counted<R: RelayPort>(
    relay: &R,
    space: &str,
    state: &mut EngineState,
    keyring: &mut Keyring,
    random: &mut OsRandom,
    budget: &mut ScanBudget<'_>,
) -> Vec<RecordState> {
    let mut collected: Vec<RecordState> = Vec::new();
    for _ in 0..MAX_PULL_PAGES {
        let cursor = {
            let mut env = Env {
                now_ms: now_ms(),
                random,
            };
            let outputs = step(state, keyring, Input::SyncNow, &mut env);
            outputs.iter().find_map(|output| match output {
                Output::Request {
                    request: Request::Pull { cursor },
                } => Some(*cursor),
                _ => None,
            })
        };
        let Some(cursor) = cursor else {
            break;
        };
        if budget.take().is_err() {
            break;
        }
        let Ok(reply) = relay.pull(space, cursor, PULL_LIMIT).await else {
            break;
        };
        let outputs = {
            let mut env = Env {
                now_ms: now_ms(),
                random,
            };
            step(
                state,
                keyring,
                Input::Pull {
                    response: to_serde(&reply.body),
                },
                &mut env,
            )
        };
        let mut again = false;
        for output in outputs {
            match output {
                Output::Apply { records } => {
                    collected.extend(records.into_iter().map(|wire| wire.into_record()));
                }
                Output::Request {
                    request: Request::Pull { .. },
                } => again = true,
                _ => {}
            }
        }
        if !again {
            break;
        }
    }
    collected
}

/// The problem a failed relay call is, as a run stops with it.
pub fn stop_of(failure: Failure) -> Stop {
    Stop::Problem(code_of(&failure).to_string())
}

/// True when a problem code is a relay's refusal of a space call — `403` unauthorized, `404` space-missing,
/// `410` space-deleted, or `relay-refused` / `relay-bad-reply` for any other refusal — as opposed to an
/// unreachable relay, a store failure, or an engine problem. A ledger space refused this way is unreadable,
/// not a reason to stop the run before the personal space (ADR 0010, decision 7).
fn relay_refused(code: &str) -> bool {
    matches!(
        code,
        "relay-unauthorized"
            | "space-missing"
            | "space-deleted"
            | "relay-refused"
            | "relay-bad-reply"
    )
}

/// One run of the sync: the session it works on, the relay it talks to, the database and the folder of daily copies.
pub struct Run<'a, R: RelayPort> {
    db: &'a Mutex<Connection>,
    relay: &'a R,
    session: &'a mut Session,
    /// The space the engine steps and the relay calls of this part of the run work on. A run moves through the session's
    /// spaces in turn (`sync_spaces`), and starts on the ledger space.
    space: String,
    copies: Option<&'a Path>,
    random: OsRandom,
    appends_open: bool,
    append_rounds: u32,
    stale_rounds: u32,
    /// Batches sent in this run, stale or not.
    batches: u32,
    /// True once the relay accepted a batch in this run.
    pushed: bool,
    /// True while the push phase runs. A `PushReady` output is acted on only then.
    pushing: bool,
    /// Pull requests the passes sent in this run, counted against `MAX_PULL_PAGES`.
    pass_pages: u32,
    /// Pages the pending-join scans read in this run, counted against their own `MAX_SCAN_PAGES`.
    scan_pages: u32,
    /// Every page this run sent or read, the scans' pages included, for the run's reporting. The two budgets
    /// above are separate, so a scan page never spends a pass page (or the other way round).
    pages: u32,
    /// Storage-generation changes this run has met.
    restarts: u32,
    /// True when the state could not be saved or read back. The caller then drops the session.
    lost: bool,
    /// True while a `space-deleted` failure is being checked against the space's log. A failure of that log read
    /// itself must not start a second check.
    checking_deleted: bool,
    /// Records this run wrote into the database: the mapper's written count, summed over the run's commits.
    applied: usize,
    /// True once this run detached a space after the personal space's last pass: the tombstones and any ledger moved home
    /// are in the personal space's state but not pushed yet, so the run makes one more personal pass.
    personal_stale: bool,
}

/// What one pending-join scan came to. `BudgetSpent` and `Unknown` are no answer at all — the scan did not finish,
/// or the relay could not be reached or gave a reply the protocol does not allow — so they store and drop nothing,
/// unlike `NoAdd`, where the relay answered and the log holds no `add` for this account (or refused this account
/// the log, or the space is gone).
enum ScanOutcome {
    Waiting(String),
    NoAdd,
    BudgetSpent,
    Unknown,
}

impl<'a, R: RelayPort> Run<'a, R> {
    pub fn new(
        db: &'a Mutex<Connection>,
        relay: &'a R,
        session: &'a mut Session,
        copies: Option<&'a Path>,
    ) -> Self {
        let space = session.ledger_space.clone();
        Run {
            db,
            relay,
            session,
            space,
            copies,
            random: OsRandom,
            appends_open: false,
            append_rounds: 0,
            stale_rounds: 0,
            batches: 0,
            pushed: false,
            pushing: false,
            pass_pages: 0,
            scan_pages: 0,
            pages: 0,
            restarts: 0,
            lost: false,
            checking_deleted: false,
            applied: 0,
            personal_stale: false,
        }
    }

    /// True when the run's state could not be saved or read back, so its session must be dropped.
    pub fn lost(&self) -> bool {
        self.lost
    }

    /// The records this run wrote into the database.
    pub fn applied(&self) -> usize {
        self.applied
    }

    /// One full sync: the account step, then the sync of each space the session holds (`sync_spaces`). A run starts with no
    /// warnings, so a run that stops at the account step does not show the last run's.
    pub async fn sync(&mut self) -> Result<(), Stop> {
        self.session.warnings.clear();
        self.session.report = RunReport::default();
        // Every space the session holds is deleted: there is nothing to sync, so the run makes no relay call at all
        // (not even the account step).
        if self.session.spaces_to_sync().is_empty() {
            return Ok(());
        }
        self.me_step().await?;
        self.sync_spaces().await
    }

    /// The per-space part of a run, once for each space the session syncs, in `spaces_to_sync` order (ADR 0010,
    /// decision 7): the ledger space first (whatever `ledger_space` is before this run follows any new pointer, so
    /// a device that just created a household pushes the household's records before the pointer), then the personal
    /// space when it differs, then the `sync.ledger` pointer is followed with what the personal pass brought, and
    /// finally every other accepted space, by space id. Before the passes, the pending joins are looked at. A
    /// pointer the run cannot read does not stop it (see `handle_ledger_pointer`); when the pointer switches the
    /// ledger, the new ledger space syncs on the next run, not again in this one. A problem in one space's pass
    /// ends the run: a relay or a store problem would meet the next space too — except the ledger space's own
    /// pass being refused by the relay, which warns `ledger-space-unreadable`, leaves the ledger and the pointer
    /// as they are, and goes on to the personal pass, the pointer and the other spaces (ADR 0010, decision 7,
    /// until removal is handled). An unreachable relay and store failures still end the run, as does any problem
    /// in another space's pass. A space whose engine state is deleted is skipped, so it gets no relay call; a
    /// pass that learns mid-run that its space was deleted ends only that pass, and the run goes on.
    async fn sync_spaces(&mut self) -> Result<(), Stop> {
        self.scan_pending_joins().await;
        // A space another device of the account detached is detached before any pass runs on it (cli ADR 0095, section 11).
        self.detach_tombstoned()?;
        let ledger = self.session.ledger_space.clone();
        let personal = self.session.personal_space.clone();
        let mut done: BTreeSet<String> = BTreeSet::new();
        if self.syncable(&ledger) {
            self.space = ledger.clone();
            match self.sync_pass().await {
                Ok(()) => {}
                Err(_) if self.space_deleted() => {}
                Err(Stop::Problem(code)) if relay_refused(&code) => {
                    self.session.warn("ledger-space-unreadable");
                }
                Err(stop) => return Err(stop),
            }
            done.insert(ledger.clone());
        }
        if personal != ledger && self.syncable(&personal) {
            self.space = personal.clone();
            match self.sync_pass().await {
                Ok(()) => {}
                Err(_) if self.space_deleted() => {}
                Err(stop) => return Err(stop),
            }
            done.insert(personal.clone());
        }
        self.handle_ledger_pointer().await?;
        // Every other accepted space, by space id. The ledger the pointer just switched to is not among them: it
        // syncs on the next run (and `spaces_to_sync` would now list it first, so it is excluded here too).
        let switched_to = self.session.ledger_space.clone();
        for space in self.session.spaces_to_sync() {
            // A space an earlier pass in this run detached is no longer held, and is not synced again.
            if done.contains(&space)
                || space == switched_to
                || !self.session.spaces.contains_key(&space)
            {
                continue;
            }
            self.space = space.clone();
            match self.sync_pass().await {
                Ok(()) => {}
                Err(_) if self.space_deleted() => {}
                Err(stop) => return Err(stop),
            }
            done.insert(space);
        }
        // A departure after the personal pass wrote its tombstones and any moved ledger rows into the personal space: this
        // one more personal pass sends them, and detaches the spaces another device of the account tombstoned.
        self.detach_tombstoned()?;
        if self.personal_stale && self.session.spaces.contains_key(&personal) {
            self.space = personal;
            self.sync_pass().await?;
        }
        Ok(())
    }

    /// Detaches every space this phone holds that the personal space has tombstoned a `sync.joined` for (cli ADR 0095, section
    /// 11): another device of the account left it or detached it, and that tombstone reached this phone. Reported as `other-device`.
    fn detach_tombstoned(&mut self) -> Result<(), Stop> {
        for space in tombstoned_spaces(self.session) {
            self.depart(&space, "other-device")?;
        }
        Ok(())
    }

    /// Detaches one departed or tombstoned space (cli ADR 0095, section 11), then marks the personal space as needing a pass: the
    /// detach wrote its tombstones, and any ledger it moved home, into the personal space. A store failure drops the session,
    /// since the state the run holds may then be ahead of the database.
    fn depart(&mut self, space: &str, reason: &'static str) -> Result<(), Stop> {
        self.personal_stale = true;
        detach_space(self.db, self.session, space, reason).map_err(|code| {
            if code == STORE_FAILED {
                self.lost = true;
            }
            Stop::Problem(code.to_string())
        })
    }

    /// Takes the ledger home when this account was demoted in the ledger space (cli ADR 0095, section 11a). A move marks the
    /// personal space as needing a pass: the tombstone of its `sync.ledger` pointer and the moved rows are in its state but not
    /// pushed yet. A store failure drops the session, as a departure does.
    fn demote_ledger_home(&mut self) -> Result<(), Stop> {
        let moved = demoted_ledger_home(self.db, self.session).map_err(|code| {
            if code == STORE_FAILED {
                self.lost = true;
            }
            Stop::Problem(code.to_string())
        })?;
        if moved {
            self.personal_stale = true;
        }
        Ok(())
    }

    /// Follows the pointer, but never lets an unreadable ledger space stop the run (ADR 0010, decision 7: a ledger
    /// space that can't be read leaves the pointer and the ledger as they are, with a warning). Only an
    /// `Unreachable` failure ends the run; any other refusal adds `ledger-space-unreadable` to the run's warnings.
    async fn handle_ledger_pointer(&mut self) -> Result<(), Stop> {
        match crate::sync::adapter::share::ledger::follow_pointer(self.db, self.relay, self.session)
            .await
        {
            Ok(_) => Ok(()),
            Err(Stop::Problem(code)) if code == "space-untrusted" => {
                self.session.warn("ledger-space-unreadable");
                Ok(())
            }
            Err(stop) => Err(stop),
        }
    }

    /// Looks at the pending joins (`sync_joins`), at most three a run, oldest first: reads the space's whole log,
    /// and when an `add` naming this account with this account's keys is there, stores what the confirmation
    /// screen shows (`inviterName`, `inviterSafetyCode`, `role`) in `waiting_json`. A join already learned about
    /// (`waiting_json` set) is never dropped by age: the person can still accept or decline it, however old the
    /// request is. One whose `inviterName` is still `null` is scanned again (in a `from-now` admit this phone
    /// can scan before the inviter's rewritten card is pushed, so the name arrives only later); once a name is
    /// stored it is not scanned again. A join older than seven days with nothing learned yet is
    /// scanned first, through this same capped scan, and dropped only when that scan finds no `add` for this
    /// account; when the scan finds one, `waiting_json` is stored as usual and the row is kept. The scans have
    /// their own budget of at most `MAX_SCAN_PAGES` pages in a run, separate from the passes' budget (their pages
    /// still count in the run's total): when it is spent, scanning stops and the joins not yet looked at wait
    /// for the next run, and a scan it cut short neither stores nor drops anything. The inviter's card name is read through an
    /// ephemeral accept and pull when that checks out, else it stays `null`. A run never syncs a pending space and
    /// never trusts it before `sync_accept`: nothing here is kept, written to the space, or switched. Best effort
    /// per join: a space the relay will not show (declined, or not yet admitted) keeps what it had, and never
    /// fails the run.
    async fn scan_pending_joins(&mut self) {
        let joins = {
            let Ok(conn) = self.db.lock() else {
                return;
            };
            store::load_joins(&conn).unwrap_or_default()
        };
        let cutoff = now_ms() as i64 - 7 * 24 * 60 * 60 * 1000;
        // A join a run already learned about (`waiting_json` set) is never dropped by age, and is not scanned
        // again once it has an inviter name. One whose `inviterName` is still `null` (or unreadable) is scanned
        // again, so the name can arrive on a later run. One run scans at most three joins, oldest first,
        // whatever their age: an old join with nothing learned is among them (oldest first), so it is scanned
        // before any drop is considered. The scans read under their own page budget (`MAX_SCAN_PAGES`),
        // separate from the passes' budget; their pages still count in this run's total.
        let mut pending: Vec<JoinRow> = joins
            .into_iter()
            .filter(|join| {
                !self.session.spaces.contains_key(&join.space_id)
                    && match &join.waiting_json {
                        None => true,
                        Some(text) => serde_json::from_str::<Value>(text)
                            .ok()
                            .and_then(|value| value.get("inviterName").cloned())
                            .is_none_or(|name| name.is_null()),
                    }
            })
            .collect();
        pending.sort_by_key(|join| join.requested_at.unwrap_or(0));
        for mut join in pending.into_iter().take(3) {
            if self.scan_pages >= MAX_SCAN_PAGES {
                break;
            }
            match self.pending_waiting(&join).await {
                ScanOutcome::Waiting(waiting) => {
                    join.waiting_json = Some(waiting);
                    if let Ok(conn) = self.db.lock() {
                        let _ = store::put_join(&conn, &join);
                    }
                }
                // The scan budget is spent: nothing was learned and nothing is dropped. The joins not yet
                // looked at wait for the next run, and the passes keep their full budget.
                ScanOutcome::BudgetSpent => break,
                // An offline phone must not drop a join that may have been admitted while it was away.
                ScanOutcome::Unknown => {}
                ScanOutcome::NoAdd => {
                    // The scan found no `add` for this account. Only then may an older-than-seven-days join
                    // with nothing learned yet be dropped; a fresh one, and a rescanned waiting one, simply
                    // keeps what it had for a later run.
                    if join.waiting_json.is_none()
                        && join.requested_at.is_some_and(|at| at < cutoff)
                        && let Ok(conn) = self.db.lock()
                    {
                        let _ = store::drop_join(&conn, &join.space_id);
                    }
                }
            }
        }
    }

    /// What a run learns about one pending join: the `waiting_json` text when this account's `add` is in the
    /// space's log under this account's keys, `NoAdd` while it is not (yet) there, and `BudgetSpent` when the
    /// scans' own page budget ran out before the log could be read.
    async fn pending_waiting(&mut self, join: &JoinRow) -> ScanOutcome {
        let whole = {
            let mut budget =
                ScanBudget::new(&mut self.scan_pages, &mut self.pages, MAX_SCAN_PAGES);
            match read_whole_log_counted(self.relay, &join.space_id, &mut budget).await {
                Ok(whole) => whole,
                Err(Failure::Refused(SCAN_BUDGET_SPENT)) => return ScanOutcome::BudgetSpent,
                Err(Failure::Unauthorized | Failure::SpaceMissing | Failure::SpaceDeleted) => {
                    return ScanOutcome::NoAdd;
                }
                Err(_) => return ScanOutcome::Unknown,
            }
        };
        let Ok(replayed) = replay_log(
            &whole.entries,
            &ReplayOptions {
                space_id: join.space_id.clone(),
                remembered: None,
            },
        ) else {
            return ScanOutcome::NoAdd;
        };
        let account = self.session.account_id.clone();
        let Some(member) = member_of(&replayed, &account).cloned() else {
            return ScanOutcome::NoAdd;
        };
        let Some(ours) = self
            .session
            .personal()
            .and_then(|space| space.keyring.identity_public())
        else {
            return ScanOutcome::NoAdd;
        };
        if member.public_keys.x25519 != to_hex(ours.0) || member.public_keys.ed25519 != to_hex(ours.1) {
            return ScanOutcome::NoAdd;
        }
        let inviter =
            latest_add_author(&whole.entries, &account).unwrap_or_else(|| account.clone());
        let safety = member_of(&replayed, &inviter).and_then(|inviter_member| {
            safety_code(
                &from_hex(&inviter_member.public_keys.x25519).ok()?,
                &from_hex(&inviter_member.public_keys.ed25519).ok()?,
            )
            .ok()
        });
        let name = match (&join.genesis, &safety) {
            (Some(genesis), Some(code)) => {
                self.pending_inviter_name(join, &whole, genesis, &inviter, code)
                    .await
            }
            _ => None,
        };
        ScanOutcome::Waiting(
            serde_json::json!({
                "inviterName": name,
                "inviterSafetyCode": safety,
                "role": member.role.as_str(),
            })
            .to_string(),
        )
    }

    /// The inviter's card name for a pending join, read through an ephemeral accept (whose code is the inviter's
    /// own, from the log) and pull. `None` when either does not check out: the name is a claim the person compares
    /// with the safety code, never a trust decision.
    async fn pending_inviter_name(
        &mut self,
        join: &JoinRow,
        whole: &WholeLog,
        genesis: &str,
        inviter: &str,
        code: &str,
    ) -> Option<String> {
        let account = self.session.account_id.clone();
        let identity = self
            .session
            .personal()
            .and_then(|space| identity_of(&space.keyring))?;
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
        let pending = PendingJoin {
            space_id: join.space_id.clone(),
            invite_id: join.invite_id.clone().unwrap_or_default(),
            genesis: genesis.to_string(),
            inviter: inviter.to_string(),
            requested_at: join.requested_at.unwrap_or(0),
        };
        let mut accepted = {
            let mut random = OsRandom;
            let mut env = Env {
                now_ms: now_ms(),
                random: &mut random,
            };
            share_accept(
                &whole.entries,
                &envelopes,
                &pending,
                &identity,
                &account,
                code,
                None,
                &mut env,
            )
            .ok()?
        };
        let mut random = OsRandom;
        let pulled = {
            let mut budget =
                ScanBudget::new(&mut self.scan_pages, &mut self.pages, MAX_SCAN_PAGES);
            pull_settled_counted(
                self.relay,
                &join.space_id,
                &mut accepted.state,
                &mut accepted.keyring,
                &mut random,
                &mut budget,
            )
            .await
        };
        pulled
            .iter()
            .find(|record| record.record_type == "sync.card" && record.id == inviter)
            .and_then(|record| match record.fields.get("name") {
                Some((JsonValue::Str(name), _)) => Some(name.clone()),
                _ => None,
            })
    }

    /// The account step, the first thing every run does (`docs/sync-adapter.md`, "The account step"). It reads `GET /v1/me`.
    /// When the relay holds the account's keys back after a restore, it puts the phone's bundle back (ADR 0002, decision 11).
    /// A `stale-version` refusal means the relay already holds a bundle at least as new, and the run goes on. Any other failure
    /// stops the run with its code. The account step reads the storage generation the ledger space holds, so it runs on that
    /// space.
    async fn me_step(&mut self) -> Result<(), Stop> {
        self.space = self.session.ledger_space.clone();
        let reply = match self.relay.me().await {
            Ok(reply) => reply,
            Err(Failure::SpaceDeleted) => return Err(self.fail(Failure::SpaceDeleted).await),
            Err(failure) => return Err(stop_of(failure)),
        };
        let outputs = if self.changed(reply.generation.as_deref()) {
            self.restart(reply.generation)?
        } else {
            self.generation(reply.generation)?
        };
        self.drain(outputs).await?;
        if reply.body.keys_held {
            self.put_back_keys().await?;
        }
        Ok(())
    }

    /// Puts the phone's own bundle back on the relay (`PUT /v1/me/keys`). The bundle is the one the `sync_engine` row keeps.
    async fn put_back_keys(&mut self) -> Result<(), Stop> {
        let stored = {
            let conn = self.db.lock().map_err(|_| store_failed())?;
            store::load(&conn)
                .map_err(|_| store_failed())?
                .and_then(|row| row.bundle_json)
        };
        let bundle: Value = stored
            .as_deref()
            .and_then(|text| serde_json::from_str(text).ok())
            .ok_or_else(store_failed)?;
        match self.relay.put_keys(&bundle).await {
            Ok(_) | Err(Failure::Refused("stale-version")) => Ok(()),
            Err(Failure::SpaceDeleted) => Err(self.fail(Failure::SpaceDeleted).await),
            Err(failure) => Err(stop_of(failure)),
        }
    }

    /// The daily copy, the recheck, the local records, a pull, a push, and, after a push, a settled pull and the device
    /// comparison.
    async fn sync_pass(&mut self) -> Result<(), Stop> {
        // Whether this pass pushed is per space: the settle-and-compare step follows only this space's push.
        self.pushed = false;
        // A personal pass pushes whatever a departure earlier in this run wrote into the personal space.
        if self.space == self.session.personal_space {
            self.personal_stale = false;
        }
        // A batch an earlier run sent and never settled (the app was killed during the push) is unknown here. Its records
        // stay dirty, and the next push's answer, a `409` or an acceptance, settles them.
        self.step(Input::PushAbort)?;
        self.daily_copy();
        let log_fresh = self.log_step().await?;
        // A departure is read off the log that this step adopted (cli ADR 0095, section 11). The space is detached, and this pass
        // ends with no recheck, pull, duties, push or comparison on it.
        if log_fresh && self.space != self.session.personal_space {
            let reason = self
                .session
                .space(&self.space)
                .and_then(|synced| departure_of(&synced.state, &self.session.personal_space));
            if let Some(reason) = reason {
                let space = self.space.clone();
                return self.depart(&space, reason);
            }
        }
        let outputs = self.step(Input::Recheck)?;
        self.drain(outputs).await?;
        self.record_local().await?;
        let outputs = self.step(Input::SyncNow)?;
        self.drain(outputs).await?;
        // A ledger holder demoted to a role that cannot write takes its ledger home AFTER the pull lands
        // (cli ADR 0095, section 11a), so any household changes synced before the demotion come home with it.
        if log_fresh
            && self.space != self.session.personal_space
            && self.space == self.session.ledger_space
        {
            self.demote_ledger_home()?;
        }
        // The duties of a shared space (step 6): the owed re-signs run after the pull. When one pushed
        // anything, one more pull books the new seqs; the re-signed changes merge unchanged.
        if self.space != self.session.personal_space {
            let space = self.space.clone();
            let pushed = crate::sync::adapter::share::duties::run_duties(
                self.db,
                self.relay,
                self.session,
                &space,
                log_fresh,
            )
            .await?;
            if pushed {
                let outputs = self.step(Input::SyncNow)?;
                self.drain(outputs).await?;
            }
        }
        // A reader never pushes: the relay refuses a push from anyone who does not write in the space, so a
        // reader's pass pulls only, with no push, settle or compare.
        let can_write = self
            .session
            .space(&self.space)
            .is_some_and(|space| writes_in(&space.state));
        if can_write {
            self.push_phase().await?;
            if self.pushed {
                self.settle_and_compare().await?;
            }
        }
        Ok(())
    }

    /// The settled pull after a push, then the device comparison. The comparison writes this device's `sync.device` record
    /// and asks for it to be pushed (`push-ready`), so a `PushReady` is acted on here as in the push phase. Both run after
    /// the local records and the first pull, so nothing is pushed before them.
    async fn settle_and_compare(&mut self) -> Result<(), Stop> {
        self.pushing = true;
        let outcome = self.settle_then_compare().await;
        self.pushing = false;
        outcome
    }

    async fn settle_then_compare(&mut self) -> Result<(), Stop> {
        let outputs = self.step(Input::SyncNow)?;
        self.drain(outputs).await?;
        let outputs = self.step(Input::Compare)?;
        self.answer_comparison(outputs).await
    }

    /// Answers the comparison's outputs. Its requests, the device record's push (`PushReady`), are answered before the
    /// comparison's problem stops the run, so a `devices-disagree` run still sends its device record (`docs/sync-adapter.md`,
    /// step 6). Draining the problem first would leave that push queued behind it, to be sent by the next run.
    async fn answer_comparison(&mut self, outputs: Vec<Output>) -> Result<(), Stop> {
        let (problems, requests): (Vec<Output>, Vec<Output>) = outputs
            .into_iter()
            .partition(|output| matches!(output, Output::Problem { .. }));
        self.drain(requests).await?;
        match problems.into_iter().next() {
            Some(Output::Problem { code }) => Err(Stop::Problem(code)),
            _ => Ok(()),
        }
    }

    /// Runs the push phase: batches are prepared and sent while records need pushing. A stale reply pulls and prepares again
    /// (the engine asks for the pull), and the stale rounds are bounded in `push_batch`.
    async fn push_phase(&mut self) -> Result<(), Stop> {
        self.pushing = true;
        let outcome = self.push_loop().await;
        self.pushing = false;
        outcome
    }

    /// Prepares and sends batches while records need pushing. The loop ends when no batch was sent, so a record that cannot
    /// be pushed yet (held, waiting or quarantined) cannot keep it going.
    async fn push_loop(&mut self) -> Result<(), Stop> {
        while !self.dirty_empty() {
            let sent_before = self.batches;
            let outputs = self.prepare()?;
            self.drain(outputs).await?;
            if self.batches == sent_before {
                break;
            }
        }
        Ok(())
    }

    /// Asks the engine for one push batch. A problem that comes with a batch, and `too-large` on its own, is a warning on
    /// the status: the records that can be sent still go, and the run goes on. Any other problem stops the run.
    fn prepare(&mut self) -> Result<Vec<Output>, Stop> {
        let outputs = self.step(Input::PreparePush)?;
        let sends = outputs.iter().any(|output| {
            matches!(
                output,
                Output::Request {
                    request: Request::Push { .. }
                }
            )
        });
        let mut kept = Vec::with_capacity(outputs.len());
        for output in outputs {
            match output {
                Output::Problem { code } if sends || code == "too-large" => {
                    self.session.warn(&code)
                }
                other => kept.push(other),
            }
        }
        Ok(kept)
    }

    /// True when the current space has no record waiting to be pushed.
    fn dirty_empty(&self) -> bool {
        self.session
            .space(&self.space)
            .is_none_or(|space| space.state.dirty.is_empty())
    }

    /// The person's decision on a held sync, then a sync. The local rows are read first, so the decision is made on the
    /// person's newest edits: a deny pushes the device's own versions, and an edit made since the last run must be among them.
    /// The decision is applied to the engine and the rows before the account step, so an account step that fails (an offline
    /// phone) keeps it: the run's problem is the network part's, and the next run pushes or settles what the decision left.
    pub async fn decide(&mut self, approve: bool) -> Result<(), Stop> {
        self.session.warnings.clear();
        self.session.report = RunReport::default();
        // A deleted space offers no decision: the status shows `deleted` above `held`, and no run may start for it.
        if self.session.spaces_to_sync().is_empty() {
            return Ok(());
        }
        self.record_local().await?;
        let input = if approve { Input::Approve } else { Input::Deny };
        let outputs = self.step(input)?;
        self.drain(outputs).await?;
        self.me_step().await?;
        self.sync_spaces().await
    }

    /// Records how the run ended: its problem, if any, and when it finished.
    pub fn finish(&mut self, outcome: &Result<(), Stop>) {
        self.session.problem = match outcome {
            Err(Stop::Problem(code)) => Some(code.clone()),
            _ => None,
        };
        let at = now_ms() as i64;
        self.session.last_run_at = Some(at);
        if let Ok(conn) = self.db.lock() {
            let _ = store::stamp_run(&conn, at);
        }
    }

    /// Takes the daily copy if it is due. A failure is a notice on the status, and the run goes on.
    fn daily_copy(&mut self) {
        let Some(folder) = self.copies else {
            return;
        };
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let written = match self.db.lock() {
            Ok(conn) => copy::copy_due(&conn, folder, &today),
            Err(_) => Err("the database lock is poisoned".to_string()),
        };
        self.session.notice = written.err().map(|_| "copy-failed".to_string());
    }

    /// Lists the records the mapper holds, and sends them. The rows it skipped are flagged, with their reasons. Only the ledger
    /// space's records come from the mapper, so another space gets none of them.
    async fn record_local(&mut self) -> Result<(), Stop> {
        if self.space != self.session.ledger_space {
            return Ok(());
        }
        let listed = {
            let conn = self.db.lock().map_err(|_| store_failed())?;
            mapper::list_records(&conn).map_err(|_| store_failed())?
        };
        let flags: Vec<Flag> = listed
            .skipped
            .iter()
            .filter_map(|skip| {
                SYNCED
                    .iter()
                    .find(|synced| synced.table == skip.table)
                    .map(|synced| Flag {
                        record_type: synced.record_type.to_string(),
                        id: skip.id.clone(),
                        reason: skip.reason.to_string(),
                    })
            })
            .collect();
        let records = listed.records.iter().map(RecordWire::of).collect();
        let outputs = self.step_with(Input::LocalRecords { records }, &flags)?;
        self.drain(outputs).await
    }

    /// Runs one input on the engine, then saves what it settled.
    fn step(&mut self, input: Input) -> Result<Vec<Output>, Stop> {
        self.step_with(input, &[])
    }

    fn step_with(&mut self, input: Input, flags: &[Flag]) -> Result<Vec<Output>, Stop> {
        let space = self.space.clone();
        let Some(current) = self.session.space_mut(&space) else {
            return Err(store_failed());
        };
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut self.random,
        };
        let outputs = step(&mut current.state, &mut current.keyring, input, &mut env);
        let saved = serde_json::to_string(&current.state).map_err(|_| store_failed())?;
        self.persist(&space, &outputs, flags, &saved)?;
        Ok(outputs)
    }

    /// Writes what a step settled in one transaction with the saved state of the space it ran on. A failure reloads that
    /// space's state the database holds; when that fails too, the run is marked lost.
    fn persist(
        &mut self,
        space: &str,
        outputs: &[Output],
        flags: &[Flag],
        saved: &str,
    ) -> Result<(), Stop> {
        let mapped = space == self.session.ledger_space;
        match commit(self.db, space, mapped, outputs, flags, saved, now_ms()) {
            Ok(written) => {
                self.applied += written;
                Ok(())
            }
            Err(_) => {
                if !self.reload() {
                    self.lost = true;
                }
                Err(store_failed())
            }
        }
    }

    /// Puts the engine state the database holds for the current space back in memory, after a commit failed. Gives false when
    /// that state cannot be read back. The session is then dropped, so no later commit can save a state ahead of its rows.
    fn reload(&mut self) -> bool {
        let Ok(conn) = self.db.lock() else {
            return false;
        };
        let Ok(Some(row)) = store::load_space(&conn, &self.space) else {
            return false;
        };
        let Some(state) = row
            .engine_json
            .and_then(|text| serde_json::from_str::<EngineState>(&text).ok())
        else {
            return false;
        };
        let Some(current) = self.session.space_mut(&self.space) else {
            return false;
        };
        current.state = state;
        true
    }

    /// Answers the requests and the stops a step gave, in order, until none is left.
    async fn drain(&mut self, outputs: Vec<Output>) -> Result<(), Stop> {
        let mut queue: VecDeque<Output> = outputs.into();
        while let Some(output) = queue.pop_front() {
            match output {
                Output::Request { request } => {
                    let next = match request {
                        Request::Pull { cursor } => self.pull_page(cursor).await?,
                        // Records waiting to be pushed are sent only in the push phase, after the local records and the pull.
                        Request::PushReady => {
                            if self.pushing {
                                self.prepare()?
                            } else {
                                Vec::new()
                            }
                        }
                        Request::Push { body } => self.push_batch(body).await?,
                        Request::AppendLog { entry, envelopes } => {
                            self.append(entry, envelopes).await?
                        }
                        Request::FetchLog => self.fetch_log().await?,
                    };
                    queue.extend(next);
                }
                Output::Problem { code } => return Err(Stop::Problem(code)),
                // A verdict (a refusal, a hold, `superseded` among them) and the records an apply wrote are not problems.
                Output::Verdict { .. }
                | Output::Apply { .. }
                | Output::Compared { .. }
                | Output::LocalRefused { .. } => {}
            }
        }
        Ok(())
    }

    /// True when the session holds the space and its engine state is not deleted, so a pass may run on it.
    fn syncable(&self, space: &str) -> bool {
        self.session
            .space(space)
            .is_some_and(|space| !space.state.deleted)
    }

    /// True when the current space's engine state is deleted: the owner deleted it and the engine accepted the notice.
    fn space_deleted(&self) -> bool {
        self.session
            .space(&self.space)
            .is_some_and(|space| space.state.deleted)
    }

    /// A relay call that failed: the engine learns of an unreachable or deleted space, and the run stops with its code.
    ///
    /// A `410` is a claim, not proof (ADR 0007, T2): the engine is told the space may be deleted, and then the space's
    /// log is read, which feeds the owner's notice when the log carries one. Only then, when the engine state is
    /// deleted, does the run end without a problem; the state the notice settled was already saved after its step.
    /// Any other outcome — no notice in the log, or the log read itself failing (a lapsed `410`, or unreachable) —
    /// stops the run with `space-deleted`, never with the log read's own code. A store failure keeps its own code.
    async fn fail(&mut self, failure: Failure) -> Stop {
        match failure {
            Failure::Unreachable => {
                if let Err(stop) = self.step(Input::Unavailable) {
                    return stop;
                }
                stop_of(Failure::Unreachable)
            }
            Failure::SpaceDeleted => {
                if let Err(stop) = self.step(Input::SpaceDeleted) {
                    return stop;
                }
                if self.space_deleted() {
                    // Already deleted before this call (the notice was accepted by an earlier step or run).
                    return Stop::Quiet;
                }
                if self.checking_deleted {
                    // The log read that is checking this very claim has failed: do not check again.
                    return Stop::Problem("space-deleted".to_string());
                }
                self.checking_deleted = true;
                // Boxed: `fail` reaches `fetch_log` (and `drain` below), which reach `fail` again, so the
                // recursive futures need this indirection to have a finite size.
                let fetched = Box::pin(self.fetch_log()).await;
                self.checking_deleted = false;
                match fetched {
                    Ok(outputs) => {
                        if self.space_deleted() {
                            // The log read just confirmed the deletion: do not drain any queued requests
                            // (such as an AppendLog from `log_due`) to a space the engine now treats as deleted.
                            return Stop::Quiet;
                        }
                        // The log's steps have already run (and saved) inside `fetch_log`; answering any requests
                        // they gave must not turn a confirmed deletion back into a problem. Other drain errors
                        // (such as an unreachable relay) are ignored so the caller still reports `space-deleted`.
                        match Box::pin(self.drain(outputs)).await {
                            Err(Stop::Problem(code)) if code == STORE_FAILED => {
                                return Stop::Problem(code);
                            }
                            _ => {}
                        }
                        if self.space_deleted() {
                            Stop::Quiet
                        } else {
                            Stop::Problem("space-deleted".to_string())
                        }
                    }
                    Err(Stop::Problem(code)) if code == STORE_FAILED => Stop::Problem(code),
                    Err(_) => Stop::Problem("space-deleted".to_string()),
                }
            }
            other => stop_of(other),
        }
    }

    /// The generation a reply named, given to the engine before the reply's body. Only the first generation the device sees
    /// is recorded this way: a change goes through `restart`.
    fn generation(&mut self, generation: Option<String>) -> Result<Vec<Output>, Stop> {
        match generation {
            Some(generation) => self.step(Input::Generation {
                generation: Some(generation),
            }),
            None => Ok(Vec::new()),
        }
    }

    /// True when a reply names a storage generation other than the one the engine holds (a relay restored from a backup).
    fn changed(&self, generation: Option<&str>) -> bool {
        let known = self
            .session
            .space(&self.space)
            .and_then(|space| space.state.generation.as_deref());
        matches!(
            (known, generation),
            (Some(known), Some(named)) if known != named
        )
    }

    /// A reply named a new storage generation. The engine starts the sync again from seq 0: its outputs are a pull from 0 and
    /// a fetch of the log. The reply's body is not fed. A run follows at most `MAX_GENERATION_RESTARTS` changes; the next
    /// one ends it with `generation-loop`.
    fn restart(&mut self, generation: Option<String>) -> Result<Vec<Output>, Stop> {
        self.restarts += 1;
        if self.restarts > MAX_GENERATION_RESTARTS {
            return Err(Stop::Problem(GENERATION_LOOP.to_string()));
        }
        self.step(Input::Generation { generation })
    }

    async fn pull_page(&mut self, cursor: i64) -> Result<Vec<Output>, Stop> {
        // A run's passes send at most `MAX_PULL_PAGES` pulls, counted apart from the pending-join scans' own
        // budget, so a scan never shortens them. The run ends quietly at the cap, and the next run continues
        // from the cursor the engine holds.
        self.pages += 1;
        self.pass_pages += 1;
        if self.pass_pages > MAX_PULL_PAGES {
            return Err(Stop::Quiet);
        }
        let relay = self.relay;
        let space = self.space.clone();
        let reply = match relay.pull(&space, cursor, PULL_LIMIT).await {
            Ok(reply) => reply,
            Err(failure) => return Err(self.fail(failure).await),
        };
        if self.changed(reply.generation.as_deref()) {
            return self.restart(reply.generation);
        }
        let mut outputs = self.generation(reply.generation)?;
        outputs.extend(self.step(Input::Pull {
            response: to_serde(&reply.body),
        })?);
        // A page refused for its cursor carries no next-page request, so draining it would neither loop nor
        // ask for another page; it would only swallow the refusal and go on to push. Stop the run instead,
        // as the CLI stops its pull, so the person sees `bad-cursor`.
        if outputs.iter().any(|output| {
            matches!(output, Output::Verdict { problem: Some(problem), .. } if problem == BAD_CURSOR)
        }) {
            return Err(Stop::Problem(BAD_CURSOR.to_string()));
        }
        Ok(outputs)
    }

    async fn push_batch(&mut self, body: Value) -> Result<Vec<Output>, Stop> {
        self.batches += 1;
        let relay = self.relay;
        let space = self.space.clone();
        match relay.push(&space, &body).await {
            Ok(reply) => {
                if self.changed(reply.generation.as_deref()) {
                    // The batch was answered by another generation, so its answer is not fed. The batch is dropped with
                    // the rest of the old state, and every record stays dirty for the next push.
                    let mut outputs = self.restart(reply.generation)?;
                    outputs.extend(self.step(Input::PushAbort)?);
                    return Ok(outputs);
                }
                self.pushed = true;
                let mut outputs = self.generation(reply.generation)?;
                outputs.extend(self.step(Input::PushAccepted { seqs: reply.body })?);
                Ok(outputs)
            }
            Err(Failure::Stale(stale)) => {
                self.stale_rounds += 1;
                if self.stale_rounds > MAX_STALE_ROUNDS {
                    self.step(Input::PushAbort)?;
                    return Err(Stop::Quiet);
                }
                self.step(Input::PushStale { stale })
            }
            Err(failure) => {
                self.step(Input::PushAbort)?;
                Err(self.fail(failure).await)
            }
        }
    }

    async fn append(
        &mut self,
        entry: Value,
        envelopes: Vec<EnvelopeWire>,
    ) -> Result<Vec<Output>, Stop> {
        if self.append_rounds >= 1 {
            return Err(Stop::Problem(LOG_BEHIND.to_string()));
        }
        self.appends_open = true;
        let relay = self.relay;
        let space = self.space.clone();
        let body = json!({
            "entry": entry,
            "envelopes": serde_json::to_value(&envelopes).unwrap_or(Value::Null),
        });
        match relay.append_log(&space, &body).await {
            Ok(reply) => {
                if self.changed(reply.generation.as_deref()) {
                    return self.restart(reply.generation);
                }
                self.generation(reply.generation)
            }
            Err(failure) => Err(self.fail(failure).await),
        }
    }

    /// The log step of a pass: read the whole log and adopt it, so the pass learns of a later
    /// `add`, `remove`, `rotate` or epoch a peer wrote before it pulls (without it, a peer's new epoch waits
    /// forever). Every live space has a log step, the personal space included — as the CLI reads every live
    /// space's log each cycle (cli ADR 0095, §4 and §9): another device of this account can rotate the
    /// personal space's epoch or replace its keys, and a deletion notice reaches this phone here first.
    /// The pages read count in the pass's page budget. An unreachable relay stops the run; any other failure
    /// keeps the stored log and the pass goes on, meeting the refusal again at the pull as it does today.
    async fn log_step(&mut self) -> Result<bool, Stop> {
        let relay = self.relay;
        let space = self.space.clone();
        let whole = {
            let mut budget =
                ScanBudget::new(&mut self.pass_pages, &mut self.pages, MAX_PULL_PAGES);
            read_whole_log_counted(relay, &space, &mut budget).await
        };
        match whole {
            Ok(whole) => {
                let outputs = self.adopt_reply(whole)?;
                if self.space_deleted() {
                    return Err(Stop::Quiet);
                }
                self.drain(outputs).await?;
                Ok(true)
            }
            Err(Failure::Unreachable) => Err(self.fail(Failure::Unreachable).await),
            Err(_) => Ok(false),
        }
    }

    async fn fetch_log(&mut self) -> Result<Vec<Output>, Stop> {
        let relay = self.relay;
        let space = self.space.clone();
        let whole = match read_whole_log(relay, &space).await {
            Ok(whole) => whole,
            Err(failure) => return Err(self.fail(failure).await),
        };
        let outputs = self.adopt_reply(whole)?;
        if self.appends_open {
            self.appends_open = false;
            self.append_rounds += 1;
        }
        Ok(outputs)
    }

    /// Adopts a whole log read: its generation, the `Log` input, this account's own `Envelope`s, and a
    /// `Deletion` when the log page carried a notice. Shared by the `FetchLog` answer and the log step.
    fn adopt_reply(&mut self, whole: WholeLog) -> Result<Vec<Output>, Stop> {
        if self.changed(whole.generation.as_deref()) {
            return self.restart(whole.generation);
        }
        let mut outputs = self.generation(whole.generation.clone())?;
        let entries = Value::Array(whole.entries.iter().map(to_serde).collect());
        outputs.extend(self.step(Input::Log { entries })?);
        let me = self.session.account_id.clone();
        for envelope in whole
            .envelopes
            .iter()
            .filter(|envelope| envelope.recipient == me)
        {
            outputs.extend(self.step(Input::Envelope {
                epoch: json!(envelope.epoch),
                envelope: json!(to_base64url(&envelope.sealed)),
            })?);
        }
        if let Some(notice) = &whole.notice {
            outputs.extend(self.step(Input::Deletion {
                notice: to_serde(notice),
            })?);
        }
        Ok(outputs)
    }
}

/// Writes what a step settled, and the state of the space it ran on, in one `IMMEDIATE` transaction. Gives the records the
/// mapper wrote, which the run counts as applied once the commit has gone through. Only the ledger space is `mapped`:
/// another space's settled records stay in its engine state only, since they have no table yet (ADR 0010, decisions 7
/// and 8), so they are not applied, flagged or counted here — but the state that holds them is still saved.
fn commit(
    db: &Mutex<Connection>,
    space: &str,
    mapped: bool,
    outputs: &[Output],
    flags: &[Flag],
    saved: &str,
    now: u64,
) -> Result<usize, String> {
    let mut conn = db
        .lock()
        .map_err(|_| "the database lock is poisoned".to_string())?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("begin the commit: {e}"))?;
    let mut written = 0;
    if !mapped {
        // Another space's records have no mapper yet: they stay in the engine state saved below.
        store::save_state(&tx, space, saved)?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        return Ok(0);
    }
    for output in outputs {
        match output {
            Output::Apply { records } => {
                let incoming: Vec<RecordState> = records
                    .iter()
                    .map(|wire| wire.clone().into_record())
                    .collect();
                written += mapper::apply(&tx, &incoming, now)?.written;
                written += mapper::retry_held(&tx, now)?.written;
                advance_clock(&tx, &incoming, now)?;
            }
            Output::LocalRefused {
                record_type,
                id,
                problem,
            } => side::flag_review(&tx, record_type, id, problem)?,
            _ => {}
        }
    }
    for flag in flags {
        side::flag_review(&tx, &flag.record_type, &flag.id, &flag.reason)?;
    }
    store::save_state(&tx, space, saved)?;
    tx.commit().map_err(|e| format!("commit: {e}"))?;
    Ok(written)
}

/// Moves the app's clock past the newest clock an apply writes (ADR 0006, decision 5). The mapper writes the merged clocks
/// and no local tick, so without this a later edit on this phone could carry an older clock than a value it has just taken,
/// and lose to it. The clock never moves back and keeps this phone's device id. A clock more than a day ahead of now is not
/// taken; the engine has already quarantined such a change, so none reaches this point.
fn advance_clock(tx: &Transaction<'_>, records: &[RecordState], now: u64) -> Result<(), String> {
    let newest = records
        .iter()
        .flat_map(|record| record.fields.values().map(|(_, clock)| clock.as_str()))
        .max();
    let Some(newest) = newest else {
        return Ok(());
    };
    let local: String = tx
        .query_row(&format!("SELECT {CLOCK_SQL}"), [], |row| row.get(0))
        .map_err(|e| format!("read the sync clock: {e}"))?;
    let Ok(moved) = clock::receive(&local, newest, now) else {
        return Ok(());
    };
    if moved == local {
        return Ok(());
    }
    let parts =
        clock::parse_clock(&moved).map_err(|_| "the sync clock is not a clock".to_string())?;
    tx.execute(
        "UPDATE sync_clock SET ms = ?1, counter = ?2 WHERE id = 1",
        params![parts.ms as i64, parts.counter as i64],
    )
    .map(|_| ())
    .map_err(|e| format!("move the sync clock: {e}"))
}

fn store_failed() -> Stop {
    Stop::Problem(STORE_FAILED.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::SyncedSpace;
    use crate::sync::adapter::commands::status_of;
    use crate::sync::adapter::relay::{LogPage, Me};
    use crate::sync::core::bytes::from_hex;
    use crate::sync::core::deletion::sign_deletion_notice;
    use crate::sync::core::clock::tick;
    use crate::sync::core::merge::set_field;
    use crate::sync::core::record_plaintext::from_serde;
    use crate::sync::engine::setup;
    use std::collections::BTreeMap;

    #[test]
    fn a_not_head_is_relay_refused_as_a_run_problem_so_a_ledger_pass_tolerates_it() {
        let code = code_of(&Failure::Refused("not-head"));
        assert_eq!(code, "relay-refused");
        assert!(relay_refused(code));
        assert_eq!(
            code_of(&Failure::Rejected {
                problem: "cause-refused",
                index: Some(0),
            }),
            "relay-refused"
        );
    }

    /// A relay that takes every append and never shows it: the log it serves stays as it was.
    struct Behind {
        log: Vec<JsonValue>,
        appends: Mutex<u32>,
    }

    impl RelayPort for Behind {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Ok(Reply {
                body: LogPage {
                    entries: self.log.clone(),
                    envelopes: Vec::new(),
                    more: false,
                    notice: None,
                },
                generation: None,
            })
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            *self.appends.lock().unwrap() += 1;
            Ok(Reply {
                body: (),
                generation: None,
            })
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            Err(Failure::Unreachable)
        }
    }

    /// A relay whose every pull is one well-formed change at the next seq, refused on its own merits, with the cursor at
    /// that seq and `more` said: an honest cursor, so the engine takes each page and asks for the next. It records the
    /// limit each pull asked for. Its other calls are unreachable.
    struct Endless {
        limits: Mutex<Vec<usize>>,
    }

    impl RelayPort for Endless {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            // One empty page, so the run's log step spends one page of the pass budget and goes on.
            Ok(Reply {
                body: LogPage {
                    entries: Vec::new(),
                    envelopes: Vec::new(),
                    more: false,
                    notice: None,
                },
                generation: None,
            })
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            cursor: i64,
            limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            self.limits.lock().unwrap().push(limit);
            let seq = cursor + 1;
            let change = json!({
                "seq": seq,
                "blind_id": to_base64url(&[1; 16]),
                "epoch": 1,
                "author": "acct_driver",
                "log_head": to_base64url(&[2; 32]),
                "ciphertext": to_base64url(&[3; 41]),
                "signature": to_base64url(&[4; 64]),
            });
            Ok(Reply {
                body: from_serde(&json!({ "changes": [change], "cursor": seq, "more": true })),
                generation: None,
            })
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            Err(Failure::Unreachable)
        }
    }

    /// A relay whose every pull is an empty page with the cursor moved on: no honest relay sends that.
    struct BadCursorRelay {
        pulls: Mutex<u32>,
    }

    impl RelayPort for BadCursorRelay {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            *self.pulls.lock().unwrap() += 1;
            Ok(Reply {
                body: from_serde(&json!({ "changes": [], "cursor": cursor + 1, "more": false })),
                generation: None,
            })
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            Err(Failure::Unreachable)
        }
    }

    /// A relay that names a new storage generation on every answer, and sends empty pages that end.
    struct Restarting {
        answers: Mutex<u32>,
    }

    impl Restarting {
        fn next_generation(&self) -> Option<String> {
            let mut answers = self.answers.lock().unwrap();
            *answers += 1;
            Some(format!("{:032x}", *answers))
        }
    }

    impl RelayPort for Restarting {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Ok(Reply {
                body: LogPage {
                    entries: Vec::new(),
                    envelopes: Vec::new(),
                    more: false,
                    notice: None,
                },
                generation: self.next_generation(),
            })
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            Ok(Reply {
                body: from_serde(&json!({ "changes": [], "cursor": 0, "more": false })),
                generation: self.next_generation(),
            })
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            Err(Failure::Unreachable)
        }
    }

    /// A relay whose log has more entries than a whole-log read takes, in one page.
    struct BigLog;

    impl RelayPort for BigLog {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Ok(Reply {
                body: LogPage {
                    entries: vec![JsonValue::Null; MAX_LOG_ENTRIES + 1],
                    envelopes: Vec::new(),
                    more: false,
                    notice: None,
                },
                generation: None,
            })
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            Err(Failure::Unreachable)
        }
    }

    /// A relay that counts the batches it is sent. Its other calls are unreachable.
    struct Pushes {
        batches: Mutex<u32>,
    }

    impl RelayPort for Pushes {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            *self.batches.lock().unwrap() += 1;
            Err(Failure::Unreachable)
        }
    }

    /// The session a phone makes when it turns Sync on, for a test to run on.
    fn fresh_session() -> Session {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_driver", "correct horse battery", &mut env).unwrap();
        let ledger = turn.state.space_id.clone();
        Session {
            account_id: "acct_driver".to_string(),
            origin: "https://relay.test".to_string(),
            token: None,
            ledger_space: ledger.clone(),
            personal_space: ledger.clone(),
            spaces: BTreeMap::from([(
                ledger,
                SyncedSpace {
                    state: turn.state,
                    keyring: turn.keyring,
                },
            )]),
            problem: None,
            notice: None,
            warnings: Vec::new(),
            report: RunReport::default(),
            last_run_at: None,
        }
    }

    /// The ledger space's engine state, which a test reads or changes.
    fn ledger_state(session: &mut Session) -> &mut EngineState {
        let ledger = session.ledger_space.clone();
        &mut session.spaces.get_mut(&ledger).unwrap().state
    }

    /// A database with the rows Sync keeps for the session: the device's row, and the ledger space's row, which a commit saves
    /// the state into.
    fn database_with_a_row(session: &Session) -> Mutex<Connection> {
        let db = Mutex::new(crate::db::init_db(Path::new(":memory:")).unwrap());
        {
            let conn = db.lock().unwrap();
            store::put(
                &conn,
                &store::Row {
                    relay_url: "https://relay.test".to_string(),
                    account_id: session.account_id.clone(),
                    bundle_json: None,
                    last_run_at: None,
                    ledger_space: Some(session.ledger_space.clone()),
                },
            )
            .unwrap();
            store::put_space(
                &conn,
                &store::SpaceRow {
                    space_id: session.ledger_space.clone(),
                    kind: store::PERSONAL.to_string(),
                    engine_json: None,
                },
            )
            .unwrap();
        }
        db
    }

    fn append_request() -> Output {
        Output::request(Request::AppendLog {
            entry: json!({}),
            envelopes: Vec::new(),
        })
    }

    #[test]
    fn a_relay_that_stays_behind_ends_the_run_after_one_round_of_appends() {
        let mut session = fresh_session();
        let relay = Behind {
            log: session.ledger().unwrap().state.log.clone(),
            appends: Mutex::new(0),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        let first = tauri::async_runtime::block_on(run.drain(vec![append_request()]));
        assert_eq!(first, Ok(()));
        let fetched =
            tauri::async_runtime::block_on(run.drain(vec![Output::request(Request::FetchLog)]));
        assert_eq!(fetched, Ok(()));
        let second = tauri::async_runtime::block_on(run.drain(vec![append_request()]));
        assert_eq!(second, Err(Stop::Problem(LOG_BEHIND.to_string())));
        assert_eq!(
            *relay.appends.lock().unwrap(),
            1,
            "one round of appends, and then the run ends"
        );
    }

    #[test]
    fn a_superseded_verdict_is_not_flagged_and_stops_nothing() {
        let mut session = fresh_session();
        let relay = Behind {
            log: session.ledger().unwrap().state.log.clone(),
            appends: Mutex::new(0),
        };
        let db = Mutex::new(crate::db::init_db(Path::new(":memory:")).unwrap());
        let mut run = Run::new(&db, &relay, &mut session, None);
        let outcome =
            tauri::async_runtime::block_on(run.drain(vec![Output::refused(Some(7), "superseded")]));
        assert_eq!(outcome, Ok(()));
        assert!(run.session.problem.is_none());
        let flagged: i64 = db
            .lock()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM sync_review", [], |row| row.get(0))
            .unwrap();
        assert_eq!(flagged, 0);
    }

    #[test]
    fn a_failed_relay_call_maps_to_its_fixed_problem() {
        assert_eq!(
            stop_of(Failure::Unreachable),
            Stop::Problem("relay-unreachable".to_string())
        );
        assert_eq!(
            stop_of(Failure::Unauthorized),
            Stop::Problem("relay-unauthorized".to_string())
        );
        assert_eq!(
            stop_of(Failure::SpaceDeleted),
            Stop::Problem("space-deleted".to_string())
        );
        assert_eq!(
            stop_of(Failure::Refused("relay-bad-reply")),
            Stop::Problem("relay-bad-reply".to_string())
        );
    }

    #[test]
    fn a_run_asks_for_pages_of_the_pull_limit_and_ends_quietly_at_the_page_cap() {
        let mut session = fresh_session();
        let relay = Endless {
            limits: Mutex::new(Vec::new()),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        // The account step is its own relay call, which this relay does not serve: the sync pass is what this test measures.
        let outcome = tauri::async_runtime::block_on(run.sync_pass());
        assert_eq!(
            outcome,
            Err(Stop::Quiet),
            "the cap ends the run, with no problem"
        );
        let limits = relay.limits.lock().unwrap();
        assert_eq!(
            limits.len(),
            MAX_PULL_PAGES as usize - 1,
            "one pull per page, up to the cap the log step's page also spends"
        );
        assert!(
            limits.iter().all(|limit| *limit == PULL_LIMIT),
            "every page asks for {PULL_LIMIT} changes"
        );
    }

    #[test]
    fn a_pull_page_with_a_cursor_no_honest_relay_sends_stops_the_run() {
        let mut session = fresh_session();
        let relay = BadCursorRelay {
            pulls: Mutex::new(0),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        let outcome = tauri::async_runtime::block_on(
            run.drain(vec![Output::request(Request::Pull { cursor: 0 })]),
        );
        assert_eq!(
            outcome,
            Err(Stop::Problem(BAD_CURSOR.to_string())),
            "the refused page stops the run with its code"
        );
        assert_eq!(
            *relay.pulls.lock().unwrap(),
            1,
            "no next page is asked for"
        );
    }

    #[test]
    fn a_log_past_the_entry_cap_is_refused_as_too_large() {
        let outcome = tauri::async_runtime::block_on(read_whole_log(&BigLog, "space"));
        assert_eq!(outcome.err(), Some(Failure::Refused(LOG_TOO_LARGE)));
    }

    #[test]
    fn a_storage_generation_that_keeps_changing_ends_the_run_with_generation_loop() {
        let mut session = fresh_session();
        let relay = Restarting {
            answers: Mutex::new(0),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        let first = tauri::async_runtime::block_on(
            run.drain(vec![Output::request(Request::Pull { cursor: 0 })]),
        );
        assert_eq!(first, Ok(()), "the first generation is only recorded");
        let second = tauri::async_runtime::block_on(
            run.drain(vec![Output::request(Request::Pull { cursor: 0 })]),
        );
        assert_eq!(
            second,
            Err(Stop::Problem(GENERATION_LOOP.to_string())),
            "the fourth change ends the run"
        );
    }

    #[test]
    fn a_push_ready_output_outside_the_push_phase_sends_nothing() {
        let mut session = fresh_session();
        let relay = Pushes {
            batches: Mutex::new(0),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        // An edit makes a record dirty, so a prepare would have a batch to send.
        let edited = run
            .step(Input::Edit {
                record_type: "tag".to_string(),
                id: "tag_pending".to_string(),
                field: "name".to_string(),
                value: json!("Pending"),
            })
            .unwrap();
        assert!(!edited.is_empty());
        assert!(!run.session.ledger().unwrap().state.dirty.is_empty());
        let outcome =
            tauri::async_runtime::block_on(run.drain(vec![Output::request(Request::PushReady)]));
        assert_eq!(outcome, Ok(()));
        assert_eq!(
            *relay.batches.lock().unwrap(),
            0,
            "nothing is pushed outside the push phase"
        );
    }

    /// The storage generation the test's engine state runs under: 32 lowercase hex characters, as a relay names one.
    const GENERATION: &str = "0123456789abcdef0123456789abcdef";

    /// Another device's `sync.device` record at the state's point and generation, with the state hash given.
    fn other_device(state: &EngineState, id: &str, hash: &str) -> RecordState {
        let clock = tick(&state.clock, 0.0).expect("a clock");
        let record = RecordState {
            record_type: "sync.device".to_string(),
            id: id.to_string(),
            fields: BTreeMap::new(),
        };
        let record =
            set_field(&record, "point", JsonValue::Int(state.point), &clock).expect("a field");
        let record = set_field(
            &record,
            "generation",
            JsonValue::Str(GENERATION.to_string()),
            &clock,
        )
        .expect("a field");
        set_field(
            &record,
            "state_hash",
            JsonValue::Str(hash.to_string()),
            &clock,
        )
        .expect("a field")
    }

    /// A relay that takes every push, numbering its changes in order, and counts the batches it takes. Its pull answers the
    /// empty page a settled sync gives, and its other calls are unreachable.
    struct Accepting {
        batches: Mutex<u32>,
    }

    impl RelayPort for Accepting {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            // The page a settled sync gives: no change, and no further page.
            Ok(Reply {
                body: from_serde(&json!({"changes": [], "cursor": 0, "more": false})),
                generation: None,
            })
        }

        async fn push(&self, _space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            *self.batches.lock().unwrap() += 1;
            let changes = body["changes"].as_array().map_or(0, Vec::len) as i64;
            Ok(Reply {
                body: (1..=changes).collect(),
                generation: None,
            })
        }
    }

    #[test]
    fn a_comparison_that_disagrees_sends_its_device_push_before_the_run_stops() {
        let mut session = fresh_session();
        ledger_state(&mut session).generation = Some(GENERATION.to_string());
        // Another device of the account, at this point and generation, holds a state hash this device does not hold.
        let other = other_device(
            ledger_state(&mut session),
            "dev_other",
            "a state this device does not hold",
        );
        ledger_state(&mut session).put_record(other);
        let relay = Accepting {
            batches: Mutex::new(0),
        };
        let db = database_with_a_row(&session);
        let mut run = Run::new(&db, &relay, &mut session, None);
        // The run's path after its push: the settled pull, then the comparison, whose device record goes out with it.
        let outcome = tauri::async_runtime::block_on(run.settle_and_compare());
        assert_eq!(
            outcome,
            Err(Stop::Problem("devices-disagree".to_string())),
            "the run still ends with its problem"
        );
        assert_eq!(
            *relay.batches.lock().unwrap(),
            1,
            "the device record's batch is sent in this run, not the next"
        );
        assert!(
            run.session.ledger().unwrap().state.dirty.is_empty(),
            "the relay accepted the batch, so nothing is left to push"
        );
    }

    /// A relay that answers every pull with `410` (`space-deleted`). Its log read serves the session's log, with
    /// the owner's notice when one is set, or answers `410` itself when `lapsed` (a lapsed space). Every call is
    /// recorded by name, in order.
    struct Deleted410 {
        calls: Mutex<Vec<&'static str>>,
        log: Vec<JsonValue>,
        notice: Option<JsonValue>,
        lapsed: bool,
    }

    impl Deleted410 {
        fn note(&self, call: &'static str) {
            self.calls.lock().unwrap().push(call);
        }
    }

    impl RelayPort for Deleted410 {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            self.note("me");
            Ok(Reply {
                body: Me {
                    account_id: "acct_driver".to_string(),
                    keys: None,
                    keys_held: false,
                    spaces: Vec::new(),
                },
                generation: None,
            })
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            self.note("put_keys");
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            self.note("create_space");
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            _space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            self.note("read_log");
            if self.lapsed {
                return Err(Failure::SpaceDeleted);
            }
            Ok(Reply {
                body: LogPage {
                    entries: self.log.clone(),
                    envelopes: Vec::new(),
                    more: false,
                    notice: self.notice.clone(),
                },
                generation: None,
            })
        }

        async fn append_log(&self, _space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            self.note("append_log");
            Err(Failure::Unreachable)
        }

        async fn pull(
            &self,
            _space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            self.note("pull");
            Err(Failure::SpaceDeleted)
        }

        async fn push(&self, _space: &str, _body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            self.note("push");
            Err(Failure::Unreachable)
        }
    }

    /// The owner's signed deletion notice for the session's space, over its log's head.
    fn owner_notice(session: &Session) -> JsonValue {
        let ledger = session.ledger().unwrap();
        let space = ledger.state.space_bytes();
        let head = from_hex(&ledger.state.log_state.head).expect("the log head is hex");
        let seed = ledger
            .keyring
            .signing_seed()
            .expect("the owner holds its signing seed")
            .to_vec();
        let notice =
            sign_deletion_notice(&space, &head, &seed).expect("the owner signs the notice");
        from_serde(&json!({
            "space_id": notice.space_id,
            "log_head": notice.log_head,
            "signature": notice.signature,
        }))
    }

    /// The deleted flag in the ledger space's saved engine state.
    fn saved_deleted(db: &Mutex<Connection>, session: &Session) -> bool {
        let conn = db.lock().unwrap();
        let row = store::load_space(&conn, &session.ledger_space)
            .unwrap()
            .unwrap();
        let state: EngineState =
            serde_json::from_str(row.engine_json.as_deref().unwrap()).unwrap();
        state.deleted
    }

    #[test]
    fn a_log_step_reading_the_owners_notice_ends_without_a_problem_and_no_run_calls_the_relay_again() {
        let mut session = fresh_session();
        let relay = Deleted410 {
            calls: Mutex::new(Vec::new()),
            log: session.ledger().unwrap().state.log.clone(),
            notice: Some(owner_notice(&session)),
            lapsed: false,
        };
        let db = database_with_a_row(&session);
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(
            outcome,
            Ok(()),
            "a confirmed deletion ends only that pass, with no problem"
        );
        assert_eq!(session.problem, None, "no problem is kept on the session");
        assert!(
            session.ledger().unwrap().state.deleted,
            "the engine accepted the owner's notice"
        );
        assert!(saved_deleted(&db, &session), "the saved state is deleted");
        let status = status_of(&db, Some(&session), None).unwrap();
        assert_eq!(status.state, "deleted", "{status:?}");
        assert_eq!(
            status.ledger_space.as_deref(),
            Some(session.ledger_space.as_str()),
            "{status:?}"
        );
        assert_eq!(
            *relay.calls.lock().unwrap(),
            vec!["me", "read_log"],
            "the log step learns of the deletion before any pull, and no other call follows"
        );
        // A second run makes no relay call at all.
        relay.calls.lock().unwrap().clear();
        let second = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(second, Ok(()), "nothing is left to sync");
        assert!(
            relay.calls.lock().unwrap().is_empty(),
            "the second run calls no relay method: {:?}",
            relay.calls.lock().unwrap()
        );
        assert_eq!(
            status_of(&db, Some(&session), None).unwrap().state,
            "deleted"
        );
    }

    #[test]
    fn a_log_step_reading_the_owners_notice_with_the_log_due_does_not_drain_requests_to_the_deleted_space() {
        let mut session = fresh_session();
        let ledger_id = session.ledger_space.clone();
        session.spaces.get_mut(&ledger_id).unwrap().state.log_due = true;
        let relay = Deleted410 {
            calls: Mutex::new(Vec::new()),
            log: session.ledger().unwrap().state.log.clone(),
            notice: Some(owner_notice(&session)),
            lapsed: false,
        };
        let db = database_with_a_row(&session);
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(outcome, Ok(()), "confirmed deletion ends the pass quietly");
        assert!(session.ledger().unwrap().state.deleted);
        assert_eq!(
            *relay.calls.lock().unwrap(),
            vec!["me", "read_log"],
            "no AppendLog or FetchLog is drained after the log step confirms deletion"
        );
    }

    #[test]
    fn a_pull_410_with_no_notice_in_the_log_warns_ledger_space_unreadable_and_the_state_is_not_deleted() {
        let mut session = fresh_session();
        let relay = Deleted410 {
            calls: Mutex::new(Vec::new()),
            log: session.ledger().unwrap().state.log.clone(),
            notice: None,
            lapsed: false,
        };
        let db = database_with_a_row(&session);
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(
            outcome,
            Ok(()),
            "a 410 the log does not prove warns and the run goes on"
        );
        assert!(
            session
                .warnings
                .iter()
                .any(|warning| warning == "ledger-space-unreadable"),
            "warnings: {:?}",
            session.warnings
        );
        assert!(!session.ledger().unwrap().state.deleted);
        assert!(!saved_deleted(&db, &session), "the saved state is not deleted");
        let status = status_of(&db, Some(&session), None).unwrap();
        assert_ne!(status.state, "deleted", "{status:?}");
        assert_eq!(status.state, "idle", "{status:?}");
        assert_eq!(status.problem, None, "{status:?}");
        assert_eq!(
            relay.calls.lock().unwrap().iter().filter(|call| **call == "read_log").count(),
            2,
            "the log step's read, and one more to check the pull's 410 claim"
        );
    }

    #[test]
    fn a_pull_410_whose_log_read_also_answers_410_warns_ledger_space_unreadable_and_the_state_is_not_deleted() {
        let mut session = fresh_session();
        let relay = Deleted410 {
            calls: Mutex::new(Vec::new()),
            log: session.ledger().unwrap().state.log.clone(),
            notice: None,
            lapsed: true,
        };
        let db = database_with_a_row(&session);
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(
            outcome,
            Ok(()),
            "a lapsed log read warns ledger-space-unreadable and the run goes on"
        );
        assert!(
            session
                .warnings
                .iter()
                .any(|warning| warning == "ledger-space-unreadable"),
            "warnings: {:?}",
            session.warnings
        );
        assert!(!session.ledger().unwrap().state.deleted);
        assert!(!saved_deleted(&db, &session), "the saved state is not deleted");
        let status = status_of(&db, Some(&session), None).unwrap();
        assert_ne!(status.state, "deleted", "{status:?}");
        assert_eq!(status.state, "idle", "{status:?}");
        assert_eq!(status.problem, None, "{status:?}");
        assert_eq!(
            relay.calls.lock().unwrap().iter().filter(|call| **call == "read_log").count(),
            2,
            "the log step's read and the pull claim's check; the failed check is not retried"
        );
    }

    /// A relay that records the space id of each call, answers every pull but the ones it was told to refuse
    /// with `410` with an empty page, and serves each space the log and notice it was given. Its account
    /// step answers with no generation and no held keys.
    struct Recording {
        calls: Mutex<Vec<String>>,
        logs: BTreeMap<String, Vec<JsonValue>>,
        notices: BTreeMap<String, JsonValue>,
        deleted_pulls: std::collections::BTreeSet<String>,
    }

    impl Recording {
        fn note(&self, call: String) {
            self.calls.lock().unwrap().push(call);
        }
    }

    impl RelayPort for Recording {
        async fn me(&self) -> Result<Reply<Me>, Failure> {
            self.note("me".to_string());
            Ok(Reply {
                body: Me {
                    account_id: "acct_driver".to_string(),
                    keys: None,
                    keys_held: false,
                    spaces: Vec::new(),
                },
                generation: None,
            })
        }

        async fn put_keys(&self, _bundle: &Value) -> Result<Reply<()>, Failure> {
            self.note("put_keys".to_string());
            Err(Failure::Unreachable)
        }

        async fn create_space(&self, _body: &Value) -> Result<Reply<()>, Failure> {
            self.note("create_space".to_string());
            Err(Failure::Unreachable)
        }

        async fn read_log(
            &self,
            space: &str,
            _after: Option<i64>,
        ) -> Result<Reply<LogPage>, Failure> {
            self.note(format!("read_log:{space}"));
            Ok(Reply {
                body: LogPage {
                    entries: self.logs.get(space).cloned().unwrap_or_default(),
                    envelopes: Vec::new(),
                    more: false,
                    notice: self.notices.get(space).cloned(),
                },
                generation: None,
            })
        }

        async fn append_log(&self, space: &str, _body: &Value) -> Result<Reply<()>, Failure> {
            self.note(format!("append_log:{space}"));
            Ok(Reply {
                body: (),
                generation: None,
            })
        }

        async fn pull(
            &self,
            space: &str,
            _cursor: i64,
            _limit: usize,
        ) -> Result<Reply<JsonValue>, Failure> {
            self.note(format!("pull:{space}"));
            if self.deleted_pulls.contains(space) {
                return Err(Failure::SpaceDeleted);
            }
            Ok(Reply {
                body: from_serde(&json!({"changes": [], "cursor": 0, "more": false})),
                generation: None,
            })
        }

        async fn push(&self, space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
            self.note(format!("push:{space}"));
            let changes = body["changes"].as_array().map_or(0, Vec::len) as i64;
            Ok(Reply {
                body: (1..=changes).collect(),
                generation: None,
            })
        }
    }

    /// A database with a row for every space the session holds, each holding its saved engine state.
    fn database_with_spaces(session: &Session) -> Mutex<Connection> {
        let db = Mutex::new(crate::db::init_db(Path::new(":memory:")).unwrap());
        {
            let conn = db.lock().unwrap();
            store::put(
                &conn,
                &store::Row {
                    relay_url: "https://relay.test".to_string(),
                    account_id: session.account_id.clone(),
                    bundle_json: None,
                    last_run_at: None,
                    ledger_space: Some(session.ledger_space.clone()),
                },
            )
            .unwrap();
            for (space_id, space) in &session.spaces {
                let kind = if *space_id == session.personal_space {
                    store::PERSONAL.to_string()
                } else if *space_id == session.ledger_space {
                    "household".to_string()
                } else {
                    "summary".to_string()
                };
                store::put_space(
                    &conn,
                    &store::SpaceRow {
                        space_id: space_id.clone(),
                        kind,
                        engine_json: Some(serde_json::to_string(&space.state).unwrap()),
                    },
                )
                .unwrap();
            }
        }
        db
    }

    /// Another space a phone of this account holds: a second turn-on's state and keys, under its own id.
    fn another_space() -> (String, SyncedSpace) {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_driver", "correct horse battery", &mut env).unwrap();
        (
            turn.state.space_id.clone(),
            SyncedSpace {
                state: turn.state,
                keyring: turn.keyring,
            },
        )
    }

    /// The owner's signed deletion notice for one space, over its log's head.
    fn notice_for(state: &EngineState, keyring: &Keyring) -> JsonValue {
        let space = state.space_bytes();
        let head = from_hex(&state.log_state.head).expect("the log head is hex");
        let seed = keyring
            .signing_seed()
            .expect("the owner holds its signing seed")
            .to_vec();
        let notice =
            sign_deletion_notice(&space, &head, &seed).expect("the owner signs the notice");
        from_serde(&json!({
            "space_id": notice.space_id,
            "log_head": notice.log_head,
            "signature": notice.signature,
        }))
    }

    /// The deleted flag in the saved engine state of the space named.
    fn saved_deleted_for(db: &Mutex<Connection>, space_id: &str) -> bool {
        let conn = db.lock().unwrap();
        let row = store::load_space(&conn, space_id).unwrap().unwrap();
        let state: EngineState = serde_json::from_str(row.engine_json.as_deref().unwrap()).unwrap();
        state.deleted
    }

    #[test]
    fn a_deleted_ledger_space_gets_no_relay_call_and_the_personal_space_still_syncs() {
        let mut session = fresh_session();
        let personal = session.personal_space.clone();
        let (household_id, mut household) = another_space();
        household.state.deleted = true;
        session.spaces.insert(household_id.clone(), household);
        session.ledger_space = household_id.clone();
        let relay = Recording {
            calls: Mutex::new(Vec::new()),
            logs: BTreeMap::new(),
            notices: BTreeMap::new(),
            deleted_pulls: std::collections::BTreeSet::new(),
        };
        let db = database_with_spaces(&session);
        assert!(
            saved_deleted_for(&db, &household_id),
            "the household's saved state is deleted before the run"
        );
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(outcome, Ok(()));
        let calls = relay.calls.lock().unwrap().clone();
        assert!(
            !calls
                .iter()
                .any(|call| call.ends_with(&format!(":{household_id}"))),
            "no relay call names the deleted space: {calls:?}"
        );
        assert!(
            calls.contains(&format!("pull:{personal}")),
            "the personal space still syncs: {calls:?}"
        );
        assert!(
            session.spaces[&household_id].state.deleted,
            "the ledger space stays deleted"
        );
        assert!(saved_deleted_for(&db, &household_id));
        assert!(
            !saved_deleted_for(&db, &personal),
            "the personal space's saved state is not deleted"
        );
        // Running the deleted ledger's pass would hand the mapper's records to its deleted state, and each
        // would be refused and flagged for review. Skipping the pass flags none.
        let review_flags: i64 = {
            let conn = db.lock().unwrap();
            conn.query_row("SELECT COUNT(*) FROM sync_review", [], |row| row.get(0))
                .unwrap()
        };
        assert_eq!(
            review_flags, 0,
            "no local record is flagged for review by a pass on the deleted space"
        );
        assert_eq!(
            status_of(&db, Some(&session), None).unwrap().state,
            "deleted",
            "only the ledger space's deletion reports deleted"
        );
    }

    #[test]
    fn a_joined_space_that_learns_it_was_deleted_mid_run_ends_only_its_pass() {
        let mut session = fresh_session();
        let personal = session.personal_space.clone();
        let (joined_id, joined) = another_space();
        let (joined_log, joined_notice) = {
            let space = &joined.state;
            (space.log.clone(), notice_for(space, &joined.keyring))
        };
        session.spaces.insert(joined_id.clone(), joined);
        // The personal space confirms the joined space, as a `sync.joined` record names it.
        {
            let state = &mut session.space_mut(&personal).unwrap().state;
            let clock = tick(&state.clock, 0.0).expect("a clock");
            let record = RecordState {
                record_type: "sync.joined".to_string(),
                id: joined_id.clone(),
                fields: BTreeMap::new(),
            };
            let record = set_field(
                &record,
                "kind",
                JsonValue::Str("summary".to_string()),
                &clock,
            )
            .expect("a field");
            state.put_record(record);
        }
        assert_eq!(
            session.spaces_to_sync(),
            vec![personal.clone(), joined_id.clone()]
        );
        let relay = Recording {
            calls: Mutex::new(Vec::new()),
            logs: BTreeMap::from([(joined_id.clone(), joined_log)]),
            notices: BTreeMap::from([(joined_id.clone(), joined_notice)]),
            deleted_pulls: std::collections::BTreeSet::from([joined_id.clone()]),
        };
        let db = database_with_spaces(&session);
        let outcome = {
            let mut run = Run::new(&db, &relay, &mut session, None);
            let outcome = tauri::async_runtime::block_on(run.sync());
            run.finish(&outcome);
            outcome
        };
        assert_eq!(
            outcome,
            Ok(()),
            "the deletion ends only the joined space's pass"
        );
        assert!(
            session.spaces[&joined_id].state.deleted,
            "the joined space ends deleted"
        );
        assert!(
            saved_deleted_for(&db, &joined_id),
            "its saved state is deleted"
        );
        assert!(!session.spaces[&personal].state.deleted);
        let calls = relay.calls.lock().unwrap().clone();
        assert!(
            calls.contains(&format!("pull:{personal}")),
            "the ledger (personal) space syncs first: {calls:?}"
        );
        assert!(
            !calls.contains(&format!("pull:{joined_id}")),
            "the log step learns the joined space was deleted and ends the pass before pulling: {calls:?}"
        );
        assert_eq!(
            calls
                .iter()
                .filter(|call| **call == format!("read_log:{joined_id}"))
                .count(),
            1,
            "the joined space's log is read once: {calls:?}"
        );
        let status = status_of(&db, Some(&session), None).unwrap();
        assert_ne!(
            status.state, "deleted",
            "only a deleted ledger space reports deleted: {status:?}"
        );
    }
}
