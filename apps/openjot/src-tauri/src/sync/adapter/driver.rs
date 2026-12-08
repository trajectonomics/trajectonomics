//! One sync run (`docs/sync-adapter.md`, "One sync run"). The driver owns the order of the steps and answers what the engine
//! asks for. It runs the engine on the in-memory state, and after every step it saves the state and writes what the step
//! settled in one `IMMEDIATE` transaction. A failed commit reloads the state the database holds and stops the run with
//! `store-failed`, so a crash never leaves the cursor ahead of the rows it covers. No database lock is held across a
//! relay call.

use std::collections::VecDeque;
use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, TransactionBehavior};
use serde_json::{Value, json};

use crate::sync::adapter::copy;
use crate::sync::adapter::relay::{Failure, LogEnvelope, PULL_LIMIT, RelayPort, Reply};
use crate::sync::adapter::store;
use crate::sync::adapter::{OsRandom, Session, now_ms};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::jcs::JsonValue;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::state::EnvelopeWire;
use crate::sync::engine::{EngineState, Env, Input, Output, RecordWire, Request, step};
use crate::sync::mapper::{self, side};
use crate::sync::tables::SYNCED;

/// The most stale (`409`) replies one run takes. The fourth ends the push, and the next run sends again.
pub const MAX_STALE_ROUNDS: u32 = 3;
/// The fixed problem a run gives when the relay still lacks the log's entries after the one round of appends a run allows.
pub const LOG_BEHIND: &str = "relay-log-behind";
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
/// read; a page that does not move on is refused.
pub async fn read_whole_log<R: RelayPort>(relay: &R, space: &str) -> Result<WholeLog, Failure> {
    let mut whole = WholeLog::default();
    let mut after: Option<i64> = None;
    loop {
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

/// The problem a failed relay call is, as a run stops with it.
pub fn stop_of(failure: Failure) -> Stop {
    Stop::Problem(code_of(&failure).to_string())
}

/// One run of the sync: the session it works on, the relay it talks to, the database and the folder of daily copies.
pub struct Run<'a, R: RelayPort> {
    db: &'a Mutex<Connection>,
    relay: &'a R,
    session: &'a mut Session,
    copies: Option<&'a Path>,
    random: OsRandom,
    appends_open: bool,
    append_rounds: u32,
    stale_rounds: u32,
    /// Batches sent in this run, stale or not.
    batches: u32,
    /// True once the relay accepted a batch in this run.
    pushed: bool,
}

impl<'a, R: RelayPort> Run<'a, R> {
    pub fn new(
        db: &'a Mutex<Connection>,
        relay: &'a R,
        session: &'a mut Session,
        copies: Option<&'a Path>,
    ) -> Self {
        Run {
            db,
            relay,
            session,
            copies,
            random: OsRandom,
            appends_open: false,
            append_rounds: 0,
            stale_rounds: 0,
            batches: 0,
            pushed: false,
        }
    }

    /// One full sync: the daily copy, the recheck, the local records, a pull, a push, and, after a push, a settled pull and
    /// the device comparison.
    pub async fn sync(&mut self) -> Result<(), Stop> {
        self.daily_copy();
        let outputs = self.step(Input::Recheck)?;
        self.drain(outputs).await?;
        self.record_local().await?;
        let outputs = self.step(Input::SyncNow)?;
        self.drain(outputs).await?;
        self.push_phase().await?;
        if self.pushed {
            let outputs = self.step(Input::SyncNow)?;
            self.drain(outputs).await?;
            let outputs = self.step(Input::Compare)?;
            self.drain(outputs).await?;
        }
        Ok(())
    }

    /// Prepares and sends batches while records need pushing. A stale reply pulls and prepares again (the engine asks for the
    /// pull), and the stale rounds are bounded in `push_batch`. The loop ends when no batch was sent, so a record that cannot
    /// be pushed yet (held, waiting or quarantined) cannot keep it going.
    async fn push_phase(&mut self) -> Result<(), Stop> {
        while !self.session.state.dirty.is_empty() {
            let sent_before = self.batches;
            let outputs = self.step(Input::PreparePush)?;
            self.drain(outputs).await?;
            if self.batches == sent_before {
                break;
            }
        }
        Ok(())
    }

    /// The person's decision on a held sync, then a sync.
    pub async fn decide(&mut self, approve: bool) -> Result<(), Stop> {
        let input = if approve { Input::Approve } else { Input::Deny };
        let outputs = self.step(input)?;
        self.drain(outputs).await?;
        self.sync().await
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

    /// Lists the records the mapper holds, and sends them. The rows it skipped are flagged, with their reasons.
    async fn record_local(&mut self) -> Result<(), Stop> {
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
        let session = &mut *self.session;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut self.random,
        };
        let outputs = step(&mut session.state, &mut session.keyring, input, &mut env);
        self.persist(&outputs, flags)?;
        Ok(outputs)
    }

    /// Writes what a step settled in one transaction with the saved state. A failure reloads the state the database holds.
    fn persist(&mut self, outputs: &[Output], flags: &[Flag]) -> Result<(), Stop> {
        let saved = serde_json::to_string(&self.session.state).map_err(|_| store_failed())?;
        let result = commit(self.db, outputs, flags, &saved, now_ms());
        match result {
            Ok(()) => Ok(()),
            Err(_) => {
                self.reload();
                Err(store_failed())
            }
        }
    }

    /// Puts the engine state the database holds back in memory, after a commit failed.
    fn reload(&mut self) {
        let Ok(conn) = self.db.lock() else {
            return;
        };
        if let Ok(Some(row)) = store::load(&conn)
            && let Some(text) = row.engine_json
            && let Ok(state) = serde_json::from_str::<EngineState>(&text)
        {
            self.session.state = state;
        }
    }

    /// Answers the requests and the stops a step gave, in order, until none is left.
    async fn drain(&mut self, outputs: Vec<Output>) -> Result<(), Stop> {
        let mut queue: VecDeque<Output> = outputs.into();
        while let Some(output) = queue.pop_front() {
            match output {
                Output::Request { request } => {
                    let next = match request {
                        Request::Pull { cursor } => self.pull_page(cursor).await?,
                        Request::PushReady => self.step(Input::PreparePush)?,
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

    /// The generation a reply named, given to the engine before the reply's body.
    fn generation(&mut self, generation: Option<String>) -> Result<Vec<Output>, Stop> {
        match generation {
            Some(generation) => self.step(Input::Generation {
                generation: Some(generation),
            }),
            None => Ok(Vec::new()),
        }
    }

    async fn pull_page(&mut self, cursor: i64) -> Result<Vec<Output>, Stop> {
        let relay = self.relay;
        let space = self.session.state.space_id.clone();
        let reply = match relay.pull(&space, cursor, PULL_LIMIT).await {
            Ok(reply) => reply,
            Err(failure) => return Err(self.fail(failure)),
        };
        let mut outputs = self.generation(reply.generation)?;
        outputs.extend(self.step(Input::Pull {
            response: to_serde(&reply.body),
        })?);
        Ok(outputs)
    }

    async fn push_batch(&mut self, body: Value) -> Result<Vec<Output>, Stop> {
        self.batches += 1;
        let relay = self.relay;
        let space = self.session.state.space_id.clone();
        match relay.push(&space, &body).await {
            Ok(reply) => {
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
        let space = self.session.state.space_id.clone();
        let body = json!({
            "entry": entry,
            "envelopes": serde_json::to_value(&envelopes).unwrap_or(Value::Null),
        });
        match relay.append_log(&space, &body).await {
            Ok(reply) => self.generation(reply.generation),
            Err(failure) => Err(self.fail(failure)),
        }
    }

    async fn fetch_log(&mut self) -> Result<Vec<Output>, Stop> {
        let relay = self.relay;
        let space = self.session.state.space_id.clone();
        let whole = match read_whole_log(relay, &space).await {
            Ok(whole) => whole,
            Err(failure) => return Err(self.fail(failure)),
        };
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

/// Writes what a step settled, and the state, in one `IMMEDIATE` transaction.
fn commit(
    db: &Mutex<Connection>,
    outputs: &[Output],
    flags: &[Flag],
    saved: &str,
    now: u64,
) -> Result<(), String> {
    let mut conn = db
        .lock()
        .map_err(|_| "the database lock is poisoned".to_string())?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("begin the commit: {e}"))?;
    for output in outputs {
        match output {
            Output::Apply { records } => {
                let incoming: Vec<_> = records
                    .iter()
                    .map(|wire| wire.clone().into_record())
                    .collect();
                mapper::apply(&tx, &incoming, now)?;
                mapper::retry_held(&tx, now)?;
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
    store::save_state(&tx, saved)?;
    tx.commit().map_err(|e| format!("commit: {e}"))
}

fn store_failed() -> Stop {
    Stop::Problem(STORE_FAILED.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::relay::{LogPage, Me};
    use crate::sync::engine::setup;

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

    /// The session a phone makes when it turns Sync on, for a test to run on.
    fn fresh_session() -> Session {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_driver", "correct horse battery", &mut env).unwrap();
        Session {
            account_id: "acct_driver".to_string(),
            origin: "https://relay.test".to_string(),
            token: None,
            state: turn.state,
            keyring: turn.keyring,
            problem: None,
            notice: None,
            last_run_at: None,
        }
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
            log: session.state.log.clone(),
            appends: Mutex::new(0),
        };
        let db = Mutex::new(crate::db::init_db(Path::new(":memory:")).unwrap());
        // The phone's row exists, as it does on a phone with Sync on: a commit saves the state into it.
        store::put(
            &db.lock().unwrap(),
            &store::Row {
                relay_url: "https://relay.test".to_string(),
                account_id: "acct_driver".to_string(),
                engine_json: None,
                bundle_json: None,
                last_run_at: None,
            },
        )
        .unwrap();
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
            log: session.state.log.clone(),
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
}
