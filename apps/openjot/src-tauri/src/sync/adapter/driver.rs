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
use crate::sync::adapter::share_commands::{self, is_deleted_record};
use crate::sync::adapter::store::{self, JoinRow};
use crate::sync::adapter::{OsRandom, Session, SyncedSpace, now_ms};
use crate::sync::clock::{self, CLOCK_SQL};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_body::body_text;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::{PublicKeys, member_of};
use crate::sync::core::merge::RecordState;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::accept::accept as share_accept;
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
    let mut ignored = 0;
    read_whole_log_counted(relay, space, &mut ignored).await
}

/// Reads a whole log as `read_whole_log`, counting every page read into `pages` (a run's pull budget: the
/// pending-join scan's pages count toward it, so a run's cost stays bounded however many joins wait).
pub async fn read_whole_log_counted<R: RelayPort>(
    relay: &R,
    space: &str,
    pages: &mut u32,
) -> Result<WholeLog, Failure> {
    let mut whole = WholeLog::default();
    let mut after: Option<i64> = None;
    loop {
        *pages += 1;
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
    let mut ignored = 0;
    pull_settled_counted(relay, space, state, keyring, random, &mut ignored).await
}

/// Pulls a space's changes as `pull_settled`, counting every pull page into `pages` (a run's pull budget, as
/// `read_whole_log_counted`).
pub(crate) async fn pull_settled_counted<R: RelayPort>(
    relay: &R,
    space: &str,
    state: &mut EngineState,
    keyring: &mut Keyring,
    random: &mut OsRandom,
    pages: &mut u32,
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
        *pages += 1;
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
    /// Pull requests sent in this run.
    pages: u32,
    /// Storage-generation changes this run has met.
    restarts: u32,
    /// True when the state could not be saved or read back. The caller then drops the session.
    lost: bool,
    /// Records this run wrote into the database: the mapper's written count, summed over the run's commits.
    applied: usize,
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
            pages: 0,
            restarts: 0,
            lost: false,
            applied: 0,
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
    /// ends the run: a relay or a store problem would meet the next space too.
    async fn sync_spaces(&mut self) -> Result<(), Stop> {
        self.scan_pending_joins().await;
        let ledger = self.session.ledger_space.clone();
        let personal = self.session.personal_space.clone();
        let mut done: BTreeSet<String> = BTreeSet::new();
        if self.session.spaces.contains_key(&ledger) {
            self.space = ledger.clone();
            self.sync_pass().await?;
            done.insert(ledger.clone());
        }
        if personal != ledger && self.session.spaces.contains_key(&personal) {
            self.space = personal.clone();
            self.sync_pass().await?;
            done.insert(personal);
        }
        self.handle_ledger_pointer().await?;
        // Every other accepted space, by space id. The ledger the pointer just switched to is not among them: it
        // syncs on the next run (and `spaces_to_sync` would now list it first, so it is excluded here too).
        let switched_to = self.session.ledger_space.clone();
        for space in self.session.spaces_to_sync() {
            if done.contains(&space) || space == switched_to {
                continue;
            }
            self.space = space.clone();
            self.sync_pass().await?;
            done.insert(space);
        }
        Ok(())
    }

    /// Follows the pointer, but never lets an unreadable ledger space stop the run (ADR 0010, decision 7: a ledger
    /// space that can't be read leaves the pointer and the ledger as they are, with a warning). Only an
    /// `Unreachable` failure ends the run; any other refusal adds `ledger-space-unreadable` to the run's warnings.
    async fn handle_ledger_pointer(&mut self) -> Result<(), Stop> {
        match self.follow_pointer().await {
            Ok(_) => Ok(()),
            Err(Stop::Problem(code)) if code == "space-untrusted" => {
                self.warn("ledger-space-unreadable");
                Ok(())
            }
            Err(stop) => Err(stop),
        }
    }

    /// Follows the personal space's `sync.ledger` pointer when it names another space (another phone of this
    /// account moved the ledger, ADR 0010, decision 7). With a `sync_spaces` row for it, the ledger switches there.
    /// Without one, the space is treated like a join this account was added to: its log is read and this account's
    /// envelopes opened through `share::accept`'s checks with the pointer's genesis, the inviter being the author of
    /// the `add` naming this account (the code those checks compare is the inviter's own, read from the log: the
    /// person already confirmed on the phone that wrote the pointer). If the checks pass, the row is kept and the
    /// ledger switches; if they refuse, the ledger stays and the refusal is `space-untrusted`, which the caller
    /// turns into the `ledger-space-unreadable` warning. Gives whether the ledger switched.
    async fn follow_pointer(&mut self) -> Result<bool, Stop> {
        let personal_id = self.session.personal_space.clone();
        let Some(record) = self
            .session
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
        if space_id == self.session.ledger_space {
            return Ok(false);
        }
        if self.session.spaces.contains_key(&space_id) {
            share_commands::switch_ledger(self.db, self.session, &space_id)
                .map_err(|_| store_failed())?;
            return Ok(true);
        }
        if space_id == personal_id {
            return Ok(false);
        }
        let untrusted = || Stop::Problem("space-untrusted".to_string());
        let whole = match read_whole_log(self.relay, &space_id).await {
            Ok(whole) => whole,
            Err(Failure::Unreachable) => return Err(stop_of(Failure::Unreachable)),
            Err(_) => return Err(untrusted()),
        };
        let account = self.session.account_id.clone();
        let replayed = replay_log(
            &whole.entries,
            &ReplayOptions {
                space_id: space_id.clone(),
                remembered: None,
            },
        )
        .map_err(|_| untrusted())?;
        let identity = self
            .session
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
            let conn = self.db.lock().map_err(|_| store_failed())?;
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
        self.session.spaces.insert(
            space_id.clone(),
            SyncedSpace { state, keyring },
        );
        share_commands::switch_ledger(self.db, self.session, &space_id)
            .map_err(|_| store_failed())?;
        Ok(true)
    }

    /// Looks at the pending joins (`sync_joins`), at most three a run, oldest first: reads the space's whole log,
    /// and when an `add` naming this account with this account's keys is there, stores what the confirmation
    /// screen shows (`inviterName`, `inviterSafetyCode`, `role`) in `waiting_json`. A join already learned about
    /// (`waiting_json` set) is not scanned again, and a join older than seven days is dropped, its invite having
    /// expired; every page read counts toward this run's pull budget. The inviter's card name is read through an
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
        // A join older than the invite's seven days can never be admitted: drop it instead of scanning it.
        let cutoff = now_ms() as i64 - 7 * 24 * 60 * 60 * 1000;
        let mut fresh: Vec<JoinRow> = Vec::new();
        for join in joins {
            if join.requested_at.is_some_and(|at| at < cutoff) {
                if let Ok(conn) = self.db.lock() {
                    let _ = store::drop_join(&conn, &join.space_id);
                }
                continue;
            }
            fresh.push(join);
        }
        // A join a run already learned about (`waiting_json` set) is not scanned again, and one run scans at
        // most three joins, oldest first. Every page these scans read counts toward this run's pull budget.
        let mut pending: Vec<JoinRow> = fresh
            .into_iter()
            .filter(|join| {
                join.waiting_json.is_none() && !self.session.spaces.contains_key(&join.space_id)
            })
            .collect();
        pending.sort_by_key(|join| join.requested_at.unwrap_or(0));
        for mut join in pending.into_iter().take(3) {
            if self.pages > MAX_PULL_PAGES {
                break;
            }
            let Some(waiting) = self.pending_waiting(&join).await else {
                continue;
            };
            join.waiting_json = Some(waiting);
            if let Ok(conn) = self.db.lock() {
                let _ = store::put_join(&conn, &join);
            }
        }
    }

    /// What a run learns about one pending join, as `waiting_json` text, or `None` while this account's `add` is
    /// not (yet) in the space's log under this account's keys.
    async fn pending_waiting(&mut self, join: &JoinRow) -> Option<String> {
        let whole = read_whole_log_counted(self.relay, &join.space_id, &mut self.pages)
            .await
            .ok()?;
        let replayed = replay_log(
            &whole.entries,
            &ReplayOptions {
                space_id: join.space_id.clone(),
                remembered: None,
            },
        )
        .ok()?;
        let account = self.session.account_id.clone();
        let member = member_of(&replayed, &account)?.clone();
        let ours = self
            .session
            .personal()
            .and_then(|space| space.keyring.identity_public())?;
        if member.public_keys.x25519 != to_hex(ours.0) || member.public_keys.ed25519 != to_hex(ours.1) {
            return None;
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
        Some(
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
        let pulled = pull_settled_counted(
            self.relay,
            &join.space_id,
            &mut accepted.state,
            &mut accepted.keyring,
            &mut random,
            &mut self.pages,
        )
        .await;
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
        let reply = self.relay.me().await.map_err(stop_of)?;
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
            Err(failure) => Err(stop_of(failure)),
        }
    }

    /// The daily copy, the recheck, the local records, a pull, a push, and, after a push, a settled pull and the device
    /// comparison.
    async fn sync_pass(&mut self) -> Result<(), Stop> {
        // Whether this pass pushed is per space: the settle-and-compare step follows only this space's push.
        self.pushed = false;
        // A batch an earlier run sent and never settled (the app was killed during the push) is unknown here. Its records
        // stay dirty, and the next push's answer, a `409` or an acceptance, settles them.
        self.step(Input::PushAbort)?;
        self.daily_copy();
        let outputs = self.step(Input::Recheck)?;
        self.drain(outputs).await?;
        self.record_local().await?;
        let outputs = self.step(Input::SyncNow)?;
        self.drain(outputs).await?;
        self.push_phase().await?;
        if self.pushed {
            self.settle_and_compare().await?;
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
                Output::Problem { code } if sends || code == "too-large" => self.warn(&code),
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

    /// Adds a warning to the session's status, once.
    fn warn(&mut self, code: &str) {
        if !self.session.warnings.iter().any(|known| known == code) {
            self.session.warnings.push(code.to_string());
        }
    }

    /// The person's decision on a held sync, then a sync. The local rows are read first, so the decision is made on the
    /// person's newest edits: a deny pushes the device's own versions, and an edit made since the last run must be among them.
    /// The decision is applied to the engine and the rows before the account step, so an account step that fails (an offline
    /// phone) keeps it: the run's problem is the network part's, and the next run pushes or settles what the decision left.
    pub async fn decide(&mut self, approve: bool) -> Result<(), Stop> {
        self.session.warnings.clear();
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

    /// A relay call that failed: the engine learns of an unreachable or deleted space, and the run stops with its code.
    fn fail(&mut self, failure: Failure) -> Stop {
        match failure {
            Failure::Unreachable => {
                if let Err(stop) = self.step(Input::Unavailable) {
                    return stop;
                }
            }
            Failure::SpaceDeleted => {
                if let Err(stop) = self.step(Input::SpaceDeleted) {
                    return stop;
                }
            }
            _ => {}
        }
        stop_of(failure)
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
        // A run sends at most `MAX_PULL_PAGES` pulls. The run ends quietly at the cap, and the next run continues from the
        // cursor the engine holds.
        self.pages += 1;
        if self.pages > MAX_PULL_PAGES {
            return Err(Stop::Quiet);
        }
        let relay = self.relay;
        let space = self.space.clone();
        let reply = match relay.pull(&space, cursor, PULL_LIMIT).await {
            Ok(reply) => reply,
            Err(failure) => return Err(self.fail(failure)),
        };
        if self.changed(reply.generation.as_deref()) {
            return self.restart(reply.generation);
        }
        let mut outputs = self.generation(reply.generation)?;
        outputs.extend(self.step(Input::Pull {
            response: to_serde(&reply.body),
        })?);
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
                Err(self.fail(failure))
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
            Err(failure) => Err(self.fail(failure)),
        }
    }

    async fn fetch_log(&mut self) -> Result<Vec<Output>, Stop> {
        let relay = self.relay;
        let space = self.space.clone();
        let whole = match read_whole_log(relay, &space).await {
            Ok(whole) => whole,
            Err(failure) => return Err(self.fail(failure)),
        };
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
        if self.appends_open {
            self.appends_open = false;
            self.append_rounds += 1;
        }
        Ok(outputs)
    }
}

/// The author of the latest `add` entry naming `account_id`: who vouched this account into the space, as the log
/// itself tells it. `None` when no `add` names the account (a genesis member, or not a member).
fn latest_add_author(entries: &[JsonValue], account_id: &str) -> Option<String> {
    entries.iter().rev().find_map(|raw| {
        let entry = entry_shape(raw)?;
        if entry.kind == Kind::Add && body_text(&entry.body, "account_id") == account_id {
            Some(entry.author.clone())
        } else {
            None
        }
    })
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
    use crate::sync::adapter::relay::{LogPage, Me};
    use crate::sync::core::clock::tick;
    use crate::sync::core::merge::set_field;
    use crate::sync::core::record_plaintext::from_serde;
    use crate::sync::engine::setup;
    use std::collections::BTreeMap;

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

    /// A relay whose every pull is an empty page that says `more`, with the cursor moved on each time. It records the limit
    /// each pull asked for. Its other calls are unreachable.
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
            Err(Failure::Unreachable)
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
            Ok(Reply {
                body: from_serde(&json!({ "changes": [], "cursor": cursor + 1, "more": true })),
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
            MAX_PULL_PAGES as usize,
            "one pull per page, up to the cap"
        );
        assert!(
            limits.iter().all(|limit| *limit == PULL_LIMIT),
            "every page asks for {PULL_LIMIT} changes"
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
}
